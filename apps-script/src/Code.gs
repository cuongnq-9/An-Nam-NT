/*******************************************************
 * ÂN NAM NHA TRANG – WEB APP
 * Báo cáo giao hàng • Tra cứu đơn • Thông tin TK • Lịch giao hàng
 * Đăng nhập theo vai trò • Lên đơn hàng Tết theo Scheme
 *******************************************************/

/* ================== CẤU HÌNH ================== */
/* ID các file/thư mục Google Drive được lưu trong Script Properties (không viết thẳng trong code).
 * Cài một lần: Apps Script → Cài đặt dự án (⚙) → Thuộc tính tập lệnh → thêm 7 khóa:
 *   APP_SS_ID, DATA_SS_ID, OPS_BARCODE_SS, STOCK_FOLDER_ID, WRITE_OFF_SS, QLCN_FOLDER_ID, BCS_FOLDER_ID */
const CFG_ = PropertiesService.getScriptProperties();
function cfg_(key) {
  const v = CFG_.getProperty(key);
  if (!v) console.error('Thiếu Script Property "' + key + '". Vào Cài đặt dự án → Thuộc tính tập lệnh để thêm.');
  return v || '';
}

const APP_SS_ID   = cfg_('APP_SS_ID'); // file chứa code, User, Scheme, DonTet
const DATA_SS_ID  = cfg_('DATA_SS_ID'); // file dữ liệu BC Giao hang / BCGH Data / AFF / Ref
const CS_EMAIL    = 'cs.nhatrang@annam-group.com';
const VAT_RATE    = 0.08;
const SESSION_HOURS = 8;           // phiên đăng nhập giữ 8 giờ kể từ lần thao tác cuối
const STATION_SESSION_DAYS = 365;  // tài khoản Trạm in (vai trò tramin): phiên giữ 365 ngày, tự gia hạn khi trạm còn hỏi lệnh in → máy mở là in được
const HASH_ROUNDS = 500;

// Biểu tượng tab trình duyệt khi mở bằng link Apps Script (tùy chọn).
// Dán link ảnh PNG công khai, VD: https://<tên>.github.io/<repo>/icon-192.png ; để trống nếu chưa có.
const APP_ICON_URL = '';

const SHEET_USER   = 'User';
const SHEET_SCHEME = 'Scheme';
const SHEET_TET    = 'DonTet';

const USER_HEADERS = ['Username', 'Role', 'Tên nhân viên', 'Email', 'Mật khẩu', 'Salt', 'Trạng thái', 'Đổi MK lần cuối',
                      'Tính năng riêng', 'Phạm vi dữ liệu'];
// I: để trống = theo vai trò; hoặc danh sách mã cách nhau dấu phẩy (scan,waiting,mine,tetnew,tetlist)
// J: để trống = theo vai trò; "all" = xem tất cả + bộ lọc; "own" = chỉ đơn của mình
const TET_HEADERS  = ['Mã đơn', 'Thời gian gửi', 'Username', 'Nhân viên', 'Nhóm KH', 'Mã KH', 'Tên KH',
                      'Ngày giao', 'Ghi chú', 'STT', 'Loại dòng', 'Mã hàng', 'Mô tả', 'Chương trình',
                      'Số lượng', 'Đơn giá', 'Thành tiền', 'Tiền hàng (đơn)', 'VAT 8%', 'Tổng thanh toán'];

const ROLE_LABELS = {
  admin: 'Admin', manager: 'Manager', sale: 'Sale', deliveryman: 'Delivery man',
  storekeeper: 'Store keeper', customerservice: 'Customer service', accountant: 'Accountant',
  tramin: 'Trạm in'
};
/* ---------- PHÂN NHÓM TÍNH NĂNG THEO VAI TRÒ ----------
 * COMMON_FEATURES : tính năng chung, ai đăng nhập cũng thấy.
 * ROLE_FEATURES   : tính năng riêng của từng vai trò (hiện ở nhóm "Công việc của tôi").
 *   scan    = Quét mã QR        waiting = Đơn chờ giao     mine = Đơn của tôi (giao hàng)
 *   tetnew  = Lên đơn Tết       tetlist = Đơn Tết đã gửi
 * Muốn mở/tắt tính năng cho vai trò nào, chỉ cần thêm/bớt mã ở đây.
 */
const COMMON_FEATURES = ['bc', 'update', 'lookup', 'bank', 'schedule'];
const ROLE_FEATURES = {
  admin:           ['scan', 'waiting', 'mine', 'tetnew', 'tetlist', 'kiemke', 'huyhang', 'soanhang', 'bcsoan', 'congno', 'intem', 'tramin', 'pallet', 'csassist', 'csorder', 'csslip'],
  manager:         ['scan', 'tetnew', 'tetlist', 'congno'],
  sale:            ['scan', 'tetnew', 'tetlist', 'congno'],
  deliveryman:     ['scan', 'waiting', 'mine'],
  storekeeper:     ['scan', 'waiting', 'kiemke', 'huyhang', 'soanhang', 'bcsoan', 'intem', 'pallet'],
  customerservice: ['scan', 'tetnew', 'tetlist', 'bcsoan', 'intem', 'csassist', 'csorder', 'csslip'],
  accountant:      ['scan', 'congno', 'intem'],
  tramin:          ['tramin']        // tài khoản riêng cho máy trạm in: chỉ màn hình Trạm in
};
// Danh sách tính năng riêng mà admin có thể gán cho từng user trên màn hình Quản trị
const FEATURE_LABELS = {
  scan: 'Quét mã QR', waiting: 'Đơn chờ giao', mine: 'Đơn của tôi (giao hàng)',
  tetnew: 'Lên đơn Tết', tetlist: 'Đơn Tết đã gửi',
  kiemke: 'Kiểm kê', huyhang: 'BC Hủy hàng', soanhang: 'Soạn hàng',
  bcsoan: 'Báo cáo soạn hàng', congno: 'Công nợ',
  intem: 'In tem', tramin: 'Trạm in tem (máy tính cạnh máy in)', pallet: 'Quản lý pallet',
  csassist: 'Hỗ trợ tạo đơn', csorder: 'Xử lý đơn hàng', csslip: 'Phiếu giao hàng'
};
/* Phạm vi dữ liệu mặc định theo vai trò:
 *   own = chỉ xem đơn của chính mình, không có bộ lọc (Sale)
 *   all = xem tất cả, có bộ lọc Bộ phận / Nhân viên (Manager, CS, Admin...) */
const ROLE_SCOPE = { sale: 'own' };

/* ---------- CÁC NÚT TRONG MÀN HÌNH QUÉT MÃ QR ----------
 * Mỗi nút: trạng thái ghi vào cột E của Log Detail + các vai trò được dùng.
 * Sau này thêm nút mới (VD: hoàn chứng từ) chỉ cần thêm 1 dòng ở đây và 1 dòng QR_MODES trong index.html.
 */
const SCAN_MODES = {
  // target 'log'  : ghi vào sheet Log Detail (A thời gian | B user | C mã | D ghi chú | E trạng thái | F người thực hiện)
  // target 'hct'  : ghi vào sheet "Hoan chung tu" (A ngày | B mã đơn | C ghi chú)
  XUAT:    { status: 'Đang giao',     target: 'log', roles: ['admin', 'deliveryman', 'storekeeper'] },
  GIAO:    { status: 'Đã giao',       target: 'log', roles: ['admin', 'deliveryman', 'storekeeper', 'sale', 'manager'] },
  HOAN_CT: { status: 'Hoàn chứng từ', target: 'hct', roles: ['admin', 'customerservice', 'accountant'] },
  // target 'ho'   : ghi vào sheet "Hand Over" (bàn giao chứng từ giữa các nhân viên) – MỌI nhân viên đều dùng được (xem scanModesOf_)
  BAN_GIAO:{ status: 'Bàn giao chứng từ', target: 'ho', roles: ['*'] }
};

const PERM = {
  deliveryAll: ['admin', 'manager']                      // xem "Đơn của tôi" của mọi NV giao hàng
};

/* ================== WEB APP ================== */
const CODE_VERSION = '2026-12-23b';

function doGet(e) {
  // Kiểm tra kết nối: mở <link /exec>?ping=1 trên trình duyệt để xem máy chủ có chạy không
  if (e && e.parameter && e.parameter.ping) {
    const out = { ok: true, app: 'Ân Nam Nha Trang', version: CODE_VERSION, time: Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm:ss dd/MM/yyyy') };
    try { const sh = getUserSheet_(); out.users = Math.max(0, sh.getLastRow() - 1); } catch (err) { out.ok = false; out.error = 'Không đọc được sheet User: ' + err.message; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  const t = HtmlService.createTemplateFromFile('index');
  t.promoSource = computePromotion_.toString(); // dùng chung 1 logic khuyến mãi cho client & server
  const out = t.evaluate().setTitle('Ân Nam Nha Trang');
  if (APP_ICON_URL) out.setFaviconUrl(APP_ICON_URL);
  return out
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ================== API cho trang host ngoài (GitHub Pages) ================== */
const API_FUNCS = {
  login, getSession, logout, changePassword, getFormData, getDashboardData,
  getUpdateRequests, checkOrderData, trolyList, getTetInit, submitTetOrder, getTetOrders,
  scanBatch, getWaitingOrders, getMyDelivery, getSchedule,
  adminListUsers, adminSaveUser, adminResetPassword, adminSaveSchedule,
  getOpsMaster, kkGetState, kkSave, kkSummary, kkFinish, adminImportStock, adminCreateCampaign, adminReopenCampaign, kkClaim, kkRelease, kkBatches,
  whSaveWriteOff, pickSearch, pickConfirm, pickOrders, pickComplete, pickHistory,
  listStaff, docsPending, hoAck, homeRemind, adminSetPrioBy, bdHome, bdPost, bdWish, bdImage, setMyDob, getMyDob, msgInbox, msgSend, msgRead, debtReport, debtSetStatus, debtCustList, debtCustSave, debtCustDelete, debtOpenSave, debtSetAmount, debtExport, debtSaveRows, debtOrders, notifList, notifRead,
  debtThread, debtPostMsg, debtSaveNote, debtUpload, debtFile, cctvList, adminSaveCctv, bcsUpload, bcsSave, bcsSearch, bcsPhoto,
  printRequest, printList, printCancel, printNext, printDone,
  plMap, plInfo, plPutaway, plMove, plPick, plPoll, plProducts, plHistory, plEdit,
  csRun
};
function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = API_FUNCS[req.fn];
    if (!fn) throw new Error('Hàm không hợp lệ: ' + req.fn);
    stationGuard_(req);
    out = { ok: true, data: fn.apply(null, req.args || []) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* Tài khoản Trạm in (vai trò tramin) chỉ được gọi các hàm của Trạm in và đăng nhập/đổi mật khẩu */
const STATION_FUNCS = ['login', 'getSession', 'logout', 'changePassword', 'printNext', 'printDone'];
function stationGuard_(req) {
  if (STATION_FUNCS.indexOf(req.fn) !== -1) return;
  const tk = req.args && req.args[0];
  if (typeof tk !== 'string' || !tk) return;
  const s = readSession_(tk);
  if (s && s.u && normRole_(s.u.role) === 'tramin') throw new Error('Tài khoản Trạm in chỉ dùng được màn hình Trạm in.');
}

/* ================== CÀI ĐẶT BAN ĐẦU (chạy 1 lần) ================== */
function setup() {
  const ss = SpreadsheetApp.openById(APP_SS_ID);

  let u = ss.getSheetByName(SHEET_USER);
  if (!u) {
    u = newSheet_(ss, SHEET_USER);
    u.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS])
      .setFontWeight('bold').setBackground('#0b5cab').setFontColor('#ffffff');
    u.setFrozenRows(1);
    u.getRange('A:A').setNumberFormat('@');
    u.getRange('E:F').setNumberFormat('@');
    u.getRange(2, 1, 1, 7).setValues([['admin', 'admin', 'Quản trị viên', '', '123456', '', 'Active']]);
    const roleRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['admin', 'manager', 'sale', 'deliveryman', 'store keeper', 'customer service', 'accountant', 'tramin'], true).build();
    u.getRange('B2:B1000').setDataValidation(roleRule);
    const stRule = SpreadsheetApp.newDataValidation().requireValueInList(['Active', 'Khóa'], true).build();
    u.getRange('G2:G1000').setDataValidation(stRule);
    u.setColumnWidths(1, 8, 150);
    u.getRange('E1').setNote('Admin nhập mật khẩu mặc định (chữ thường) và XÓA ô Salt. ' +
      'User sẽ bị bắt đổi mật khẩu ở lần đăng nhập đầu, sau đó mật khẩu được mã hóa.');
  }

  // Bổ sung cột mới cho sheet User đã tạo từ trước
  // (sheet User có thể đã được chuyển thành "Bảng" có cột định kiểu → chỉ ghi khi thiếu, lỗi định dạng thì bỏ qua)
  const curH = u.getRange(1, 1, 1, USER_HEADERS.length).getValues()[0];
  USER_HEADERS.forEach((h, i) => { if (String(curH[i]).trim() !== h) safe_(() => u.getRange(1, i + 1).setValue(h)); });
  safe_(() => u.getRange(1, 1, 1, USER_HEADERS.length).setFontWeight('bold'));
  // Danh sách chọn vai trò ở cột B: thêm "tramin" (tài khoản Trạm in) nếu ô đang dùng danh sách chọn
  safe_(() => {
    const r = u.getRange('B2:B1000'), dv = r.getDataValidation();
    if (!dv || dv.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return;
    const list = dv.getCriteriaValues()[0] || [];
    if (list.indexOf('tramin') === -1) r.setDataValidation(dv.copy().requireValueInList(list.concat(['tramin']), dv.getCriteriaValues()[1]).build());
  });

  // Luôn cập nhật danh sách vai trò (kể cả khi sheet User đã tồn tại)
  safe_(() => u.getRange('B2:B1000').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['admin', 'manager', 'sale', 'deliveryman', 'store keeper', 'customer service', 'accountant'], true).build()));

  // Sheet cho chức năng kho
  appSheet_(SH_KK_DETAIL, KK_DETAIL_HEADERS);
  appSheet_(SH_KK_REPORT);
  appSheet_(SH_ORDER, ORDER_HEADERS);
  appSheet_(SH_PICK_LOG, PICK_LOG_HEADERS);
  appSheet_(SH_TFO, ['Item number', 'Product name', 'Batch number', 'Configuration', 'Transfer quantity', 'Available physical', 'Inventory unit', 'Shipped quantity', 'Spec']);
  appSheet_(SH_STOCK);
  appSheet_(SH_STOCK_KK);
  DriveApp.getFolderById(STOCK_FOLDER_ID).getName();   // xin quyền Google Drive (lưu file tồn kho)
  // Bàn giao chứng từ, Công nợ, BC Soạn hàng
  hoSheet_();
  appSheet_(SH_DEBT_CUST, CUST_HEADERS).getRange(1, 1, 1, CUST_HEADERS.length).setValues([CUST_HEADERS]);
  appSheet_(SH_DEBT, DEBT_HEADERS);
  appSheet_(SH_DEBT_AMT, AMT_HEADERS).getRange(1, 1, 1, AMT_HEADERS.length).setValues([AMT_HEADERS]);
  appSheet_(SH_DEBT_OPEN, OPEN_HEADERS2).getRange(1, 1, 1, OPEN_HEADERS2.length).setValues([OPEN_HEADERS2]);
  appSheet_(SH_DEBT_TALK, DEBT_TALK_HEADERS);
  appSheet_(SH_NOTIF, NOTIF_HEADERS);
  safe_(() => dobCol_(u, true));       // cột "Ngày sinh" trong sheet User
  appSheet_(SH_WISH, WISH_HEADERS);
  appSheet_(SH_MSG, MSG_HEADERS);
  appSheet_(SH_MSG_READ, MSG_READ_HEADERS);
  bdFolder_();      // thư mục ảnh lời chúc sinh nhật
  appSheet_(SH_CCTV, CCTV_HEADERS);
  DriveApp.getFolderById(QLCN_FOLDER_ID).getName();    // thư mục QL Cong no (tệp đính kèm công nợ)
  appSheet_(SH_BCS, BCS_HEADERS);
  DriveApp.getFolderById(BCS_FOLDER_ID).getName();     // thư mục ảnh soạn hàng
  // In tem: hàng chờ lệnh in + danh sách mã tem pallet đã tạo
  printSheet_();
  appSheet_(SH_TEM, TEM_HEADERS);
  // Quản lý pallet
  plSheet_(true);
  appSheet_(SH_PL_LOG, PL_LOG_HEADERS);

  let t = ss.getSheetByName(SHEET_TET);
  if (!t) {
    t = newSheet_(ss, SHEET_TET);
    t.getRange(1, 1, 1, TET_HEADERS.length).setValues([TET_HEADERS])
      .setFontWeight('bold').setBackground('#b71c1c').setFontColor('#ffffff');
    t.setFrozenRows(1);
    t.getRange('F:F').setNumberFormat('@');
    t.getRange('H:H').setNumberFormat('@');
    t.getRange('L:L').setNumberFormat('@');
    t.getRange('O:T').setNumberFormat('#,##0');
  }
  return 'OK';
}

/* ================== XÁC THỰC ================== */
function login(username, password) {
  username = String(username || '').trim().toLowerCase();
  password = String(password || '');
  if (!username || !password) throw new Error('Vui lòng nhập tên đăng nhập và mật khẩu.');

  const cache = CacheService.getScriptCache();
  const failKey = 'fail_' + username;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) throw new Error('Tài khoản tạm khóa 10 phút do nhập sai nhiều lần.');

  const rec = findUser_(username);
  if (!rec || !isActive_(rec.status) || !checkPassword_(rec, password)) {
    cache.put(failKey, String(fails + 1), 600);
    throw new Error('Sai tên đăng nhập hoặc mật khẩu.');
  }
  cache.remove(failKey);

  purgeSessions_();
  const user = sessionFromRec_(rec);
  const token = Utilities.getUuid();
  putSession_(token, user);
  return { token: token, user: publicUser_(user) };
}

function getSession(token) {
  const u = requireUser_(token, true);
  const rec = findUser_(u.username.toLowerCase());
  if (!rec || !isActive_(rec.status)) {
    removeSession_(token);
    throw new Error('SESSION_EXPIRED');
  }
  const fresh = sessionFromRec_(rec);
  putSession_(token, fresh);
  return publicUser_(fresh);
}

function logout(token) {
  if (token) removeSession_(token);
  return true;
}

/* ---- lưu phiên (PropertiesService, không giới hạn 6 giờ như CacheService) ---- */
/* Thời hạn phiên (giờ): Trạm in giữ rất lâu vì chỉ gọi được các hàm in (stationGuard_). Muốn đăng xuất máy trạm: đổi Trạng thái tài khoản sang ngừng hoạt động. */
function sessHours_(u) { return normRole_(u && u.role) === 'tramin' ? STATION_SESSION_DAYS * 24 : SESSION_HOURS; }
function putSession_(token, user) {
  const data = { u: user, exp: Date.now() + sessHours_(user) * 3600000 };
  PropertiesService.getScriptProperties().setProperty('sess_' + token, JSON.stringify(data));
}
function readSession_(token) {
  const raw = PropertiesService.getScriptProperties().getProperty('sess_' + token);
  if (!raw) return null;
  const data = JSON.parse(raw);
  if (!data.exp || data.exp < Date.now()) { removeSession_(token); return null; }
  return data;
}
function removeSession_(token) {
  PropertiesService.getScriptProperties().deleteProperty('sess_' + token);
}
function purgeSessions_() {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties(), now = Date.now();
  Object.keys(all).forEach(k => {
    if (k.indexOf('sess_') !== 0) return;
    try { if (JSON.parse(all[k]).exp < now) props.deleteProperty(k); } catch (e) { props.deleteProperty(k); }
  });
}

function changePassword(token, oldPw, newPw) {
  const u = requireUser_(token, true);
  oldPw = String(oldPw || ''); newPw = String(newPw || '');
  if (newPw.length < 6) throw new Error('Mật khẩu mới phải có ít nhất 6 ký tự.');
  if (newPw === oldPw) throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const rec = findUser_(u.username.toLowerCase());
    if (!rec || !checkPassword_(rec, oldPw)) throw new Error('Mật khẩu hiện tại không đúng.');
    const salt = Utilities.getUuid().replace(/-/g, '');
    const sh = getUserSheet_();
    userWrite_(sh.getRange(rec.row, 5, 1, 2), [[hash_(newPw, salt), salt]]);
    userWrite_(sh.getRange(rec.row, 8), [[new Date()]]);
  } finally {
    lock.releaseLock();
  }
  u.mustChange = false;
  putSession_(token, u);
  return publicUser_(u);
}

/* ---- helpers xác thực ---- */
function requireUser_(token, allowMustChange) {
  if (!token) throw new Error('SESSION_EXPIRED');
  const s = readSession_(token);
  if (!s) throw new Error('SESSION_EXPIRED');
  let u = s.u;
  // Làm mới vai trò / tính năng từ sheet User mỗi 5 phút (admin đổi quyền sẽ có hiệu lực nhanh)
  if (!u.r || Date.now() - u.r > 5 * 60000) {
    const rec = findUser_(String(u.username).toLowerCase());
    if (!rec || !isActive_(rec.status)) { removeSession_(token); throw new Error('SESSION_EXPIRED'); }
    const mc = u.mustChange && !rec.salt;
    u = sessionFromRec_(rec); u.mustChange = mc || !rec.salt;
    putSession_(token, u);
  } else if (s.exp - Date.now() < (sessHours_(u) - 0.5) * 3600000) {
    putSession_(token, u);   // gia hạn phiên
  }
  if (u.mustChange && !allowMustChange) throw new Error('MUST_CHANGE_PASSWORD');
  return u;
}

function featuresOf_(u) {
  const own = String(u.features || '').split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(f => FEATURE_LABELS[f]);
  if (String(u.features || '').trim().toLowerCase() === 'none') return [];
  return own.length ? own : (ROLE_FEATURES[u.role] || []).slice();
}
function scopeOf_(u) {
  if (u.scope === 'all' || u.scope === 'own') return u.scope;
  return ROLE_SCOPE[u.role] || 'all';
}
function hasFeature_(u, f) { return featuresOf_(u).indexOf(f) !== -1; }
function scanModesOf_(u) {
  // Các nút quét theo vai trò (cần tính năng "Quét mã QR"); riêng Bàn giao chứng từ: mọi nhân viên đều dùng được
  const out = hasFeature_(u, 'scan') ? Object.keys(SCAN_MODES).filter(m => m !== 'BAN_GIAO' && SCAN_MODES[m].roles.indexOf(u.role) !== -1) : [];
  out.push('BAN_GIAO');
  return out;
}
function can_(u, perm) {
  switch (perm) {
    case 'tetCreate': return hasFeature_(u, 'tetnew');
    case 'tetList':   return hasFeature_(u, 'tetnew') || hasFeature_(u, 'tetlist');
    case 'scanWrite': return scanModesOf_(u).length > 0;
    case 'tetViewAll': return scopeOf_(u) === 'all';
    case 'admin':     return u.role === 'admin';
    case 'waiting':   return hasFeature_(u, 'waiting');
    case 'mine':      return hasFeature_(u, 'mine');
    default:          return (PERM[perm] || []).indexOf(u.role) !== -1;
  }
}

function publicUser_(u) {
  return {
    username: u.username, name: u.name, role: u.role, email: u.email, mustChange: !!u.mustChange, ver: CODE_VERSION,
    common: u.role === 'tramin' ? [] : commonOf_(u),
    features: featuresOf_(u),
    scanModes: scanModesOf_(u),
    scope: scopeOf_(u),
    perms: { tetCreate: can_(u, 'tetCreate'), tetViewAll: can_(u, 'tetViewAll'), tetList: can_(u, 'tetList'),
             scanWrite: can_(u, 'scanWrite'), deliveryAll: can_(u, 'deliveryAll'), admin: can_(u, 'admin') }
  };
}

function sessionFromRec_(rec) {
  return { username: rec.username, name: rec.name || rec.username, role: rec.role, email: rec.email, mustChange: !rec.salt,
           features: rec.features, scope: rec.scope, r: Date.now() };
}

function getUserSheet_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SHEET_USER);
  if (!sh) throw new Error('Chưa có sheet User. Hãy chạy hàm setup() trong Apps Script.');
  return sh;
}

function findUser_(username) {
  const v = getUserSheet_().getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]).trim().toLowerCase() === username) {
      return {
        row: i + 1, username: String(v[i][0]).trim(), role: normRole_(v[i][1]),
        name: String(v[i][2]).trim(), email: String(v[i][3]).trim(),
        password: String(v[i][4]), salt: String(v[i][5]).trim(), status: String(v[i][6]).trim(),
        features: String(v[i][8] || '').trim(), scope: String(v[i][9] || '').trim().toLowerCase()
      };
    }
  }
  return null;
}

function normRole_(r) { const k = String(r || '').toLowerCase().replace(/[\s_\-]/g, ''); return k === 'printstation' ? 'tramin' : k; }
function isActive_(s) { s = String(s || '').trim().toLowerCase(); return !s || s === 'active' || s === 'hoạt động'; }

function checkPassword_(rec, pw) {
  if (!rec.salt) return rec.password === pw;          // mật khẩu mặc định do admin đặt
  return hash_(pw, rec.salt) === rec.password;          // mật khẩu đã mã hóa
}

function hash_(pw, salt) {
  let h = salt + '|' + pw;
  for (let i = 0; i < HASH_ROUNDS; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  }
  return 'sha256$' + h;
}

/* ================== BÁO CÁO GIAO HÀNG ================== */
function getFormData(token) {
  const u = requireUser_(token);
  const refSheet = SpreadsheetApp.openById(DATA_SS_ID).getSheetByName('Ref');
  const refData = refSheet.getDataRange().getValues().slice(1);
  const uniq = arr => [...new Set(arr.map(v => String(v).trim()).filter(v => v))];
  return {
    dept: uniq(refData.map(r => r[1])),
    sales: uniq(refData.map(r => r[0])),
    lockedSales: scopeOf_(u) === 'own' ? u.name : ''
  };
}

function getDashboardData(token, dept, sales) {
  const u = requireUser_(token);
  if (scopeOf_(u) === 'own') sales = u.name; // chỉ xem đơn của mình

  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  const sheet = ss.getSheetByName('BC Giao hang');
  const affSheet = ss.getSheetByName('AFF');

  const data = sheet.getDataRange().getValues();
  const headers = data.shift();
  const col = {};
  headers.forEach((h, i) => col[String(h).trim()] = i);

  // Thời gian cập nhật: dòng đầu tiên sau tiêu đề của sheet AFF
  let affTime = '';
  if (affSheet) {
    const aff = affSheet.getDataRange().getValues();
    if (aff.length > 1) {
      let idx = aff[0].indexOf('Created date and time');
      if (idx === -1) idx = aff[0].indexOf('Created date');
      if (idx !== -1) affTime = fmtDateTime_(aff[1][idx], 'HH:mm dd/MM/yyyy');
    }
  }

  const filtered = data.filter(r => {
    const rSales = String(r[col['Sales responsible']] || '').trim();
    const rDept = String(r[col['Dept']] || '').trim();
    return (!sales || rSales === sales) && (!dept || rDept === dept);
  });

  const from = new Date(Date.now() - 14 * 86400000); from.setHours(0, 0, 0, 0);
  const result = [];
  // Nhóm đầu tiên (15/12/2026, theo anh John): khách đang nợ quá hạn ≥ 7 ngày mà vẫn có đơn chưa giao / chưa hủy
  try { const g = bcOverdueGroup_(filtered, col); if (g) result.push(g); } catch (e) { console.warn('Nhóm nợ quá hạn lỗi: ' + e.message); }
  const statusOrder = ['Đang giao', 'Đã soạn hàng', 'Chưa xác nhận', 'Chờ lịch giao', 'Đã giao'];

  statusOrder.forEach(status => {
    const rows = filtered.filter(r => {
      if (String(r[col['Status']] || '').trim() !== status) return false;
      if (status !== 'Đã giao') return true;
      const d = r[col['Delivery date']];
      if (!(d instanceof Date)) return false;
      const c = new Date(d.getTime()); c.setHours(0, 0, 0, 0);
      return c.getTime() >= from.getTime();
    });
    if (!rows.length) return;

    let updateTime = affTime;
    if (status === 'Đang giao' || status === 'Đã giao') {
      let max = 0;
      rows.forEach(r => { const t = toTime_(r[col['Delivery date']]); if (t > max) max = t; });
      updateTime = max ? Utilities.formatDate(new Date(max), 'GMT+7', 'HH:mm dd/MM/yyyy') : '';
    }

    result.push({
      status: status,
      updateTime: updateTime,
      rows: rows.map(r => mapOrderRow_(r, col))
    });
  });
  return result;
}

function checkOrderData(token, searchValue) {
  requireUser_(token);
  const q = String(searchValue || '').toLowerCase().trim();
  if (!q) return [];
  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  let out = [];

  ['BC Giao hang', 'BCGH Data'].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return;
    const col = {};
    data[0].forEach((h, i) => col[String(h).trim()] = i);

    let regex = null;
    if (q.indexOf('*') !== -1) {
      const esc = q.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      regex = new RegExp('^' + esc);
    }
    data.slice(1).forEach(r => {
      const so = String(r[col['Sales order']] || '').toLowerCase();
      const po = String(r[col['Customer requisition']] || '').toLowerCase();
      const cu = String(r[col['Customer name']] || '').toLowerCase();
      const ok = so.includes(q) || po.includes(q) || (regex ? regex.test(cu) : cu.includes(q));
      if (ok && (so || po || cu)) {
        const m = mapOrderRow_(r, col); m.source = name; out.push(m);
      }
    });
  });
  return out.slice(0, 300);
}

/* ================== KHÁCH NỢ QUÁ HẠN TRONG BÁO CÁO GIAO HÀNG (15/12/2026, theo anh John) ==================
 * Khách có đơn trong sổ Cong no còn nợ (chưa Hoàn thành / chưa xóa, Đã thu < Số tiền) và đã quá Hạn thu từ BC_OVERDUE_DAYS
 * ngày trở lên → các đơn của khách đó đang ở trạng thái khác Đã giao / Đã hủy (và RETURN) hiện ở nhóm đầu tiên của Báo cáo
 * giao hàng "Khách hàng nợ quá hạn cần kiểm tra!". So theo MÃ KHÁCH HÀNG. Bỏ đơn hàng sample/marketing (ký tự 4–5 là "TO"). */
const BC_OVERDUE_DAYS = 7;
const BC_OVERDUE_SKIP = ['MNT007', 'MNT002', 'CNTR00077'];   // mã KH không đưa vào nhóm cảnh báo nợ quá hạn (23/12/2026, theo anh John)
const BC_OVERDUE_TITLE = 'Khách hàng nợ quá hạn cần kiểm tra!';
// Mã đơn có ký tự thứ 4–5 là "TO" (AFFTO…, RWHTO…) = hàng sample/marketing/TFO, không phải đơn bán
function troSampleSo_(so) { return String(so == null ? '' : so).trim().toUpperCase().slice(3, 5) === 'TO'; }
/** Mã KH → { n: số đơn quá hạn, amt: còn nợ, days: quá hạn lâu nhất, sos: [mã đơn] }. Cache 10 phút. */
function bcOverdueCust_() {
  const cache = CacheService.getScriptCache(), CK = 'bc_od_v3';
  try { const hit = cache.get(CK); if (hit) return JSON.parse(hit); } catch (e) {}
  const out = {}, skip = BC_OVERDUE_SKIP.map(key_);
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT);
  if (sh && sh.getLastRow() >= 2) {
    const today = dayNo_(new Date());
    sh.getRange(2, 1, sh.getLastRow() - 1, 15).getValues().forEach(r => {
      if (!debtOpenSt_(String(r[10] || DEBT_ST.WAIT))) return;
      const so = String(r[0] || '').trim(); if (!so || troSampleSo_(so)) return;
      if (normTerm_(r[4]) === '000') return;                 // khách quản lý ở báo cáo khác
      const k = key_(r[1]); if (!k || /^\*+$/.test(k) || skip.indexOf(k) >= 0) return;
      const amt = num_(r[6]), paid = num_(r[14]);
      if (amt > 0 ? paid >= amt : paid > 0) return;          // đã thu đủ (hoặc trả dư)
      const due = toDate_(r[8]); if (!due) return;
      const od = today - dayNo_(due); if (od < BC_OVERDUE_DAYS) return;
      const o = out[k] || (out[k] = { n: 0, amt: 0, days: 0, sos: [] });
      o.n++; o.amt += Math.max(0, amt - paid); o.days = Math.max(o.days, od);
      if (o.sos.length < 20) o.sos.push(so);
    });
  }
  try { cache.put(CK, JSON.stringify(out), 600); } catch (e) {}
  return out;
}
/** Nhóm "Khách hàng nợ quá hạn cần kiểm tra!" từ các dòng BC Giao hang đã lọc theo Dept/Sale */
function bcOverdueGroup_(rows, col) {
  if (col['Customer account'] === undefined || col['Status'] === undefined) return null;
  const od = bcOverdueCust_();
  if (!Object.keys(od).length) return null;
  const seen = {}, out = [];
  rows.forEach(r => {
    const st = String(r[col['Status']] || '').trim();
    if (!st || st === 'Đã giao' || st === 'Đã hủy' || st === 'RETURN' || isDelivered_(st) || normName_(st) === 'da huy') return;
    const so = String(r[col['Sales order']] || '').trim();
    if (troSampleSo_(so) || (so && seen[key_(so)])) return;
    const k = key_(r[col['Customer account']]), d = od[k];
    if (!d) return;
    if (so) seen[key_(so)] = 1;
    const m = mapOrderRow_(r, col);
    m.acc = k; m.debt = d;
    out.push(m);
  });
  if (!out.length) return null;
  out.sort((a, b) => b.debt.days - a.debt.days || a.acc.localeCompare(b.acc) || a.so.localeCompare(b.so));
  return { status: BC_OVERDUE_TITLE, warn: true, days: BC_OVERDUE_DAYS,
           updateTime: Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm dd/MM/yyyy'), rows: out };
}

/* ================== TRỢ LÝ: KHÁCH LÂU CHƯA ĐẶT HÀNG (15/12/2026, theo anh John) ==================
 * Nhóm tính năng chung, cạnh Tra cứu đơn. Chỉ sale (khách của mình), manager, admin.
 * 3 nhóm theo NGÀY ĐẶT HÀNG gần nhất của khách (theo MÃ KHÁCH HÀNG): 1 tuần (7–13 ngày), 2 tuần (14–29 ngày), 1 tháng (từ 30 ngày).
 * Ngày đặt hàng:
 *   • Đơn có trong AFF/AKD 90 ngày (dữ liệu Hỗ trợ tạo đơn, đọc lúc 7:30): cột Date, chữ kiểu Mỹ tháng/ngày/năm (CS_DATE_ORDER)
 *   • Đơn khác (AGM, đơn cũ hơn) lấy "Created date and time" của BC Giao hang / BCGH Data: kiểu Mỹ mm/dd/yyyy. Ô đã thành kiểu Ngày
 *     có thể bị Sheets đảo ngày/tháng → xét cả 2 cách hiểu, bỏ cách rơi vào tương lai hoặc sau ngày giao, lấy ngày gần nhất còn lại.
 * Bỏ đơn Đã hủy và đơn sample (ký tự 4–5 là "TO").
 * Dựng sẵn MỖI NGÀY 1 LẦN: csWarm lúc 7:30 (cùng lịch Hỗ trợ tạo đơn), thiếu thì lần mở đầu tiên trong ngày dựng. */
const TROLY_ROLES = ['admin', 'manager', 'sale'];
const TROLY_KEY = 'troly_d1';
const TROLY_GROUPS = [7, 14, 30];              // mốc số ngày của 3 nhóm
function canTroly_(u) { return TROLY_ROLES.indexOf(u.role) !== -1; }
function commonOf_(u) {
  const l = COMMON_FEATURES.slice();
  if (canTroly_(u)) l.splice(l.indexOf('lookup') + 1, 0, 'troly');
  return l;
}
function troCreatedDay_(rawCre, rawDel, today) {
  let c = createdCands_(rawCre).map(dayNo_).filter(n => n <= today + 1);
  if (c.length > 1) {
    const de = parseFixed_(rawDel, 'dm'), dd = de ? dayNo_(de) : null;
    const ok = dd != null ? c.filter(n => n <= dd + 1) : [];
    if (ok.length) c = ok;
  }
  return c.length ? Math.max.apply(null, c) : null;
}
function trolyBuild_() {
  const t0 = Date.now(), today = dayNo_(new Date());
  const ord = {}, cancel = {};
  // 1) AFF/AKD 90 ngày
  let sales = [];
  try { sales = cs_getSalesRows(); } catch (e) { console.warn('Trợ lý: không đọc được AFF/AKD: ' + e.message); }
  sales.forEach(r => {
    const so = String(r[0] || '').trim(), k = key_(so);
    if (!k || troSampleSo_(so)) return;
    if (/cancel|huy/.test(normName_(r[8]))) return;           // dòng hàng đã hủy
    const ts = Number(r[13]); if (!ts) return;
    const day = dayNo_(new Date(ts));
    const o = ord[k] || (ord[k] = { so: so, acc: '', name: '', sale: '', day: null });
    o.acc = o.acc || key_(r[3]); o.name = o.name || String(r[2] || '').trim();
    if (o.day == null || day > o.day) o.day = day;
  });
  // 2) BC Giao hang (ưu tiên) + BCGH Data: thêm sale phụ trách, đơn AGM / đơn ngoài 90 ngày
  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  ['BC Giao hang', 'BCGH Data'].forEach(name => {
    const s = ss.getSheetByName(name); if (!s || s.getLastRow() < 2) return;
    const d = s.getDataRange().getValues();
    const c = {}; d[0].forEach((h, i) => c[String(h).trim()] = i);
    if (c['Sales order'] === undefined || c['Customer account'] === undefined) return;
    const g = (r, h) => c[h] === undefined ? '' : r[c[h]];
    for (let i = 1; i < d.length; i++) {
      const r = d[i], so = String(g(r, 'Sales order') || '').trim(), k = key_(so);
      if (!k || troSampleSo_(so) || cancel[k]) continue;
      const st = normName_(g(r, 'Status'));
      if (st === 'da huy' || st === 'cancelled' || st === 'canceled') { cancel[k] = 1; delete ord[k]; continue; }
      let o = ord[k];
      if (!o) {
        const day = troCreatedDay_(g(r, 'Created date and time'), g(r, 'Delivery date'), today);
        if (day == null) continue;
        o = ord[k] = { so: so, acc: '', name: '', sale: '', day: day };
      }
      const acc = key_(cleanVal_(g(r, 'Customer account')));
      if (!o.acc && acc) o.acc = acc;
      if (!o.name) o.name = cleanVal_(g(r, 'Customer name'));
      if (!o.sale) o.sale = cleanVal_(g(r, 'Sales responsible'));
    }
  });
  // 3) Sale theo danh sách KH công nợ (khi đơn gần nhất không ghi sale)
  const custSale = {};
  try {
    const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_CUST);
    if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(r => {
      const k = key_(r[0]); if (k && String(r[3] || '').trim()) custSale[k] = String(r[3]).trim();
    });
  } catch (e) {}
  // 4) Gom theo mã khách hàng
  const cust = {};
  Object.keys(ord).forEach(k => {
    const o = ord[k]; if (!o.acc || /^\*+$/.test(o.acc)) return;
    const x = cust[o.acc] || (cust[o.acc] = { acc: o.acc, name: '', sale: '', day: null, so: '', n: 0, saleDay: null });
    if (today - o.day <= 90) x.n++;
    if (x.day == null || o.day > x.day || (o.day === x.day && o.so > x.so)) { x.day = o.day; x.so = o.so; if (o.name) x.name = o.name; }
    if (!x.name && o.name) x.name = o.name;
    if (o.sale && (x.saleDay == null || o.day >= x.saleDay)) { x.sale = o.sale; x.saleDay = o.day; }
  });
  const list = [];
  Object.keys(cust).forEach(k => {
    const x = cust[k], days = today - x.day;
    if (days < TROLY_GROUPS[0]) return;
    const grp = days >= TROLY_GROUPS[2] ? 2 : days >= TROLY_GROUPS[1] ? 1 : 0;
    list.push({ acc: x.acc, name: x.name, sale: x.sale || custSale[k] || '', last: Utilities.formatDate(dayDate_(x.day), 'GMT+7', 'dd/MM/yyyy'),
                days: days, so: x.so, n: x.n, g: grp });
  });
  list.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  console.log('Trợ lý: ' + Object.keys(cust).length + ' khách, ' + list.length + ' khách lâu chưa đặt (' + Math.round((Date.now() - t0) / 1000) + ' giây)');
  return { day: today, at: Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm dd/MM/yyyy'), groups: TROLY_GROUPS, list: list };
}
function trolyGet_(fresh) {
  const today = dayNo_(new Date());
  let d = fresh ? null : cs_cacheGet(TROLY_KEY, 26 * 3600);
  if (!d || d.day !== today) { d = trolyBuild_(); cs_cachePut(TROLY_KEY, d, 26 * 3600); }
  return d;
}
/** Danh sách khách lâu chưa đặt hàng. opts.fresh = tính lại ngay (chỉ admin). Sale chỉ nhận khách của mình. */
function trolyList(token, opts) {
  const u = requireUser_(token);
  if (!canTroly_(u)) throw new Error('Bạn không có quyền dùng Trợ lý.');
  const d = trolyGet_(!!(opts && opts.fresh) && u.role === 'admin');
  const own = scopeOf_(u) === 'own' || u.role === 'sale';
  const me = normName_(u.name);
  const list = own ? d.list.filter(x => normName_(x.sale) === me) : d.list;
  const sales = own ? [] : [...new Set(d.list.map(x => x.sale).filter(Boolean))].sort();
  return { at: d.at, groups: d.groups, list: list, sales: sales, own: own, me: u.name, admin: u.role === 'admin' };
}

/* ================== QUẢN TRỊ (chỉ admin) ================== */
function requireAdmin_(token) {
  const u = requireUser_(token);
  if (u.role !== 'admin') throw new Error('Chỉ admin mới dùng được chức năng này.');
  return u;
}
const ROLE_SHEET_VALUE = { admin: 'admin', manager: 'manager', sale: 'sale', deliveryman: 'deliveryman',
  storekeeper: 'store keeper', customerservice: 'customer service', accountant: 'accountant', tramin: 'tramin' };

function adminListUsers(token) {
  requireAdmin_(token);
  const v = getUserSheet_().getDataRange().getValues();
  const users = [], dob = dobMap_();
  for (let i = 1; i < v.length; i++) {
    const username = String(v[i][0]).trim();
    if (!username) continue;
    const role = normRole_(v[i][1]);
    users.push({ dob: dob[key_(username)] || '',
      username: username, role: role, name: String(v[i][2]).trim(), email: String(v[i][3]).trim(),
      status: isActive_(v[i][6]) ? 'Active' : 'Khóa', mustChange: !String(v[i][5]).trim(),
      features: String(v[i][8] || '').trim(), scope: String(v[i][9] || '').trim().toLowerCase(),
      lastChange: v[i][7] instanceof Date ? Utilities.formatDate(v[i][7], 'GMT+7', 'dd/MM/yyyy HH:mm') : ''
    });
  }
  return {
    users: users,
    roles: Object.keys(ROLE_LABELS).map(k => ({ key: k, label: ROLE_LABELS[k], features: ROLE_FEATURES[k] || [], scope: ROLE_SCOPE[k] || 'all' })),
    features: Object.keys(FEATURE_LABELS).map(k => ({ key: k, label: FEATURE_LABELS[k] }))
  };
}

/** Thêm mới (isNew=true, kèm password mặc định) hoặc cập nhật user */
function adminSaveUser(token, d, isNew) {
  const me = requireAdmin_(token);
  d = d || {};
  const username = String(d.username || '').trim();
  if (!/^[A-Za-z0-9._\-]{2,40}$/.test(username)) throw new Error('Tên đăng nhập chỉ gồm chữ không dấu, số, dấu . _ - (2–40 ký tự).');
  const role = normRole_(d.role);
  if (!ROLE_LABELS[role]) throw new Error('Vai trò không hợp lệ.');
  if (String(d.dob || '').trim() && !normDob_(d.dob)) throw new Error('Ngày sinh không hợp lệ – nhập dạng ngày/tháng, VD 25/12.');
  const name = String(d.name || '').trim();
  if (!name) throw new Error('Vui lòng nhập tên nhân viên.');
  const status = d.status === 'Khóa' ? 'Khóa' : 'Active';
  const scope = d.scope === 'all' || d.scope === 'own' ? d.scope : '';
  let features = '';
  if (d.features === 'none') features = 'none';
  else if (Array.isArray(d.features)) {
    const list = d.features.filter(f => FEATURE_LABELS[f]);
    features = list.length ? list.join(',') : 'none';
  }
  const isMe = username.toLowerCase() === me.username.toLowerCase();
  if (isMe && (role !== 'admin' || status !== 'Active')) throw new Error('Không thể tự hạ quyền hoặc khóa chính tài khoản admin đang đăng nhập.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = getUserSheet_();
    const rec = findUser_(username.toLowerCase());
    if (isNew) {
      if (rec) throw new Error('Tên đăng nhập "' + username + '" đã tồn tại.');
      const pw = String(d.password || '').trim();
      if (pw.length < 4) throw new Error('Mật khẩu mặc định phải có ít nhất 4 ký tự.');
      const row = sh.getLastRow() + 1;
      safe_(() => sh.getRange(row, 1, 1, 1).setNumberFormat('@'));
      safe_(() => sh.getRange(row, 5, 1, 2).setNumberFormat('@'));
      userWrite_(sh.getRange(row, 1, 1, 10), [[username, ROLE_SHEET_VALUE[role], name, String(d.email || '').trim(),
                                            pw, '', status, '', features, scope]]);
    } else {
      if (!rec) throw new Error('Không tìm thấy user ' + username);
      userWrite_(sh.getRange(rec.row, 2, 1, 3), [[ROLE_SHEET_VALUE[role], name, String(d.email || '').trim()]]);
      userWrite_(sh.getRange(rec.row, 7), [[status]]);
      userWrite_(sh.getRange(rec.row, 9, 1, 2), [[features, scope]]);
    }
    if (d.dob !== undefined) setDob_(username, d.dob);    // ngày sinh (cột "Ngày sinh" sheet User)
  } finally {
    lock.releaseLock();
  }
  return adminListUsers(token);
}

/** Đặt lại mật khẩu mặc định: user sẽ phải đổi mật khẩu khi đăng nhập lần sau */
function adminResetPassword(token, username, pw) {
  requireAdmin_(token);
  pw = String(pw || '').trim();
  if (pw.length < 4) throw new Error('Mật khẩu mặc định phải có ít nhất 4 ký tự.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const rec = findUser_(String(username || '').trim().toLowerCase());
    if (!rec) throw new Error('Không tìm thấy user.');
    const sh = getUserSheet_();
    safe_(() => sh.getRange(rec.row, 5, 1, 2).setNumberFormat('@'));
    userWrite_(sh.getRange(rec.row, 5, 1, 2), [[pw, '']]);
  } finally {
    lock.releaseLock();
  }
  return true;
}

/* ================== LỊCH GIAO HÀNG (admin sửa trên app) ================== */
const DEFAULT_SCHEDULE = {
  days: ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'],
  driverLabel: 'Giao hàng xe máy',
  drivers: ['Duy', 'Cảnh', 'Huy', 'Duy', 'Cảnh', 'Huy'],
  sessions: [
    { name: 'Sáng', cells: [
      { priority: '', route: 'Tuyến phía Bắc', stores: 'Lotte Mart\nCo.op Mart', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: '', stores: 'Mega Market', center: 'MTI/GT/HRC trung tâm' },
      { priority: 'Đảo Hòn Tre', route: 'Tuyến phía Bắc', stores: '', center: 'MTI/GT/HRC trung tâm' },
      { priority: 'Cam Ranh', route: '', stores: 'Lotte Mart\nWinmart Trần Phú', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: 'Tuyến phía Bắc', stores: 'Winmart Lê Thánh Tôn\nWinmart Thái Nguyên', center: 'MTI/GT/HRC trung tâm' },
      { priority: 'Cam Ranh, Đảo Hòn Tre', route: '', stores: 'Go Nha Trang\nLotte Gold Coast', center: 'MTI/GT/HRC trung tâm' }
    ] },
    { name: 'Chiều', cells: [
      { priority: '', route: 'Tuyến phía Nam', stores: '', center: 'MTI/GT/HRC trung tâm' },
      { priority: 'Cam Ranh, Trảng É', route: 'Tuyến phía Nam', stores: 'Lotte Gold Coast\nWinmart Trần Phú', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: 'Tuyến phía Nam', stores: 'Go Nha Trang', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: 'Tuyến phía Nam', stores: 'Lotte Gold Coast\nMega Market\nCo.op Mart', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: 'Tuyến phía Nam', stores: '', center: 'MTI/GT/HRC trung tâm' },
      { priority: '', route: 'Tuyến phía Nam', stores: '', center: 'MTI/GT/HRC trung tâm' }
    ] }
  ],
  notes: [
    { label: 'Đảo Hòn Tre / Cam Ranh', style: 'priority', text: 'Lịch giao cố định, ưu tiên' },
    { label: 'Tuyến phía Bắc', style: 'route', text: 'Giao cách ngày' },
    { label: 'MT/GT/HRC trung tâm:', style: 'center', text: 'Giao hàng ngày, lưu ý tần suất giao hàng mỗi khách, không giao 2 ngày liên tiếp.' }
  ],
  updatedAt: '', updatedBy: ''
};

function scheduleRaw_() {
  const raw = PropertiesService.getScriptProperties().getProperty('SCHEDULE_JSON');
  if (raw) { try { return JSON.parse(raw); } catch (e) {} }
  return JSON.parse(JSON.stringify(DEFAULT_SCHEDULE));
}
/** Lịch giao + danh sách nhân viên giao hàng (sheet User, vai trò deliveryman) để app nhận ra "tên cuối" trong lịch là ai */
function getSchedule(token) {
  requireUser_(token);
  const s = scheduleRaw_();
  s.men = deliverymen_();
  return s;
}
/** Tách ô "Cố định / ưu tiên" thành từng tuyến: "Cam Ranh, Đảo Hòn Tre" → ['Cam Ranh', 'Đảo Hòn Tre'] */
const prioRoutes_ = t => String(t || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
/** Admin gán người phụ trách 1 tuyến ưu tiên (nhãn nhỏ trên tuyến) */
function adminSetPrioBy(token, day, ses, route, name) {
  const u = requireAdmin_(token);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const s = scheduleRaw_();
    const cell = s.sessions[ses] && s.sessions[ses].cells[day];
    if (!cell) throw new Error('Không tìm thấy ô lịch.');
    if (prioRoutes_(cell.priority).indexOf(String(route)) === -1) throw new Error('Tuyến "' + route + '" không có trong ô này.');
    cell.prioBy = cell.prioBy || {};
    if (String(name || '').trim()) cell.prioBy[route] = String(name).trim().slice(0, 60); else delete cell.prioBy[route];
    s.updatedAt = Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm dd/MM/yyyy'); s.updatedBy = u.name;
    delete s.men;
    PropertiesService.getScriptProperties().setProperty('SCHEDULE_JSON', JSON.stringify(s));
    s.men = deliverymen_();
    return s;
  } finally { lock.releaseLock(); }
}

function adminSaveSchedule(token, sch) {
  const u = requireAdmin_(token);
  const s = v => String(v == null ? '' : v).trim().slice(0, 300);
  if (!sch || !Array.isArray(sch.days) || !sch.days.length || !Array.isArray(sch.sessions)) throw new Error('Dữ liệu lịch không hợp lệ.');
  const n = Math.min(sch.days.length, 7);
  const clean = {
    days: sch.days.slice(0, n).map(s),
    driverLabel: s(sch.driverLabel) || 'Giao hàng xe máy',
    drivers: Array.from({ length: n }, (_, i) => s((sch.drivers || [])[i])),
    sessions: sch.sessions.slice(0, 4).map(se => ({
      name: s(se.name),
      cells: Array.from({ length: n }, (_, i) => {
        const c = (se.cells || [])[i] || {};
        const pr = s(c.priority), by = {};
        prioRoutes_(pr).forEach(r => { const v = c.prioBy && c.prioBy[r]; if (String(v || '').trim()) by[r] = s(v).slice(0, 60); });
        return { priority: pr, prioBy: by, route: s(c.route), stores: s(c.stores), center: s(c.center) };
      })
    })),
    notes: (sch.notes || []).slice(0, 10).map(x => ({ label: s(x.label), style: ['priority', 'route', 'center'].indexOf(x.style) !== -1 ? x.style : 'center', text: s(x.text) }))
                                           .filter(x => x.label || x.text),
    updatedAt: Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm dd/MM/yyyy'),
    updatedBy: u.name
  };
  PropertiesService.getScriptProperties().setProperty('SCHEDULE_JSON', JSON.stringify(clean));
  clean.men = deliverymen_();
  return clean;
}

/* ================== QUÉT MÃ QR ================== */
const LOG_SHEET = 'Log Detail';      // A thời gian | B user | C mã | D ghi chú | E trạng thái | F người thực hiện
const SCAN_STATUS = { XUAT: SCAN_MODES.XUAT.status, GIAO: SCAN_MODES.GIAO.status };
const SCAN_ALLOW_DUPLICATE = false;  // false = chặn mã đã có cùng trạng thái trong Log Detail
const SCAN_MAX_BATCH = 50;
const LOG_TAIL_ROWS = 6000;          // số dòng cuối Log Detail được đọc cho màn hình giao hàng (giữ app nhanh)

function logSheet_() {
  const sh = SpreadsheetApp.openById(DATA_SS_ID).getSheetByName(LOG_SHEET);
  if (!sh) throw new Error('Không tìm thấy sheet ' + LOG_SHEET);
  return sh;
}

// Dòng cuối có dữ liệu ở cột A
function lastRowInColA_(sh) {
  const maxRow = sh.getMaxRows();
  const bottom = sh.getRange(maxRow, 1);
  if (bottom.getValue() !== '') return maxRow;
  return bottom.getNextDataCell(SpreadsheetApp.Direction.UP).getRow();
}

// Chuyển giá trị thời gian trong Log Detail (Date hoặc chuỗi "dd/MM/yyyy, HH:mm:ss") về Date
function logDate_(v) {
  if (v instanceof Date) return v;
  const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\D*(\d{1,2})?:?(\d{2})?:?(\d{2})?/);
  if (!m) return null;
  return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}

function scanTime_(ts) {
  const n = Number(ts);
  if (n && Math.abs(Date.now() - n) < 2 * 24 * 3600 * 1000) return new Date(n);
  return new Date();
}

const HCT_SHEET = 'Hoan chung tu';

// Dòng cuối có dữ liệu ở 1 cột bất kỳ
function lastRowInCol_(sh, col) {
  const maxRow = sh.getMaxRows();
  const bottom = sh.getRange(maxRow, col);
  if (bottom.getValue() !== '') return maxRow;
  return bottom.getNextDataCell(SpreadsheetApp.Direction.UP).getRow();
}

function fmtDup_(status, time, by) {
  const d = logDate_(time);
  return 'Đã "' + status + '" lúc ' + (d ? Utilities.formatDate(d, 'GMT+7', 'HH:mm dd/MM') : String(time || '')) + (by ? ' bởi ' + by : '');
}

/**
 * Nhận 1 lô mã từ điện thoại (gửi nền, không chặn việc quét).
 * Mỗi mã trả về Success / Duplicate / Error để hiện trong lịch sử quét.
 */
function scanBatch(token, items) {
  const u = requireUser_(token);
  items = Array.isArray(items) ? items.slice(0, SCAN_MAX_BATCH) : [];
  if (!items.length) return [];
  const allowed = scanModesOf_(u);
  if (!allowed.length) throw new Error('Tài khoản của bạn chưa được mở chức năng quét mã.');

  const results = {}, groups = { log: [], hct: [], ho: [] };
  items.forEach(it => {
    const m = allowed.indexOf(it.mode) !== -1 ? SCAN_MODES[it.mode] : null;
    const code = String(it.code || '').trim();
    if (!m) results[it.id] = { id: it.id, result: 'Error', message: 'Bạn không được dùng chức năng này' };
    else if (!code) results[it.id] = { id: it.id, result: 'Error', message: 'Mã rỗng' };
    else groups[m.target].push({ id: it.id, code: code, status: m.status, note: String(it.note || '').trim(), ts: it.ts,
                                 from: String(it.from || '').trim(), to: String(it.to || '').trim(), ret: !!it.ret });
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (groups.log.length) writeLogScans_(u, groups.log, results);
    if (groups.hct.length) writeHctScans_(u, groups.hct, results);
    if (groups.ho.length) writeHandOver_(u, groups.ho, results);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return items.map(it => results[it.id] || { id: it.id, result: 'Error', message: 'Không xử lý được' });
}

function writeLogScans_(u, list, results) {
  const sh = logSheet_();
  const lastRow = lastRowInColA_(sh);
  const existing = {};
  if (!SCAN_ALLOW_DUPLICATE && lastRow >= 2) {
    const v = sh.getRange(2, 3, lastRow - 1, 3).getValues();      // chỉ đọc C:E (mã, ghi chú, trạng thái) cho nhanh
    for (let i = v.length - 1; i >= 0; i--) {
      const k = String(v[i][0]).trim() + '|' + String(v[i][2]).trim();
      if (!(k in existing)) existing[k] = i + 2;
    }
  }
  const rows = [], seen = {};
  list.forEach(it => {
    const k = it.code + '|' + it.status;
    if (!SCAN_ALLOW_DUPLICATE) {
      if (seen[k]) return results[it.id] = { id: it.id, result: 'Duplicate', message: 'Trùng trong lượt gửi' };
      if (existing[k]) {
        const r = sh.getRange(existing[k], 1, 1, 2).getValues()[0];
        return results[it.id] = { id: it.id, result: 'Duplicate', message: fmtDup_(it.status, r[0], r[1]) };
      }
    }
    seen[k] = true;
    rows.push([scanTime_(it.ts), u.username, it.code, it.note, it.status, u.name]);
    results[it.id] = { id: it.id, result: 'Success' };
  });
  if (!rows.length) return;
  const start = lastRow + 1, need = start + rows.length - 1;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows() + 100);
  safe_(() => { sh.getRange(start, 3, rows.length, 1).setNumberFormat('@'); });
  safe_(() => { if (lastRow >= 2) sh.getRange(start, 1, rows.length, 1).setNumberFormat(sh.getRange(lastRow, 1).getNumberFormat()); });
  sh.getRange(start, 1, rows.length, 6).setValues(rows);
}

function writeHctScans_(u, list, results) {
  // Hoàn chứng từ: KHÔNG kiểm tra trùng – mã đã có trong cột B vẫn ghi thêm dòng mới
  const sh = SpreadsheetApp.openById(DATA_SS_ID).getSheetByName(HCT_SHEET);
  if (!sh) { list.forEach(it => results[it.id] = { id: it.id, result: 'Error', message: 'Không tìm thấy sheet ' + HCT_SHEET }); return; }
  const lastRow = lastRowInCol_(sh, 2);
  const rows = list.map(it => {
    results[it.id] = { id: it.id, result: 'Success' };
    return [scanTime_(it.ts), it.code, it.note];
  });
  const start = lastRow + 1, need = start + rows.length - 1;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows() + 100);
  safe_(() => { sh.getRange(start, 2, rows.length, 1).setNumberFormat('@'); });
  safe_(() => { sh.getRange(start, 1, rows.length, 1).setNumberFormat(lastRow >= 2 ? sh.getRange(lastRow, 1).getNumberFormat() : 'dd/MM/yyyy'); });
  sh.getRange(start, 1, rows.length, 3).setValues(rows);
}

/** Tra cứu nhanh danh sách mã (dùng cho user quét để xem thông tin) */
function lookupCodes(token, codes) {
  requireUser_(token);
  const want = {};
  (codes || []).slice(0, 50).forEach(c => { c = String(c || '').trim().toUpperCase(); if (c) want[c] = true; });
  const out = {};
  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  ['BC Giao hang', 'BCGH Data'].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    const v = sh.getDataRange().getValues();
    const col = {};
    v[0].forEach((h, i) => col[String(h).trim()] = i);
    for (let i = 1; i < v.length; i++) {
      const so = String(v[i][col['Sales order']] || '').trim().toUpperCase();
      const po = String(v[i][col['Customer requisition']] || '').trim().toUpperCase();
      const key = want[so] ? so : (want[po] ? po : '');
      if (key && !out[key]) out[key] = mapOrderRow_(v[i], col);
    }
  });
  return out;
}

/* ================== GIAO HÀNG (dành cho Deliveryman) ================== */
function normName_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}
// "Nguyễn Văn Duy" khớp với "Duy" (tên gọi trong cột Delivery man)
function sameMan_(fullName, short) {
  const a = normName_(fullName), b = normName_(short);
  if (!a || !b) return false;
  return a === b || a.split(' ').pop() === b || b.split(' ').pop() === a;
}

function readLogTail_() {
  const sh = logSheet_();
  const last = lastRowInColA_(sh);
  if (last < 2) return [];
  const start = Math.max(2, last - LOG_TAIL_ROWS + 1);
  return sh.getRange(start, 1, last - start + 1, 6).getValues();
}

function reportIndex_() {
  const v = SpreadsheetApp.openById(DATA_SS_ID).getSheetByName('BC Giao hang').getDataRange().getValues();
  const col = {};
  v[0].forEach((h, i) => col[String(h).trim()] = i);
  const map = {};
  for (let i = 1; i < v.length; i++) {
    const so = String(v[i][col['Sales order']] || '').trim();
    if (so) map[so] = v[i];
  }
  return { rows: v, col: col, map: map };
}

function orderInfo_(rep, code, time) {
  const r = rep.map[code], c = rep.col;
  return {
    time: time, so: code,
    req: r ? String(r[c['Customer requisition']] || '') : '',
    customer: r ? String(r[c['Customer name']] || '') : '(chưa có trong BC Giao hàng)',
    sales: r ? String(r[c['Sales responsible']] || '') : '',
    dept: r ? String(r[c['Dept']] || '') : '',
    doc: r && c['Document'] !== undefined ? docDate_(r[c['Document']]) : ''
  };
}

/** Đơn đã quét XUẤT HÀNG hôm nay nhưng chưa quét GIAO HÀNG */
function getWaitingOrders(token) {
  const u = requireUser_(token);
  if (!can_(u, 'waiting')) throw new Error('Bạn không có quyền xem mục này.');
  const today = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd');
  const log = readLogTail_();
  const delivered = {};
  log.forEach(r => { if (String(r[4]).trim() === SCAN_STATUS.GIAO) delivered[String(r[2]).trim()] = true; });

  const rep = reportIndex_(), seen = {}, out = [];
  log.forEach(r => {
    const code = String(r[2]).trim(), d = logDate_(r[0]);
    if (!code || seen[code] || delivered[code] || String(r[4]).trim() !== SCAN_STATUS.XUAT) return;
    if (!d || Utilities.formatDate(d, 'GMT+7', 'yyyyMMdd') !== today) return;
    seen[code] = true;
    const o = orderInfo_(rep, code, Utilities.formatDate(d, 'GMT+7', 'HH:mm'));
    o.by = String(r[5] || r[1] || '');
    out.push(o);
  });
  return out.reverse();
}

/** Đơn của tôi: đã giao hôm nay + KPI giao hàng trong tháng */
/* ================== DASHBOARD NHÂN VIÊN GIAO HÀNG ==================
 * Nguồn: Log Detail – mỗi mã quét "Đã giao" = 1 đơn giao thành công.
 * Ghi chú có chữ "Xe máy" (nút Giao hàng xe máy) → đơn xe máy, còn lại → xe tải.
 * Danh sách nhân viên: sheet User, vai trò deliveryman. */
const DELI_RATE = { truck: 4000, bike: 6000 };      // đơn giá / đơn giao thành công
function deliverymen_() {
  const v = getUserSheet_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const un = String(v[i][0]).trim();
    if (un && normRole_(v[i][1]) === 'deliveryman' && isActive_(v[i][6])) out.push({ u: un, name: String(v[i][2]).trim() || un });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}
/** Đọc Log Detail từ dưới lên theo từng khối cho tới khi gặp dòng trước thời điểm `since` */
function readLogSince_(since) {
  const sh = logSheet_(), last = lastRowInColA_(sh), out = [];
  const CH = 4000;
  for (let end = last; end >= 2; end -= CH) {
    const start = Math.max(2, end - CH + 1);
    const v = sh.getRange(start, 1, end - start + 1, 6).getValues();
    let older = 0;
    for (let i = v.length - 1; i >= 0; i--) {
      const d = logDate_(v[i][0]);
      if (!d) continue;
      if (d.getTime() < since.getTime()) { older++; continue; }
      v[i][0] = d; out.push(v[i]);
    }
    if (older > v.length * 0.9) break;     // khối này gần như toàn dòng cũ → dừng
  }
  return out;
}
const isBike_ = note => normName_(note).indexOf('xe may') !== -1;

function getMyDelivery(token, who, month) {
  const u = requireUser_(token);
  if (!can_(u, 'mine')) throw new Error('Bạn không có quyền xem mục này.');
  const men = deliverymen_();
  let man = men.find(m => key_(m.u) === key_(u.username)) || { u: u.username, name: u.name };
  if (can_(u, 'deliveryAll') && who) man = men.find(m => key_(m.u) === key_(who)) || man;
  else if (can_(u, 'deliveryAll') && !men.some(m => key_(m.u) === key_(u.username)) && men.length) man = men[0];

  const now = new Date();
  const curM = Utilities.formatDate(now, 'GMT+7', 'yyyy-MM');
  month = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : curM;
  const [y, mo] = month.split('-').map(Number);
  const since = new Date(Date.UTC(y, mo - 1, 1, -7));                        // 00:00 ngày 1 giờ VN
  const until = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1, -7));
  const todayK = Utilities.formatDate(now, 'GMT+7', 'yyyyMMdd');
  const rep = reportIndex_();

  const seen = {}, days = {}, list = [];
  readLogSince_(since).forEach(r => {
    const d = r[0];
    if (d.getTime() >= until.getTime()) return;
    if (String(r[4]).trim() !== SCAN_STATUS.GIAO) return;
    if (key_(r[1]) !== key_(man.u) && !sameMan_(man.name, r[5])) return;
    const code = String(r[2]).trim(); if (!code || seen[key_(code)]) return;
    seen[key_(code)] = 1;
    const bike = isBike_(r[3]);
    const dk = Utilities.formatDate(d, 'GMT+7', 'yyyyMMdd');
    const o = days[dk] || (days[dk] = { day: Utilities.formatDate(d, 'GMT+7', 'dd/MM'), truck: 0, bike: 0 });
    bike ? o.bike++ : o.truck++;
    const info = orderInfo_(rep, code, Utilities.formatDate(d, 'GMT+7', 'dd/MM HH:mm'));
    list.push({ t: d.getTime(), today: dk === todayK, time: info.time, so: code, customer: info.customer, doc: info.doc, vehicle: bike ? 'Xe máy' : 'Xe tải',
                note: String(r[3] || '') });
  });
  const money = o => o.truck * DELI_RATE.truck + o.bike * DELI_RATE.bike;
  const dayArr = Object.keys(days).sort().map(k => Object.assign(days[k], { money: money(days[k]), total: days[k].truck + days[k].bike }));
  const tot = dayArr.reduce((s, x) => ({ truck: s.truck + x.truck, bike: s.bike + x.bike }), { truck: 0, bike: 0 });
  const td = days[todayK] || { truck: 0, bike: 0 };
  const months = [];
  for (let i = 0; i < 6; i++) { const d = new Date(Date.UTC(Number(curM.slice(0, 4)), Number(curM.slice(5)) - 1 - i, 15)); months.push(Utilities.formatDate(d, 'GMT+7', 'yyyy-MM')); }
  list.sort((a, b) => b.t - a.t);
  return {
    man: man, men: can_(u, 'deliveryAll') ? men : [], month: month, months: months, isCurrent: month === curM, rates: DELI_RATE,
    today: { truck: td.truck, bike: td.bike, total: td.truck + td.bike, money: money(td) },
    total: { truck: tot.truck, bike: tot.bike, total: tot.truck + tot.bike, money: money(tot), days: dayArr.length },
    days: dayArr, orders: list.slice(0, 600)
  };
}

/* ================== CCTV (admin khai báo, dùng cho BC Soạn hàng) ================== */
const SH_CCTV = 'CCTV';
const CCTV_HEADERS = ['Mã CCTV', 'Vị trí', 'Ghi chú'];
function cctvRead_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_CCTV);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(r => String(r[0]).trim())
           .map(r => ({ code: String(r[0]).trim(), name: String(r[1]).trim(), note: String(r[2] || '').trim() }));
}
function cctvList(token) {
  const u = requireUser_(token);
  if (!hasFeature_(u, 'bcsoan') && u.role !== 'admin') throw new Error('Bạn không có quyền.');
  return { list: cctvRead_(), at: nowStr_() };
}
function adminSaveCctv(token, rows) {
  requireAdmin_(token);
  const out = [], seen = {}, errors = [];
  (rows || []).forEach((r, i) => {
    const code = String(r.code || '').trim(), name = String(r.name || '').trim();
    if (!code && !name) return;
    if (!code) errors.push('Dòng ' + (i + 1) + ': thiếu Mã CCTV');
    else if (seen[key_(code)]) errors.push('Dòng ' + (i + 1) + ': trùng mã ' + code);
    if (!name) errors.push('Dòng ' + (i + 1) + ': thiếu Vị trí');
    seen[key_(code)] = 1;
    out.push([code, name, String(r.note || '').trim()]);
  });
  if (errors.length) throw new Error(errors.slice(0, 8).join('\n'));
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = appSheet_(SH_CCTV, CCTV_HEADERS);
    if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
    if (out.length) { safe_(() => sh.getRange(2, 1, out.length, 1).setNumberFormat('@')); sh.getRange(2, 1, out.length, 3).setValues(out); }
  } finally { lock.releaseLock(); }
  return { list: cctvRead_() };
}

/* ================== YÊU CẦU KIỂM TRA (logic DashboardCheck) ================== */
function getUpdateRequests(token, dept, sales) {
  const u = requireUser_(token);
  if (scopeOf_(u) === 'own') sales = u.name;

  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  const data1 = ss.getSheetByName('BC Giao hang').getDataRange().getValues();
  const headers = data1[0].map(h => String(h).trim());
  const col = {};
  headers.forEach((h, i) => col[h] = i);

  // Gộp BCGH Data theo đúng thứ tự cột của BC Giao hang
  let rows = data1.slice(1);
  const sh2 = ss.getSheetByName('BCGH Data');
  if (sh2) {
    const data2 = sh2.getDataRange().getValues();
    const col2 = {};
    data2.shift().forEach((h, i) => col2[String(h).trim()] = i);
    rows = rows.concat(data2.map(r2 => headers.map(h => col2[h] === undefined ? '' : r2[col2[h]])));
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(23, 59, 59, 999);

  const defs = [
    { title: 'Đơn hàng ĐÃ POST - Chưa có thông tin giao hàng', rows: [] },
    { title: 'Đơn hàng ĐÃ XUẤT HÀNG - Chưa có báo cáo giao hàng', rows: [] },
    { title: 'Đơn hàng ĐÃ GIAO HÀNG - Chưa cập nhật báo cáo giao hàng', rows: [] },
    { title: 'Đơn hàng CHƯA HOÀN CHỨNG TỪ', rows: [] }
  ];
  const seen = [{}, {}, {}, {}];
  const add = (g, r) => {
    const so = String(r[col['Sales order']] || '').trim();
    if (so && seen[g][so]) return;      // bỏ trùng đơn xuất hiện ở cả 2 sheet
    if (so) seen[g][so] = true;
    defs[g].rows.push(r);
  };

  rows.forEach(r => {
    const status = String(r[col['Status']] || '').trim();
    if (!status || status === 'Đã hủy' || status === 'RETURN') return;
    if (sales && String(r[col['Sales responsible']] || '').trim() !== sales) return;
    if (dept && String(r[col['Dept']] || '').trim() !== dept) return;

    const dStatus = String(r[col['Delivery Status']] || '').trim();
    const dDate = r[col['Delivery date']];
    const doc = col['Document'] === undefined ? '' : r[col['Document']];

    if (status === 'Đã soạn hàng') add(0, r);
    if (dStatus === 'Đã xuất hàng' && dDate instanceof Date && dDate <= yesterday && !doc) add(1, r);
    if ((status === 'Đang giao' || status === 'Đã soạn hàng') && doc) add(2, r);
    if (status === 'Đã giao' && !doc) add(3, r);
  });

  defs[3].rows.sort((a, b) => toTime_(b[col['Delivery date']]) - toTime_(a[col['Delivery date']]));

  return {
    time: Utilities.formatDate(new Date(), 'GMT+7', 'HH:mm dd/MM/yyyy'),
    groups: defs.map(d => ({ title: d.title, rows: d.rows.map(r => mapOrderRow_(r, col)) }))
  };
}

function mapOrderRow_(r, col) {
  const g = k => (col[k] === undefined ? '' : r[col[k]]);
  return {
    created: fmtDateTime_(g('Created date and time'), 'dd/MM/yy - HH:mm'),
    so: String(g('Sales order') || ''),
    req: String(g('Customer requisition') || ''),
    customer: String(g('Customer name') || ''),
    sales: String(g('Sales responsible') || ''),
    status: String(g('Status') || ''),
    deliveryStatus: String(g('Delivery Status') || ''),
    deliveryDate: fmtDateTime_(g('Delivery date'), 'dd/MM/yy - HH:mm'),
    deliveryMan: String(g('Delivery man') || ''),
    doc: docDate_(g('Document'))            // ngày hoàn chứng từ
  };
}

/** Ngày hoàn chứng từ: ô ngày → dd/MM/yyyy; chữ thì giữ nguyên (không tự đoán kiểu ngày để tránh đảo ngày/tháng) */
function docDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+7', 'dd/MM/yyyy');
  return String(v == null ? '' : v).trim();
}
function fmtDateTime_(v, pattern) {
  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+7', pattern);
  if (!v) return '';
  const p = Date.parse(v);
  return isNaN(p) ? String(v) : Utilities.formatDate(new Date(p), 'GMT+7', pattern);
}
function toTime_(v) {
  if (v instanceof Date) return v.getTime();
  const p = v ? Date.parse(v) : NaN;
  return isNaN(p) ? 0 : p;
}

/* ================== ĐƠN HÀNG TẾT ================== */
function getTetInit(token) {
  const u = requireUser_(token);
  if (!can_(u, 'tetCreate')) throw new Error('Bạn không có quyền lên đơn Tết.');
  return { catalog: loadCatalog_(), customers: loadCustomers_(), vatRate: VAT_RATE,
           promoSource: computePromotion_.toString() };
}

function loadCatalog_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SHEET_SCHEME);
  if (!sh) throw new Error('Không tìm thấy sheet Scheme.');
  const last = sh.getLastRow();
  if (last < 3) return { GT: {}, MTI: {} };
  return parseSchemeRows_(sh.getRange(3, 1, last - 2, 11).getDisplayValues());
}

/**
 * Đọc sheet Scheme (từ dòng 3, cột A:K).
 * Dòng "MOQ" (cột C) hoặc dòng tiêu đề (cột D có tên, B/C trống) + có số ở G:K => bắt đầu 1 khối mới.
 * Dòng hàng có chữ "Buy x get y" ở H:K => cập nhật bộ scheme cho các mã phía dưới trong khối.
 */
function parseSchemeRows_(rows) {
  const clean = s => String(s == null ? '' : s).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  const num = s => { s = clean(s).replace(/[^\d.]/g, ''); return s === '' ? null : Number(s); };
  const out = { GT: {}, MTI: {} };
  let block = null, schemes = [], seq = 0;

  rows.forEach(r => {
    const grp = clean(r[0]).toUpperCase();
    if (!out[grp]) return;
    const b = clean(r[1]), c = clean(r[2]), d = clean(r[3]);
    const isHeader = c.toUpperCase() === 'MOQ' || (!b && !c && d);
    if (isHeader) {
      const moq = [6, 7, 8, 9, 10].map(i => num(r[i]));
      if (moq.some(x => x !== null)) {
        block = { id: grp + '-B' + (++seq), name: c.toUpperCase() === 'MOQ' ? '' : d, moq: moq };
        schemes = [];
      }
      return;
    }
    if (!c || !block) return;

    const texts = [7, 8, 9, 10].map(i => clean(r[i]).replace(/"/g, '').replace(/\s+/g, ' '));
    if (texts.some(t => t)) {
      schemes = [];
      texts.forEach((t, k) => {
        const m = t.match(/buy\s*(\d+)\s*get\s*(\d+)/i);
        const moq = block.moq[k + 1];
        if (m && moq !== null) {
          schemes.push({ idx: k + 1, buy: Number(m[1]), get: Number(m[2]),
                         mix: /mix\s*flavou?r/i.test(t), moq: moq, text: t });
        }
      });
    }
    if (!block.name) block.name = d.split(/\s+/).slice(0, 2).join(' ');
    out[grp][c] = {
      code: c, desc: d, type: clean(r[4]), price: num(r[5]) || 0, pmf: clean(r[6]),
      itemGroup: b || c, blockId: block.id, blockName: block.name, schemes: schemes
    };
  });
  return out;
}

function loadCustomers_() {
  const sh = SpreadsheetApp.openById(DATA_SS_ID).getSheetByName('BCGH Data');
  if (!sh) return [];
  const v = sh.getDataRange().getValues();
  const head = v[0].map(h => String(h).trim());
  let ci = head.indexOf('Customer account'), ni = head.indexOf('Customer name');
  if (ci === -1) ci = 3;
  if (ni === -1) ni = 4;
  const seen = {}, out = [];
  for (let i = 1; i < v.length; i++) {
    const code = String(v[i][ci] || '').trim(), name = String(v[i][ni] || '').trim();
    if (!code || code === 'Mã Khách hàng' || seen[code]) continue;
    seen[code] = true;
    out.push([code, name]);
  }
  return out;
}

/**
 * LOGIC KHUYẾN MÃI – dùng chung cho trình duyệt và server (được nhúng vào index.html).
 * lines: [{code, qty}] theo thứ tự sale nhập; catalog: {code: item}; splits: {poolKey: {code: qty}}
 * - Gom số lượng theo nhóm cột B để chọn Scheme cao nhất đạt MOQ.
 * - Scheme có chữ "mix flavour": xét MOQ & tính hàng tặng trên tổng cả khối (FOX, DEKA).
 * - Hàng tặng = floor(SL / buy) * get; giao cho mã mua nhiều nhất; >= 4 hộp và nhóm có >= 2 mã => 2 dòng để sale chia.
 * - Scheme 0: mỗi hộp mua có mã PMF => tặng 1 PMF, cộng dồn cuối đơn.
 */
function computePromotion_(lines, catalog, splits) {
  splits = splits || {};
  function best(schemes, qty, mix) {
    var b = null;
    schemes.forEach(function (s) {
      if (!!s.mix === mix && qty >= s.moq && (!b || s.idx > b.idx)) b = s;
    });
    return b;
  }
  function next(schemes, qty, mix) {
    var n = null;
    schemes.forEach(function (s) {
      if (!!s.mix === mix && s.moq > qty && (!n || s.moq < n.moq)) n = s;
    });
    return n;
  }

  var clean = [], blockQty = {};
  (lines || []).forEach(function (l, i) {
    var it = catalog[l.code];
    if (!it) return;
    var q = Math.floor(Number(l.qty));
    if (!(q > 0)) q = 0;
    clean.push({ index: i, code: l.code, qty: q, item: it });
    blockQty[it.blockId] = (blockQty[it.blockId] || 0) + q;
  });

  var pools = {}, poolOrder = [], pmf = {}, pmfOrder = [], amount = 0, soldQty = 0;
  clean.forEach(function (l, k) {
    var it = l.item;
    var mixBest = best(it.schemes, blockQty[it.blockId], true);
    var key = mixBest ? it.blockId + '|*MIX*' : it.blockId + '|' + it.itemGroup;
    var p = pools[key];
    if (!p) {
      p = pools[key] = { key: key, blockId: it.blockId, blockName: it.blockName, itemGroup: it.itemGroup,
                         mix: !!mixBest, schemes: it.schemes, qty: 0, blockQty: blockQty[it.blockId], items: [] };
      poolOrder.push(key);
    }
    p.qty += l.qty;
    var found = null;
    p.items.forEach(function (x) { if (x.code === l.code) found = x; });
    if (found) found.qty += l.qty; else p.items.push({ code: l.code, qty: l.qty, desc: it.desc });
    p.last = k;
    l.poolKey = key;
    amount += l.qty * (it.price || 0);
    soldQty += l.qty;
    if (it.pmf && l.qty > 0) {
      if (!(it.pmf in pmf)) { pmf[it.pmf] = 0; pmfOrder.push(it.pmf); }
      pmf[it.pmf] += l.qty;
    }
  });

  var giftQty = 0;
  poolOrder.forEach(function (key) {
    var p = pools[key];
    p.scheme = best(p.schemes, p.qty, p.mix);
    p.free = p.scheme ? Math.floor(p.qty / p.scheme.buy) * p.scheme.get : 0;
    var sorted = p.items.filter(function (x) { return x.qty > 0; })
                        .sort(function (a, b) { return b.qty - a.qty; });
    p.giftCodes = !sorted.length ? [] :
      (p.free >= 4 && sorted.length >= 2 ? [sorted[0].code, sorted[1].code] : [sorted[0].code]);

    p.gifts = [];
    if (p.free > 0 && p.giftCodes.length === 1) {
      p.gifts = [{ code: p.giftCodes[0], qty: p.free }];
    } else if (p.free > 0) {
      var s = splits[key] || {}, a = Math.floor(Number(s[p.giftCodes[0]])), b = Math.floor(Number(s[p.giftCodes[1]]));
      if (!(a >= 0 && b >= 0 && a + b === p.free)) { a = p.free; b = 0; }
      p.gifts = [{ code: p.giftCodes[0], qty: a }, { code: p.giftCodes[1], qty: b }];
    }
    giftQty += p.free;

    var multi = p.items.length > 1 || p.itemGroup !== p.items[0].code;
    p.label = p.mix ? p.blockName + ' – mix flavour (cả khối)' : (multi ? 'Nhóm ' + p.itemGroup : p.items[0].desc);

    p.hints = [];
    if (p.mix) {
      var nm = next(p.schemes, p.qty, true);
      if (nm) p.hints.push({ need: nm.moq - p.qty, scheme: nm, scope: 'block' });
    } else {
      var ng = next(p.schemes, p.qty, false);
      if (ng) p.hints.push({ need: ng.moq - p.qty, scheme: ng, scope: 'group' });
      var nb = next(p.schemes, p.blockQty, true);
      if (nb) p.hints.push({ need: nb.moq - p.blockQty, scheme: nb, scope: 'block' });
    }
  });

  var rows = [];
  clean.forEach(function (l, k) {
    rows.push({ type: 'sale', index: l.index, code: l.code, qty: l.qty, poolKey: l.poolKey });
    if (pools[l.poolKey].last === k) rows.push({ type: 'pool', poolKey: l.poolKey });
  });

  return {
    rows: rows, pools: pools, poolOrder: poolOrder,
    pmf: pmfOrder.map(function (c) { return { code: c, qty: pmf[c] }; }),
    soldQty: soldQty, giftQty: giftQty,
    pmfQty: pmfOrder.reduce(function (s, c) { return s + pmf[c]; }, 0),
    amount: amount
  };
}

function submitTetOrder(token, p) {
  const u = requireUser_(token);
  if (!can_(u, 'tetCreate')) throw new Error('Bạn không có quyền lên đơn Tết.');
  p = p || {};
  const group = p.group === 'MTI' ? 'MTI' : (p.group === 'GT' ? 'GT' : null);
  if (!group) throw new Error('Chưa chọn nhóm khách hàng GT / MTI.');
  const custCode = String(p.customerCode || '').trim(), custName = String(p.customerName || '').trim();
  if (!custCode) throw new Error('Chưa chọn khách hàng.');
  if (!p.deliveryDate) throw new Error('Chưa nhập ngày giao.');

  const catalog = loadCatalog_()[group];
  const lines = (p.lines || []).map(l => ({ code: String(l.code), qty: Math.floor(Number(l.qty)) }))
                               .filter(l => catalog[l.code] && l.qty > 0);
  if (!lines.length) throw new Error('Đơn hàng chưa có sản phẩm.');

  const r = computePromotion_(lines, catalog, p.splits || {});
  const vat = Math.round(r.amount * VAT_RATE);
  const total = r.amount + vat;

  const now = new Date();
  const orderId = 'TET-' + Utilities.formatDate(now, 'GMT+7', 'yyMMdd-HHmmss') + '-' +
                  Math.floor(Math.random() * 90 + 10);
  let deliveryStr = String(p.deliveryDate).trim();
  const iso = deliveryStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) deliveryStr = iso[3] + '/' + iso[2] + '/' + iso[1];
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(deliveryStr)) throw new Error('Ngày giao phải theo định dạng dd/mm/yyyy.');
  const note = String(p.note || '').trim();

  // Dòng chi tiết theo đúng thứ tự hiển thị
  const detail = [];
  r.rows.forEach(row => {
    if (row.type === 'sale') {
      const it = catalog[row.code];
      if (row.qty > 0) detail.push({ type: 'Hàng bán', code: it.code, desc: it.desc, scheme: '', qty: row.qty, price: it.price });
    } else {
      const pool = r.pools[row.poolKey];
      pool.gifts.forEach(g => {
        if (g.qty > 0) {
          detail.push({ type: 'Hàng tặng', code: g.code, desc: catalog[g.code].desc,
                        scheme: 'Scheme ' + pool.scheme.idx + ': ' + pool.scheme.text, qty: g.qty, price: 0 });
        }
      });
    }
  });
  r.pmf.forEach(x => detail.push({ type: 'Quà PMF', code: x.code, desc: 'Quà tặng kèm (Scheme 0)', scheme: 'Scheme 0', qty: x.qty, price: 0 }));

  const values = detail.map((d, i) => [
    orderId, now, u.username, u.name, group, custCode, custName, deliveryStr, note,
    i + 1, d.type, d.code, d.desc, d.scheme, d.qty, d.price, d.qty * d.price,
    i === 0 ? r.amount : '', i === 0 ? vat : '', i === 0 ? total : ''
  ]);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SHEET_TET);
    if (!sh) { setup(); sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SHEET_TET); }
    sh.getRange(sh.getLastRow() + 1, 1, values.length, TET_HEADERS.length).setValues(values);
  } finally {
    lock.releaseLock();
  }

  let emailOk = true, emailErr = '';
  try {
    sendTetEmail_(u, { orderId, group, custCode, custName, deliveryStr, note, detail, r, vat, total, now });
  } catch (e) {
    emailOk = false; emailErr = String(e.message || e);
  }
  return { orderId: orderId, total: total, emailOk: emailOk, emailErr: emailErr };
}

function sendTetEmail_(u, o) {
  const f = n => Number(n || 0).toLocaleString('vi-VN');
  const e = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const td = 'padding:6px 8px;border:1px solid #d6dbe4;font-size:13px;';
  let rows = '';
  o.detail.forEach((d, i) => {
    const bg = d.type === 'Hàng bán' ? '#ffffff' : (d.type === 'Hàng tặng' ? '#e8f5e9' : '#fff8e1');
    rows += `<tr style="background:${bg}">
      <td style="${td}text-align:center">${i + 1}</td>
      <td style="${td}font-weight:bold">${e(d.code)}</td><td style="${td}">${e(d.desc)}</td>
      <td style="${td}text-align:right">${f(d.qty)}</td>
      <td style="${td}text-align:right">${f(d.price)}</td><td style="${td}text-align:right">${f(d.qty * d.price)}</td>
      <td style="${td}">${e(d.type)}</td><td style="${td}">${e(d.scheme)}</td></tr>`;
  });
  const html = `<div style="font-family:Arial,sans-serif;color:#1b2430">
    <h2 style="color:#b71c1c;margin:0 0 6px">ĐƠN HÀNG TẾT – ${e(o.orderId)}</h2>
    <table style="font-size:14px;margin-bottom:12px">
      <tr><td><b>Nhân viên:</b></td><td>${e(u.name)} (${e(u.username)})</td></tr>
      <tr><td><b>Nhóm KH:</b></td><td>${e(o.group)}</td></tr>
      <tr><td><b>Khách hàng:</b></td><td>${e(o.custCode)} – ${e(o.custName)}</td></tr>
      <tr><td><b>Ngày yêu cầu giao:</b></td><td>${e(o.deliveryStr)}</td></tr>
      <tr><td><b>Ghi chú:</b></td><td>${e(o.note || '-')}</td></tr>
      <tr><td><b>Thời gian gửi:</b></td><td>${Utilities.formatDate(o.now, 'GMT+7', 'HH:mm dd/MM/yyyy')}</td></tr>
    </table>
    <table style="border-collapse:collapse;width:100%">
      <tr style="background:#0b5cab;color:#fff">
        <th style="${td}">STT</th><th style="${td}">Mã hàng</th><th style="${td}">Mô tả</th>
        <th style="${td}">SL</th><th style="${td}">Đơn giá</th><th style="${td}">Thành tiền</th>
        <th style="${td}">Loại</th><th style="${td}">Chương trình</th></tr>
      ${rows}
    </table>
    <table style="margin-top:12px;font-size:14px">
      <tr><td>Tổng SL bán / tặng / PMF:</td><td style="text-align:right"><b>${f(o.r.soldQty)} / ${f(o.r.giftQty)} / ${f(o.r.pmfQty)}</b></td></tr>
      <tr><td>Tiền hàng (chưa VAT):</td><td style="text-align:right"><b>${f(o.r.amount)} đ</b></td></tr>
      <tr><td>VAT 8%:</td><td style="text-align:right"><b>${f(o.vat)} đ</b></td></tr>
      <tr><td>Tổng thanh toán:</td><td style="text-align:right;color:#b71c1c;font-size:16px"><b>${f(o.total)} đ</b></td></tr>
    </table></div>`;

  const mail = {
    to: CS_EMAIL,
    subject: `[ĐƠN TẾT] ${o.orderId} - ${o.custName} - ${u.name}`,
    htmlBody: html,
    name: 'Ân Nam Nha Trang App'
  };
  if (u.email) { mail.cc = u.email; mail.replyTo = u.email; }
  MailApp.sendEmail(mail);
}

function getTetOrders(token) {
  const u = requireUser_(token);
  if (!can_(u, 'tetList')) throw new Error('Bạn không có quyền xem đơn Tết.');
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SHEET_TET);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, TET_HEADERS.length).getValues();
  const viewAll = can_(u, 'tetViewAll');
  const map = {}, order = [];
  v.forEach(r => {
    const id = String(r[0]);
    if (!id) return;
    if (!viewAll && String(r[2]).toLowerCase() !== u.username.toLowerCase()) return;
    let o = map[id];
    if (!o) {
      o = map[id] = {
        id: id, time: fmtDateTime_(r[1], 'HH:mm dd/MM/yyyy'), username: String(r[2]), saleName: String(r[3]),
        group: String(r[4]), custCode: String(r[5]), custName: String(r[6]), deliveryDate: String(r[7]),
        note: String(r[8]), amount: 0, vat: 0, total: 0, lines: []
      };
      order.push(id);
    }
    if (r[17] !== '') { o.amount = Number(r[17]) || 0; o.vat = Number(r[18]) || 0; o.total = Number(r[19]) || 0; }
    o.lines.push({ stt: r[9], type: String(r[10]), code: String(r[11]), desc: String(r[12]),
                   scheme: String(r[13]), qty: Number(r[14]) || 0, price: Number(r[15]) || 0, amount: Number(r[16]) || 0 });
  });
  return order.reverse().slice(0, 200).map(id => map[id]);
}

/* ======================================================================
 * KHO: KIỂM KÊ • BC HỦY HÀNG • SOẠN HÀNG (dành cho Store keeper / Admin)
 * ====================================================================== */
const OPS_BARCODE_SS   = cfg_('OPS_BARCODE_SS');  // file TRỢ LÝ CS – sheet Barcode
const STOCK_FOLDER_ID  = cfg_('STOCK_FOLDER_ID');           // thư mục lưu file tồn kho admin import
const WRITE_OFF_SS     = cfg_('WRITE_OFF_SS');  // file chứa sheet Write-off (BC hủy hàng)
const SH_STOCK_KK = 'Stock Kiem ke';   // tồn kho kiểm kê (phần kho được kiểm) – căn cứ đối chiếu
const SH_STOCK = 'Stock', SH_KK_DETAIL = 'Chi tiet Kiem ke', SH_KK_REPORT = 'BC Kiem ke';
const SH_TFO = 'TFO', SH_ORDER = 'Order', SH_PICK_LOG = 'Lich su soan hang';
const KK_DETAIL_HEADERS = ['Mã đợt', 'Thời gian', 'Username', 'Nhân viên', 'Vị trí', 'Lần đếm', 'Barcode', 'Mã hàng', 'Tên hàng', 'Batch number', 'Số lượng'];
const ORDER_HEADERS = ['Khách hàng', 'Item number', 'Product name', 'Batch number', 'SL đặt', 'Đã soạn', 'Còn lại'];
const PICK_LOG_HEADERS = ['Thời gian', 'Username', 'Nhân viên', 'Hành động', 'Mã hàng', 'Batch number', 'Khách hàng', 'Số lượng'];
const SURPLUS_NAME = 'HÀNG DƯ';

/* ---------- tiện ích ---------- */
/** Định dạng ô là phần phụ: sheet đã chuyển thành "Bảng" (Table, cột có kiểu dữ liệu) không cho định dạng → bỏ qua, vẫn ghi dữ liệu */
/**
 * Tạo sheet mới an toàn: insertSheet(name) mặc định chèn ngay sau sheet đang mở (thường là sheet User dạng Bảng)
 * và Google báo lỗi "không được phép ở các ô trong các cột đã nhập". Vì vậy chèn vào CUỐI file, sau một sheet thường.
 */
function newSheet_(ss, name) {
  const sheets = ss.getSheets();
  const plain = sheets.slice().reverse().find(s => { try { return !(s.getTables && s.getTables().length); } catch (e) { return true; } });
  try { if (plain) ss.setActiveSheet(plain); } catch (e) {}
  try { return ss.insertSheet(name, sheets.length); }
  catch (e1) {
    try { const sh = ss.insertSheet(sheets.length); sh.setName(name); return sh; }
    catch (e2) {
      if (plain) { const sh = plain.copyTo(ss); sh.clear(); sh.setName(name); return sh; }   // phương án cuối: nhân bản 1 sheet thường rồi xóa trắng
      throw e2;
    }
  }
}

function safe_(fn) { try { fn(); } catch (e) { console.log('Bỏ qua định dạng: ' + e.message); } }

/* Ghi vào sheet User an toàn khi sheet là "Bảng" có cột định kiểu.
   Sheets tự đổi định dạng số khi ghi ngày (new Date(), "25/12") hoặc chuỗi giống số, mà cột định kiểu thì cấm đổi
   → lỗi "Bạn không thể đặt định dạng số của các ô trong một cột đã nhập". Gặp lỗi đó thì ghi lại dạng văn bản ('...). */
const TYPED_COL_ERR_ = /định dạng số|cột đã nhập|number format|typed column/i;
function userText_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) v = Utilities.formatDate(v, 'GMT+7', 'dd/MM/yyyy HH:mm:ss');
  return "'" + String(v);
}
function userWrite_(range, values) {
  try { range.setValues(values); return; }
  catch (e) { if (!TYPED_COL_ERR_.test(e.message)) throw e; console.log('Sheet User: ghi lại dạng văn bản – ' + e.message); }
  try { range.setValues(values.map(r => r.map(userText_))); return; }
  catch (e) { if (!TYPED_COL_ERR_.test(e.message)) throw e; }
  // Vẫn lỗi: ghi từng ô để ô nào được thì ghi, báo rõ ô không ghi được
  const bad = [];
  values.forEach((r, i) => r.forEach((v, j) => {
    const c = range.getCell(i + 1, j + 1);
    try { c.setValue(v); } catch (e1) { try { c.setValue(userText_(v)); } catch (e2) { bad.push(c.getA1Notation()); } }
  }));
  if (bad.length) throw new Error('Sheet User (dạng Bảng) không cho ghi ô ' + bad.join(', ') +
    '. Mở sheet User, bấm mũi tên ở tiêu đề cột đó → Chỉnh sửa loại cột → chọn "Văn bản" hoặc bỏ loại cột.');
}

function requireFeature_(token, f) {
  const u = requireUser_(token);
  if (!hasFeature_(u, f)) throw new Error('Bạn không có quyền dùng chức năng này.');
  return u;
}
let APP_SS_MEMO_ = null;   // mở file app 1 lần cho mỗi lệnh gọi
function appSheet_(name, headers) {
  const ss = APP_SS_MEMO_ || (APP_SS_MEMO_ = SpreadsheetApp.openById(APP_SS_ID));
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = newSheet_(ss, name);
    if (headers) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      safe_(() => sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#24573c').setFontColor('#ffffff'));
    }
    safe_(() => sh.setFrozenRows(1));
  }
  return sh;
}
const num_ = v => typeof v === 'number' ? v : (Number(String(v == null ? '' : v).replace(/,/g, '').trim()) || 0);
const key_ = v => String(v == null ? '' : v).trim().toUpperCase();
function headerIndex_(row, names) {
  const h = row.map(x => String(x).trim().toLowerCase());
  for (let i = 0; i < names.length; i++) { const k = h.indexOf(names[i]); if (k !== -1) return k; }
  return -1;
}
function onceRequest_(id) {   // chống bấm Lưu 2 lần
  if (!id) return;
  const c = CacheService.getScriptCache(), k = 'req_' + id;
  if (c.get(k)) throw new Error('Dữ liệu này đã được gửi, đừng bấm lại!');
  c.put(k, '1', 300);
}
/** Chống ghi trùng khi app tự gửi lại (mất mạng): chỉ đánh dấu SAU KHI đã ghi thành công → gửi lại sau lỗi vẫn được ghi */
const reqSeen_ = id => !!(id && CacheService.getScriptCache().get('done_' + id));
const reqMark_ = id => { if (id) CacheService.getScriptCache().put('done_' + id, '1', 21600); };
const nowStr_ = () => Utilities.formatDate(new Date(), 'GMT+7', 'dd/MM/yyyy HH:mm:ss');

/* ---------- Danh mục hàng (Barcode) + batch tồn kho: tải 1 lần về điện thoại để tìm tức thì ---------- */
/* Dữ liệu tồn kho CHUNG dựng sẵn (từ 06/12/2026): dựng 1 lần ngay khi admin import tồn kho (Quản trị) / tạo đợt kiểm kê,
 * lưu ở cache 2 tầng (CacheService + sheet ẩn CS_CACHE), người dùng chỉ đọc bản dựng sẵn.
 * KHÔNG dính tới tồn kho fill batch của từng nhân viên (STK_* / STK_INDEX của Trợ lý CS). */
const SHR_TTL = 40 * 86400;                         // giữ đến khi import bản mới (tối đa 40 ngày)
const SHR_MASTER_KEY = 'shr_master', SHR_CFG_KEY = 'shr_cfg';
/** Dấu của bản tồn kho chung đang dùng: đổi mỗi lần import → bản dựng sẵn cũ tự bỏ */
function shrStockVer_() { const m = stockMeta_('stock'); return m ? String(m.at || '') + '|' + String(m.rows || '') + '|' + String(m.fileName || '') : ''; }
function getOpsMaster(token, opts) {
  const u = requireUser_(token);
  if (!['kiemke', 'huyhang', 'soanhang', 'pallet'].some(f => hasFeature_(u, f))) throw new Error('Bạn không có quyền dùng chức năng kho.');
  opts = opts || {};
  let d = opts.fresh ? null : cs_cacheGet(SHR_MASTER_KEY, SHR_TTL);
  if (!d || !d.items || d.sv !== shrStockVer_()) d = opsMasterBuild_();
  if (opts.ver && opts.ver === d.ver) return { same: true, ver: d.ver, at: d.at, stock: d.stock };   // máy đã có đúng bản này
  return d;
}
/** Dựng danh mục hàng (sheet Barcode) + batch tồn kho chung, lưu cache. Gọi khi import tồn kho, lúc 7:30 sáng (csWarm) hoặc bấm Tải lại */
function opsMasterBuild_() {
  const sh = SpreadsheetApp.openById(OPS_BARCODE_SS).getSheetByName('Barcode');
  if (!sh) throw new Error('Không tìm thấy sheet Barcode.');
  const v = sh.getDataRange().getDisplayValues();
  let hr = -1, cItem = -1, cBar = -1, cName = -1;
  for (let r = 0; r < Math.min(6, v.length) && hr === -1; r++) {
    cItem = headerIndex_(v[r], ['item number', 'item code']);
    cBar = headerIndex_(v[r], ['bar code', 'barcode']);
    if (cItem !== -1 && cBar !== -1) { hr = r; cName = headerIndex_(v[r], ['description', 'product name', 'item name']); }
  }
  if (hr === -1) throw new Error('Sheet Barcode thiếu cột Item number / Bar code.');
  const map = {}, order = [];
  for (let r = hr + 1; r < v.length; r++) {
    const it = String(v[r][cItem]).trim();
    if (!it || it.length < 3) continue;
    let o = map[it];
    if (!o) { o = map[it] = { i: it, n: cName !== -1 ? String(v[r][cName]).trim() : '', b: [] }; order.push(it); }
    const bc = String(v[r][cBar]).trim();
    if (bc && o.b.indexOf(bc) === -1) o.b.push(bc);
    if (!o.n && cName !== -1) o.n = String(v[r][cName]).trim();
  }
  // Batch dùng để tra cứu: tồn kho (mục 1) + tồn kho kiểm kê (mục 2)
  const batches = {};
  [readStock_(SH_STOCK), readStock_(SH_STOCK_KK)].forEach(st => Object.keys(st.items).forEach(k => {
    const s = st.items[k];
    if (!map[s.item]) { map[s.item] = { i: s.item, n: s.name, b: [] }; order.push(s.item); }   // mã chưa có trong Barcode vẫn tìm được
    const list = batches[s.item] || (batches[s.item] = []);
    Object.keys(s.batches).forEach(b => { if (list.indexOf(s.batches[b].label) === -1) list.push(s.batches[b].label); });
  }));
  const d = { items: order.map(k => map[k]), batches: batches, stock: stockMeta_('stock'), at: nowStr_(), sv: shrStockVer_(), ver: String(Date.now()) };
  try { cs_cachePut(SHR_MASTER_KEY, d, SHR_TTL); } catch (e) { /* cache lỗi: vẫn trả dữ liệu */ }
  return d;
}

/* ---------- Tồn kho hệ thống (sheet Stock do admin import) ---------- */
// kind 'stock' = tồn kho tra cứu batch (sheet Stock) • 'kk' = tồn kho kiểm kê dùng để đối chiếu (sheet Stock Kiem ke)
function stockMeta_(kind) {
  const raw = PropertiesService.getScriptProperties().getProperty(kind === 'kk' ? 'STOCK_KK_META' : 'STOCK_META');
  return raw ? JSON.parse(raw) : null;
}
function readStock_(sheetName, cid) {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(sheetName || SH_STOCK);
  if (!sh || sh.getLastRow() < 2) return { items: {}, rows: 0 };
  return stockFromRows_(sh.getDataRange().getValues(), cid, sheetName);
}
/** v[0] = tiêu đề; cid: chỉ lấy dòng của đợt (cột Mã đợt) */
function stockFromRows_(v, cid, sheetName) {
  const out = { items: {}, rows: 0 };
  if (!v || v.length < 2) return out;
  const cI = headerIndex_(v[0], ['item number', 'mã hàng']), cB = headerIndex_(v[0], ['batch number', 'batch']);
  const cQ = headerIndex_(v[0], ['physical inventory', 'số lượng', 'quantity']), cN = headerIndex_(v[0], ['product name', 'tên hàng', 'description']);
  if (cI === -1 || cB === -1 || cQ === -1) throw new Error('Sheet ' + (sheetName || SH_STOCK) + ' thiếu cột Item number / Batch number / Physical inventory.');
  const cC = cid ? headerIndex_(v[0], ['mã đợt']) : -1;          // sheet tồn kho kiểm kê chung: lọc đúng đợt
  for (let r = 1; r < v.length; r++) {
    if (cC !== -1 && String(v[r][cC]).trim() !== cid) continue;
    const item = String(v[r][cI]).trim(); if (!item) continue;
    const batch = String(v[r][cB]).trim();
    const k = key_(item);
    const o = out.items[k] || (out.items[k] = { item: item, name: cN !== -1 ? String(v[r][cN]).trim() : '', sys: 0, batches: {} });
    const bk = key_(batch);
    const b = o.batches[bk] || (o.batches[bk] = { label: batch, sys: 0 });
    const q = num_(v[r][cQ]);
    b.sys += q; o.sys += q; out.rows++;
  }
  return out;
}

/** Đọc bảng tồn kho (Item number, Batch number, Physical inventory), lưu file gốc lên Drive, ghi vào sheet */
function parseStockFile_(u, f, prefix) {
  if (!f || !Array.isArray(f.rows) || f.rows.length < 2) throw new Error('Chưa chọn file tồn kho hoặc file không có dữ liệu.');
  const head = f.rows[0];
  ['item number', 'batch number', 'physical inventory'].forEach(n => {
    if (headerIndex_(head, [n]) === -1) throw new Error('File thiếu cột "' + n + '". Hãy xuất đúng file tồn kho (Item number, Batch number, Physical inventory).');
  });
  const width = head.length;
  const rows = f.rows.map(r => { const a = r.slice(0, width); while (a.length < width) a.push(''); return a.map(x => x == null ? '' : x); })
                     .filter((r, i) => i === 0 || r.some(x => String(x).trim() !== ''));
  let fileUrl = '', fileName = String(f.name || 'Stock.xlsx');
  if (f.base64) {
    const stamp = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmm');
    const blob = Utilities.newBlob(Utilities.base64Decode(f.base64), f.mime || 'application/octet-stream', prefix + stamp + '_' + fileName);
    fileUrl = DriveApp.getFolderById(STOCK_FOLDER_ID).createFile(blob).getUrl();
  }
  const items = {}; rows.slice(1).forEach(r => { const k = key_(r[headerIndex_(head, ['item number'])]); if (k) items[k] = 1; });
  return { rows: rows, width: width, head: head,
           meta: { fileName: fileName, fileUrl: fileUrl, rows: rows.length - 1, items: Object.keys(items).length, at: nowStr_(), by: u.name } };
}
function importStockFile_(u, f, sheetName, prefix) {
  const p = parseStockFile_(u, f, prefix);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = appSheet_(sheetName);
    sh.clearContents();
    safe_(() => sh.getRange(1, 1, p.rows.length, p.width).setNumberFormat('@'));
    sh.getRange(1, 1, p.rows.length, p.width).setValues(p.rows.map(r => r.map(String)));
    safe_(() => sh.getRange(1, 1, 1, p.width).setFontWeight('bold'));
  } finally { lock.releaseLock(); }
  return p.meta;
}
/* Tồn kho kiểm kê của TẤT CẢ các đợt nằm chung 1 sheet, phân biệt bằng cột "Mã đợt" */
const SH_KK_STOCK_ALL = 'Ton kho Kiem ke';
const KK_STOCK_HEADERS = ['Mã đợt', 'Item number', 'Product name', 'Batch number', 'Physical inventory'];
function kkAppendStock_(cid, head, rows) {      // rows: dòng dữ liệu theo cột của file gốc
  const cI = headerIndex_(head, ['item number']), cB = headerIndex_(head, ['batch number']), cQ = headerIndex_(head, ['physical inventory']),
        cN = headerIndex_(head, ['product name', 'tên hàng', 'description', 'search name']);
  const out = rows.filter(r => String(r[cI] || '').trim()).map(r => [cid, String(r[cI]).trim(), cN !== -1 ? String(r[cN] || '') : '', String(r[cB] || '').trim(), String(r[cQ] || '')]);
  if (!out.length) return 0;
  const sh = appSheet_(SH_KK_STOCK_ALL, KK_STOCK_HEADERS);
  const st = sh.getLastRow() + 1;
  safe_(() => sh.getRange(st, 1, out.length, 5).setNumberFormat('@'));
  sh.getRange(st, 1, out.length, 5).setValues(out);
  return out.length;
}
/** Admin import file tồn kho chung (dùng tra cứu batch khi tìm hàng) */
function adminImportStock(token, f) {
  const u = requireAdmin_(token);
  const meta = importStockFile_(u, f, SH_STOCK, 'TonKho_');
  PropertiesService.getScriptProperties().setProperty('STOCK_META', JSON.stringify(meta));
  try { opsMasterBuild_(); } catch (e) { console.warn('Dựng sẵn danh mục kho lỗi: ' + e.message); }      // Hủy hàng, Kiểm kê, Soạn hàng đọc bản này
  try { t4_cfgBuild_(); } catch (e) { console.warn('Dựng sẵn config tồn lỗi: ' + e.message); }           // Trợ lý CS (Configuration theo tồn)
  return meta;
}

/* ---------- Đợt kiểm kê (nhiều đợt cùng lúc) ----------
 *  Mỗi đợt có file tồn kho kiểm kê riêng (sheet "Ton KK <mã đợt>") và báo cáo riêng (sheet "BC KK <mã đợt>").
 *  Danh sách đợt lưu ở Script Properties "KK_CAMPAIGNS". Đợt cũ (bản 1 đợt) được chuyển sang tự động.
 *  Kết quả tổng hợp gần nhất của mỗi đợt được lưu ở sheet "KK Cache" → mở màn hình không phải chạy lại báo cáo. */
const SH_KK_CACHE = 'KK Cache';
const KK_CLAIM_MIN = 15;          // giữ mã đang đếm lại tối đa 15 phút
function kkCampaign_() {          // (bản cũ – chỉ dùng để chuyển dữ liệu)
  const raw = PropertiesService.getScriptProperties().getProperty('KK_CAMPAIGN');
  return raw ? JSON.parse(raw) : null;
}
function kkCampaigns_() {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('KK_CAMPAIGNS');
  if (raw) return JSON.parse(raw);
  const old = kkCampaign_(), list = [];
  if (old) { old.stockSheet = SH_STOCK_KK; old.reportSheet = SH_KK_REPORT; list.push(old); }
  props.setProperty('KK_CAMPAIGNS', JSON.stringify(list));
  return list;
}
function kkSaveCampaigns_(list) { PropertiesService.getScriptProperties().setProperty('KK_CAMPAIGNS', JSON.stringify(list.slice(-40))); }
function kkGet_(id) {
  const c = kkCampaigns_().find(x => x.id === id);
  if (!c) throw new Error('Không tìm thấy đợt kiểm kê. Hãy chọn lại đợt.');
  return c;
}
function kkPut_(c) { const l = kkCampaigns_(); const i = l.findIndex(x => x.id === c.id); if (i === -1) l.push(c); else l[i] = c; kkSaveCampaigns_(l); }
function kkCanUse_(u) { if (!hasFeature_(u, 'kiemke') && u.role !== 'admin') throw new Error('Bạn không có quyền dùng chức năng kiểm kê.'); }

/** Bản trước tạo sheet riêng "Ton KK <mã>" / "BC KK <mã>" cho từng đợt → gộp vào sheet chung rồi xóa sheet riêng */
function kkMigrate_() {
  const list = kkCampaigns_(), todo = list.filter(c => /^Ton KK /.test(c.stockSheet || '') || /^BC KK /.test(c.reportSheet || ''));
  if (!todo.length) return;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.openById(APP_SS_ID);
    todo.forEach(c => {
      const old = ss.getSheetByName(c.stockSheet);
      if (old && old.getLastRow() >= 2) { const v = old.getDataRange().getValues(); kkAppendStock_(c.id, v[0], v.slice(1)); }
      [c.stockSheet, c.reportSheet].forEach(n => { const s = /^(Ton|BC) KK /.test(n || '') && ss.getSheetByName(n); if (s) safe_(() => ss.deleteSheet(s)); });
      c.stockSheet = SH_KK_STOCK_ALL; c.reportSheet = SH_KK_REPORT;
    });
    kkSaveCampaigns_(list);
  } finally { lock.releaseLock(); }
}
function kkGetState(token) {
  const u = requireUser_(token); kkCanUse_(u);
  kkMigrate_();
  const list = kkCampaigns_().slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || String(b.id).localeCompare(String(a.id)));
  return { campaigns: list, stock: stockMeta_('stock'), isAdmin: u.role === 'admin' };
}

/** Admin tạo đợt kiểm kê mới kèm file tồn kho kiểm kê riêng của đợt */
function adminCreateCampaign(token, name, f) {
  const u = requireAdmin_(token);
  name = String(name || '').trim();
  if (!name) throw new Error('Vui lòng đặt tên đợt kiểm kê (VD: Khu A – Thủy).');
  if (kkCampaigns_().some(c => c.status === 'open' && normName_(c.name) === normName_(name))) throw new Error('Đã có đợt đang mở cùng tên "' + name + '".');
  const base = 'KK' + Utilities.formatDate(new Date(), 'GMT+7', 'yyMMddHHmmss'), all = kkCampaigns_();
  let id = base, n = 1;
  while (all.some(x => x.id === id)) id = base + '-' + (++n);
  const p = parseStockFile_(u, f, 'TonKhoKiemKe_' + id + '_'), meta = p.meta;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { kkAppendStock_(id, p.head, p.rows.slice(1)); } finally { lock.releaseLock(); }
  try { cs_cachePut(kkStockKey_(id), stockFromRows_(p.rows, ''), SHR_TTL); } catch (e) { /* lần đọc đầu sẽ tự dựng */ }   // dựng sẵn tồn kho của đợt
  const c = { id: id, name: name, status: 'open', startedAt: nowStr_(), startedBy: u.name, stockSheet: SH_KK_STOCK_ALL, reportSheet: SH_KK_REPORT,
              stockFile: meta.fileName, stockUrl: meta.fileUrl, stockAt: meta.at, stockItems: meta.items, stockRows: meta.rows };
  appSheet_(SH_KK_DETAIL, KK_DETAIL_HEADERS);
  kkPut_(c);
  return c;
}
function adminReopenCampaign(token, id) {
  const u = requireAdmin_(token);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const c = kkGet_(id);
    if (c.status === 'open') return c;
    c.status = 'open'; c.reopenedAt = nowStr_(); c.reopenedBy = u.name; delete c.doneAt; delete c.doneBy;
    kkPut_(c);
    return c;
  } finally { lock.releaseLock(); }
}

function kkSave(token, p) {
  const u = requireFeature_(token, 'kiemke');
  p = p || {};
  const c = kkGet_(p.campaignId);
  if (c.status !== 'open') throw new Error('Đợt "' + c.name + '" đã hoàn tất – không nhập thêm được.');
  const loc = String(p.location || '').trim();
  if (!loc && Number(p.round) !== 2) throw new Error('Vui lòng nhập Vị trí (Location).');
  const round = Number(p.round) === 2 ? 2 : 1;
  const ts = p.ts ? scanTime_(p.ts) : new Date(), rows = [];
  (p.data || []).forEach(it => (it.entries || []).forEach(e => {
    const q = num_(e.qty);
    if ((q > 0 || (round === 2 && q === 0)) && String(e.batchNumber || '').trim()) {
      // Quét liên tục gửi giờ quét riêng của từng lượt (entries[].ts) → mỗi dòng đúng thời điểm quét
      rows.push([c.id, e.ts ? scanTime_(e.ts) : ts, u.username, u.name, loc || 'Đếm lại lần 2', round, String(it.barcode || ''), String(it.itemNumber || '').trim(),
                 String(it.productName || ''), String(e.batchNumber).trim(), q]);
    }
  }));
  if (!rows.length) throw new Error('Chưa nhập số lượng.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (reqSeen_(p.requestId)) return { saved: rows.length, dup: true, time: Utilities.formatDate(ts, 'GMT+7', 'HH:mm:ss') };   // đã ghi ở lần gửi trước
    const sh = appSheet_(SH_KK_DETAIL, KK_DETAIL_HEADERS);
    if (round === 2) {
      const keys = {}; rows.forEach(r => keys[key_(r[7])] = 1);
      const cl = kkClaims_(c.id);
      Object.keys(keys).forEach(k => { if (cl[k] && key_(cl[k].u) !== key_(u.username)) throw new Error('Mã ' + rows[0][7] + ' đang được ' + cl[k].name + ' đếm lại.'); });
      const last = sh.getLastRow();
      if (last >= 2) {
        const v = sh.getRange(2, 1, last - 1, 8).getValues();
        for (let i = 0; i < v.length; i++) {
          if (String(v[i][0]) === c.id && Number(v[i][5]) === 2 && keys[key_(v[i][7])])
            throw new Error('Mã ' + v[i][7] + ' đã được đếm lại lần 2 – mỗi mã chỉ đếm lại 1 lần.');
        }
      }
    }
    const start = sh.getLastRow() + 1;
    safe_(() => { sh.getRange(start, 7, rows.length, 4).setNumberFormat('@'); });
    safe_(() => { sh.getRange(start, 2, rows.length, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'); });
    sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
    SpreadsheetApp.flush();
    reqMark_(p.requestId);
    if (round === 1) PropertiesService.getScriptProperties().setProperty('KKLC_' + c.id, String(Date.now()));   // có số đếm mới sau lần tổng hợp
    if (round === 2) {               // cập nhật nhanh kết quả đã lưu: bỏ mã vừa đếm khỏi danh sách chờ, nhả quyền giữ mã
      const k = key_(rows[0][7]);
      const cache = kkCacheGet_(c.id);
      if (cache) {
        const before = cache.mismatches.length;
        cache.mismatches = cache.mismatches.filter(m => key_(m.item) !== k);
        if (cache.mismatches.length !== before) cache.totals.recounted = (cache.totals.recounted || 0) + 1;
        cache.totals.pending = cache.mismatches.length;
        kkCacheSet_(c.id, cache);
      }
      const cl = kkClaims_(c.id); delete cl[k]; kkSetClaims_(c.id, cl);
    }
  } finally { lock.releaseLock(); }
  return { saved: rows.length, time: Utilities.formatDate(ts, 'GMT+7', 'HH:mm:ss') };
}

/* --- Kết quả tổng hợp đã lưu --- */
function kkCacheGet_(id) {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_KK_CACHE);
  if (!sh || sh.getLastRow() < 1) return null;
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  const i = ids.findIndex(x => String(x[0]) === id); if (i === -1) return null;
  const r = sh.getRange(i + 1, 1, 1, Math.max(3, sh.getLastColumn())).getValues()[0];
  try { return JSON.parse(r.slice(2).join('')); } catch (e) { return null; }
}
function kkCacheSet_(id, obj) {
  const sh = appSheet_(SH_KK_CACHE);
  const s = JSON.stringify(obj), parts = [];
  for (let i = 0; i < s.length; i += 45000) parts.push(s.slice(i, i + 45000));
  const row = [id, new Date()].concat(parts);
  const v = sh.getLastRow() >= 1 ? sh.getRange(1, 1, sh.getLastRow(), 1).getValues() : [];
  let i = v.findIndex(x => String(x[0]) === id);
  const r = i === -1 ? sh.getLastRow() + 1 : i + 1;
  if (i !== -1) sh.getRange(r, 1, 1, Math.max(sh.getLastColumn(), row.length)).clearContent();
  sh.getRange(r, 1, 1, row.length).setValues([row]);
}
/* --- Giữ mã khi có người đang đếm lại (để người khác không đếm trùng) --- */
function kkClaims_(id) {
  const raw = CacheService.getScriptCache().get('kkcl_' + id);
  const m = raw ? JSON.parse(raw) : {}, now = Date.now();
  Object.keys(m).forEach(k => { if (now - m[k].t > KK_CLAIM_MIN * 60000) delete m[k]; });
  return m;
}
function kkSetClaims_(id, m) { CacheService.getScriptCache().put('kkcl_' + id, JSON.stringify(m), 21600); }
function kkClaim(token, id, item) {
  const u = requireFeature_(token, 'kiemke');
  const c = kkGet_(id);
  if (c.status !== 'open') throw new Error('Đợt kiểm kê đã hoàn tất.');
  const k = key_(item);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const cache = kkCacheGet_(id);
    if (cache && !cache.mismatches.some(m => key_(m.item) === k)) throw new Error('Mã ' + item + ' đã được đếm lại hoặc không còn trong danh sách. Hãy tải lại danh sách.');
    const cl = kkClaims_(id);
    if (cl[k] && key_(cl[k].u) !== key_(u.username)) throw new Error('Mã ' + item + ' đang được ' + cl[k].name + ' đếm lại.');
    cl[k] = { u: u.username, name: u.name, t: Date.now() };
    kkSetClaims_(id, cl);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function kkRelease(token, id, item) {
  const u = requireFeature_(token, 'kiemke');
  const cl = kkClaims_(id), k = key_(item);
  if (cl[k] && key_(cl[k].u) === key_(u.username)) { delete cl[k]; kkSetClaims_(id, cl); }
  return { ok: true };
}

/**
 * Kết quả kiểm kê của 1 đợt. Mặc định trả kết quả đã tổng hợp gần nhất (nhanh);
 * force = true (nút "Tổng hợp kết quả mới nhất") mới chạy lại báo cáo.
 * Danh sách đếm lại: chỉ mã LỆCH SỐ LƯỢNG, chưa đếm lại, không do người khác đang đếm.
 */
function kkSummary(token, id, force) {
  const u = requireUser_(token); kkCanUse_(u);
  const c = kkGet_(id);
  let res = force ? null : kkCacheGet_(c.id);
  if (!res) {
    const lock = LockService.getScriptLock(); lock.waitLock(30000);
    try { res = kkBuildReport_(c); kkCacheSet_(c.id, res); kkWriteReport_(); } finally { lock.releaseLock(); }
  }
  delete res.rows;
  res.campaign = c;
  res.newCounts = Number(PropertiesService.getScriptProperties().getProperty('KKLC_' + c.id) || 0) > (res.builtTs || 0);
  const cl = kkClaims_(c.id), me = key_(u.username);
  const busy = res.mismatches.filter(m => cl[key_(m.item)] && key_(cl[key_(m.item)].u) !== me);
  res.mismatches = res.mismatches.filter(m => busy.indexOf(m) === -1);
  res.busy = busy.map(m => ({ item: m.item, by: cl[key_(m.item)].name }));
  return res;
}

/** Batch dùng khi đếm ở Kiểm kê: CHỈ lấy từ tồn kho kiểm kê của đúng đợt (mục 2 – file của đợt),
 *  không lấy từ tồn kho tổng (mục 1). Trả về { 'MÃ HÀNG (key_)': [batch, ...] } */
/** Tồn kho kiểm kê của 1 đợt: đọc bản dựng sẵn (dựng lúc tạo đợt), thiếu thì đọc sheet 1 lần rồi lưu */
const kkStockKey_ = id => 'shr_kk_' + id + '_s';
function kkStock_(c) {
  if (c.stockSheet !== SH_KK_STOCK_ALL) return readStock_(c.stockSheet || SH_STOCK_KK);
  let st = cs_cacheGet(kkStockKey_(c.id), SHR_TTL);
  if (st && st.items) return st;
  st = readStock_(SH_KK_STOCK_ALL, c.id);
  try { cs_cachePut(kkStockKey_(c.id), st, SHR_TTL); } catch (e) {}
  return st;
}
function kkBatches(token, cid) {
  const u = requireUser_(token); kkCanUse_(u);
  const c = kkGet_(cid);
  const st = kkStock_(c);
  const out = {};
  Object.keys(st.items).forEach(k => {
    const s = st.items[k];
    out[k] = Object.keys(s.batches).map(b => s.batches[b].label).filter(b => b);
  });
  return { cid: c.id, batches: out, at: nowStr_() };
}

/** Đọc lại tồn kho kiểm kê của đợt từ sheet (bỏ bản dựng sẵn) và lưu bản mới.
 *  Dùng khi tổng hợp / hoàn tất, để sửa tay sheet Ton kho Kiem ke có hiệu lực ngay (anh John 11/12/2026). */
function kkStockFresh_(c) {
  if (c.stockSheet !== SH_KK_STOCK_ALL) return readStock_(c.stockSheet || SH_STOCK_KK);
  const st = readStock_(SH_KK_STOCK_ALL, c.id);
  try { cs_cachePut(kkStockKey_(c.id), st, SHR_TTL); } catch (e) {}
  return st;
}
function kkBuildReport_(c) {
  const st = kkStockFresh_(c);   // tồn kho kiểm kê của đúng đợt, đọc lại sheet mỗi lần tổng hợp
  const items = {};
  Object.keys(st.items).forEach(k => {
    const s = st.items[k];
    const o = items[k] = { item: s.item, name: s.name, batches: {}, has2: false };
    Object.keys(s.batches).forEach(bk => o.batches[bk] = { label: s.batches[bk].label, sys: s.batches[bk].sys, a1: 0, a2: 0 });
  });
  const sh = appSheet_(SH_KK_DETAIL, KK_DETAIL_HEADERS);
  let counted = 0;
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 11).getValues().forEach(r => {
      if (String(r[0]) !== c.id) return;
      const k = key_(r[7]); if (!k) return;
      const o = items[k] || (items[k] = { item: String(r[7]).trim(), name: String(r[8]), batches: {}, has2: false });
      if (!o.name) o.name = String(r[8]);
      const bk = key_(r[9]);
      const b = o.batches[bk] || (o.batches[bk] = { label: String(r[9]).trim(), sys: 0, a1: 0, a2: 0 });
      if (Number(r[5]) === 2) { b.a2 += num_(r[10]); o.has2 = true; } else b.a1 += num_(r[10]);
      counted++;
    });
  }
  const g1 = [], g2 = [], g3 = [], mism = [];
  let recounted = 0;
  Object.keys(items).sort().forEach(k => {
    const o = items[k], round = o.has2 ? 2 : 1;
    let sys = 0, act = 0, batchDiff = false;
    const bl = Object.keys(o.batches).sort().map(bk => {
      const b = o.batches[bk], a = round === 2 ? b.a2 : b.a1;
      sys += b.sys; act += a; if (a !== b.sys) batchDiff = true;
      return { b: b.label, sys: b.sys, act: a, a1: b.a1, a2: b.a2 };
    });
    const rows = bl.map(b => [o.item, o.name, b.b, b.act, b.sys, b.act - b.sys, 'Lần ' + round]);
    const grp = sys !== act ? 1 : (batchDiff ? 2 : 3);
    (grp === 1 ? g1 : grp === 2 ? g2 : g3).push(...rows);
    // Đếm lại lần 2: chỉ mã LỆCH SỐ LƯỢNG (nhóm 1) và chưa đếm lại. Lệch batch/date nhưng đủ số lượng → không cần đếm lại.
    if (grp === 1 && round === 1) mism.push({ item: o.item, name: o.name, sys: sys, act: act, round: round, group: grp, batches: bl });
    if (round === 2) recounted++;
  });

  const n = rows => new Set(rows.map(r => r[0])).size;
  return { counted: counted, totals: { items: Object.keys(items).length, g1: n(g1), g2: n(g2), g3: n(g3), recounted: recounted, pending: mism.length },
           mismatches: mism.sort((a, b) => a.item.localeCompare(b.item)), at: nowStr_(), builtTs: Date.now(), report: SH_KK_REPORT, rows: { g1: g1, g2: g2, g3: g3 } };
}
/** Ghi sheet "BC Kiem ke" chung: mỗi đợt 1 khối riêng (đợt mới nhất ở trên), không cộng gộp giữa các đợt */
function kkWriteReport_() {
  const list = kkCampaigns_().slice().sort((a, b) => String(b.id).localeCompare(String(a.id))).slice(0, 15);
  const W = 7, out = [], fmt = [];
  out.push(['BÁO CÁO KIỂM KÊ – TỔNG HỢP CÁC ĐỢT', '', '', '', '', '', '']); fmt.push('title');
  out.push(['Cập nhật lúc ' + nowStr_() + ' · mỗi đợt là 1 khối riêng, số liệu không cộng chung giữa các đợt', '', '', '', '', '', '']); fmt.push('');
  out.push(['', '', '', '', '', '', '']); fmt.push('');
  const sub = ['Mã hàng', 'Tên hàng', 'Batch Number', 'Số lượng thực tế', 'Số lượng hệ thống', 'Chênh lệch', 'Lần đếm'];
  list.forEach(c => {
    const r = kkCacheGet_(c.id);
    out.push(['■ ĐỢT: ' + c.name + '  (' + c.id + ')', '', '', '', '', '', '']); fmt.push('camp');
    out.push(['Bắt đầu ' + c.startedAt + ' (' + c.startedBy + ') · Tồn kho: ' + (c.stockFile || '') + ' · ' +
              (c.status === 'done' ? 'ĐÃ HOÀN TẤT ' + (c.doneAt || '') + ' bởi ' + (c.doneBy || '') : 'Đang kiểm kê') + (r ? ' · Tổng hợp lúc ' + r.at : ' · Chưa tổng hợp'), '', '', '', '', '', '']); fmt.push('');
    if (r && r.rows) {
      out.push(['Tổng mã: ' + r.totals.items + ' · Khớp: ' + r.totals.g3 + ' · Lệch số lượng: ' + r.totals.g1 + ' · Lệch batch: ' + r.totals.g2 + ' · Đã đếm lại: ' + (r.totals.recounted || 0), '', '', '', '', '', '']); fmt.push('');
      [['--- NHÓM 1: LỆCH SỐ LƯỢNG TỔNG MÃ HÀNG ---', r.rows.g1], ['--- NHÓM 2: KHỚP TỔNG MÃ - LỆCH CHI TIẾT BATCH NUMBER ---', r.rows.g2],
       ['--- NHÓM 3: HÀNG KHỚP HOÀN TOÀN (HỆ THỐNG = THỰC TẾ) ---', r.rows.g3]].forEach(([t, rows]) => {
        if (!rows.length) return;
        out.push([t, '', '', '', '', '', '']); fmt.push('grp');
        out.push(sub); fmt.push('head');
        if (rows === r.rows.g1) {
          // Nhóm 1: mã lệch nhiều nhất (|tổng chênh lệch của mã|) ở trên, mỗi mã 1 dải màu xen kẽ cho dễ tách mã
          const by = {}, order = [];
          rows.forEach(x => { const k = key_(x[0]); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(x); });
          const diff = k => Math.abs(by[k].reduce((t, x) => t + num_(x[5]), 0));
          order.sort((a, b) => diff(b) - diff(a) || a.localeCompare(b));
          order.forEach((k, i) => by[k].forEach(x => { out.push(x); fmt.push(i % 2 ? 'band1' : 'band0'); }));
        } else rows.forEach(x => { out.push(x); fmt.push(''); });
      });
    }
    out.push(['', '', '', '', '', '', '']); fmt.push('');
  });
  const rep = appSheet_(SH_KK_REPORT);
  safe_(() => rep.getDataRange().breakApart());
  try { rep.clear(); } catch (e) { rep.clearContents(); }
  rep.getRange(1, 1, out.length, W).setValues(out);
  safe_(() => {
    rep.getRange(1, 1).setFontSize(14).setFontWeight('bold').setFontColor('#182e22');
    const BAND = { band0: '#ffffff', band1: '#e3efe7' };
    if (fmt.some(f => BAND[f])) rep.getRange(1, 1, out.length, W).setBackgrounds(fmt.map(f => Array(W).fill(BAND[f] || null)));
    fmt.forEach((f, i) => {
      if (f === 'camp') rep.getRange(i + 1, 1, 1, W).merge().setFontWeight('bold').setFontSize(12).setBackground('#24573c').setFontColor('#ffffff');
      else if (f === 'grp') rep.getRange(i + 1, 1, 1, W).merge().setFontWeight('bold').setBackground('#e0e0e0');
      else if (f === 'head') rep.getRange(i + 1, 1, 1, W).setFontWeight('bold').setBackground('#f5f5f5');
    });
  });
  SpreadsheetApp.flush();
}

/** Hoàn tất 1 đợt: chốt số liệu, khóa đợt, chạy báo cáo cuối. Admin có thể mở lại. */
function kkFinish(token, id) {
  const u = requireUser_(token); kkCanUse_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const c = kkGet_(id);
    if (c.status !== 'open') throw new Error('Đợt này đã hoàn tất.');
    c.status = 'done'; c.doneAt = nowStr_(); c.doneBy = u.name;
    kkPut_(c);
    const res = kkBuildReport_(c); kkCacheSet_(c.id, res); kkWriteReport_(); delete res.rows; res.campaign = c; res.busy = [];
    return res;
  } finally { lock.releaseLock(); }
}

/* ---------- BC HỦY HÀNG → sheet Write-off ---------- */
function whSaveWriteOff(token, p) {
  const u = requireFeature_(token, 'huyhang');
  p = p || {};
  const reason = String(p.reason || '').trim();
  if (!reason) throw new Error('Vui lòng chọn lý do hủy hàng.');
  onceRequest_(p.requestId);
  const ts = nowStr_(), rows = [];
  (p.data || []).forEach(it => (it.entries || []).forEach(e => {
    const q = num_(e.qty);
    if (q > 0 && String(e.batchNumber || '').trim())
      rows.push([ts, u.name, String(it.barcode || ''), String(it.itemNumber || ''), String(it.productName || ''), String(e.batchNumber).trim(), q, reason, String(p.note || '').trim()]);
  }));
  if (!rows.length) throw new Error('Chưa nhập số lượng hủy.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.openById(WRITE_OFF_SS);
    const sh = ss.getSheetByName('Write-off') || newSheet_(ss, 'Write-off');
    if (sh.getLastRow() === 0) sh.appendRow(['Thời gian', 'Người thực hiện', 'Barcode', 'Mã hàng', 'Tên hàng', 'Batch Number', 'Số lượng', 'Lý do hủy', 'Ghi chú']);
    const start = sh.getLastRow() + 1;
    safe_(() => { sh.getRange(start, 3, rows.length, 1).setNumberFormat('@'); });
    sh.getRange(start, 1, rows.length, 9).setValues(rows);
  } finally { lock.releaseLock(); }
  return { saved: rows.length, time: ts };
}

/* ---------- SOẠN HÀNG: TFO (nhận hàng) + Order dạng bảng dọc ---------- */
function readTfo_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_TFO);
  if (!sh || sh.getLastRow() < 2) throw new Error('Sheet TFO chưa có dữ liệu. Admin cần dán dữ liệu TFO vào file.');
  const v = sh.getDataRange().getValues();
  const c = { item: headerIndex_(v[0], ['item number']), batch: headerIndex_(v[0], ['batch number']),
              ship: headerIndex_(v[0], ['shipped quantity']), spec: headerIndex_(v[0], ['spec']), name: headerIndex_(v[0], ['product name']) };
  if (c.item === -1 || c.batch === -1 || c.ship === -1) throw new Error('Sheet TFO thiếu cột Item number / Batch number / Shipped quantity.');
  return { sh: sh, v: v, c: c };
}
function readOrder_() {
  const sh = appSheet_(SH_ORDER, ORDER_HEADERS);
  const v = sh.getDataRange().getValues();
  const h = v[0] || [];
  const c = { cust: headerIndex_(h, ['khách hàng', 'đơn hàng', 'customer']), item: headerIndex_(h, ['item number', 'mã hàng']),
              name: headerIndex_(h, ['product name', 'tên hàng']), batch: headerIndex_(h, ['batch number', 'batch']),
              qty: headerIndex_(h, ['sl đặt', 'số lượng', 'quantity']), done: headerIndex_(h, ['đã soạn']), left: headerIndex_(h, ['còn lại']) };
  if (c.cust === -1 || c.item === -1 || c.batch === -1 || c.qty === -1) throw new Error('Sheet Order cần các cột: Khách hàng, Item number, Batch number, SL đặt.');
  if (c.done === -1 || c.left === -1) {   // tự thêm cột Đã soạn / Còn lại nếu admin chưa có
    let w = sh.getLastColumn();
    if (c.done === -1) sh.getRange(1, ++w).setValue('Đã soạn');
    if (c.left === -1) sh.getRange(1, ++w).setValue('Còn lại');
    return readOrder_();
  }
  const rows = [];
  for (let r = 1; r < v.length; r++) {
    const cust = String(v[r][c.cust]).trim(), item = String(v[r][c.item]).trim();
    if (!cust || !item) continue;
    const qty = num_(v[r][c.qty]), done = num_(v[r][c.done]);
    rows.push({ row: r + 1, cust: cust, item: item, name: c.name !== -1 ? String(v[r][c.name]).trim() : '', batch: String(v[r][c.batch]).trim(),
                qty: qty, done: done, left: Math.max(0, qty - done) });
  }
  return { sh: sh, c: c, rows: rows };
}
function pickLog_(u, rows) {
  if (!rows.length) return;
  const sh = appSheet_(SH_PICK_LOG, PICK_LOG_HEADERS);
  const start = sh.getLastRow() + 1;
  safe_(() => { sh.getRange(start, 5, rows.length, 3).setNumberFormat('@'); });
  sh.getRange(start, 1, rows.length, 8).setValues(rows.map(r => [new Date(), u.username, u.name].concat(r)));
}

function pickSearch(token, itemNumber) {
  requireFeature_(token, 'soanhang');
  const t = readTfo_(), k = key_(itemNumber), out = [];
  for (let r = 1; r < t.v.length; r++) {
    if (key_(t.v[r][t.c.item]) !== k) continue;
    out.push({ batch: String(t.v[r][t.c.batch]).trim(), avail: num_(t.v[r][t.c.ship]),
               spec: t.c.spec !== -1 ? num_(t.v[r][t.c.spec]) : 0, name: t.c.name !== -1 ? String(t.v[r][t.c.name]) : '' });
  }
  if (!out.length) throw new Error('Mã ' + itemNumber + ' không có trong TFO.');
  return out;
}

/** Xác nhận pick: trừ TFO, phân bổ cho khách có SL order bằng / gần bằng SL pick; dư thì ghi HÀNG DƯ */
function pickConfirm(token, itemNumber, allocs) {
  const u = requireFeature_(token, 'soanhang');
  allocs = (allocs || []).map(a => ({ batch: String(a.batch || '').trim(), qty: num_(a.qty) })).filter(a => a.batch && a.qty > 0);
  if (!allocs.length) throw new Error('Bạn chưa nhập số lượng pick cho batch nào.');
  const k = key_(itemNumber);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const t = readTfo_(), o = readOrder_();
    const tfoUpd = [], ordUpd = {}, result = [], log = [];
    allocs.forEach(a => {
      const bk = key_(a.batch);
      // 1) trừ TFO
      let need = a.qty;
      for (let r = 1; r < t.v.length && need > 0; r++) {
        if (key_(t.v[r][t.c.item]) !== k || key_(t.v[r][t.c.batch]) !== bk) continue;
        const have = num_(t.v[r][t.c.ship]); if (have <= 0) continue;
        const d = Math.min(have, need);
        t.v[r][t.c.ship] = have - d; tfoUpd.push([r + 1, have - d]); need -= d;
      }
      if (need > 0) throw new Error('Lô ' + a.batch + ' trong TFO không đủ: bạn pick ' + a.qty + ' nhưng TFO chỉ còn ' + (a.qty - need) + '.');
      // 2) phân bổ cho Order
      const lines = o.rows.filter(x => key_(x.item) === k && key_(x.batch) === bk);
      if (!lines.length) throw new Error('Không tìm thấy mã ' + itemNumber + ' batch ' + a.batch + ' trong danh sách đặt hàng (Order).');
      // Chia cho khách có số lượng order BẰNG hoặc GẦN BẰNG số đang pick:
      //  1) ưu tiên dòng có SL còn thiếu = SL pick, nếu không có thì dòng lớn nhất mà vẫn ≤ SL pick (gần bằng nhất);
      //  2) nếu mọi dòng đều lớn hơn SL pick → giao cho dòng có SL gần nhất (nhỏ nhất);
      //  lặp lại với phần còn lại; dư sau khi đủ hết các đơn → HÀNG DƯ. Bằng nhau thì ưu tiên dòng ở trên.
      let rem = a.qty;
      while (rem > 0) {
        const open = lines.filter(x => x.left > 0);
        if (!open.length) break;
        let x = open.filter(l => l.left <= rem).sort((p, q) => q.left - p.left || p.row - q.row)[0];
        if (!x) x = open.sort((p, q) => p.left - q.left || p.row - q.row)[0];
        const give = Math.min(x.left, rem);
        x.done += give; x.left -= give; rem -= give; ordUpd[x.row] = x;
        result.push({ batch: a.batch, cust: x.cust, qty: give });
        log.push(['Pick & phân bổ', itemNumber, a.batch, x.cust, give]);
      }
      if (rem > 0) { result.push({ batch: a.batch, cust: SURPLUS_NAME, qty: rem }); log.push(['Pick & phân bổ', itemNumber, a.batch, SURPLUS_NAME, rem]); }
    });
    tfoUpd.forEach(x => t.sh.getRange(x[0], t.c.ship + 1).setValue(x[1]));
    Object.keys(ordUpd).forEach(r => { const x = ordUpd[r]; o.sh.getRange(x.row, o.c.done + 1).setValue(x.done); o.sh.getRange(x.row, o.c.left + 1).setValue(x.left); });
    pickLog_(u, log);
    SpreadsheetApp.flush();
    return result;
  } finally { lock.releaseLock(); }
}

function pickOrders(token) {
  requireFeature_(token, 'soanhang');
  const o = readOrder_(), map = {}, order = [];
  o.rows.forEach(x => { if (!map[x.cust]) { map[x.cust] = []; order.push(x.cust); } map[x.cust].push(x); });
  const pending = [], done = [];
  order.forEach(cu => {
    const lines = map[cu], open = lines.filter(x => x.left > 0);
    if (open.length) pending.push({ cust: cu, lines: open.map(x => ({ row: x.row, item: x.item, name: x.name, batch: x.batch, left: x.left, qty: x.qty })) });
    else done.push({ cust: cu, count: lines.length, qty: lines.reduce((s, x) => s + x.qty, 0) });
  });
  return { pending: pending, done: done };
}

/** Soạn bổ sung cho 1 khách: cộng thêm vào cột Đã soạn của các dòng được chọn */
function pickComplete(token, cust, items) {
  const u = requireFeature_(token, 'soanhang');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const o = readOrder_(), log = [];
    (items || []).forEach(it => {
      const x = o.rows.find(r => r.row === Number(it.row));
      const q = num_(it.qty);
      if (!x || x.cust !== cust || q <= 0) return;
      const give = Math.min(q, x.left);
      if (give <= 0) return;
      x.done += give; x.left -= give;
      o.sh.getRange(x.row, o.c.done + 1).setValue(x.done);
      o.sh.getRange(x.row, o.c.left + 1).setValue(x.left);
      log.push(['Soạn bổ sung', x.item, x.batch, cust, give]);
    });
    if (!log.length) throw new Error('Không có dòng nào được cập nhật.');
    pickLog_(u, log);
    return log.length;
  } finally { lock.releaseLock(); }
}

function pickHistory(token, q) {
  requireFeature_(token, 'soanhang');
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_PICK_LOG);
  if (!sh || sh.getLastRow() < 2) return [];
  const last = sh.getLastRow(), start = Math.max(2, last - 3000);
  const v = sh.getRange(start, 1, last - start + 1, 8).getValues();
  q = String(q || '').trim().toLowerCase();
  const out = [];
  for (let i = v.length - 1; i >= 0 && out.length < 200; i--) {
    const r = v[i];
    if (q && [r[4], r[5], r[6], r[3]].join(' ').toLowerCase().indexOf(q) === -1) continue;
    out.push({ time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM HH:mm') : String(r[0]), user: String(r[2] || r[1]),
               action: String(r[3]), item: String(r[4]), batch: String(r[5]), cust: String(r[6]), qty: num_(r[7]) });
  }
  return out;
}

/* =====================================================================
 *  BÀN GIAO CHỨNG TỪ  (sheet "Hand Over" trong file Ân Nam Nha Trang)
 *  - Mỗi mã quét = 1 dòng. "Yêu cầu hoàn lại" → trạng thái "Chờ hoàn lại" (hiện ở mục Chứng từ chờ hoàn trả của người nhận).
 *  - Khi người nhận bàn giao NGƯỢC lại đúng mã đó cho người gửi → dòng cũ chuyển "Đã hoàn lại".
 * ===================================================================== */
const SH_HANDOVER = 'Hand Over';
const HO_HEADERS = ['Thời gian', 'Người thao tác', 'Giao từ (username)', 'Giao từ', 'Giao cho (username)', 'Giao cho',
                    'Mã chứng từ', 'Yêu cầu hoàn lại', 'Trạng thái', 'Hoàn lại lúc', 'Ghi chú', 'Đã nhận lúc'];
const HO_PENDING = 'Chờ hoàn lại', HO_RETURNED = 'Đã hoàn lại', HO_NOREQ = 'Không yêu cầu';
// Cột L "Đã nhận lúc": người nhận bấm "Đã nhận" trong app. Còn trống thì app nhắc (pop-up) mỗi lần mở.
// Chỉ nhắc các lần bàn giao từ ngày này (bàn giao cũ hơn coi như đã nhận, để không nhắc tràn lan).
const HO_ACK_FROM = '2026-12-01';
/** Sheet Hand Over, bảo đảm có cột L "Đã nhận lúc" (sheet cũ chỉ có 11 cột) */
function hoSheet_() {
  const sh = appSheet_(SH_HANDOVER, HO_HEADERS), n = HO_HEADERS.length;
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  const h = sh.getRange(1, n);
  if (!String(h.getValue()).trim()) {
    h.setValue(HO_HEADERS[n - 1]);
    safe_(() => h.setFontWeight('bold').setBackground('#24573c').setFontColor('#ffffff'));
  }
  return sh;
}
const hoRows_ = sh => sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, HO_HEADERS.length).getValues() : [];
/** Chứng từ người khác bàn giao cho tôi mà tôi chưa bấm "Đã nhận" */
function hoUnacked_(u, v) {
  const me = key_(u.username), from = new Date(HO_ACK_FROM + 'T00:00:00+07:00').getTime(), out = [];
  v.forEach((r, i) => {
    if (key_(r[4]) !== me || String(r[11] || '').trim() || String(r[8]) === HO_RETURNED) return;
    if (!(r[0] instanceof Date) || r[0].getTime() < from) return;
    out.push({ row: i + 2, code: String(r[6]), from: String(r[2]), fromName: String(r[3]), ret: String(r[7]) === 'Có',
               time: Utilities.formatDate(r[0], 'GMT+7', 'dd/MM/yyyy HH:mm'), days: Math.floor((Date.now() - r[0].getTime()) / 86400000),
               note: String(r[10] || '') });
  });
  return out.reverse();
}
/** Người nhận xác nhận "Đã nhận". list = [{ row, code }] hoặc 'all' (mọi chứng từ đang chờ xác nhận của tôi) */
function hoAck(token, list) {
  const u = requireUser_(token);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = hoSheet_(), v = hoRows_(sh), now = new Date();
    const want = list === 'all' ? hoUnacked_(u, v) : (list || []);
    let n = 0;
    want.forEach(it => {
      const r = v[+it.row - 2];
      if (!r || key_(r[4]) !== key_(u.username) || key_(r[6]) !== key_(it.code) || String(r[11] || '').trim()) return;
      const c = sh.getRange(+it.row, 12); c.setValue(now); safe_(() => c.setNumberFormat('dd/MM/yyyy HH:mm:ss'));
      r[11] = now; n++;
    });
    return { acked: n, unacked: hoUnacked_(u, v) };
  } finally { lock.releaseLock(); }
}

/** Danh sách nhân viên đang hoạt động (để chọn Giao từ / Giao cho) */
function listStaff(token) {
  requireUser_(token);
  const v = getUserSheet_().getDataRange().getValues();
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const un = String(v[i][0]).trim();
    if (!un || !isActive_(v[i][6])) continue;
    out.push({ u: un, name: String(v[i][2]).trim() || un });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}
function staffMap_() {
  const m = {};
  const v = getUserSheet_().getDataRange().getValues();
  for (let i = 1; i < v.length; i++) { const un = String(v[i][0]).trim(); if (un) m[un.toLowerCase()] = { u: un, name: String(v[i][2]).trim() || un }; }
  return m;
}

function writeHandOver_(u, list, results) {
  const sh = hoSheet_();
  const staff = staffMap_();
  const last = sh.getLastRow();
  const v = last >= 2 ? sh.getRange(2, 1, last - 1, HO_HEADERS.length).getValues() : [];
  const rows = [], updates = [];
  list.forEach(it => {
    const from = staff[String(it.from || u.username).toLowerCase()], to = staff[String(it.to).toLowerCase()];
    if (!from || !to) return results[it.id] = { id: it.id, result: 'Error', message: 'Chưa chọn đúng người giao / người nhận' };
    if (from.u.toLowerCase() === to.u.toLowerCase()) return results[it.id] = { id: it.id, result: 'Error', message: 'Người giao và người nhận trùng nhau' };
    const code = key_(it.code);
    // Trùng: cùng mã, cùng người giao → người nhận, vẫn đang chờ hoàn lại
    const dup = v.some(r => key_(r[6]) === code && String(r[8]) === HO_PENDING &&
                            key_(r[2]) === key_(from.u) && key_(r[4]) === key_(to.u));
    if (dup || rows.some(r => key_(r[6]) === code && key_(r[2]) === key_(from.u) && key_(r[4]) === key_(to.u)))
      return results[it.id] = { id: it.id, result: 'Duplicate', message: 'Chứng từ này đã bàn giao cho ' + to.name + ', đang chờ hoàn lại' };
    // Hoàn trả: người nhận trước đây (from) giao lại cho người gửi (to)
    let returned = false;
    v.forEach((r, i) => {
      if (key_(r[6]) === code && String(r[8]) === HO_PENDING && key_(r[4]) === key_(from.u) && key_(r[2]) === key_(to.u)) {
        r[8] = HO_RETURNED; r[9] = scanTime_(it.ts); updates.push(i); returned = true;
      }
    });
    rows.push([scanTime_(it.ts), u.name, from.u, from.name, to.u, to.name, String(it.code).trim(),
               it.ret ? 'Có' : 'Không', it.ret ? HO_PENDING : HO_NOREQ, '', (returned ? 'Hoàn trả chứng từ. ' : '') + (it.note || ''), '']);
    results[it.id] = { id: it.id, result: 'Success', message: returned ? 'Đã hoàn trả cho ' + to.name : '' };
  });
  updates.forEach(i => sh.getRange(i + 2, 9, 1, 2).setValues([[v[i][8], v[i][9]]]));
  if (!rows.length) return;
  const start = sh.getLastRow() + 1;
  safe_(() => sh.getRange(start, 7, rows.length, 1).setNumberFormat('@'));
  safe_(() => sh.getRange(start, 1, rows.length, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
  sh.getRange(start, 1, rows.length, HO_HEADERS.length).setValues(rows);
}

/** Chứng từ chờ hoàn trả: mine = tôi đang giữ (phải trả lại), waiting = tôi đã giao, đang chờ người khác trả */
/* ---------- Thông tin đơn hàng cho thẻ chứng từ bàn giao: tên khách hàng + số tiền ----------
 * Thứ tự: sổ Công nợ (Tên KH, Số tiền) → BC Giao hang (tên KH) + Sales amount × 1.08 (số tham khảo, est = true).
 * Mã không giống mã đơn và không có trong sổ = chứng từ khác (order = false), giữ cách hiển thị cũ.
 * Kết quả lưu CacheService 6 giờ theo từng mã để không đọc lại các sheet lớn mỗi lần mở. */
const HO_ORDER_RX = /^(AFF|AGM|RWH)[A-Z0-9\-\/]*$/;
function hoInfo_(codes) {
  const out = {}, cache = CacheService.getScriptCache(), ck = k => 'hoi1_' + Utilities.base64EncodeWebSafe(k).slice(0, 200);
  const want = {};
  codes.forEach(c => { const k = key_(c); if (k && !(k in want)) want[k] = true; });
  const keys = Object.keys(want);
  if (!keys.length) return out;
  const hit = cache.getAll(keys.map(ck));
  const miss = keys.filter(k => { const h = hit[ck(k)]; if (h) out[k] = JSON.parse(h); return !h; });
  if (!miss.length) return out;
  const found = {};
  // 1) Sổ Công nợ: A Mã đơn · C Tên KH · G Số tiền · H Nguồn số tiền
  const need = {}; miss.forEach(k => need[k] = true);
  safe_(() => debtLedger_().forEach(r => {
    const k = key_(r[0]); if (!need[k] || found[k]) return;
    const amt = num_(r[6]);
    found[k] = { order: true, cust: cleanVal_(r[2]), amt: amt || 0, est: !!amt && !debtExact_(r) };
  }));
  // 2) Mã đơn chưa có trong sổ (hoặc thiếu tên/số tiền): BC Giao hang + Sales amount
  const rest = miss.filter(k => HO_ORDER_RX.test(k) && (!found[k] || !found[k].cust || !found[k].amt));
  if (rest.length) {
    safe_(() => {
      const rep = reportIndex_(), c = rep.col, byKey = {};
      Object.keys(rep.map).forEach(so => byKey[key_(so)] = rep.map[so]);
      rest.forEach(k => {
        const r = byKey[k]; if (!r) return;
        const f = found[k] = found[k] || { order: true, cust: '', amt: 0, est: false };
        if (!f.cust) f.cust = cleanVal_(r[c['Customer name']]);
      });
    });
    const noAmt = {}; rest.forEach(k => { if (!found[k] || !found[k].amt) noAmt[k] = true; });
    if (Object.keys(noAmt).length) safe_(() => {
      const m = debtSalesAmounts_(noAmt);
      Object.keys(m).forEach(k => { const f = found[k] = found[k] || { order: true, cust: '', amt: 0, est: false }; f.amt = m[k]; f.est = true; });
    });
  }
  const put = {};
  miss.forEach(k => {
    const f = found[k] || { order: HO_ORDER_RX.test(k), cust: '', amt: 0, est: false };
    out[k] = f;
    if (found[k] && f.cust && f.amt) put[ck(k)] = JSON.stringify(f);   // chỉ lưu khi đã đủ thông tin
  });
  if (Object.keys(put).length) safe_(() => cache.putAll(put, 21600));
  return out;
}

/** opt.info = true: kèm tên KH + số tiền cho các mã đơn hàng (màn hình Chứng từ). Ô đếm trên trang chủ không cần. */
function docsPending(token, opt) {
  const u = requireUser_(token);
  const mine = [], waiting = [];
  const sh = hoSheet_(), v = hoRows_(sh), me = key_(u.username);
  const ackT = x => x instanceof Date ? Utilities.formatDate(x, 'GMT+7', 'dd/MM HH:mm') : String(x || '').trim();
  v.forEach((r, i) => {
    if (String(r[8]) !== HO_PENDING) return;
    const t = r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM/yyyy HH:mm') : String(r[0]);
    const days = r[0] instanceof Date ? Math.floor((Date.now() - r[0].getTime()) / 86400000) : 0;
    if (key_(r[4]) === me) mine.push({ row: i + 2, code: String(r[6]), from: String(r[2]), fromName: String(r[3]), time: t, days: days, note: String(r[10] || '') });
    if (key_(r[2]) === me) waiting.push({ code: String(r[6]), to: String(r[4]), toName: String(r[5]), time: t, days: days, note: String(r[10] || ''), ack: ackT(r[11]) });
  });
  const res = { mine: mine.reverse(), waiting: waiting.reverse(), unacked: hoUnacked_(u, v) };
  if (opt && opt.info) {
    const all = res.mine.concat(res.waiting, res.unacked), inf = hoInfo_(all.map(x => x.code));
    all.forEach(x => Object.assign(x, inf[key_(x.code)] || { order: false }));
  }
  return res;
}

/* =====================================================================
 *  CÔNG NỢ
 *  - "KH Cong no": danh sách khách hàng (admin import file Payment term: Customer Account | Customer Name |
 *     invoice account | Sales in charge | Payment term | Balance due).
 *  - "Cong no": mỗi đơn ĐÃ GIAO = 1 dòng (tự cập nhật từ BC Giao hang / BCGH Data).
 *  - "So tien thuc te": nguồn số tiền thực tế (Mã đơn | Số tiền) – nếu có thì luôn ưu tiên, không có mới lấy "Sales amount".
 *  - Hạn thu: COD/TBD thu ngay; N7/N15/N20 = ngày giao + 7/15/20 ngày, nhắc trước 2 ngày.
 * ===================================================================== */
const SH_DEBT_CUST = 'KH Cong no', SH_DEBT = 'Cong no', SH_DEBT_AMT = 'So tien thuc te';
const DEBT_HEADERS = ['Mã đơn', 'Mã KH', 'Tên KH', 'Sale phụ trách', 'Payment term', 'Ngày giao', 'Số tiền', 'Nguồn số tiền',
                      'Hạn thu', 'Ngày nhắc', 'Trạng thái', 'Cập nhật bởi', 'Cập nhật lúc', 'Ghi chú', 'Đã thu', 'Sale thu nợ', 'YC thu nợ lúc'];
// Cột Q "YC thu nợ lúc": lúc kế toán Gửi YC thu nợ (không đổi khi Lưu thay đổi số tiền / đã thu) – dùng để nhắc quá hạn.
// Cột P "Sale thu nợ": chỉ dùng cho đơn KHÔNG có Sale phụ trách – kế toán chọn sale đi thu khi Gửi YC thu nợ.
// "Có sale phụ trách" = cột D khớp tên 1 tài khoản vai trò sale đang hoạt động trong sheet User (theo anh John 05/12/2026).
// Cột D trống hoặc là tên không có trong danh sách user sale → coi như chưa có sale, kế toán được chọn sale thu nợ.
// Đơn đã có Sale phụ trách thì luôn theo sale đó (không đổi được). Cột D vẫn do đồng bộ BC ghi lại như cũ.
let DEBT_SALES_MEMO_ = null;
const debtSaleUsers_ = () => DEBT_SALES_MEMO_ || (DEBT_SALES_MEMO_ = activeUsers_().filter(x => x.role === 'sale').map(x => x.name));
// Tài khoản sale khớp cột D: trùng đủ họ tên; hoặc cột D chỉ là tên gọi 1 chữ (VD "Duy") và đúng 1 tài khoản sale có tên gọi đó.
// Không còn so ngược "tên tài khoản 1 chữ khớp tên cuối cột D" (theo anh John 10/12/2026): tài khoản sale tên ngắn "Hùng"
// từng làm mọi đơn có cột D "... Hùng" bị coi là có sale, kế toán không thấy ô chọn người thu nợ.
const debtOwnerOf_ = r => {
  const d = normName_(r[3]); if (!d) return '';
  const users = debtSaleUsers_();
  const exact = users.find(n => normName_(n) === d); if (exact) return exact;
  if (d.indexOf(' ') !== -1) return '';
  const m = users.filter(n => normName_(n).split(' ').pop() === d);
  return m.length === 1 ? m[0] : '';
};
const debtOwnerOk_ = r => !!debtOwnerOf_(r);
const debtColl_ = r => debtOwnerOk_(r) ? '' : String(r[15] || '').trim();                  // sale thu nợ (chỉ khi chưa có sale)
const debtSale_ = r => debtColl_(r) || String(r[3] || '').trim();                            // người thu: sale phụ trách / sale thu nợ
const debtMine_ = (u, r) => { const c = debtColl_(r), d = String(r[3] || '').trim(); return c ? isMine_(u, c) : !!d && isMine_(u, d); };
// Số tiền "chính xác" = kế toán nhập (Thực tế) hoặc lấy từ DS nợ phải thu do kế toán import. Sales amount chỉ để tham khảo.
const debtExact_ = r => r[7] === 'Thực tế' || r[7] === 'File nợ phải thu';
// Hoàn thành = thu ít nhất đủ Số tiền; nếu khách trả dư thì giữ số Đã thu thật (Còn lại âm = trả dư)
const debtPaid_ = r => String(r[10]) === 'Hoàn thành' ? Math.max(num_(r[6]), num_(r[14])) : num_(r[14]);
const DEBT_GROUPS = ['COD', 'TBD', 'N7', 'N15', 'N20'];
const DEBT_DAYS = { COD: 0, TBD: 0, N7: 7, N15: 15, N20: 20 };
const DEBT_REMIND_BEFORE = 2;
const DEBT_START_DATE = '2026-11-01'; // chỉ tính các đơn giao từ ngày này trở đi (cố định)
const DEBT_SYNC_MIN = 10;            // tự cập nhật đơn mới tối đa 10 phút / lần
const DEBT_ST = { WAIT: 'Chờ thu', ASK: 'Yêu cầu thu nợ', DONE: 'Hoàn thành', DEL: 'Đã xóa khỏi danh sách' };
const DEBT_EDIT_ROLES = ['admin', 'accountant'];

/* ---------- Danh sách đơn nợ phải thu TRƯỚC 01/11/2026 (admin import) ----------
 * Đơn có trong danh sách này luôn được theo dõi/nhắc nợ như bình thường, dù giao trước 01/11/2026,
 * dù không tìm thấy trong BC Giao hang / BCGH Data (khi đó lấy thông tin từ chính file import). */
const SH_DEBT_OPEN = 'Don no phai thu';
const SRC_OPEN = 'File nợ phải thu';
function findCol_(head, names, used) {
  used = used || {};
  const h = head.map(x => normName_(x));
  for (const n of names) { const i = h.findIndex((x, j) => !used[j] && x === normName_(n)); if (i !== -1) return i; }
  for (const n of names) { const k = normName_(n); if (k.length < 4) continue; const i = h.findIndex((x, j) => !used[j] && x && x.indexOf(k) !== -1); if (i !== -1) return i; }
  return -1;
}
/** Số tiền kiểu VN "2.000.000" / "1.250.000,5" hoặc kiểu Anh "2,000,000.00" */
function numAny_(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/[^\d.,\-]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return Number(s) || 0;
}
const OPEN_COLS = {
  so:   ['Sales order', 'Mã đơn', 'Mã đơn hàng', 'Số đơn hàng', 'Số đơn', 'SO', 'Order'],
  acc:  ['Customer account', 'Mã KH', 'Mã khách hàng', 'Customer', 'Account'],
  name: ['Customer name', 'Tên KH', 'Tên khách hàng', 'Khách hàng', 'Name'],
  sale: ['Sales in charge', 'Sales responsible', 'Sale phụ trách', 'Sale', 'Nhân viên'],
  date: ['Delivery date', 'Ngày giao', 'Ngày giao hàng', 'Invoice date', 'Ngày hóa đơn', 'Date', 'Ngày'],
  amt:  ['Balance due', 'Số tiền nợ', 'Số tiền còn lại', 'Còn lại', 'Remaining', 'Balance', 'Amount', 'Số tiền', 'Sales amount'],
  note: ['Ghi chú', 'Note', 'Comment']
};
function termOf_(cust, acc, inv) {
  const c = cust[key_(acc)] || (inv ? Object.keys(cust).map(k => cust[k]).find(x => key_(x.inv) === key_(inv) && x.term) : null);
  return c || null;
}
/* ---------- Ngày tháng cho công nợ: luôn tính theo NGÀY Việt Nam (GMT+7), không phụ thuộc múi giờ của script ----------
 * Đọc được: ô kiểu Ngày (Date) • số serial của Sheets • "dd/MM/yyyy" • "MM/dd/yyyy" (kiểu Mỹ) • "yyyy-MM-dd" • có/không kèm giờ.
 * Chuỗi mơ hồ (VD 02/11/2026): xét cả cột – cột có ngày >12 ở vị trí đầu là dd/MM, ở vị trí thứ 2 là MM/dd (dateOrder_).
 * Không xác định được thì mặc định dd/MM; chỉ đổi sang MM/dd nếu dd/MM rơi vào tương lai còn MM/dd thì không. */
function dateOrder_(values) {
  let dm = 0, md = 0;
  values.forEach(v => {
    if (v instanceof Date || typeof v === 'number') return;
    const m = String(v == null ? '' : v).trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/);
    if (!m) return;
    if (+m[1] > 12 && +m[2] <= 12) dm++; else if (+m[2] > 12 && +m[1] <= 12) md++;
  });
  return dm > md ? 'dm' : md > dm ? 'md' : '';
}
const VN_MS = 7 * 3600000, DAY_MS = 86400000;
function vnDate_(y, mo, d) {                      // 12h trưa giờ VN của ngày y-mo-d
  if (!(y > 1900 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const x = new Date(Date.UTC(y, mo - 1, d, 5));
  return x.getUTCMonth() === mo - 1 ? x : null;   // loại 31/02, 31/04...
}
function toDate_(v, order) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(v) * DAY_MS + 5 * 3600000) : null;
  const s = String(v == null ? '' : v).trim(); if (!s) return null;
  let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return vnDate_(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const dm = vnDate_(y, b, a), md = vnDate_(y, a, b);      // dm = dd/MM, md = MM/dd
    if (dm && md) {
      if (order === 'md') return md;
      if (order === 'dm') return dm;
      const lim = Date.now() + 2 * DAY_MS; return dm.getTime() > lim && md.getTime() <= lim ? md : dm;
    }
    return dm || md;
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) return toDate_(Number(s));
  const d = new Date(s); return isNaN(d.getTime()) ? null : d;
}
const dayNo_ = d => Math.floor((d.getTime() + VN_MS) / DAY_MS);          // số thứ tự ngày theo giờ VN
const dayDate_ = n => new Date(n * DAY_MS + 5 * 3600000);                 // ngày (12h trưa VN) từ số thứ tự
const DEBT_START_NO = dayNo_(new Date(DEBT_START_DATE + 'T12:00:00+07:00'));
/** Đơn giao từ ngày DEBT_START_DATE trở đi? null = không đọc được ngày (không tự loại để tránh sót) */
/** Đơn hàng sample marketing (ký tự 4-5 của mã đơn là "TO", VD AFFTO…, RWHTO…): không đưa vào công nợ */
const debtSample_ = so => key_(so).substr(3, 2) === 'TO';
function debtDayOk_(v) { const d = toDate_(v); return d ? dayNo_(d) >= DEBT_START_NO : null; }
function dueOf_(term, delivered) {
  if (!delivered) return { due: '', remind: '' };
  const n = DEBT_DAYS[term], d0 = dayNo_(delivered);
  if (n === undefined || !n) return { due: dayDate_(d0), remind: dayDate_(d0) };     // COD / TBD / chưa có điều khoản: thu ngay
  return { due: dayDate_(d0 + n), remind: dayDate_(d0 + n - DEBT_REMIND_BEFORE) };
}
const isDelivered_ = v => normName_(v) === 'da giao';      // so sánh không phân biệt dấu/khoảng trắng/kiểu gõ Unicode

/** Số tiền: ưu tiên sheet "So tien thuc te" (nguồn khác), sau đó "Sales amount" trong Orders / AFF / AKD / AGM */
function debtActualAmounts_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_AMT);
  const m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => {
    const k = key_(r[0]); if (k && String(r[1]).trim() !== '') m[k] = num_(r[1]);
  });
  return m;
}
/** Sales amount theo tiền tố mã đơn (file BAO CAO GIAO HANG): AFF… → sheet AFF · AGM… → sheet AGM · RWH… → sheet AKD.
 *  Không thấy ở sheet đúng tiền tố thì tìm thêm ở các sheet còn lại và Orders (phòng khi đơn bị chuyển sheet). */
const SALES_SHEET_BY_PREFIX = { AFF: 'AFF', AGM: 'AGM', RWH: 'AKD' };
const SALES_AMT_FACTOR = 1.08;   // Sales amount (chưa thuế) × 1.08 → số tiền nợ gần đúng
function debtSalesAmounts_(want) {
  const m = {}, cache = {};
  const ss = SpreadsheetApp.openById(DATA_SS_ID);
  const load = name => {
    if (cache[name] !== undefined) return cache[name];
    const sh = ss.getSheetByName(name), idx = {};
    if (sh && sh.getLastRow() >= 2) {
      const v = sh.getDataRange().getValues();
      // Chỉ lấy "Sales amount" (KHÔNG dùng "Total amount" vì số trong báo cáo không đúng)
      const cSo = headerIndex_(v[0], ['sales order']), cAmt = headerIndex_(v[0], ['sales amount']);
      if (cSo !== -1 && cAmt !== -1) for (let i = 1; i < v.length; i++) {
        const k = key_(v[i][cSo]); if (!k || idx[k]) continue;
        const a = numAny_(v[i][cAmt]);
        if (a) idx[k] = Math.round(a * SALES_AMT_FACTOR);
      }
    }
    return (cache[name] = idx);
  };
  const keys = Object.keys(want);
  keys.forEach(k => { const s = SALES_SHEET_BY_PREFIX[k.slice(0, 3)]; if (s && load(s)[k]) m[k] = load(s)[k]; });
  ['AFF', 'AGM', 'AKD', 'Orders'].forEach(name => {
    const miss = keys.filter(k => !(k in m)); if (!miss.length) return;
    const idx = load(name); miss.forEach(k => { if (idx[k]) m[k] = idx[k]; });
  });
  return m;
}
const cleanVal_ = v => { const s = String(v == null ? '' : v).trim(); return /^\*+$/.test(s) || /^#(N\/A|REF!|VALUE!)/.test(s) ? '' : s; };   // "***" = dữ liệu chưa tải xong

/* ---------- Đọc ngày theo ĐÚNG kiểu của từng cột (đã xác nhận) ----------
 *  • Delivery date (ngày giao)        : kiểu Việt  dd/mm/yyyy  (kể cả "dd/mm/yy - HH:mm")
 *  • Created date and time (ngày tạo) : kiểu Mỹ    mm/dd/yyyy
 *  Ô đã là kiểu Ngày của Google Sheets: ngày giao giữ nguyên; ngày tạo có thể đã bị Sheets (cài đặt Việt Nam) tự đổi sai
 *  khi dán dữ liệu kiểu Mỹ (VD "6/11/2026" = 11/6 bị thành 6/11) → ngày tạo chỉ dùng để LOẠI đơn khi mọi cách hiểu đều quá cũ. */
function parseFixed_(v, order) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const s = String(v == null ? '' : v).trim();
  if (!s || /^\*+$/.test(s)) return null;
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(s)) return toDate_(v);
  let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return vnDate_(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/);
  if (!m) return null;
  const a = +m[1], b = +m[2], y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  return order === 'md' ? vnDate_(y, a, b) : vnDate_(y, b, a);
}
function createdCands_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) {
    const p = Utilities.formatDate(v, 'GMT+7', 'yyyy-M-d').split('-').map(Number);
    const sw = p[2] <= 12 ? vnDate_(p[0], p[2], p[1]) : null;          // có thể đã bị đảo ngày/tháng
    return sw && dayNo_(sw) !== dayNo_(v) ? [v, sw] : [v];
  }
  const d = parseFixed_(v, 'md');
  return d ? [d] : [];
}
/** Lượt quét "Đã giao" trong Log Detail (thời gian máy ghi, luôn chính xác): mã đơn → ngày quét đầu tiên */
function logGiaoDates_(since) {
  const m = {};
  try {
    readLogSince_(since).forEach(r => {
      if (String(r[4]).trim() !== SCAN_STATUS.GIAO) return;
      const k = key_(r[2]); if (!k) return;
      if (!m[k] || r[0].getTime() < m[k].getTime()) m[k] = r[0];
    });
  } catch (e) {}
  return m;
}

/**
 * Quyết định 1 dòng báo cáo giao hàng có thuộc diện công nợ không (đơn giao từ 01/11/2026).
 * KHÔNG SÓT ĐƠN: chỉ loại khi chắc chắn giao trước 01/11; chưa chắc thì vẫn đưa vào + ghi chú để kế toán kiểm tra.
 *  → { inc: bool, date: Date|'', note: '' }
 */
function debtDecide_(rawDel, rawCre, logD, today) {
  const S = DEBT_START_NO;
  const de = parseFixed_(rawDel, 'dm');                       // ngày giao: kiểu Việt
  if (de) {
    if (dayNo_(de) > today) return { inc: true, date: de, note: 'Ngày giao "' + String(rawDel).trim() + '" ở tương lai – kiểm tra lại' };
    return { inc: dayNo_(de) >= S, date: de, note: '' };
  }
  if (logD) return { inc: dayNo_(logD) >= S, date: logD, note: 'Ngày giao theo lượt quét "Đã giao"' };
  const cc = createdCands_(rawCre);                          // không có ngày giao → xem ngày tạo đơn (kiểu Mỹ)
  if (cc.length && cc.every(d => dayNo_(d) < S - 7)) return { inc: false, date: '', note: '' };
  return { inc: true, date: '', note: 'Không có ngày giao – cần kiểm tra' };
}

/** Đưa đơn đã giao mới vào sheet Cong no, làm mới thông tin/số tiền/ngày giao. Chạy tối đa DEBT_SYNC_MIN phút / lần. */
function debtSync_(force) {
  const props = PropertiesService.getScriptProperties();
  const lastAt = Number(props.getProperty('DEBT_SYNC_AT') || 0);
  if (!force && Date.now() - lastAt < DEBT_SYNC_MIN * 60000) return;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = debtSheet_();      // thêm cột "Đã thu", "Sale thu nợ" cho sheet cũ
    const last = sh.getLastRow();
    let v = last >= 2 ? sh.getRange(2, 1, last - 1, DEBT_HEADERS.length).getValues() : [];
    const open = debtOpenList_();
    const cust = debtCustomers_();
    const today = dayNo_(new Date());
    const logG = logGiaoDates_(dayDate_(DEBT_START_NO - 45));
    const ss = SpreadsheetApp.openById(DATA_SS_ID);
    const bcInfo = {};      // mã đơn → thông tin từ báo cáo giao hàng (ưu tiên BC Giao hang) + quyết định ngày giao
    ['BC Giao hang', 'BCGH Data'].forEach(name => {
      const s = ss.getSheetByName(name); if (!s || s.getLastRow() < 2) return;
      const d = s.getDataRange().getValues();
      const c = {}; d[0].forEach((h, i) => c[String(h).trim()] = i);
      if (c['Sales order'] === undefined || c['Status'] === undefined) return;
      for (let i = 1; i < d.length; i++) {
        const r = d[i];
        const so = String(r[c['Sales order']] || '').trim(), k = key_(so);
        if (!k || bcInfo[k] || debtSample_(k)) continue;
        const delivered = isDelivered_(r[c['Status']]);
        if (!delivered && !open[k]) { bcInfo[k] = { so: so, acc: cleanVal_(r[c['Customer account']]), name: cleanVal_(r[c['Customer name']]), sale: cleanVal_(r[c['Sales responsible']]), delivered: false }; continue; }
        const dec = debtDecide_(c['Delivery date'] !== undefined ? r[c['Delivery date']] : '', c['Created date and time'] !== undefined ? r[c['Created date and time']] : '',
                                logG[k] || null, today);
        bcInfo[k] = { so: so, acc: cleanVal_(r[c['Customer account']]), name: cleanVal_(r[c['Customer name']]), sale: cleanVal_(r[c['Sales responsible']]),
                      delivered: delivered, dec: dec };
      }
    });
    const actual = debtActualAmounts_();
    const isWait = r => String(r[10] || DEBT_ST.WAIT) === DEBT_ST.WAIT && !r[11];

    // 1) Làm mới các dòng đang theo dõi + loại các dòng CHẮC CHẮN giao trước 01/11 (chưa ai xử lý, không có trong DS nợ phải thu)
    const kept = [];
    v.forEach(r => {
      const k = key_(r[0]), op = open[k], bi = bcInfo[k];
      if (debtSample_(k)) return;                                                        // hàng sample TO: bỏ khỏi sổ
      if (!op && bi && bi.dec && !bi.dec.inc && isWait(r)) return;                       // ngày giao đọc lại → trước 01/11
      if (!op && !bi && debtDayOk_(r[5]) === false && isWait(r)) return;                 // dòng cũ ghi nhầm
      kept.push(r);
    });
    const have = {}; kept.forEach(r => have[key_(r[0])] = 1);

    // 2) Đơn mới
    const fresh = {};
    Object.keys(bcInfo).forEach(k => {
      const bi = bcInfo[k], op = open[k];
      if (have[k] || (!op && !(bi.delivered && bi.dec && bi.dec.inc))) return;
      if (op) {
        const dd = op.date || (bi.dec && bi.dec.date) || '';
        fresh[k] = { so: bi.so, acc: bi.acc || op.acc, name: bi.name || op.name, sale: bi.sale || op.sale, date: dd, open: op,
                     note: 'Nợ trước 01/11 (DS nợ phải thu)' + (dd ? '' : ' – chưa có ngày giao') };
      } else fresh[k] = { so: bi.so, acc: bi.acc, name: bi.name, sale: bi.sale, date: bi.dec.date || '', note: bi.dec.note };
    });
    Object.keys(open).forEach(k => {           // đơn trong DS nợ phải thu nhưng không có trong báo cáo giao hàng
      if (have[k] || fresh[k]) return;
      const op = open[k];
      fresh[k] = { so: op.so, acc: op.acc, name: op.name, sale: op.sale, date: op.date || '', open: op,
                   note: 'Nợ trước 01/11 (DS nợ phải thu)' + (op.date ? '' : ' – chưa có ngày giao') };
    });
    const keys = Object.keys(fresh);
    const want = {}; keys.forEach(k => want[k] = 1);
    kept.forEach(r => { const k = key_(r[0]); if (k && debtOpenSt_(String(r[10] || '')) && !(k in actual) && !(open[k] && open[k].amt != null)) want[k] = 1; });
    const sales = Object.keys(want).length ? debtSalesAmounts_(want) : {};

    // 3) Cập nhật dòng cũ: số tiền, thông tin KH/Sale theo báo cáo giao hàng, ngày giao đọc lại, payment term
    kept.forEach(r => {
      if (!debtOpenSt_(String(r[10] || ''))) return;
      const k = key_(r[0]), op = open[k], bi = bcInfo[k];
      if (k in actual) { r[6] = actual[k]; r[7] = 'Thực tế'; }
      else if (op && op.amt != null) { r[6] = op.amt; r[7] = SRC_OPEN; }
      else if (sales[k]) { r[6] = sales[k]; r[7] = 'Sales amount'; }
      if (bi) [[1, 'acc'], [2, 'name'], [3, 'sale']].forEach(([ci2, f]) => { if (bi[f]) r[ci2] = bi[f]; });
      else [1, 2, 3].forEach(ci2 => { if (/^\*+$/.test(String(r[ci2]).trim())) r[ci2] = ''; });
      let dd = toDate_(r[5]);
      if (op && op.date) dd = op.date;
      else if (bi && bi.dec && bi.dec.date && (!dd || dayNo_(dd) !== dayNo_(bi.dec.date))) { dd = bi.dec.date; }
      if (bi && bi.dec && !op) {             // ghi chú về ngày giao luôn theo lần đọc mới nhất
        const n = String(r[13] || '').replace(/(Ngày giao "[^"]*" chưa rõ[^·]*|Không có ngày giao – cần kiểm tra|Chưa có ngày giao – tạm tính theo ngày tạo đơn|Ngày giao theo lượt quét "Đã giao")( · )?/g, '').trim();
        r[13] = [bi.dec.note, n].filter(Boolean).join(' · ');
      }
      r[5] = dd || '';
      const ci = termOf_(cust, r[1], ''), term = (ci && ci.term) || normTerm_(r[4]);
      const du = dd ? dueOf_(term, dd) : { due: '', remind: '' };
      r[4] = term; r[8] = du.due; r[9] = du.remind;
    });
    const rows = keys.map(k => {
      const o = fresh[k], ci = termOf_(cust, o.acc, '');
      const term = ci && ci.term ? ci.term : '';
      const du = o.date ? dueOf_(term, o.date) : { due: '', remind: '' };
      const oa = o.open && o.open.amt != null ? o.open.amt : null;
      const amt = k in actual ? actual[k] : oa != null ? oa : (sales[k] || 0);
      const src = k in actual ? 'Thực tế' : oa != null ? SRC_OPEN : (sales[k] ? 'Sales amount' : '');
      return [o.so, o.acc, o.name, o.sale, term, o.date, amt, src, du.due, du.remind, DEBT_ST.WAIT, '', '',
              [o.note, o.open && o.open.note].filter(Boolean).join(' · '), '', '', ''];
    });
    // 4) Ghi lại toàn bộ sheet 1 lần
    const all = kept.concat(rows);
    if (v.length) sh.getRange(2, 1, v.length, DEBT_HEADERS.length).clearContent();
    if (all.length) {
      safe_(() => { sh.getRange(2, 1, all.length, 2).setNumberFormat('@'); sh.getRange(2, 6, all.length, 1).setNumberFormat('dd/MM/yyyy');
                    sh.getRange(2, 9, all.length, 2).setNumberFormat('dd/MM/yyyy'); sh.getRange(2, 7, all.length, 1).setNumberFormat('#,##0'); });
      sh.getRange(2, 1, all.length, DEBT_HEADERS.length).setValues(all);
    }
    debtWriteBalances_(all);      // cột Balance due của danh sách KH = tổng các đơn còn nợ
    props.setProperty('DEBT_SYNC_AT', String(Date.now()));
  } finally { lock.releaseLock(); }
}

/* ---------- Quyền công nợ ----------
 *  admin, accountant : toàn quyền (nhập/sửa danh sách KH, đơn nợ, số tiền, trạng thái, xuất Excel)
 *  manager           : xem đơn "Yêu cầu thu nợ" + danh sách KH, chọn sale để lọc
 *  sale              : chỉ khách / đơn của mình, chỉ đơn "Yêu cầu thu nợ" */
const DEBT_TERMS = ['COD', 'TBD', 'N7', 'N15', 'N20', '000'];       // 000 = khách quản lý ở báo cáo khác → bỏ qua
const QLCN_FOLDER_ID = cfg_('QLCN_FOLDER_ID');          // thư mục "QL Cong no" (tệp đính kèm)
const SH_DEBT_TALK = 'Cong no trao doi';
const DEBT_TALK_HEADERS = ['Thời gian', 'Mã đơn', 'Loại', 'Username', 'Người', 'Nội dung', 'File ID', 'Tên file', 'Kiểu file'];
const CUST_HEADERS = ['Customer Account', 'Customer Name', 'Invoice account', 'Sales in charge', 'Payment term', 'Balance due (tự tính)', 'Cập nhật lúc', 'Cập nhật bởi'];
const OPEN_HEADERS2 = ['Mã đơn', 'Mã KH', 'Tên KH', 'Sale phụ trách', 'Ngày giao', 'Số tiền', 'Ghi chú', 'Thêm lúc', 'Thêm bởi'];
const AMT_HEADERS = ['Mã đơn', 'Số tiền thực tế', 'Cập nhật bởi', 'Cập nhật lúc'];

const debtCanEdit_ = u => DEBT_EDIT_ROLES.indexOf(u.role) !== -1;
// Kế toán / admin luôn xem mọi đơn công nợ, kể cả khi Phạm vi dữ liệu đặt "chỉ của mình" (10/12/2026).
const debtOwn_ = u => scopeOf_(u) === 'own' && !debtCanEdit_(u);
function requireDebtEdit_(token) {
  const u = requireFeature_(token, 'congno');
  if (!debtCanEdit_(u)) throw new Error('Chỉ kế toán hoặc admin được thực hiện thao tác này.');
  return u;
}
function normTerm_(v) {
  let s = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
  if (/^0+$/.test(s) || s === '0') return '000';
  if (/^N0?\d+$/.test(s)) s = 'N' + Number(s.slice(1));
  return s;
}
function isMine_(u, sale) { return normName_(sale) === normName_(u.name) || sameMan_(u.name, sale); }

/* ===== DANH SÁCH KHÁCH HÀNG ===== */
function debtCustomers_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_CUST);
  const m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach((r, i) => {
    const o = { acc: String(r[0]).trim(), name: String(r[1]).trim(), inv: String(r[2]).trim(), sale: String(r[3]).trim(),
                term: normTerm_(r[4]), row: i + 2 };
    if (o.acc) m[key_(o.acc)] = o;
  });
  return m;
}
/** Dư nợ theo khách = tổng số tiền các đơn chưa Hoàn thành / chưa xóa trong sheet Cong no
 *  (gồm đơn nợ trước 01/11 trong DS nợ phải thu + đơn giao từ 01/11 hệ thống tự cộng dồn) */
function debtLedger_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT);
  if (!sh || sh.getLastRow() < 2) return [];
  const w = Math.min(DEBT_HEADERS.length, sh.getMaxColumns());
  return sh.getRange(2, 1, sh.getLastRow() - 1, w).getValues().map(r => { while (r.length < DEBT_HEADERS.length) r.push(''); return r; });
}
/** Sheet Cong no, bảo đảm đủ cột (thêm cột P "Sale thu nợ" cho sheet cũ) + dòng tiêu đề */
function debtSheet_() {
  const sh = appSheet_(SH_DEBT, DEBT_HEADERS);
  const miss = DEBT_HEADERS.length - sh.getMaxColumns();
  if (miss > 0) sh.insertColumnsAfter(sh.getMaxColumns(), miss);
  sh.getRange(1, 1, 1, DEBT_HEADERS.length).setValues([DEBT_HEADERS]);
  return sh;
}
const debtOpenSt_ = st => st !== DEBT_ST.DONE && st !== DEBT_ST.DEL;
function debtBalances_(ledger) {
  const b = {};
  ledger.forEach(r => {
    if (!debtOpenSt_(String(r[10] || DEBT_ST.WAIT))) return;
    const k = key_(r[1]); if (!k) return;
    const o = b[k] || (b[k] = { bal: 0, orders: 0 });
    o.bal += num_(r[6]) - num_(r[14]); o.orders++;          // dư nợ = số tiền − đã thu
  });
  return b;
}
function debtWriteBalances_(ledger) {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_CUST);
  if (!sh || sh.getLastRow() < 2) return;
  const n = sh.getLastRow() - 1, b = debtBalances_(ledger);
  const acc = sh.getRange(2, 1, n, 1).getValues();
  sh.getRange(2, 6, n, 1).setValues(acc.map(r => [b[key_(r[0])] ? b[key_(r[0])].bal : 0]));
}

/** Danh sách khách hàng (kèm dư nợ tự tính). Sale: chỉ khách của mình. */
function debtCustList(token) {
  const u = requireFeature_(token, 'congno');
  const own = debtOwn_(u);
  const cust = debtCustomers_(), led = debtLedger_(), b = debtBalances_(led);
  let rows = Object.keys(cust).map(k => cust[k]).filter(c => !own || isMine_(u, c.sale))
    .map(c => ({ acc: c.acc, name: c.name, inv: c.inv, sale: c.sale, term: c.term, bal: b[key_(c.acc)] ? b[key_(c.acc)].bal : 0,
                 orders: b[key_(c.acc)] ? b[key_(c.acc)].orders : 0 }));
  if (!debtCanEdit_(u)) rows = rows.filter(r => r.bal > 0);        // sale / manager: chỉ khách còn dư nợ
  const sales = [...new Set(rows.map(r => r.sale).filter(Boolean))].sort((a, b2) => a.localeCompare(b2, 'vi'));
  return { rows: rows, canEdit: debtCanEdit_(u), canPick: !own, sales: sales, terms: DEBT_TERMS };
}

/** Lưu danh sách KH (nhập tay / dán / import): thêm mới hoặc cập nhật theo Customer Account. Có lỗi → không lưu gì. */
function debtCustSave(token, rows) {
  const u = requireDebtEdit_(token);
  rows = Array.isArray(rows) ? rows : [];
  const errors = [], seen = {}, clean = [];
  rows.forEach((r, i) => {
    const n = r.line || i + 1;
    const acc = String(r.acc || '').trim(), term = normTerm_(r.term);
    if (!acc && !String(r.name || '').trim() && !String(r.term || '').trim()) return;     // dòng trống
    if (!acc) errors.push({ line: n, msg: 'Thiếu Customer Account' });
    else if (seen[key_(acc)]) errors.push({ line: n, msg: 'Trùng mã KH ' + acc + ' với dòng ' + seen[key_(acc)] });
    if (!term) errors.push({ line: n, msg: 'Thiếu Payment term' });
    else if (DEBT_TERMS.indexOf(term) === -1) errors.push({ line: n, msg: 'Payment term "' + r.term + '" không hợp lệ (chỉ nhận ' + DEBT_TERMS.join(', ') + ')' });
    if (acc) seen[key_(acc)] = n;
    clean.push([acc, String(r.name || '').trim(), String(r.inv || '').trim(), String(r.sale || '').trim(), term]);
  });
  if (errors.length) return { ok: false, errors: errors };
  if (!clean.length) throw new Error('Chưa có dữ liệu.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let added = 0, updated = 0;
  try {
    const sh = appSheet_(SH_DEBT_CUST, CUST_HEADERS);
    sh.getRange(1, 1, 1, CUST_HEADERS.length).setValues([CUST_HEADERS]);
    const cust = debtCustomers_(), now = new Date(), app = [];
    clean.forEach(r => {
      const old = cust[key_(r[0])];
      if (old) {
        sh.getRange(old.row, 1, 1, 5).setValues([[r[0], r[1] || old.name, r[2] || old.inv, r[3] || old.sale, r[4]]]);
        sh.getRange(old.row, 7, 1, 2).setValues([[now, u.name]]); updated++;
      } else { app.push(r.concat([0, now, u.name])); added++; }
    });
    if (app.length) {
      const st = sh.getLastRow() + 1;
      safe_(() => sh.getRange(st, 1, app.length, 5).setNumberFormat('@'));
      sh.getRange(st, 1, app.length, CUST_HEADERS.length).setValues(app);
    }
    debtWriteBalances_(debtLedger_());
    PropertiesService.getScriptProperties().deleteProperty('DEBT_SYNC_AT');
  } finally { lock.releaseLock(); }
  return { ok: true, added: added, updated: updated };
}
function debtCustDelete(token, accs) {
  requireDebtEdit_(token);
  const want = {}; (accs || []).forEach(a => want[key_(a)] = 1);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let n = 0;
  try {
    const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_CUST);
    if (!sh || sh.getLastRow() < 2) return { deleted: 0 };
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, CUST_HEADERS.length).getValues();
    const keep = v.filter(r => { const d = want[key_(r[0])]; if (d) n++; return !d; });
    sh.getRange(2, 1, v.length, CUST_HEADERS.length).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, CUST_HEADERS.length).setValues(keep);
  } finally { lock.releaseLock(); }
  return { deleted: n };
}

/* ===== DANH SÁCH ĐƠN NỢ PHẢI THU (trước 01/11/2026) ===== */
/** Thêm đơn nợ (nhập tay / dán / import). Bắt buộc: Mã đơn, Mã KH, Tên KH, Số tiền, Sale.
 *  Có dòng lỗi → KHÔNG lưu, trả danh sách lỗi. Đơn đã có trong hệ thống → bỏ qua và báo trùng. */
function debtOpenSave(token, rows) {
  const u = requireDebtEdit_(token);
  rows = Array.isArray(rows) ? rows : [];
  const errors = [], seen = {}, clean = [];
  const ord = 'dm';    // bảng nhập liệu: ngày kiểu Việt Nam dd/mm/yyyy
  rows.forEach((r, i) => {
    const n = r.line || i + 1;
    const so = String(r.so || '').trim(), acc = String(r.acc || '').trim(), name = String(r.name || '').trim(),
          sale = String(r.sale || '').trim(), amtS = String(r.amt == null ? '' : r.amt).trim(), dS = String(r.date == null ? '' : r.date).trim();
    if (!so && !acc && !name && !amtS && !sale) return;      // dòng trống
    const e = [];
    if (!so) e.push('thiếu Mã đơn');
    if (!acc) e.push('thiếu Mã KH');
    if (!name) e.push('thiếu Tên KH');
    if (!sale) e.push('thiếu Sale phụ trách');
    const amt = numAny_(r.amt);
    if (!amtS) e.push('thiếu Số tiền'); else if (!/^-?[\d.,\s]+(đ|vnd)?$/i.test(amtS.replace(/[đ₫]/g, '')) && typeof r.amt !== 'number') e.push('Số tiền "' + amtS + '" không phải số');
    else if (!(amt > 0)) e.push('Số tiền phải > 0');
    let d = '';
    if (dS) { d = toDate_(r.date, ord); if (!d) e.push('Ngày giao "' + dS + '" không đọc được'); }
    if (so && seen[key_(so)]) e.push('trùng Mã đơn với dòng ' + seen[key_(so)]);
    if (so) seen[key_(so)] = n;
    if (e.length) errors.push({ line: n, so: so, msg: e.join('; ') });
    clean.push({ so: so, acc: acc, name: name, sale: sale, date: d, amt: amt, note: String(r.note || '').trim() });
  });
  if (errors.length) return { ok: false, errors: errors };
  if (!clean.length) throw new Error('Chưa có dữ liệu.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  const dups = [], add = [];
  try {
    const sh = appSheet_(SH_DEBT_OPEN, OPEN_HEADERS2);
    sh.getRange(1, 1, 1, OPEN_HEADERS2.length).setValues([OPEN_HEADERS2]);
    const open = debtOpenList_(), inLed = {};
    debtLedger_().forEach(r => inLed[key_(r[0])] = String(r[10] || ''));
    const now = new Date();
    clean.forEach(o => {
      const k = key_(o.so);
      if (open[k]) dups.push({ so: o.so, msg: 'đã có trong danh sách đơn nợ' });
      else if (k in inLed) dups.push({ so: o.so, msg: 'đã có trong theo dõi công nợ (' + (inLed[k] || DEBT_ST.WAIT) + ')' });
      else add.push([o.so, o.acc, o.name, o.sale, o.date, o.amt, o.note, now, u.name]);
    });
    if (add.length) {
      const st = sh.getLastRow() + 1;
      safe_(() => { sh.getRange(st, 1, add.length, 2).setNumberFormat('@'); sh.getRange(st, 5, add.length, 1).setNumberFormat('dd/MM/yyyy');
                    sh.getRange(st, 6, add.length, 1).setNumberFormat('#,##0'); });
      sh.getRange(st, 1, add.length, OPEN_HEADERS2.length).setValues(add);
    }
  } finally { lock.releaseLock(); }
  if (add.length) debtSync_(true);       // đưa ngay vào danh sách theo dõi + cộng dư nợ
  return { ok: true, added: add.length, dups: dups };
}
function debtOpenList_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_OPEN);
  const m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(r => {
    const k = key_(r[0]); if (!k || debtSample_(k)) return;
    m[k] = { so: String(r[0]).trim(), acc: String(r[1]).trim(), name: String(r[2]).trim(), sale: String(r[3]).trim(),
             date: toDate_(r[4]), amt: String(r[5]).trim() === '' ? null : num_(r[5]), note: String(r[6] || '').trim() };
  });
  return m;
}

/* ===== SỐ TIỀN THỰC TẾ (kế toán sửa trên màn hình nhắc nợ) ===== */
function debtSetAmount(token, so, amount) {
  const u = requireDebtEdit_(token);
  const k = key_(so); if (!k) throw new Error('Thiếu mã đơn.');
  const clear = amount === '' || amount == null;
  const amt = clear ? null : numAny_(amount);
  if (!clear && !(amt >= 0)) throw new Error('Số tiền không hợp lệ.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let newAmt = amt, src = 'Thực tế';
  try {
    const sa = appSheet_(SH_DEBT_AMT, AMT_HEADERS);
    sa.getRange(1, 1, 1, AMT_HEADERS.length).setValues([AMT_HEADERS]);
    const v = sa.getLastRow() >= 2 ? sa.getRange(2, 1, sa.getLastRow() - 1, 1).getValues() : [];
    const i = v.findIndex(r => key_(r[0]) === k);
    if (clear) { if (i !== -1) sa.getRange(i + 2, 1, 1, AMT_HEADERS.length).clearContent(); }
    else if (i !== -1) sa.getRange(i + 2, 2, 1, 3).setValues([[amt, u.name, new Date()]]);
    else { const st = sa.getLastRow() + 1; safe_(() => sa.getRange(st, 1).setNumberFormat('@')); sa.getRange(st, 1, 1, 4).setValues([[String(so).trim(), amt, u.name, new Date()]]); }
    if (clear) {        // bỏ số thực tế → quay về số trong DS nợ phải thu / Sales amount
      const op = debtOpenList_()[k];
      if (op && op.amt != null) { newAmt = op.amt; src = SRC_OPEN; }
      else { const s = debtSalesAmounts_({ [k]: 1 }); newAmt = s[k] || 0; src = s[k] ? 'Sales amount' : ''; }
    }
    const sh = appSheet_(SH_DEBT, DEBT_HEADERS);
    const led = debtLedger_();
    const j = led.findIndex(r => key_(r[0]) === k);
    if (j !== -1) sh.getRange(j + 2, 7, 1, 2).setValues([[newAmt, src]]);
    led[j !== -1 ? j : 0] && j !== -1 && (led[j][6] = newAmt);
    debtWriteBalances_(led);
  } finally { lock.releaseLock(); }
  return { amount: newAmt, src: src };
}

/* ===== BÁO CÁO NHẮC NỢ ===== */
function debtView_(u, r, cust, open, today, all) {
  const st = String(r[10] || DEBT_ST.WAIT);
  if (!debtOpenSt_(st)) return null;
  if (!debtCanEdit_(u) && st !== DEBT_ST.ASK) return null;
  if (debtOwn_(u) && !debtMine_(u, r)) return null;
  if (debtDayOk_(r[5]) === false && !open[key_(r[0])]) return null;     // chỉ đơn từ 01/11/2026 hoặc trong DS nợ phải thu
  const ci = cust[key_(r[1])];
  const term = (ci && ci.term) || normTerm_(r[4]);
  if (term === '000') return null;                                         // khách quản lý ở báo cáo khác
  const dd = toDate_(r[5]);
  const du = dd ? dueOf_(term, dd) : { due: '', remind: '' };
  if (!all && du.remind && dayNo_(du.remind) > today) return null;         // chưa tới ngày nhắc (chế độ "Nợ đến hạn")
  const f = d => d ? Utilities.formatDate(d, 'GMT+7', 'dd/MM/yyyy') : '';
  return { so: String(r[0]), acc: String(r[1]), name: String(r[2]), sale: debtSale_(r), collector: debtColl_(r), nosale: !debtOwnerOk_(r), owner: debtOwnerOf_(r), orig: String(r[3] || '').trim(), term: term, dno: dd ? dayNo_(dd) : 1e9, row: r.__i || 0,
           date: f(dd), due: f(du.due), amount: num_(r[6]), src: String(r[7] || ''), status: st,
           by: String(r[11] || ''), at: r[12] instanceof Date ? Utilities.formatDate(r[12], 'GMT+7', 'dd/MM HH:mm') : String(r[12] || ''),
           overdue: du.due ? today - dayNo_(du.due) : 0, note: String(r[13] || ''),
           paid: debtPaid_(r), remain: num_(r[6]) - debtPaid_(r), exact: debtExact_(r) };
}
function debtReport(token, opt) {
  const u = requireFeature_(token, 'congno');
  opt = opt || {};
  const props = PropertiesService.getScriptProperties();
  const fresh = props.getProperty('DEBT_CODE_VER') !== CODE_VERSION;
  debtSync_(!!opt.force || fresh);
  if (fresh) props.setProperty('DEBT_CODE_VER', CODE_VERSION);
  const canEdit = debtCanEdit_(u), own = debtOwn_(u);
  const cust = debtCustomers_(), open = debtOpenList_(), today = dayNo_(new Date());
  const led = debtLedger_(), bal = debtBalances_(led);
  const talk = canEdit || !opt.countOnly ? debtTalkStats_(u) : {};
  const groups = {}; DEBT_GROUPS.concat(['Khác']).forEach(g => groups[g] = []);
  const sales = {};
  led.forEach((r, i) => {
    r.__i = i;                                   // thứ tự dòng trong sheet (dòng sau = đơn ghi nhận sau)
    const x = debtView_(u, r, cust, open, today, opt.mode === 'all'); if (!x) return;
    if (x.sale) sales[x.sale] = 1;
    if (opt.sale && !own && normName_(x.sale) !== normName_(opt.sale)) return;
    const t = talk[key_(x.so)] || {};
    x.files = t.files || 0; x.msgs = t.msgs || 0; x.myNote = t.note || ''; x.lastMsg = t.last || '';
    x.balance = bal[key_(x.acc)] ? bal[key_(x.acc)].bal : 0;
    (groups[x.term] || groups['Khác']).push(x);
  });
  const out = Object.keys(groups).filter(g => g !== 'Khác' || groups[g].length).map(g => ({
    term: g, items: groups[g].sort((a, b) => b.dno - a.dno || b.row - a.row || b.so.localeCompare(a.so)),   // đơn mới phát sinh lên đầu
    total: groups[g].reduce((s, x) => s + x.amount, 0), remain: groups[g].reduce((s, x) => s + x.remain, 0)
  }));
  const count = out.reduce((s, g) => s + g.items.length, 0);
  if (opt.countOnly) return { count: count };
  const collectors = canEdit ? [...new Set(activeUsers_().filter(x => x.role !== 'tramin').map(x => x.name))].sort((a, b) => a.localeCompare(b, 'vi')) : [];
  return { mode: opt.mode === 'all' ? 'all' : 'due', canEdit: canEdit, canPick: !own, collectors: collectors, sales: Object.keys(sales).sort((a, b) => a.localeCompare(b, 'vi')), sale: opt.sale || '',
           groups: out, count: count, at: nowStr_(), start: DEBT_START_DATE, me: u.username };
}

/** Pop-up khi mở app: đơn được yêu cầu thu nợ (của chính sale này, kể cả đơn được giao thu ở cột P)
 *  + chứng từ được bàn giao chưa bấm "Đã nhận". Không đồng bộ BC (chỉ đọc sổ) để mở app nhanh. */
function homeRemind(token) {
  const u = requireUser_(token);
  const out = { asks: [], hos: [] };
  try { out.hos = hoUnacked_(u, hoRows_(hoSheet_())); } catch (e) {}
  try {
    if (hasFeature_(u, 'congno') && !debtCanEdit_(u)) {
      const cust = debtCustomers_(), open = debtOpenList_(), today = dayNo_(new Date());
      debtLedger_().forEach((r, i) => {
        if (String(r[10]) !== DEBT_ST.ASK || !debtMine_(u, r)) return;
        r.__i = i;
        const x = debtView_(u, r, cust, open, today, true); if (!x) return;
        out.asks.push({ so: x.so, name: x.name, due: x.due, overdue: x.overdue, remain: x.remain, by: x.by, at: x.at, collector: !!x.collector, dno: x.dno, row: x.row });
      });
      out.asks.sort((a, b) => b.overdue - a.overdue || b.row - a.row);
    }
  } catch (e) {}
  return out;
}

/** Xuất Excel chi tiết nợ. p = { by: 'order'|'customer', status: 'open'|'all'|'done', from, to (yyyy-MM-dd), sale, q } */
function debtExport(token, p) {
  const u = requireFeature_(token, 'congno');
  p = p || {};
  debtSync_(false);
  const canEdit = debtCanEdit_(u), own = debtOwn_(u);
  const cust = debtCustomers_(), open = debtOpenList_(), today = dayNo_(new Date());
  const from = p.from ? dayNo_(new Date(p.from + 'T12:00:00+07:00')) : null, to = p.to ? dayNo_(new Date(p.to + 'T12:00:00+07:00')) : null;
  const q = normName_(p.q || '');
  const f = d => d ? Utilities.formatDate(d, 'GMT+7', 'dd/MM/yyyy') : '';
  const list = [];
  debtLedger_().forEach(r => {
    const st = String(r[10] || DEBT_ST.WAIT);
    if (!canEdit && st !== DEBT_ST.ASK) return;
    if (own && !debtMine_(u, r)) return;
    if (p.status === 'open' && !debtOpenSt_(st)) return;
    if (p.status === 'done' && st !== DEBT_ST.DONE) return;
    if (debtDayOk_(r[5]) === false && !open[key_(r[0])]) return;
    if (p.sale && normName_(debtSale_(r)) !== normName_(p.sale)) return;
    if (q && normName_(r[0] + ' ' + r[1] + ' ' + r[2]).indexOf(q) === -1) return;
    const dd = toDate_(r[5]);
    if ((from !== null || to !== null) && (!dd || (from !== null && dayNo_(dd) < from) || (to !== null && dayNo_(dd) > to))) return;
    const ci = cust[key_(r[1])], term = (ci && ci.term) || normTerm_(r[4]);
    const du = dd ? dueOf_(term, dd) : { due: '' };
    list.push({ so: String(r[0]), acc: String(r[1]), name: String(r[2]), sale: debtSale_(r), term: term, date: f(dd), due: f(du.due),
                od: du.due && debtOpenSt_(st) ? Math.max(0, today - dayNo_(du.due)) : 0, amt: num_(r[6]), src: String(r[7] || ''), st: st, note: String(r[13] || '') });
  });
  if (p.by === 'customer') {
    const m = {};
    list.forEach(x => {
      const k = key_(x.acc) || x.name;
      const o = m[k] || (m[k] = { acc: x.acc, name: x.name, sale: x.sale, term: x.term, n: 0, amt: 0, odAmt: 0, odMax: 0 });
      o.n++; o.amt += x.amt; if (x.od > 0) { o.odAmt += x.amt; o.odMax = Math.max(o.odMax, x.od); }
    });
    return { head: ['Mã KH', 'Tên KH', 'Sale phụ trách', 'Payment term', 'Số đơn', 'Tổng nợ', 'Nợ quá hạn', 'Quá hạn lâu nhất (ngày)'],
             rows: Object.keys(m).map(k => m[k]).sort((a, b) => b.amt - a.amt).map(o => [o.acc, o.name, o.sale, o.term, o.n, o.amt, o.odAmt, o.odMax]) };
  }
  return { head: ['Mã đơn', 'Mã KH', 'Tên KH', 'Sale phụ trách', 'Payment term', 'Ngày giao', 'Hạn thu', 'Quá hạn (ngày)', 'Số tiền', 'Nguồn số tiền', 'Trạng thái', 'Ghi chú'],
           rows: list.map(x => [x.so, x.acc, x.name, x.sale, x.term, x.date, x.due, x.od, x.amt, x.src, x.st, x.note]) };
}

/* ===== ĐÍNH KÈM · LỜI NHẮN · GHI CHÚ RIÊNG (theo từng đơn) ===== */
function debtTalkRows_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_DEBT_TALK);
  return sh && sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, DEBT_TALK_HEADERS.length).getValues() : [];
}
function debtTalkStats_(u) {
  const m = {}, me = key_(u.username);
  debtTalkRows_().forEach(r => {
    const k = key_(r[1]); if (!k) return;
    const o = m[k] || (m[k] = { files: 0, msgs: 0, note: '', last: '' });
    if (r[2] === 'file') o.files++;
    else if (r[2] === 'msg') { o.msgs++; o.last = String(r[4]) + ': ' + String(r[5]).slice(0, 60); }
    else if (r[2] === 'note' && key_(r[3]) === me) o.note = String(r[5]);
  });
  return m;
}
/** Người dùng có được xem đơn này không (kế toán/admin: mọi đơn; manager: đơn Yêu cầu thu nợ; sale: đơn của mình) */
function debtAccess_(token, so) {
  const u = requireFeature_(token, 'congno');
  const k = key_(so);
  const r = debtLedger_().find(x => key_(x[0]) === k);
  if (!r) throw new Error('Không tìm thấy đơn ' + so + ' trong danh sách công nợ.');
  if (!debtCanEdit_(u)) {
    if (String(r[10]) !== DEBT_ST.ASK) throw new Error('Đơn này chưa được yêu cầu thu nợ.');
    if (scopeOf_(u) === 'own' && !debtMine_(u, r)) throw new Error('Đơn này không thuộc khách của bạn và bạn không được giao thu.');
  }
  return { u: u, so: String(r[0]).trim(), sale: debtSale_(r) };
}
function debtTalkAdd_(row) {
  const sh = appSheet_(SH_DEBT_TALK, DEBT_TALK_HEADERS);
  const st = sh.getLastRow() + 1;
  safe_(() => { sh.getRange(st, 2).setNumberFormat('@'); sh.getRange(st, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'); });
  sh.getRange(st, 1, 1, DEBT_TALK_HEADERS.length).setValues([row]);
}
function debtThread(token, so) {
  const a = debtAccess_(token, so), k = key_(a.so), me = key_(a.u.username);
  const files = [], msgs = []; let note = '';
  const t = d => d instanceof Date ? Utilities.formatDate(d, 'GMT+7', 'dd/MM/yyyy HH:mm') : String(d);
  debtTalkRows_().forEach(r => {
    if (key_(r[1]) !== k) return;
    if (r[2] === 'file') files.push({ id: String(r[6]), name: String(r[7]), mime: String(r[8]), by: String(r[4]), time: t(r[0]) });
    else if (r[2] === 'msg') msgs.push({ by: String(r[4]), text: String(r[5]), time: t(r[0]), mine: key_(r[3]) === me });
    else if (r[2] === 'note' && key_(r[3]) === me) note = String(r[5]);   // ghi chú riêng: chỉ chính người viết thấy
  });
  return { so: a.so, files: files, msgs: msgs, note: note };
}
function debtPostMsg(token, so, text) {
  const a = debtAccess_(token, so);
  text = String(text || '').trim();
  if (!text) throw new Error('Chưa nhập lời nhắn.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { debtTalkAdd_([new Date(), a.so, 'msg', a.u.username, a.u.name, text.slice(0, 2000), '', '', '']); } finally { lock.releaseLock(); }
  notifyMsg_(a.u, a.so, a.sale, text);
  return debtThread(token, so);
}
function debtSaveNote(token, so, text) {
  const a = debtAccess_(token, so), k = key_(a.so), me = key_(a.u.username);
  text = String(text || '').trim().slice(0, 2000);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = appSheet_(SH_DEBT_TALK, DEBT_TALK_HEADERS);
    const v = debtTalkRows_();
    const i = v.findIndex(r => key_(r[1]) === k && r[2] === 'note' && key_(r[3]) === me);
    if (i !== -1) sh.getRange(i + 2, 1, 1, 6).setValues([[new Date(), a.so, 'note', a.u.username, a.u.name, text]]);
    else if (text) debtTalkAdd_([new Date(), a.so, 'note', a.u.username, a.u.name, text, '', '', '']);
  } finally { lock.releaseLock(); }
  return { note: text };
}
function debtUpload(token, so, f) {
  const a = debtAccess_(token, so);
  if (!f || !f.base64) throw new Error('Tệp rỗng.');
  const root = DriveApp.getFolderById(QLCN_FOLDER_ID);
  const mon = Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM');
  const it = root.getFoldersByName(mon), folder = it.hasNext() ? it.next() : root.createFolder(mon);
  const name = a.so.replace(/[\\/:*?"<>|]/g, '_') + '_' + Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmmss') + '_' + String(f.name || 'file').replace(/[\\/:*?"<>|]/g, '_');
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(f.base64), f.mime || 'application/octet-stream', name));
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { debtTalkAdd_([new Date(), a.so, 'file', a.u.username, a.u.name, '', file.getId(), String(f.name || name), f.mime || '']); } finally { lock.releaseLock(); }
  return debtThread(token, so);
}
function debtFile(token, so, id) {
  const a = debtAccess_(token, so);
  const rec = debtTalkRows_().find(r => r[2] === 'file' && String(r[6]) === String(id) && key_(r[1]) === key_(a.so));
  if (!rec) throw new Error('Không tìm thấy tệp.');
  let file;
  try { file = DriveApp.getFileById(String(id)); } catch (e) { throw new Error('Tệp đã bị xóa khỏi Drive.'); }
  if (file.isTrashed()) throw new Error('Tệp đã bị xóa khỏi Drive.');
  const b = file.getBlob();
  if (b.getBytes().length > 15 * 1024 * 1024) return { name: rec[7], url: file.getUrl() };
  return { name: String(rec[7]), mime: b.getContentType(), data: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}

/** Kế toán / admin: action 'done' (Hoàn thành – không nhắc nữa) | 'ask' (Yêu cầu thu nợ) | 'remove' (Xóa khỏi danh sách) | 'wait' (bỏ yêu cầu)
 *  collector (khi 'ask'): tên sale đi thu, chỉ ghi cho đơn KHÔNG có Sale phụ trách (cột P). Đơn đã có sale thì giữ nguyên. */
function debtSetStatus(token, sos, action, collector) {
  const u = requireDebtEdit_(token);
  const st = action === 'done' ? DEBT_ST.DONE : action === 'ask' ? DEBT_ST.ASK : action === 'remove' ? DEBT_ST.DEL : DEBT_ST.WAIT;
  const want = {}; (sos || []).forEach(s => { const k = key_(s); if (k) want[k] = 1; });
  if (!Object.keys(want).length) throw new Error('Chưa chọn đơn nào.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let n = 0;
  try {
    const sh = debtSheet_();
    const v = debtLedger_();
    collector = String(collector || '').trim();
    if (st === DEBT_ST.ASK) {        // đơn không có sale phụ trách → phải có sale thu nợ
      if (collector && !activeUsers_().some(x => x.role !== 'tramin' && normName_(x.name) === normName_(collector)))   // mọi user đang hoạt động (theo anh John 05/12/2026)
        throw new Error('Không tìm thấy người "' + collector + '" (tài khoản đang hoạt động).');
      const noSale = v.filter(r => want[key_(r[0])] && !debtOwnerOk_(r) && !String(r[15] || '').trim() && !collector).map(r => String(r[0]));
      if (noSale.length) throw new Error('Đơn chưa có sale phụ trách – hãy chọn người thu nợ. Nếu không thấy ô chọn, app trên máy đang là bản cũ: tải lại app (Ctrl+F5 hoặc tắt hẳn app rồi mở lại).\n' + noSale.slice(0, 15).join(', ') + (noSale.length > 15 ? '…' : ''));
    }
    if (st === DEBT_ST.DONE) {        // Hoàn thành = đã thu 100% → bắt buộc có số tiền chính xác
      const bad = v.filter(r => want[key_(r[0])] && !debtExact_(r)).map(r => String(r[0]));
      if (bad.length) throw new Error('Chưa có số tiền chính xác (đang là số tham khảo) – hãy nhập Số tiền rồi bấm Lưu thay đổi trước khi Hoàn thành:\n' + bad.slice(0, 15).join(', ') + (bad.length > 15 ? '…' : ''));
    }
    const now = new Date();
    v.forEach((r, i) => {
      if (!want[key_(r[0])]) return;
      sh.getRange(i + 2, 11, 1, 3).setValues([[st, u.name, now]]);
      if (st === DEBT_ST.ASK && collector && !debtOwnerOk_(r)) { sh.getRange(i + 2, 16).setValue(collector); r[15] = collector; }
      if (st === DEBT_ST.ASK) { safe_(() => sh.getRange(i + 2, 17).setNumberFormat('dd/MM/yyyy HH:mm')); sh.getRange(i + 2, 17).setValue(now); r[16] = now; }
      if (st === DEBT_ST.DONE) sh.getRange(i + 2, 15).setValue(Math.max(num_(r[6]), num_(r[14])));   // giữ số trả dư nếu có
      n++;
    });
    debtWriteBalances_(debtLedger_());
  } finally { lock.releaseLock(); }
  if (st === DEBT_ST.ASK) notifyAsk_(u, debtLedger_().filter(r => want[key_(r[0])]));
  return { updated: n, status: st };
}

/** Lưu thay đổi trên bảng: [{ so, amount?, paid? }]. Số tiền nhập = số chính xác. "Đã thu" chỉ nhập được khi đơn có số tiền chính xác.
 *  Đã thu được phép LỚN HƠN Số tiền (khách trả dư): Còn lại âm, giao diện hiện "Trả dư …".
 *  Không tự chuyển Hoàn thành: còn thiếu hay trả dư đều vẫn mở, chỉ Hoàn thành khi kế toán bấm. Có lỗi → không lưu gì. */
function debtSaveRows(token, list) {
  const u = requireDebtEdit_(token);
  list = (Array.isArray(list) ? list : []).filter(x => x && x.so);
  if (!list.length) throw new Error('Không có thay đổi nào.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = debtSheet_();
    const v = debtLedger_(), idx = {}; v.forEach((r, i) => idx[key_(r[0])] = i);
    const errors = [], plan = [];
    list.forEach(x => {
      const i = idx[key_(x.so)];
      if (i === undefined) { errors.push(x.so + ': không có trong danh sách công nợ'); return; }
      const r = v[i];
      const hasAmt = x.amount !== undefined && x.amount !== null && String(x.amount).trim() !== '';
      const hasPaid = x.paid !== undefined && x.paid !== null && String(x.paid).trim() !== '';
      const amt = hasAmt ? numAny_(x.amount) : num_(r[6]), paid = hasPaid ? numAny_(x.paid) : null;
      if (hasAmt && !(amt > 0)) { errors.push(x.so + ': Số tiền phải > 0'); return; }
      if (hasPaid) {
        if (!hasAmt && !debtExact_(r)) { errors.push(x.so + ': chưa có số tiền chính xác – nhập Số tiền trước khi nhập Đã thu'); return; }
        if (paid < 0) { errors.push(x.so + ': Đã thu không hợp lệ'); return; }
      }
      plan.push({ i: i, so: String(r[0]).trim(), amt: hasAmt ? amt : null, paid: paid });
    });
    if (errors.length) return { ok: false, errors: errors };
    const sa = appSheet_(SH_DEBT_AMT, AMT_HEADERS);
    const av = sa.getLastRow() >= 2 ? sa.getRange(2, 1, sa.getLastRow() - 1, 1).getValues() : [];
    const now = new Date();
    let over = 0;
    plan.forEach(p => {
      const r = v[p.i];
      if (p.amt !== null) {
        const j = av.findIndex(a => key_(a[0]) === key_(p.so));
        if (j !== -1) sa.getRange(j + 2, 2, 1, 3).setValues([[p.amt, u.name, now]]);
        else { const st = sa.getLastRow() + 1; safe_(() => sa.getRange(st, 1).setNumberFormat('@')); sa.getRange(st, 1, 1, 4).setValues([[p.so, p.amt, u.name, now]]); av.push([p.so]); }
        r[6] = p.amt; r[7] = 'Thực tế';
      }
      if (p.paid !== null) r[14] = p.paid;
      if (p.paid !== null && p.paid > num_(r[6]) && num_(r[6]) > 0) over++;      // khách trả dư (cho phép)
      // Không tự chuyển Hoàn thành (kể cả thu đủ / thu dư): kế toán tick chọn và bấm Hoàn thành để chốt đơn
      r[11] = u.name; r[12] = now;
      sh.getRange(p.i + 2, 1, 1, DEBT_HEADERS.length).setValues([r]);
    });
    debtWriteBalances_(v);
    return { ok: true, saved: plan.length, over: over };
  } finally { lock.releaseLock(); }
}

/** Tab "Đơn hàng": mọi đơn đang quản lý công nợ (chưa thu + đã hoàn thành). p = { from, to, sale, q, status: 'all'|'open'|'done' } */
function debtOrders(token, p) {
  const u = requireDebtEdit_(token);
  p = p || {};
  debtSync_(false);
  const cust = debtCustomers_(), open = debtOpenList_();
  const from = p.from ? dayNo_(new Date(p.from + 'T12:00:00+07:00')) : null, to = p.to ? dayNo_(new Date(p.to + 'T12:00:00+07:00')) : null;
  const f = d => d ? Utilities.formatDate(d, 'GMT+7', 'dd/MM/yyyy') : '';
  const rx = debtSearchRx_(p.q);
  const talk = debtTalkStats_(u);              // ghi chú riêng: chỉ lấy ghi chú do chính người đang xem viết
  const rows = [], sales = {};
  debtLedger_().forEach((r, i) => {
    const st = String(r[10] || DEBT_ST.WAIT);
    if (st === DEBT_ST.DEL) return;
    if (debtDayOk_(r[5]) === false && !open[key_(r[0])]) return;
    const ci = cust[key_(r[1])], term = (ci && ci.term) || normTerm_(r[4]);
    if (term === '000') return;
    const sl = debtSale_(r);
    if (sl) sales[sl] = 1;
    if (p.status === 'open' && st === DEBT_ST.DONE) return;
    if (p.status === 'done' && st !== DEBT_ST.DONE) return;
    if (p.sale && normName_(sl) !== normName_(p.sale)) return;
    if (rx && !rx(r[0], r[2], r[1])) return;
    const dd = toDate_(r[5]);
    if ((from !== null || to !== null) && (!dd || (from !== null && dayNo_(dd) < from) || (to !== null && dayNo_(dd) > to))) return;
    const total = num_(r[6]), paid = debtPaid_(r);
    rows.push({ acc: String(r[1]), name: String(r[2]), date: f(dd), dno: dd ? dayNo_(dd) : 1e9, so: String(r[0]), total: total, paid: paid, remain: total - paid,
                status: st, exact: debtExact_(r), sale: sl, collector: debtColl_(r), term: term, i: i,
                myNote: (talk[key_(r[0])] || {}).note || '' });
  });
  rows.sort((a, b) => b.dno - a.dno || b.i - a.i);
  const sum = rows.reduce((s, x) => ({ total: s.total + x.total, paid: s.paid + x.paid, remain: s.remain + x.remain }), { total: 0, paid: 0, remain: 0 });
  return { rows: rows, sum: sum, sales: Object.keys(sales).sort((a, b) => a.localeCompare(b, 'vi')) };
}
/** Tìm theo tên KH (dấu * thay cho chuỗi ký tự bất kỳ, không phân biệt dấu) hoặc mã đơn / mã KH */
function debtSearchRx_(q) {
  q = String(q || '').trim(); if (!q) return null;
  const n = normName_(q);
  const re = new RegExp(n.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*'));
  return (so, name, acc) => re.test(normName_(name)) || normName_(so).indexOf(n.replace(/\*/g, '')) !== -1 || normName_(acc) === n;
}

/* =====================================================================
 *  BÁO CÁO SOẠN HÀNG  (sheet "BC Soan hang"; ảnh lưu Drive, mỗi tháng 1 thư mục con)
 * ===================================================================== */
const BCS_FOLDER_ID = cfg_('BCS_FOLDER_ID');
const SH_BCS = 'BC Soan hang';
const BCS_HEADERS = ['Thời gian', 'Username', 'Nhân viên', 'Mã đơn', 'Hình thức', 'Số ảnh', 'ID ảnh', 'Link ảnh', 'Vị trí CCTV', 'Ghi chú'];
const BCS_RECORD_ROLES = ['admin', 'storekeeper'];

function bcsCanRecord_(u) { return BCS_RECORD_ROLES.indexOf(u.role) !== -1 || hasFeature_(u, 'soanhang'); }
function bcsMonthFolder_() {
  const root = DriveApp.getFolderById(BCS_FOLDER_ID);
  const name = Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM');
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

/** Tải 1 ảnh lên Drive (gọi lần lượt từng ảnh để không quá thời gian) → trả id */
function bcsUpload(token, code, photo) {
  const u = requireFeature_(token, 'bcsoan');
  if (!bcsCanRecord_(u)) throw new Error('Bạn chỉ có quyền tra cứu báo cáo soạn hàng.');
  code = String(code || '').trim();
  if (!code) throw new Error('Chưa có mã đơn.');
  if (!photo || !photo.base64) throw new Error('Ảnh rỗng.');
  const stamp = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmmss');
  const name = code.replace(/[\\/:*?"<>|]/g, '_') + '_' + stamp + '_' + (Number(photo.n) || 1) + '.jpg';
  const file = bcsMonthFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(photo.base64), photo.mime || 'image/jpeg', name));
  return { id: file.getId() };
}

/** Lưu 1 dòng báo cáo soạn hàng. p = { code, type: 'photo' | 'cctv', ids: [...], cctv, note, requestId } */
function bcsSave(token, p) {
  const u = requireFeature_(token, 'bcsoan');
  if (!bcsCanRecord_(u)) throw new Error('Bạn chỉ có quyền tra cứu báo cáo soạn hàng.');
  p = p || {};
  const code = String(p.code || '').trim();
  if (!code) throw new Error('Chưa có mã đơn.');
  const photo = p.type !== 'cctv';
  const ids = (p.ids || []).map(String).filter(Boolean);
  if (photo && !ids.length) throw new Error('Chưa có ảnh nào được tải lên.');
  onceRequest_(p.requestId);
  const ts = scanTime_(p.ts);      // thời điểm quét trên máy (gửi muộn khi mất mạng vẫn đúng giờ)
  const row = [ts, u.username, u.name, code, photo ? 'Chụp ảnh' : 'Ghi hình CCTV', ids.length, ids.join(','),
               ids.map(id => 'https://drive.google.com/file/d/' + id + '/view').join('\n'), cctvLabel_(p.cctv), String(p.note || '')];
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = appSheet_(SH_BCS, BCS_HEADERS);
    const st = sh.getLastRow() + 1;
    safe_(() => { sh.getRange(st, 4).setNumberFormat('@'); sh.getRange(st, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'); });
    sh.getRange(st, 1, 1, BCS_HEADERS.length).setValues([row]);
  } finally { lock.releaseLock(); }
  return { saved: true, time: Utilities.formatDate(ts, 'GMT+7', 'HH:mm:ss dd/MM/yyyy') };
}

function cctvLabel_(code) {
  code = String(code || '').trim(); if (!code) return '';
  const c = cctvRead_().find(x => key_(x.code) === key_(code));
  return c ? c.code + ' – ' + c.name : code;
}
/** Tra cứu theo mã đơn (để trống = 30 báo cáo mới nhất) */
function bcsSearch(token, q) {
  const u = requireFeature_(token, 'bcsoan');
  q = key_(q);
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_BCS);
  const out = [];
  if (sh && sh.getLastRow() >= 2) {
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, BCS_HEADERS.length).getValues();
    for (let i = v.length - 1; i >= 0 && out.length < (q ? 100 : 30); i--) {
      const r = v[i];
      if (q && key_(r[3]).indexOf(q) === -1) continue;
      out.push({ time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM/yyyy HH:mm') : String(r[0]),
                 user: String(r[2]), code: String(r[3]), type: String(r[4]), ids: String(r[6] || '').split(',').filter(Boolean),
                 cctv: String(r[8] || ''), note: String(r[9] || '') });
    }
  }
  return { rows: out, canRecord: bcsCanRecord_(u) };
}

/** Trả ảnh về app (base64) – ảnh không cần chia sẻ công khai. Chỉ đọc ảnh nằm trong thư mục BC soạn hàng. */
function bcsPhoto(token, id) {
  requireFeature_(token, 'bcsoan');
  let f;
  try { f = DriveApp.getFileById(String(id)); } catch (e) { throw new Error('DELETED'); }
  if (f.isTrashed()) throw new Error('DELETED');      // ảnh đã xóa (nằm trong Thùng rác Drive) → không hiển thị
  const ps = f.getParents();
  let ok = false;
  while (ps.hasNext() && !ok) {
    const p = ps.next();
    if (p.getId() === BCS_FOLDER_ID) ok = true;
    else { const gp = p.getParents(); while (gp.hasNext()) if (gp.next().getId() === BCS_FOLDER_ID) ok = true; }
  }
  if (!ok) throw new Error('Ảnh không thuộc thư mục báo cáo soạn hàng.');
  const b = f.getBlob();
  return 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes());
}

/* =====================================================================
 *  THÔNG BÁO TRONG APP (chuông 🔔)
 *  Sheet "Thong bao": Thời gian | Người nhận (username) | Loại | Mã đơn | Nội dung | Người gửi | Đã đọc | Đọc lúc
 *   • Kế toán bấm "Gửi YC thu nợ"  → sale phụ trách đơn + các manager
 *   • Đơn Yêu cầu thu nợ quá 6 ngày → mỗi ngày 1 lần nhắc sale + tổng hợp cho kế toán/admin (loại 'late', debtLateCheck_)
 *   • Lời nhắn mới trong 1 đơn      → sale phụ trách + kế toán + những ai đã nhắn trong đơn (trừ người gửi)
 * ===================================================================== */
const SH_NOTIF = 'Thong bao';
const NOTIF_HEADERS = ['Thời gian', 'Người nhận', 'Loại', 'Mã đơn', 'Nội dung', 'Người gửi', 'Đã đọc', 'Đọc lúc'];
function activeUsers_() {
  const v = getUserSheet_().getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    const un = String(v[i][0]).trim();
    if (un && isActive_(v[i][6])) out.push({ u: un, role: normRole_(v[i][1]), name: String(v[i][2]).trim() || un });
  }
  return out;
}
/** Username của nhân viên có tên khớp với cột Sale phụ trách */
function usersByName_(users, name) {
  if (!String(name || '').trim()) return [];
  return users.filter(x => normName_(x.name) === normName_(name) || sameMan_(x.name, name)).map(x => x.u);
}
function notifyAdd_(list) {      // list: [{ to, type, so, text, from }]
  if (!list.length) return;
  const sh = appSheet_(SH_NOTIF, NOTIF_HEADERS);
  const now = new Date();
  const rows = list.map(n => [now, n.to, n.type, n.so, String(n.text).slice(0, n.type === 'late' ? 1500 : 500), n.from, '', '']);
  const st = sh.getLastRow() + 1;
  safe_(() => { sh.getRange(st, 1, rows.length, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'); sh.getRange(st, 4, rows.length, 1).setNumberFormat('@'); });
  sh.getRange(st, 1, rows.length, NOTIF_HEADERS.length).setValues(rows);
}
function notifyAsk_(u, rows) {          // rows: dòng sheet Cong no vừa chuyển "Yêu cầu thu nợ"
  try {
    const users = activeUsers_(), managers = users.filter(x => x.role === 'manager').map(x => x.u);
    const by = {};
    rows.forEach(r => {
      usersByName_(users, debtSale_(r)).concat(managers).forEach(to => {
        if (key_(to) === key_(u.username)) return;
        (by[to] = by[to] || []).push(String(r[0]));
      });
    });
    notifyAdd_(Object.keys(by).map(to => {
      const sos = [...new Set(by[to])];
      return { to: to, type: 'ask', so: sos.join(','), from: u.name,
               text: u.name + ' gửi yêu cầu thu nợ ' + (sos.length === 1 ? 'đơn ' + sos[0] : sos.length + ' đơn: ' + sos.slice(0, 5).join(', ') + (sos.length > 5 ? '…' : '')) };
    }));
  } catch (e) {}
}
function notifyMsg_(u, so, sale, text) {
  try {
    const users = activeUsers_();
    const to = new Set(usersByName_(users, sale).concat(users.filter(x => x.role === 'accountant').map(x => x.u)));
    debtTalkRows_().forEach(r => { if (r[2] === 'msg' && key_(r[1]) === key_(so)) to.add(String(r[3]).trim()); });
    notifyAdd_([...to].filter(x => x && key_(x) !== key_(u.username))
      .map(x => ({ to: x, type: 'msg', so: so, from: u.name, text: u.name + ' nhắn về đơn ' + so + ': ' + text })));
  } catch (e) {}
}
/* ---------- Nhắc công nợ quá hạn (từ 2026-12-04f) ----------
 * Đơn "Yêu cầu thu nợ" quá DEBT_LATE_DAYS ngày kể từ lúc kế toán gửi yêu cầu mà chưa Hoàn thành / chưa xóa
 * → mỗi ngày 1 lần (từ DEBT_LATE_HOUR giờ sáng) gửi 1 thông báo gộp (loại 'late'):
 *   • sale phụ trách (không có thì sale thu nợ cột P): danh sách đơn của mình
 *   • mọi kế toán + admin: bản tổng hợp theo sale
 * Không cần trigger: chạy ở lần gọi notifList đầu tiên trong ngày sau 8 giờ (chuông kiểm tra 60 giây/lần). */
const DEBT_LATE_DAYS = 6, DEBT_LATE_HOUR = 8;
const vnd_ = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
function debtLateCheck_() {
  const now = new Date();
  if (Number(Utilities.formatDate(now, 'GMT+7', 'H')) < DEBT_LATE_HOUR) return;
  const day = Utilities.formatDate(now, 'GMT+7', 'yyyyMMdd'), cache = CacheService.getScriptCache();
  if (cache.get('debt_late_day') === day) return;
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('DEBT_LATE_DAY') === day) { cache.put('debt_late_day', day, 21600); return; }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    if (props.getProperty('DEBT_LATE_DAY') === day) return;
    props.setProperty('DEBT_LATE_DAY', day);           // ghi trước: lỗi giữa chừng cũng không gửi lặp trong ngày
    debtLateRun_(now);
  } finally { lock.releaseLock(); cache.put('debt_late_day', day, 21600); }
}
/** Lúc gửi yêu cầu thu nợ: cột Q; đơn yêu cầu trước bản này thì lấy thông báo 'ask' gần nhất có mã đơn, cuối cùng là cột M */
function debtAskTimes_() {
  const m = {}, sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_NOTIF);
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(r => {
    if (String(r[2]) !== 'ask' || !(r[0] instanceof Date)) return;
    String(r[3]).split(',').forEach(so => { const k = key_(so); if (k && (!m[k] || m[k] < r[0])) m[k] = r[0]; });
  });
  return m;
}
/** Danh sách đơn quá hạn: [{ so, name, sale, collector, remain, at (Date), days }] – mới nhất ở cuối */
function debtLateList_(now) {
  const today = dayNo_(now || new Date());
  const asks = debtLedger_().filter(r => String(r[10]) === DEBT_ST.ASK && !debtSample_(r[0]));
  if (!asks.length) return [];
  let old = null;
  return asks.map(r => {
    let at = r[16] instanceof Date ? r[16] : null;
    if (!at) { old = old || debtAskTimes_(); at = old[key_(r[0])] || (r[12] instanceof Date ? r[12] : null); }
    if (!at) return null;
    const days = today - dayNo_(at);
    if (days <= DEBT_LATE_DAYS) return null;
    return { so: String(r[0]), name: String(r[2] || ''), sale: debtSale_(r), collector: !!debtColl_(r),
             remain: num_(r[6]) - num_(r[14]), at: at, days: days };
  }).filter(Boolean).sort((a, b) => b.days - a.days);
}
function debtLateRun_(now) {
  const late = debtLateList_(now);
  if (!late.length) return 0;
  const users = activeUsers_(), out = [];
  const head = n => 'Nhắc thu nợ quá hạn: ' + n + ' đơn đã yêu cầu thu nợ quá ' + DEBT_LATE_DAYS + ' ngày, chưa có kết quả:';
  const line = x => '• ' + x.so + ' · ' + x.name + ' · còn ' + vnd_(x.remain) + ' · YC ' + Utilities.formatDate(x.at, 'GMT+7', 'dd/MM') + ' · ' + x.days + ' ngày';
  const cap = (lines, max) => lines.length > max ? lines.slice(0, max).concat(['… và ' + (lines.length - max) + ' đơn khác']) : lines;
  // 1) Sale: đơn của mình
  const bySale = {};
  late.forEach(x => usersByName_(users, x.sale).forEach(to => (bySale[to] = bySale[to] || []).push(x)));
  Object.keys(bySale).forEach(to => {
    const l = bySale[to];
    out.push({ to: to, type: 'late', so: l.map(x => x.so).join(','), from: 'Hệ thống',
               text: [head(l.length)].concat(cap(l.map(line), 5)).concat(['Vui lòng thu nợ hoặc nhắn kế toán tình hình thu.']).join('\n') });
  });
  // 2) Kế toán + admin: tổng hợp theo sale
  const g = {};
  late.forEach(x => { const k = x.sale || 'Chưa có sale'; const o = g[k] || (g[k] = { n: 0, amt: 0, max: 0, col: true }); o.col = o.col && x.collector; o.n++; o.amt += x.remain; o.max = Math.max(o.max, x.days); });
  const total = late.reduce((s, x) => s + x.remain, 0);
  const sum = ['Tổng hợp quá hạn thu nợ: ' + late.length + ' đơn yêu cầu thu nợ quá ' + DEBT_LATE_DAYS + ' ngày chưa có kết quả, còn ' + vnd_(total) + ':']
    .concat(cap(Object.keys(g).sort((a, b) => g[b].amt - g[a].amt).map(k => '• ' + k + (g[k].col ? ' (thu nợ)' : '') + ': ' + g[k].n + ' đơn · ' + vnd_(g[k].amt) + ' · lâu nhất ' + g[k].max + ' ngày'), 8)
      .map(s => s.replace(' đơn khác', ' sale khác')))
    .concat(['Bấm để xem danh sách đơn quá hạn.']).join('\n');
  users.filter(x => x.role === 'accountant' || x.role === 'admin').forEach(x => {
    if (bySale[x.u]) return;      // hiếm: vừa là sale có đơn vừa là kế toán → đã có thông báo riêng
    out.push({ to: x.u, type: 'late', so: late.map(y => y.so).join(','), from: 'Hệ thống', text: sum });
  });
  notifyAdd_(out);
  return out.length;
}
/** Chạy tay trong trình soạn Apps Script để thử (gửi ngay, bỏ qua mốc 1 lần/ngày) */
function testDebtLate() { Logger.log(JSON.stringify(debtLateList_(new Date()).map(x => [x.so, x.sale, x.days, x.remain]))); Logger.log('Đã gửi ' + debtLateRun_(new Date()) + ' thông báo'); }
/** 50 thông báo gần nhất của tôi + số chưa đọc */
function notifList(token) {
  const u = requireUser_(token);
  try { debtLateCheck_(); } catch (e) {}
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_NOTIF);
  const items = []; let unread = 0;
  if (sh && sh.getLastRow() >= 2) {
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, NOTIF_HEADERS.length).getValues(), me = key_(u.username);
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i];
      if (key_(r[1]) !== me) continue;
      const rd = !!String(r[6]).trim();
      if (!rd) unread++;
      if (items.length < 50) items.push({ id: i + 2, t: r[0] instanceof Date ? r[0].getTime() : 0,
        time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM HH:mm') : String(r[0]),
        type: String(r[2]), so: String(r[3]), text: String(r[4]), from: String(r[5]), read: rd });
    }
  }
  return { unread: unread, items: items };
}
/** Đánh dấu đã đọc: ids = [số dòng] hoặc 'all' */
function notifRead(token, ids) {
  const u = requireUser_(token);
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_NOTIF);
  if (!sh || sh.getLastRow() < 2) return { ok: true };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues(), me = key_(u.username), now = new Date();
    const want = ids === 'all' ? null : new Set((ids || []).map(Number));
    v.forEach((r, i) => {
      if (key_(r[1]) !== me || String(r[6]).trim()) return;
      if (want && !want.has(i + 2)) return;
      sh.getRange(i + 2, 7, 1, 2).setValues([['x', now]]);
    });
  } finally { lock.releaseLock(); }
  return notifList(token);
}

/* =====================================================================
 *  SINH NHẬT
 *  • Sheet "Ngay sinh": Username | Ngày sinh (dd/MM) – admin nhập trong Quản trị, hoặc mỗi người tự nhập ở Cài đặt (chỉ ngày/tháng).
 *  • Mỗi người mỗi năm 1 "bài đăng" sinh nhật (mã BD-<username>-<năm>), mọi người gửi lời chúc (kèm ảnh) vào bài đó.
 *  • Sheet "Loi chuc": Thời gian | Mã bài | Username | Người gửi | Nội dung | ID ảnh
 *  • Ảnh lưu thư mục Drive "Ân Nam – Sinh nhật" (tự tạo), xem qua app (không chia sẻ công khai).
 * ===================================================================== */
const SH_DOB = 'Ngay sinh', SH_WISH = 'Loi chuc';
const WISH_HEADERS = ['Thời gian', 'Mã bài', 'Username', 'Người gửi', 'Nội dung', 'ID ảnh'];
function normDob_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+7', 'dd/MM');
  const m = String(v || '').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})/);
  if (!m) return '';
  const d = +m[1], mo = +m[2];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return '';
  return ('0' + d).slice(-2) + '/' + ('0' + mo).slice(-2);
}
/** Ngày sinh lưu ngay trong sheet User, cột tiêu đề "Ngày sinh" (dd/MM). Tìm theo tiêu đề nên đặt cột ở đâu cũng được. */
function dobCol_(sh, create) {
  const lc = Math.max(sh.getLastColumn(), USER_HEADERS.length);
  const h = sh.getRange(1, 1, 1, lc).getValues()[0];
  const i = h.findIndex(x => String(x).trim().toLowerCase().indexOf('ngày sinh') === 0);
  if (i !== -1) return i + 1;
  if (!create) return 0;
  // Cột mới đặt ngay sau cột cuối cùng có tiêu đề (sheet User đang là "Bảng" A:J → cột K)
  let col = h.length; while (col > 0 && !String(h[col - 1]).trim()) col--; col++;
  try { sh.getRange(1, col).setValue('Ngày sinh'); }
  catch (e) { throw new Error('Sheet User đang là "Bảng" nên không tự thêm được cột. Hãy thêm cột "Ngày sinh" vào cuối Bảng trong sheet User.'); }
  safe_(() => { sh.getRange(1, col).setFontWeight('bold').setBackground('#0b5cab').setFontColor('#ffffff'); sh.getRange(2, col, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@'); });
  // Chuyển dữ liệu từ sheet "Ngay sinh" cũ (nếu đã tạo ở bản trước) rồi xóa sheet đó
  const ss = SpreadsheetApp.openById(APP_SS_ID), old = ss.getSheetByName(SH_DOB);
  if (old) {
    const m = {};
    if (old.getLastRow() >= 2) old.getRange(2, 1, old.getLastRow() - 1, 2).getValues().forEach(r => { const d = normDob_(r[1]); if (r[0] && d) m[key_(r[0])] = d; });
    const n = sh.getLastRow();
    if (n >= 2) {
      const us = sh.getRange(2, 1, n - 1, 1).getValues();
      userWrite_(sh.getRange(2, col, n - 1, 1), us.map(r => [m[key_(r[0])] || '']));
    }
    safe_(() => ss.deleteSheet(old));
  }
  return col;
}
function dobMap_() {
  const sh = getUserSheet_(), col = dobCol_(sh, false), m = {};
  if (!col || sh.getLastRow() < 2) return m;
  const n = sh.getLastRow() - 1, us = sh.getRange(2, 1, n, 1).getValues(), ds = sh.getRange(2, col, n, 1).getValues();
  us.forEach((r, i) => { const k = key_(r[0]), d = normDob_(ds[i][0]); if (k && d) m[k] = d; });
  return m;
}
function setDob_(username, dob) {
  const d = String(dob || '').trim() ? normDob_(dob) : '';
  if (String(dob || '').trim() && !d) throw new Error('Ngày sinh không hợp lệ – nhập dạng ngày/tháng, VD 25/12.');
  const sh = getUserSheet_(), col = dobCol_(sh, true);
  const v = sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  const i = v.findIndex(r => key_(r[0]) === key_(username));
  if (i === -1) throw new Error('Không tìm thấy người dùng ' + username + '.');
  safe_(() => sh.getRange(i + 2, col).setNumberFormat('@'));
  userWrite_(sh.getRange(i + 2, col), [[d]]);
  return d;
}
/** Mỗi người tự cập nhật ngày sinh của mình (Cài đặt) */
function setMyDob(token, dob) {
  const u = requireUser_(token);
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { return { dob: setDob_(u.username, dob) }; } finally { lock.releaseLock(); }
}
function getMyDob(token) { const u = requireUser_(token); return { dob: dobMap_()[key_(u.username)] || '' }; }

function bdFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('BD_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('Ân Nam – Sinh nhật (ảnh lời chúc)');
  props.setProperty('BD_FOLDER_ID', f.getId());
  return f;
}
const bdPostId_ = (un, y) => 'BD-' + String(un).trim().toLowerCase() + '-' + y;
function bdWishRows_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_WISH);
  return sh && sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, WISH_HEADERS.length).getValues() : [];
}
/** Sinh nhật hôm nay + bảng tin các bài sinh nhật gần đây */
function bdHome(token) {
  const u = requireUser_(token);
  const users = activeUsers_(), dob = dobMap_(), now = new Date();
  const y = +Utilities.formatDate(now, 'GMT+7', 'yyyy');
  const dd = d => Utilities.formatDate(d, 'GMT+7', 'dd/MM');
  const wishes = bdWishRows_(), stat = {};
  wishes.forEach(r => { const k = String(r[1]); const o = stat[k] || (stat[k] = { n: 0, imgs: 0, mine: false, last: null }); o.n++; if (r[5]) o.imgs++;
    if (key_(r[2]) === key_(u.username)) o.mine = true; o.last = { by: String(r[3]), text: String(r[4]).slice(0, 80) }; });
  const post = (x, yr) => { const id = bdPostId_(x.u, yr), s = stat[id] || { n: 0, imgs: 0, mine: false, last: null };
    return { id: id, u: x.u, name: x.name, dob: dob[key_(x.u)], wishes: s.n, imgs: s.imgs, iWished: s.mine, last: s.last, me: key_(x.u) === key_(u.username) }; };
  const today = users.filter(x => dob[key_(x.u)] === dd(now)).map(x => post(x, y));
  // Bảng tin: các bài có lời chúc (60 ngày gần nhất), mới nhất trước
  const ids = {}; wishes.forEach(r => { const t = r[0] instanceof Date ? r[0].getTime() : 0; if (Date.now() - t < 60 * 86400000) ids[String(r[1])] = Math.max(ids[String(r[1])] || 0, t); });
  const feed = Object.keys(ids).sort((a, b) => ids[b] - ids[a]).map(id => {
    const m = id.match(/^BD-(.+)-(\d{4})$/); if (!m) return null;
    const x = users.find(v => key_(v.u) === key_(m[1])) || { u: m[1], name: m[1] };
    return Object.assign(post(x, +m[2]), { year: +m[2], at: ids[id] });
  }).filter(Boolean).slice(0, 20);
  let msgs = null; try { msgs = msgInbox_(u); } catch (e) {}
  return { today: today, feed: feed, myDob: dob[key_(u.username)] || '', msgs: msgs };
}
function bdPost(token, id) {
  const u = requireUser_(token);
  const m = String(id || '').match(/^BD-(.+)-(\d{4})$/); if (!m) throw new Error('Không tìm thấy bài sinh nhật.');
  const x = activeUsers_().find(v => key_(v.u) === key_(m[1])) || { u: m[1], name: m[1] };
  const list = bdWishRows_().filter(r => String(r[1]) === id).map((r, i) => ({
    time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM HH:mm') : String(r[0]), by: String(r[3]), u: String(r[2]),
    text: String(r[4]), img: String(r[5] || ''), mine: key_(r[2]) === key_(u.username) }));
  return { id: id, u: x.u, name: x.name, year: +m[2], dob: dobMap_()[key_(x.u)] || '', me: key_(x.u) === key_(u.username), wishes: list.reverse() };
}
function bdWish(token, id, text, img) {
  const u = requireUser_(token);
  const m = String(id || '').match(/^BD-(.+)-(\d{4})$/); if (!m) throw new Error('Không tìm thấy bài sinh nhật.');
  text = String(text || '').trim().slice(0, 1000);
  if (!text && !(img && img.base64)) throw new Error('Hãy viết lời chúc hoặc chọn ảnh.');
  let fid = '';
  if (img && img.base64) {
    const f = bdFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(img.base64), img.mime || 'image/jpeg',
      id + '_' + u.username + '_' + Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmmss') + '.jpg'));
    fid = f.getId();
  }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = appSheet_(SH_WISH, WISH_HEADERS);
    const st = sh.getLastRow() + 1;
    safe_(() => sh.getRange(st, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    sh.getRange(st, 1, 1, WISH_HEADERS.length).setValues([[new Date(), id, u.username, u.name, text, fid]]);
  } finally { lock.releaseLock(); }
  if (key_(m[1]) !== key_(u.username)) notifyAdd_([{ to: m[1], type: 'bd', so: id, from: u.name, text: '🎂 ' + u.name + ' gửi lời chúc sinh nhật bạn' + (text ? ': ' + text : ' (kèm ảnh)') }]);
  return bdPost(token, id);
}
function bdImage(token, id, fid) {
  requireUser_(token);
  if (!bdWishRows_().some(r => String(r[1]) === String(id) && String(r[5]) === String(fid))) throw new Error('Không tìm thấy ảnh.');
  let f; try { f = DriveApp.getFileById(String(fid)); } catch (e) { throw new Error('Ảnh đã bị xóa.'); }
  if (f.isTrashed()) throw new Error('Ảnh đã bị xóa.');
  const b = f.getBlob();
  return 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes());
}

/* =====================================================================
 *  LỜI NHẮN & THÔNG BÁO
 *  Sheet "Loi nhan":   Thời gian | Mã | Loại | Người gửi | Tên người gửi | Người nhận | Tên người nhận | Nội dung
 *     • Loại "Thông báo": chỉ Quản trị viên, gửi toàn bộ người dùng (Người nhận = *)
 *     • Loại "Lời nhắn":  thành viên gửi cho 1 hoặc nhiều người (username, cách nhau dấu phẩy)
 *  Sheet "Loi nhan da xem": Mã | Username | Thời gian  → đã xem thì không hiện popup nữa
 * ===================================================================== */
const SH_MSG = 'Loi nhan', SH_MSG_READ = 'Loi nhan da xem';
const MSG_HEADERS = ['Thời gian', 'Mã', 'Loại', 'Người gửi', 'Tên người gửi', 'Người nhận', 'Tên người nhận', 'Nội dung'];
const MSG_READ_HEADERS = ['Mã', 'Username', 'Thời gian'];
const MSG_DAYS = 120;
function msgRows_() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_MSG);
  if (!sh || sh.getLastRow() < 2) return [];
  const lim = Date.now() - MSG_DAYS * 86400000;
  return sh.getRange(2, 1, sh.getLastRow() - 1, MSG_HEADERS.length).getValues()
    .filter(r => r[1] && (!(r[0] instanceof Date) || r[0].getTime() >= lim))
    .map(r => ({ t: r[0] instanceof Date ? r[0].getTime() : 0, time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM/yyyy HH:mm') : String(r[0]),
      id: String(r[1]), type: String(r[2]) === 'Thông báo' ? 'tb' : 'ln', from: String(r[3]), fromName: String(r[4]) || String(r[3]),
      to: String(r[5]).trim() === '*' ? '*' : String(r[5]).split(',').map(s => s.trim()).filter(Boolean), toNames: String(r[6]), text: String(r[7]) }));
}
function msgReads_() {               // { mã: { username: true } }
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(SH_MSG_READ), m = {};
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues()
    .forEach(r => { const k = String(r[0]); (m[k] = m[k] || {})[key_(r[1])] = true; });
  return m;
}
const msgForMe_ = (m, un) => key_(m.from) !== key_(un) && (m.to === '*' || m.to.some(x => key_(x) === key_(un)));
function msgInbox_(u) {
  const rows = msgRows_(), reads = msgReads_(), me = key_(u.username);
  const inbox = rows.filter(m => msgForMe_(m, u.username)).map(m => ({ id: m.id, time: m.time, t: m.t, type: m.type, from: m.from, fromName: m.fromName,
    toNames: m.to === '*' ? 'Tất cả mọi người' : m.toNames, text: m.text, read: !!(reads[m.id] && reads[m.id][me]) }));
  const total = activeUsers_().length;
  const sent = rows.filter(m => key_(m.from) === me).map(m => {
    const r = reads[m.id] || {}, n = m.to === '*' ? total - 1 : m.to.length;
    const readBy = m.to === '*' ? Object.keys(r).length : m.to.filter(x => r[key_(x)]).length;
    return { id: m.id, time: m.time, t: m.t, type: m.type, toNames: m.to === '*' ? 'Tất cả mọi người' : m.toNames, text: m.text, readBy: Math.min(readBy, n), total: n };
  });
  const byNew = (a, b) => b.t - a.t;
  return { inbox: inbox.sort(byNew).slice(0, 100), sent: sent.sort(byNew).slice(0, 100), unread: inbox.filter(x => !x.read).length, isAdmin: u.role === 'admin' };
}
function msgInbox(token) { return msgInbox_(requireUser_(token)); }
/** to: mảng username; all = true → thông báo đến toàn bộ người dùng (chỉ Quản trị viên) */
function msgSend(token, to, text, all, rid) {
  const u = requireUser_(token);
  text = String(text || '').trim().slice(0, 2000);
  if (!text) throw new Error('Hãy nhập nội dung.');
  if (all && u.role !== 'admin') throw new Error('Chỉ Quản trị viên được gửi thông báo đến toàn bộ người dùng.');
  let toU = [], toN = [];
  if (!all) {
    const users = activeUsers_(), seen = {};
    (Array.isArray(to) ? to : [to]).forEach(x => {
      const f = users.find(v => key_(v.u) === key_(x));
      if (f && !seen[key_(f.u)] && key_(f.u) !== key_(u.username)) { seen[key_(f.u)] = 1; toU.push(f.u); toN.push(f.name); }
    });
    if (!toU.length) throw new Error('Hãy chọn người nhận.');
  }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!reqSeen_(rid)) {
      const sh = appSheet_(SH_MSG, MSG_HEADERS), st = sh.getLastRow() + 1;
      const id = 'MSG-' + Utilities.formatDate(new Date(), 'GMT+7', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 1000);
      safe_(() => { sh.getRange(st, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'); sh.getRange(st, 2, 1, 7).setNumberFormat('@'); });
      sh.getRange(st, 1, 1, MSG_HEADERS.length).setValues([[new Date(), id, all ? 'Thông báo' : 'Lời nhắn', u.username, u.name || u.username,
        all ? '*' : toU.join(', '), all ? 'Tất cả mọi người' : toN.join(', '), text]]);
      reqMark_(rid);
    }
  } finally { lock.releaseLock(); }
  return msgInbox_(u);
}
/** Đánh dấu đã xem (các lần sau không hiện popup nữa) */
function msgRead(token, ids) {
  const u = requireUser_(token);
  const reads = msgReads_(), me = key_(u.username);
  const mine = {}; msgRows_().filter(m => msgForMe_(m, u.username)).forEach(m => mine[m.id] = 1);
  const add = [...new Set((ids || []).map(String))].filter(id => mine[id] && !(reads[id] && reads[id][me]));
  if (add.length) {
    const sh = appSheet_(SH_MSG_READ, MSG_READ_HEADERS), now = new Date();
    sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add.map(id => [id, u.username, now]));
  }
  return { ok: true, marked: add.length };
}
/* ================== IN TEM (hàng chờ lệnh in → máy trạm in cạnh máy in tem) ==================
 * Người dùng (tính năng "intem") gửi lệnh → sheet "Lenh in" (Chờ in).
 * Máy trạm (tính năng "tramin") hỏi printNext mỗi 5 giây, in, rồi báo printDone.
 * Lệnh chờ quá 5 phút mà chưa in → "Đã hủy", không dồn lại.
 * Loại tem:  thaw = Rã đông 35×22 mm, 3 tem/hàng · pal = Tem pallet 50×50, 2 tem/hàng · cus = Tùy chỉnh 50×50, 2 tem/hàng
 */
const SH_PRINT = 'Lenh in';
const PRINT_HEADERS = ['Mã lệnh', 'Gửi lúc', 'Username', 'Người gửi', 'Loại tem', 'Khổ', 'Số tem', 'Nội dung',
                       'Hạn in', 'Trạng thái', 'Trạm in', 'Nhận lúc', 'In lúc', 'Ghi chú'];
const SH_TEM = 'Tem pallet';
const TEM_HEADERS = ['Mã tem', 'Lệnh in', 'Ngày tạo', 'Trạng thái', 'Dùng lúc', 'Đóng lúc'];
const PRINT_TYPES = {
  thaw: { name: 'Rã đông',   size: '35×22', cols: 3 },
  pal:  { name: 'Pallet',    size: '50×50', cols: 2 },
  cus:  { name: 'Tùy chỉnh', size: '50×50', cols: 2 }
};
const PRINT_LIFE_MS = 5 * 60000;        // lệnh chỉ được in trong 5 phút kể từ lúc gửi
const PRINT_STUCK_MS = 3 * 60000;       // "Đang in" quá 3 phút mà trạm không báo lại → "Lỗi"
const PRINT_SCAN_ROWS = 400;            // chỉ đọc 400 dòng cuối của sheet Lenh in
const TEM_ALPHA = 'ACDEFGHJKLMNPQRTUVWXY234679';   // bỏ ký tự dễ nhầm: 0/O, 1/I, 5/S, 8/B
const PS_ = { WAIT: 'Chờ in', PRINTING: 'Đang in', DONE: 'Đã in', CANCEL: 'Đã hủy', ERR: 'Lỗi' };

function printSheet_() {
  const sh = appSheet_(SH_PRINT, PRINT_HEADERS);
  safe_(() => { sh.getRange('A:A').setNumberFormat('@'); sh.getRange('H:H').setNumberFormat('@'); });
  return sh;
}
function printCanUse_(u) { if (!hasFeature_(u, 'intem') && u.role !== 'admin') throw new Error('Bạn không có quyền dùng chức năng In tem.'); }
function printIsStation_(u) { if (!hasFeature_(u, 'tramin') && u.role !== 'admin') throw new Error('Tài khoản này chưa được cấp quyền Trạm in tem.'); }
const printTime_ = v => v instanceof Date ? v.getTime() : 0;

/** Đọc các dòng cuối của sheet Lenh in: { sh, start, rows } (start = số dòng của rows[0]) */
function printRows_() {
  const sh = printSheet_(), last = sh.getLastRow();
  if (last < 2) return { sh, start: 2, rows: [] };
  const start = Math.max(2, last - PRINT_SCAN_ROWS + 1);
  return { sh, start, rows: sh.getRange(start, 1, last - start + 1, PRINT_HEADERS.length).getValues() };
}
/** Hủy lệnh quá 5 phút, đánh dấu lỗi lệnh "Đang in" bị treo. Ghi lại các ô đã đổi. */
function printExpire_(d) {
  const now = Date.now();
  d.rows.forEach((r, i) => {
    let st = null, note = '';
    if (r[9] === PS_.WAIT && now - printTime_(r[1]) > PRINT_LIFE_MS) { st = PS_.CANCEL; note = 'Quá 5 phút chưa in, tự hủy'; }
    else if (r[9] === PS_.PRINTING && now - printTime_(r[11]) > PRINT_STUCK_MS) { st = PS_.ERR; note = 'Trạm in không báo kết quả, kiểm tra tem đã ra chưa'; }
    if (!st) return;
    r[9] = st; r[13] = note;
    d.sh.getRange(d.start + i, 10).setValue(st);
    d.sh.getRange(d.start + i, 14).setValue(note);
    if (st === PS_.CANCEL) printVoidCodes_(r);
  });
}
/** Lệnh tem pallet bị hủy (chưa in) → mã tem của lệnh đó chuyển "Đã hủy" để không bị dùng nhầm */
function printVoidCodes_(r) {
  if (String(r[4]) !== PRINT_TYPES.pal.name) return;
  const sh = appSheet_(SH_TEM, TEM_HEADERS), n = sh.getLastRow() - 1;
  if (n < 1) return;
  const v = sh.getRange(2, 2, n, 3).getValues(), id = String(r[0]);
  v.forEach((x, i) => { if (String(x[0]) === id && x[2] === 'Chưa dùng') sh.getRange(i + 2, 4).setValue('Đã hủy (không in)'); });
}
function printJobOut_(r) {
  let content = {};
  try { content = JSON.parse(String(r[7] || '{}')); } catch (e) {}
  const fmt = v => v instanceof Date ? Utilities.formatDate(v, 'GMT+7', 'HH:mm:ss dd/MM') : '';
  return { id: String(r[0]), t: printTime_(r[1]), time: fmt(r[1]), user: String(r[2]), by: String(r[3]),
           type: String(r[4]), size: String(r[5]), qty: Number(r[6]) || 0, content: content,
           expire: printTime_(r[8]), status: String(r[9]), station: String(r[10]), printedAt: fmt(r[12]), note: String(r[13] || '') };
}
function printStation_() {
  try { return JSON.parse(CacheService.getScriptCache().get('print_station') || 'null'); } catch (e) { return null; }
}
function printNewCodes_(n) {
  const sh = appSheet_(SH_TEM, TEM_HEADERS), used = {};
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(r => { used[String(r[0])] = 1; });
  const out = [];
  while (out.length < n) {
    let c = 'P-';
    for (let k = 0; k < 6; k++) c += TEM_ALPHA.charAt(Math.floor(Math.random() * TEM_ALPHA.length));
    if (!used[c]) { used[c] = 1; out.push(c); }
  }
  return out;
}
/** iso yyyy-mm-dd hoặc dd/mm/yyyy → dd/mm/yyyy */
function printDate_(v, label) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) + '/' + m[3];
  throw new Error('Chưa nhập ' + label + '.');
}

/** Gửi lệnh in. req = { type, qty, d1, d2, c1, c2, c3, reqId } */
function printRequest(token, req) {
  const u = requireUser_(token); printCanUse_(u);
  req = req || {};
  const T = PRINT_TYPES[req.type];
  if (!T) throw new Error('Loại tem không hợp lệ.');
  if (reqSeen_(req.reqId)) return { dup: true };
  let qty = Math.floor(Number(req.qty) || 0);
  if (qty < 1) throw new Error('Nhập số tem cần in.');
  if (qty > 200) throw new Error('Mỗi lệnh in tối đa 200 tem.');
  qty = Math.ceil(qty / T.cols) * T.cols;            // in đủ hàng (2 hoặc 3 tem/hàng)
  let content;
  if (req.type === 'thaw') content = { d1: printDate_(req.d1, 'Ngày rã đông'), d2: printDate_(req.d2, 'HSD sau rã đông') };
  else if (req.type === 'cus' && String(req.f) === '1') {   // tùy chỉnh 1 ô (theo anh John 19/12/2026)
    content = { f: '1', c1: String(req.c1 || '').slice(0, 200) };
    if (!content.c1.trim()) throw new Error('Nhập nội dung tem.');
  }
  else if (req.type === 'cus') {
    content = { c1: String(req.c1 || '').slice(0, 200), c2: String(req.c2 || '').slice(0, 120), c3: String(req.c3 || '').replace(/[\r\n]+/g, ' ').slice(0, 60) };
    if (!(content.c1 + content.c2 + content.c3).trim()) throw new Error('Nhập nội dung tem.');
  }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (reqSeen_(req.reqId)) return { dup: true };
    const now = new Date();
    const id = 'IN-' + Utilities.formatDate(now, 'GMT+7', 'yyMMddHHmmss') + '-' + ('00' + Math.floor(Math.random() * 1000)).slice(-3);
    if (req.type === 'pal') {
      const codes = printNewCodes_(qty);
      content = { codes: codes };
      const sh = appSheet_(SH_TEM, TEM_HEADERS), st = sh.getLastRow() + 1;
      safe_(() => sh.getRange(st, 1, codes.length, 2).setNumberFormat('@'));
      sh.getRange(st, 1, codes.length, 4).setValues(codes.map(c => [c, id, now, 'Chưa dùng']));
    }
    const sh = printSheet_(), row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, PRINT_HEADERS.length).setValues([[id, now, u.username, u.name, T.name, T.size, qty, JSON.stringify(content),
      new Date(now.getTime() + PRINT_LIFE_MS), PS_.WAIT, '', '', '', '']]);
    safe_(() => sh.getRange(row, 2).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    safe_(() => sh.getRange(row, 9).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    CacheService.getScriptCache().put('print_pending', '1', 900);
    reqMark_(req.reqId);
    return { id: id, qty: qty, station: printStation_() };
  } finally { lock.releaseLock(); }
}

/** Lệnh in của tôi trong 24 giờ (admin: all = true để xem của mọi người) + trạng thái trạm in */
function printList(token, all) {
  const u = requireUser_(token); printCanUse_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let d;
  try { d = printRows_(); printExpire_(d); } finally { lock.releaseLock(); }
  const me = key_(u.username), since = Date.now() - 24 * 3600000, items = [];
  for (let i = d.rows.length - 1; i >= 0 && items.length < 50; i--) {
    const r = d.rows[i];
    if (printTime_(r[1]) < since) break;
    if (!(all && u.role === 'admin') && key_(r[2]) !== me) continue;
    const j = printJobOut_(r);
    if (j.type === 'Pallet') j.content = { codes: (j.content.codes || []).slice(0, 4), more: Math.max(0, (j.content.codes || []).length - 4) };
    items.push(j);
  }
  return { now: Date.now(), station: printStation_(), items: items };
}

function printCancel(token, id) {
  const u = requireUser_(token); printCanUse_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const d = printRows_(); printExpire_(d);
    const i = d.rows.findIndex(r => String(r[0]) === String(id));
    if (i === -1) throw new Error('Không tìm thấy lệnh in ' + id + '.');
    const r = d.rows[i];
    if (key_(r[2]) !== key_(u.username) && u.role !== 'admin') throw new Error('Bạn chỉ hủy được lệnh của mình.');
    if (r[9] !== PS_.WAIT) throw new Error('Lệnh đang ở trạng thái "' + r[9] + '", không hủy được.');
    d.sh.getRange(d.start + i, 10).setValue(PS_.CANCEL);
    d.sh.getRange(d.start + i, 14).setValue('Người gửi hủy');
    printVoidCodes_(r);
    return true;
  } finally { lock.releaseLock(); }
}

/** Máy trạm: báo đang chạy + nhận lệnh cũ nhất còn hạn (null nếu không có). Lệnh đọc cả sheet tối đa mỗi 60 giây khi không có lệnh mới. */
function printNext(token, stationName) {
  const u = requireUser_(token); printIsStation_(u);
  const cache = CacheService.getScriptCache();
  const name = String(stationName || u.name || u.username).slice(0, 40);
  cache.put('print_station', JSON.stringify({ at: Date.now(), name: name }), 600);
  if (!cache.get('print_pending') && cache.get('print_scan')) return null;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const d = printRows_(); printExpire_(d);
    cache.put('print_scan', '1', 60);
    const now = Date.now();
    const i = d.rows.findIndex(r => r[9] === PS_.WAIT && now - printTime_(r[1]) <= PRINT_LIFE_MS);
    if (i === -1) { cache.remove('print_pending'); return null; }
    const r = d.rows[i];
    r[9] = PS_.PRINTING; r[10] = name; r[11] = new Date();
    d.sh.getRange(d.start + i, 10, 1, 3).setValues([[r[9], r[10], r[11]]]);
    safe_(() => d.sh.getRange(d.start + i, 12).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    const job = printJobOut_(r);
    job.kind = Object.keys(PRINT_TYPES).find(k => PRINT_TYPES[k].name === job.type) || '';
    return job;
  } finally { lock.releaseLock(); }
}

/** Máy trạm báo kết quả: ok = true → Đã in; false → Lỗi (kèm lý do) */
function printDone(token, id, ok, err) {
  const u = requireUser_(token); printIsStation_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const d = printRows_();
    const i = d.rows.findIndex(r => String(r[0]) === String(id));
    if (i === -1) return false;
    const row = d.start + i;
    if (ok) { d.sh.getRange(row, 10).setValue(PS_.DONE); d.sh.getRange(row, 13).setValue(new Date()); safe_(() => d.sh.getRange(row, 13).setNumberFormat('dd/MM/yyyy HH:mm:ss')); }
    else { d.sh.getRange(row, 10).setValue(PS_.ERR); d.sh.getRange(row, 14).setValue(String(err || 'Lỗi khi in').slice(0, 300)); }
    return true;
  } finally { lock.releaseLock(); }
}

/* ================== QUẢN LÝ PALLET (tem QR dán 1 lần) ==================
 * Vị trí: kệ R1–R4 × 8 cột × 4 tầng → "R2-05-T3" (tem trên kệ chỉ có "R2-05", nhân viên chọn tầng).
 *         Khu sàn F1–F5 × 4 cột × 4 tầng → "F1-01-T2" (từ 04/12/2026, theo bố trí kho thật: trước phòng họp và văn phòng).
 *         Từ 15/12/2026 còn 4 cột (bỏ cột 05): pallet đang ở F*-05 vẫn chuyển ra / lấy ra / sửa được, không cất mới vào cột 05.
 *         Khu R0 cũ (8 dãy, không tầng) đã bỏ: không cất/chuyển vào R0 được nữa, pallet còn ở R0 vẫn chuyển ra / lấy ra được.
 * Mã tem pallet lấy từ sheet "Tem pallet" (do tính năng In tem tạo): Chưa dùng → Đang dùng → Đã đóng.
 * Mỗi ô kệ (kệ-cột-tầng) chứa 1 pallet.
 * 1 pallet có thể chứa NHIỀU mã hàng (từ 29/11/2026): sheet "Pallet" ghi mỗi mã hàng + batch là 1 dòng, cùng Mã tem,
 * cùng vị trí. Dòng lấy hết → "Đã lấy hết"; mọi dòng của tem lấy hết → tem "Đã đóng".
 */
const PL_RACKS = ['R1', 'R2', 'R3', 'R4'], PL_COLS = 8, PL_LEVELS = 4, PL_FLOOR = 'R0', PL_LANES = 8;
const PL_ZONES = ['F1', 'F2', 'F3', 'F4', 'F5'], PL_ZCOLS = 4, PL_ZLEVELS = 4;   // 4 cột từ 15/12/2026 (trước là 5, anh John)
const SH_PL = 'Pallet', SH_PL_LOG = 'Pallet Log';
const PL_HEADERS = ['Mã tem', 'Mã hàng', 'Tên hàng', 'Batch', 'HSD', 'SL cất', 'SL còn', 'Kệ', 'Cột', 'Tầng', 'Vị trí',
                    'Trạng thái', 'Cất lúc', 'Cất bởi', 'Cập nhật lúc', 'Đóng lúc', 'Ghi chú'];
const PL_LOG_HEADERS = ['Thời gian', 'Username', 'Nhân viên', 'Thao tác', 'Mã tem', 'Mã hàng', 'Từ vị trí', 'Đến vị trí', 'SL thay đổi', 'SL còn', 'reqId'];
const PL_ON = 'Trên kệ', PL_DONE = 'Đã lấy hết';

function plSheet_(fmt) {
  const sh = appSheet_(SH_PL, PL_HEADERS);
  if (fmt) safe_(() => { sh.getRange('A:E').setNumberFormat('@'); sh.getRange('H:K').setNumberFormat('@'); });   // chỉ định dạng khi chạy setup()
  return sh;
}
/* Bộ nhớ tạm sơ đồ kệ: đọc sheet Pallet 1 lần, các lần mở sau lấy từ cache (xóa/ghi lại mỗi khi cất/chuyển/lấy) */
const PL_CACHE_KEY = 'pl_map_v1', PL_CACHE_SEC = 600, PL_VER_KEY = 'pl_ver';
/* Mã phiên bản sơ đồ: đổi mỗi lần Cất/Chuyển/Lấy ra. Máy đang mở sơ đồ hỏi plPoll vài giây một lần,
 * chỉ khi mã đổi mới nhận sơ đồ mới → mọi người thấy thay đổi gần như ngay, mà lệnh hỏi rất nhẹ (chỉ đọc cache). */
function plVer_(bump) {
  const c = CacheService.getScriptCache();
  let v = bump ? '' : c.get(PL_VER_KEY);
  if (!v) { v = String(Date.now()); c.put(PL_VER_KEY, v, 21600); }
  return v;
}
function plMapData_(rows) {
  return { racks: PL_RACKS, cols: PL_COLS, levels: PL_LEVELS, floor: PL_FLOOR, lanes: PL_LANES, zones: PL_ZONES, zcols: PL_ZCOLS, zlevels: PL_ZLEVELS, now: Date.now(),
           items: rows.filter(r => r[11] === PL_ON).map(plOut_) };
}
function plCachePut_(m) {
  try { const j = JSON.stringify(m); if (j.length < 95000) CacheService.getScriptCache().put(PL_CACHE_KEY, j, PL_CACHE_SEC); else CacheService.getScriptCache().remove(PL_CACHE_KEY); }
  catch (e) { try { CacheService.getScriptCache().remove(PL_CACHE_KEY); } catch (x) {} }
}
/** Sau khi ghi: dựng lại sơ đồ từ dữ liệu vừa đọc (đã sửa trong bộ nhớ) → lưu cache và trả về cho giao diện, khỏi gọi plMap lần nữa */
function plAfterWrite_(rows) { const m = plMapData_(rows); plCachePut_(m); m.ver = plVer_(true); return m; }
/** Tìm dòng theo mã (khớp nguyên ô) trong 1 cột, không đọc cả sheet */
function plFindRows_(sh, col, code) {
  const n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, col, n, 1).createTextFinder(code).matchEntireCell(true).findAll().map(r => r.getRow());
}
function plCanUse_(u) { if (!hasFeature_(u, 'pallet') && u.role !== 'admin') throw new Error('Bạn không có quyền dùng chức năng Quản lý pallet.'); }
/** Chuẩn hóa vị trí: { rack, col, lv } → { code, rack, col, lv } hoặc báo lỗi */
function plLoc_(rack, col, lv) {
  rack = String(rack || '').trim().toUpperCase();
  const c = parseInt(col, 10), l = parseInt(lv, 10);
  if (rack === PL_FLOOR) throw new Error('Khu R0 đã bỏ. Dùng khu sàn F1–F5 (VD F1-03) hoặc kệ R1–R4.');
  if (PL_ZONES.indexOf(rack) !== -1) {
    if (!(c >= 1 && c <= PL_ZCOLS)) throw new Error('Cột khu sàn không hợp lệ (1–' + PL_ZCOLS + ').');
    if (!(l >= 1 && l <= PL_ZLEVELS)) throw new Error('Chọn tầng (1–' + PL_ZLEVELS + ').');
    return { code: rack + '-' + ('0' + c).slice(-2) + '-T' + l, rack: rack, col: c, lv: l };
  }
  if (PL_RACKS.indexOf(rack) === -1) throw new Error('Kệ không hợp lệ: ' + rack + '.');
  if (!(c >= 1 && c <= PL_COLS)) throw new Error('Cột không hợp lệ (1–' + PL_COLS + ').');
  if (!(l >= 1 && l <= PL_LEVELS)) throw new Error('Chọn tầng (1–' + PL_LEVELS + ').');
  return { code: rack + '-' + ('0' + c).slice(-2) + '-T' + l, rack: rack, col: c, lv: l };
}
function plRows_() {
  const sh = plSheet_(), n = sh.getLastRow() - 1;
  return { sh: sh, rows: n > 0 ? sh.getRange(2, 1, n, PL_HEADERS.length).getValues() : [] };
}
function plOut_(r) {
  const t = v => v instanceof Date ? v.getTime() : 0;
  return { tem: String(r[0]), item: String(r[1]), name: String(r[2]), batch: String(r[3]), exp: String(r[4]),
           qty0: Number(r[5]) || 0, qty: Number(r[6]) || 0, rack: String(r[7]), col: Number(r[8]) || 0, lv: Number(r[9]) || 0,
           loc: String(r[10]), status: String(r[11]), at: t(r[12]), by: String(r[13]), upd: t(r[14]) };
}
function plLog_(u, op, tem, item, from, to, dq, left, rid) {
  const sh = appSheet_(SH_PL_LOG, PL_LOG_HEADERS), row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, PL_LOG_HEADERS.length).setValues([[new Date(), u.username, u.name, op, tem, item, from, to, dq, left, rid || '']]);
  safe_(() => sh.getRange(row, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
}
function plTemRow_(code) {
  const sh = appSheet_(SH_TEM, TEM_HEADERS), rows = plFindRows_(sh, 1, code);
  if (!rows.length) return null;
  const row = rows[rows.length - 1];
  return { sh: sh, row: row, status: String(sh.getRange(row, 4).getValue()) };
}
/** Mọi dòng (mã hàng) đang trên kệ của 1 tem → danh sách chỉ số dòng trong d.rows */
function plFindOpen_(d, tem) {
  const out = [];
  d.rows.forEach((r, i) => { if (String(r[0]).toUpperCase() === tem && r[11] === PL_ON) out.push(i); });
  if (!out.length) throw new Error('Tem ' + tem + ' không có pallet nào đang trên kệ.');
  return out;
}
/** Danh sách mã hàng gửi lên khi Cất hàng: p.lines = [{ item, name, batch, qty }] (hoặc 1 mã theo kiểu cũ p.item…).
 *  Cùng mã + cùng batch thì cộng dồn. */
function plLines_(p) {
  const src = Array.isArray(p.lines) && p.lines.length ? p.lines : [{ item: p.item, name: p.name, batch: p.batch, qty: p.qty }];
  if (src.length > 50) throw new Error('Tối đa 50 mã hàng trên 1 pallet.');
  const out = [], key = {};
  src.forEach(x => {
    x = x || {};
    const item = String(x.item || '').trim(), batch = String(x.batch || '').trim(), qty = Number(x.qty);
    if (!item) throw new Error('Chưa chọn mặt hàng.');
    if (!(qty > 0)) throw new Error('Nhập số lượng cho mã ' + item + '.');
    const k = item.toUpperCase() + '|' + batch.toUpperCase();
    if (key[k]) { key[k].qty += qty; return; }
    out.push(key[k] = { item: item, name: String(x.name || '').slice(0, 200), batch: batch, qty: qty });
  });
  return out;
}
const plSameLine_ = (r, item, batch) => String(r[1]).trim().toUpperCase() === String(item).trim().toUpperCase()
  && String(r[3]).trim().toUpperCase() === String(batch || '').trim().toUpperCase();
function plCheckFree_(d, loc, selfTem) {
  const r = d.rows.find(x => x[11] === PL_ON && String(x[10]) === loc.code && String(x[0]).toUpperCase() !== selfTem);
  if (r) throw new Error('Ô ' + loc.code + ' đang có pallet ' + r[0] + ' (' + r[1] + '). Chọn ô khác.');
}
const plTem_ = v => String(v || '').trim().toUpperCase();

/** Sơ đồ kệ: bố cục + các pallet đang trên kệ */
function plMap(token) {
  const u = requireUser_(token); plCanUse_(u);
  return plMapGet_();
}
function plMapGet_() {
  const ver = plVer_(false);
  const c = CacheService.getScriptCache().get(PL_CACHE_KEY);
  if (c) { try { const m = JSON.parse(c); m.now = Date.now(); m.ver = ver; return m; } catch (e) {} }
  const m = plMapData_(plRows_().rows);
  plCachePut_(m);
  m.ver = ver;
  return m;
}
/** Hỏi nhẹ: sơ đồ có thay đổi so với mã ver máy đang có không. Không đổi → { same: true }; đổi → sơ đồ mới. */
function plPoll(token, ver) {
  const u = requireUser_(token); plCanUse_(u);
  if (ver && String(ver) === plVer_(false)) return { same: true };
  return plMapGet_();
}
/** Danh mục tên hàng cho Pallet: chỉ lấy từ sheet Barcode (file TRỢ LÝ CS), không lấy từ tồn kho.
 *  Chỉ đọc 3 cột cần dùng; lưu cache 30 phút (chia nhỏ vì cache giới hạn 100KB/khóa). */
const PL_PROD_KEY = 'pl_prod_v1', PL_PROD_SEC = 1800;
function plProducts(token, force) {
  const u = requireUser_(token); plCanUse_(u);
  const cache = CacheService.getScriptCache();
  if (!force) {
    const head = cache.get(PL_PROD_KEY);
    if (head) {
      try {
        const h = JSON.parse(head), keys = []; for (let i = 0; i < h.n; i++) keys.push(PL_PROD_KEY + '_' + i);
        const parts = cache.getAll(keys);
        if (keys.every(k => parts[k] != null)) return { items: JSON.parse(keys.map(k => parts[k]).join('')), at: h.at };
      } catch (e) {}
    }
  }
  const sh = SpreadsheetApp.openById(OPS_BARCODE_SS).getSheetByName('Barcode');
  if (!sh) throw new Error('Không tìm thấy sheet Barcode.');
  const lc = sh.getLastColumn(), lr = sh.getLastRow();
  const top = sh.getRange(1, 1, Math.min(6, lr), lc).getDisplayValues();
  let hr = -1, cItem = -1, cBar = -1, cName = -1;
  for (let r = 0; r < top.length && hr === -1; r++) {
    cItem = headerIndex_(top[r], ['item number', 'item code']);
    cBar = headerIndex_(top[r], ['bar code', 'barcode']);
    if (cItem !== -1 && cBar !== -1) { hr = r; cName = headerIndex_(top[r], ['description', 'product name', 'item name']); }
  }
  if (hr === -1) throw new Error('Sheet Barcode thiếu cột Item number / Bar code.');
  const n = lr - hr - 1, col = c => c === -1 || n < 1 ? [] : sh.getRange(hr + 2, c + 1, n, 1).getDisplayValues();
  const vI = col(cItem), vB = col(cBar), vN = col(cName);
  const map = {}, order = [];
  for (let r = 0; r < n; r++) {
    const it = String(vI[r][0]).trim();
    if (!it || it.length < 3) continue;
    let o = map[it];
    if (!o) { o = map[it] = { i: it, n: '', b: [] }; order.push(it); }
    const bc = String(vB[r][0]).trim();
    if (bc && o.b.indexOf(bc) === -1) o.b.push(bc);
    if (!o.n && vN.length) o.n = String(vN[r][0]).trim();
  }
  const items = order.map(k => map[k]), at = nowStr_();
  try {
    const j = JSON.stringify(items), size = 90000, put = {}; let i = 0;
    for (let p = 0; p < j.length; p += size) put[PL_PROD_KEY + '_' + (i++)] = j.slice(p, p + size);
    if (i <= 50) { put[PL_PROD_KEY] = JSON.stringify({ n: i, at: at }); cache.putAll(put, PL_PROD_SEC); }
  } catch (e) {}
  return { items: items, at: at };
}
/** Chi tiết 1 tem: pallet + lịch sử + trạng thái tem */
function plInfo(token, tem) {
  const u = requireUser_(token); plCanUse_(u);
  tem = plTem_(tem);
  if (!tem) throw new Error('Nhập mã tem.');
  // Chỉ đọc đúng các dòng có mã tem này (TextFinder), không đọc cả sheet Pallet / Pallet Log
  const sh = plSheet_(), pr = plFindRows_(sh, 1, tem);
  const all = pr.map(row => plOut_(sh.getRange(row, 1, 1, PL_HEADERS.length).getValues()[0]));
  const open = all.filter(x => x.status === PL_ON);
  // lines: các mã hàng đang trên kệ (pallet đã lấy hết thì trả mọi dòng để xem lại); pallet: dòng đầu, giữ cho bản giao diện cũ
  const lines = open.length ? open : all;
  const pallet = lines.length ? lines[0] : null;
  const t = plTemRow_(tem);
  const lg = appSheet_(SH_PL_LOG, PL_LOG_HEADERS), hist = [];
  plFindRows_(lg, 5, tem).slice(-50).forEach(row => {
    const r = lg.getRange(row, 1, 1, PL_LOG_HEADERS.length).getValues()[0];
    hist.push({ time: r[0] instanceof Date ? Utilities.formatDate(r[0], 'GMT+7', 'dd/MM/yyyy HH:mm') : String(r[0]), by: String(r[2]),
                op: String(r[3]), item: String(r[5]), from: String(r[6]), to: String(r[7]), dq: r[8], left: r[9] });
  });
  return { tem: tem, temStatus: t ? t.status : '', pallet: pallet, lines: lines, hist: hist.reverse() };
}
/** Lịch sử Cất / Thêm / Chuyển / Lấy ra của mọi pallet, mới nhất trước (không phân biệt thao tác).
 *  p = { before (ms, mặc định bây giờ), days (mặc định 3), item (mã hàng, tùy chọn) }.
 *  Trả các dòng Pallet Log có thời gian trong [before − days, before). "Xem thêm" gửi before = next.
 *  Pallet Log ghi nối tiếp theo thời gian → đọc từ cuối sheet lên theo từng khối, gặp dòng cũ hơn mốc thì dừng,
 *  không đọc cả sheet. Lọc mã hàng: khớp đúng mã, kể cả dòng Chuyển của pallet nhiều mã (cột Mã hàng gộp "A, B"). */
function plHistory(token, p) {
  const u = requireUser_(token); plCanUse_(u);
  p = p || {};
  const days = Math.min(Math.max(Number(p.days) || 3, 1), 31);
  const before = Number(p.before) || Date.now(), from = before - days * 86400000;
  const item = String(p.item || '').trim().toUpperCase();
  const sh = appSheet_(SH_PL_LOG, PL_LOG_HEADERS), out = [], CH = 400, MAX = 2000;
  let end = sh.getLastRow(), older = false;
  while (end >= 2 && !older && out.length < MAX) {
    const start = Math.max(2, end - CH + 1);
    const v = sh.getRange(start, 1, end - start + 1, 10).getValues();
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i], t = r[0] instanceof Date ? r[0].getTime() : 0;
      if (!t || t >= before) continue;
      if (t < from) { older = true; break; }
      const its = String(r[5]).split(',').map(s => s.trim()).filter(Boolean);
      if (item && !its.some(s => s.toUpperCase() === item)) continue;
      out.push({ t: t, by: String(r[2] || r[1]), op: String(r[3]), tem: String(r[4]), items: its,
                 from: String(r[6]), to: String(r[7]), dq: r[8] === '' ? '' : Number(r[8]) || 0, left: r[9] === '' ? '' : Number(r[9]) || 0 });
      if (out.length >= MAX) break;
    }
    end = start - 1;
  }
  // more: còn dòng cũ hơn mốc (hoặc dừng vì quá nhiều dòng) → hiện nút Xem thêm
  const cut = out.length >= MAX;
  return { events: out, from: cut ? out[out.length - 1].t : from, more: older || cut || false, item: item };
}
/** Cất hàng. p = { tem, lines: [{ item, name, batch, qty }], rack, col, lv, reqId } (vẫn nhận kiểu cũ p.item/p.batch/p.qty).
 *  Tem mới ("Chưa dùng") → tạo pallet ở vị trí đã chọn.
 *  Tem đang có pallet trên kệ → THÊM hàng vào pallet đó, giữ nguyên vị trí (bỏ qua vị trí gửi lên). */
function plPutaway(token, p) {
  const u = requireUser_(token); plCanUse_(u);
  p = p || {};
  if (reqSeen_(p.reqId)) return { dup: true };
  const tem = plTem_(p.tem);
  if (!/^P-[A-Z0-9]{6}$/.test(tem)) throw new Error('Mã tem pallet không hợp lệ (dạng P-XXXXXX).');
  const lines = plLines_(p);
  const exp = p.exp ? printDate_(p.exp, 'HSD') : '';
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (reqSeen_(p.reqId)) return { dup: true };
    const t = plTemRow_(tem);
    if (!t) throw new Error('Tem ' + tem + ' không có trong danh sách tem đã in.');
    const d = plRows_(), now = new Date();
    let loc, add = false;
    if (t.status === 'Chưa dùng') {
      loc = plLoc_(p.rack, p.col, p.lv);
      plCheckFree_(d, loc, tem);
    } else {
      const open = d.rows.filter(r => String(r[0]).toUpperCase() === tem && r[11] === PL_ON);
      if (!open.length) throw new Error('Tem ' + tem + ' đang ở trạng thái "' + t.status + '", không dùng cho pallet mới được. Dán tem mới.');
      const r0 = open[0];
      loc = { code: String(r0[10]), rack: String(r0[7]), col: r0[8], lv: r0[9] };
      add = true;
    }
    const newRows = [];
    lines.forEach(x => {
      // Thêm vào pallet có sẵn mà trùng mã + batch → cộng vào dòng đó
      const i = add ? d.rows.findIndex(r => String(r[0]).toUpperCase() === tem && r[11] === PL_ON && plSameLine_(r, x.item, x.batch)) : -1;
      if (i !== -1) {
        const r = d.rows[i];
        r[5] = (Number(r[5]) || 0) + x.qty; r[6] = (Number(r[6]) || 0) + x.qty; r[14] = now;
        d.sh.getRange(i + 2, 6, 1, 2).setValues([[r[5], r[6]]]);
        d.sh.getRange(i + 2, 15).setValue(now);
        plLog_(u, 'THEM', tem, x.item, '', loc.code, x.qty, r[6], p.reqId);
        return;
      }
      const row = [tem, x.item, x.name, x.batch, exp, x.qty, x.qty, loc.rack, loc.col, loc.lv, loc.code, PL_ON, now, u.name, now, '', ''];
      newRows.push(row); d.rows.push(row);
      plLog_(u, add ? 'THEM' : 'CAT', tem, x.item, '', loc.code, x.qty, x.qty, p.reqId);
    });
    if (newRows.length) {
      const start = d.sh.getLastRow() + 1;
      d.sh.getRange(start, 1, newRows.length, PL_HEADERS.length).setValues(newRows);
      safe_(() => d.sh.getRange(start, 13, newRows.length, 3).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    }
    if (!add) {
      t.sh.getRange(t.row, 4, 1, 2).setValues([['Đang dùng', now]]);
      safe_(() => t.sh.getRange(t.row, 5).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    }
    reqMark_(p.reqId);
    return { tem: tem, loc: loc.code, added: add, n: lines.length, map: plAfterWrite_(d.rows) };
  } finally { lock.releaseLock(); }
}
/** Chuyển vị trí cả pallet (mọi mã hàng trên pallet). p = { tem, rack, col, lv, reqId } */
function plMove(token, p) {
  const u = requireUser_(token); plCanUse_(u);
  p = p || {};
  if (reqSeen_(p.reqId)) return { dup: true };
  const tem = plTem_(p.tem), loc = plLoc_(p.rack, p.col, p.lv);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (reqSeen_(p.reqId)) return { dup: true };
    const d = plRows_(), idx = plFindOpen_(d, tem), r0 = d.rows[idx[0]];
    if (String(r0[10]) === loc.code) throw new Error('Pallet đang ở ' + loc.code + ' rồi.');
    plCheckFree_(d, loc, tem);
    const from = String(r0[10]), now = new Date();
    idx.forEach(i => {
      const r = d.rows[i];
      r[7] = loc.rack; r[8] = loc.col; r[9] = loc.lv; r[10] = loc.code; r[14] = now;
      d.sh.getRange(i + 2, 8, 1, 8).setValues([r.slice(7, 15)]);   // ghi 1 lần các cột Kệ → Cập nhật lúc
    });
    const items = [...new Set(idx.map(i => String(d.rows[i][1])))].join(', ');
    plLog_(u, 'CHUYEN', tem, items, from, loc.code, '', idx.reduce((s, i) => s + (Number(d.rows[i][6]) || 0), 0), p.reqId);
    reqMark_(p.reqId);
    return { tem: tem, from: from, loc: loc.code, map: plAfterWrite_(d.rows) };
  } finally { lock.releaseLock(); }
}
/** Lấy ra 1 mã hàng trên pallet. p = { tem, item, batch, qty, reqId }.
 *  Pallet chỉ có 1 mã thì không cần gửi item. Lấy hết mã đó → dòng "Đã lấy hết";
 *  mọi mã trên pallet đã lấy hết → tem "Đã đóng" (closed = true). */
function plPick(token, p) {
  const u = requireUser_(token); plCanUse_(u);
  p = p || {};
  if (reqSeen_(p.reqId)) return { dup: true };
  const tem = plTem_(p.tem), q = Number(p.qty);
  if (!(q > 0)) throw new Error('Nhập số lượng lấy ra.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (reqSeen_(p.reqId)) return { dup: true };
    const d = plRows_(), idx = plFindOpen_(d, tem);
    let cand = idx;
    if (p.item != null && String(p.item).trim()) {
      cand = idx.filter(i => String(d.rows[i][1]).trim().toUpperCase() === String(p.item).trim().toUpperCase());
      if (!cand.length) throw new Error('Pallet ' + tem + ' không có mã ' + p.item + '.');
      if (cand.length > 1 && p.batch != null) {
        const c2 = cand.filter(i => plSameLine_(d.rows[i], p.item, p.batch));
        if (c2.length) cand = c2;
      }
    }
    if (cand.length > 1) throw new Error('Pallet ' + tem + ' có nhiều mã/batch. Chọn mã hàng và batch cần lấy.');
    const i = cand[0], r = d.rows[i];
    const have = Number(r[6]) || 0;
    if (q > have) throw new Error('Mã ' + r[1] + ' trên pallet chỉ còn ' + have + '.');
    const left = have - q, now = new Date();
    r[6] = left; r[14] = now;
    if (left <= 0) { r[11] = PL_DONE; r[15] = now; }
    d.sh.getRange(i + 2, 7, 1, 10).setValues([r.slice(6, 16)]);   // ghi 1 lần các cột SL còn → Đóng lúc
    const rest = idx.filter(j => j !== i || left > 0).length;    // số mã còn trên pallet
    if (left <= 0) safe_(() => d.sh.getRange(i + 2, 16).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    if (!rest) {
      const t = plTemRow_(tem);
      if (t) { t.sh.getRange(t.row, 4).setValue('Đã đóng'); t.sh.getRange(t.row, 6).setValue(now); safe_(() => t.sh.getRange(t.row, 6).setNumberFormat('dd/MM/yyyy HH:mm:ss')); }
    }
    plLog_(u, left <= 0 ? 'LAY_HET' : 'LAY', tem, String(r[1]), String(r[10]), '', -q, left, p.reqId);
    reqMark_(p.reqId);
    return { tem: tem, item: String(r[1]), left: left, loc: String(r[10]), lineDone: left <= 0, rest: rest, closed: !rest, map: plAfterWrite_(d.rows) };
  } finally { lock.releaseLock(); }
}

/** Sửa hàng trên pallet đang trên kệ (anh John 15/12/2026): thêm mã, bớt/tăng số lượng, đổi batch, bỏ mã.
 *  p = { tem, lines: [{ item, name, batch, qty, orig }], reqId } = TOÀN BỘ hàng trên pallet sau khi sửa.
 *  orig = "MÃ|BATCH" của dòng đang có (sửa tại chỗ, giữ giờ cất); không có orig → dòng mới cùng vị trí.
 *  Dòng đang có mà không còn trong danh sách → bỏ khỏi pallet (SL còn 0, "Đã lấy hết", ghi chú "Bỏ khi sửa pallet").
 *  Danh sách rỗng → pallet trống, tem "Đã đóng". Mỗi dòng thay đổi ghi Pallet Log thao tác SUA (SL thay đổi = chênh lệch). */
function plEdit(token, p) {
  const u = requireUser_(token); plCanUse_(u);
  p = p || {};
  if (reqSeen_(p.reqId)) return { dup: true };
  const tem = plTem_(p.tem), src = Array.isArray(p.lines) ? p.lines : null;
  if (!src) throw new Error('Thiếu danh sách hàng.');
  if (src.length > 50) throw new Error('Tối đa 50 mã hàng trên 1 pallet.');
  const want = [], seen = {};
  src.forEach(x => {
    x = x || {};
    const item = String(x.item || '').trim(), batch = String(x.batch || '').trim(), qty = Number(x.qty);
    if (!item) throw new Error('Có dòng chưa có mã hàng.');
    if (!(qty > 0)) throw new Error('Số lượng mã ' + item + ' phải lớn hơn 0 (muốn bỏ mã thì bấm ✕).');
    const k = item.toUpperCase() + '|' + batch.toUpperCase();
    if (seen[k]) throw new Error('Mã ' + item + (batch ? ' batch ' + batch : '') + ' bị trùng 2 dòng, gộp lại thành 1 dòng.');
    seen[k] = 1;
    want.push({ item: item, name: String(x.name || '').slice(0, 200), batch: batch, qty: qty, orig: String(x.orig || '').trim().toUpperCase() });
  });
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (reqSeen_(p.reqId)) return { dup: true };
    const d = plRows_(), idx = plFindOpen_(d, tem), r0 = d.rows[idx[0]], now = new Date();
    const loc = { code: String(r0[10]), rack: String(r0[7]), col: r0[8], lv: r0[9] };
    const keyOf = r => String(r[1]).trim().toUpperCase() + '|' + String(r[3]).trim().toUpperCase();
    const left = idx.slice(), newRows = [], logs = [];
    let changed = 0;
    want.forEach(x => {
      // dòng đang có: theo orig (sửa tại chỗ), không có thì theo đúng mã + batch
      let j = x.orig ? left.findIndex(i => keyOf(d.rows[i]) === x.orig) : -1;
      if (j === -1) j = left.findIndex(i => plSameLine_(d.rows[i], x.item, x.batch));
      if (j === -1) {
        const row = [tem, x.item, x.name, x.batch, '', x.qty, x.qty, loc.rack, loc.col, loc.lv, loc.code, PL_ON, now, u.name, now, '', 'Thêm khi sửa pallet'];
        newRows.push(row); d.rows.push(row); changed++;
        logs.push(['SUA', x.item, x.batch ? 'batch ' + x.batch : '', x.qty, x.qty]);
        return;
      }
      const i = left.splice(j, 1)[0], r = d.rows[i], oldQ = Number(r[6]) || 0, oldB = String(r[3]).trim();
      const bCh = oldB.toUpperCase() !== x.batch.toUpperCase(), iCh = String(r[1]).trim().toUpperCase() !== x.item.toUpperCase();
      if (!bCh && !iCh && oldQ === x.qty) return;
      const dq = x.qty - oldQ;
      r[1] = x.item; if (x.name) r[2] = x.name; r[3] = x.batch; r[6] = x.qty; if (dq > 0) r[5] = (Number(r[5]) || 0) + dq; r[14] = now;
      d.sh.getRange(i + 2, 2, 1, 6).setValues([r.slice(1, 7)]);
      d.sh.getRange(i + 2, 15).setValue(now);
      changed++;
      logs.push(['SUA', x.item, bCh ? 'batch ' + (oldB || '–') + ' → ' + (x.batch || '–') : (x.batch ? 'batch ' + x.batch : ''), dq, x.qty]);
    });
    left.forEach(i => {   // dòng bị bỏ khỏi pallet
      const r = d.rows[i], oldQ = Number(r[6]) || 0;
      r[6] = 0; r[11] = PL_DONE; r[14] = now; r[15] = now; r[16] = 'Bỏ khi sửa pallet';
      d.sh.getRange(i + 2, 7, 1, 11).setValues([r.slice(6, 17)]);
      safe_(() => d.sh.getRange(i + 2, 15, 1, 2).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
      changed++;
      logs.push(['SUA', String(r[1]), 'bỏ khỏi pallet' + (String(r[3]).trim() ? ' (batch ' + String(r[3]).trim() + ')' : ''), -oldQ, 0]);
    });
    if (!changed) throw new Error('Chưa có thay đổi nào.');
    if (newRows.length) {
      const start = d.sh.getLastRow() + 1;
      d.sh.getRange(start, 1, newRows.length, PL_HEADERS.length).setValues(newRows);
      safe_(() => d.sh.getRange(start, 13, newRows.length, 3).setNumberFormat('dd/MM/yyyy HH:mm:ss'));
    }
    const closed = !want.length;
    if (closed) {
      const t = plTemRow_(tem);
      if (t) { t.sh.getRange(t.row, 4).setValue('Đã đóng'); t.sh.getRange(t.row, 6).setValue(now); safe_(() => t.sh.getRange(t.row, 6).setNumberFormat('dd/MM/yyyy HH:mm:ss')); }
    }
    // Pallet Log: Từ vị trí = vị trí pallet, Đến vị trí = ghi chú thay đổi (batch / bỏ khỏi pallet)
    logs.forEach(l => plLog_(u, l[0], tem, l[1], loc.code, l[2], l[3], l[4], p.reqId));
    reqMark_(p.reqId);
    return { tem: tem, loc: loc.code, n: changed, closed: closed, map: plAfterWrite_(d.rows) };
  } finally { lock.releaseLock(); }
}

/* =====================================================================
 * TRỢ LÝ CS (chuyển từ web app cũ "TRỢ LÝ CS", 05/12/2026)
 * 3 màn hình: Hỗ trợ tạo đơn (csassist) · Xử lý đơn hàng (csorder, gồm In manual picking list) · Phiếu giao hàng (csslip)
 * - Giao diện giữ nguyên bản cũ (file cs.html), chạy trong khung của app; mọi lệnh gọi đi qua csRun(token, tên hàm, đối số)
 * - Dữ liệu vẫn ở file "TRỢ LÝ CS" (cùng file sheet Barcode = Script Property OPS_BARCODE_SS):
 *   Dashboard, Stock, STK_*, STK_INDEX, T4_LOG, PHIEU_GIAO, LOC_MAP, ITEM_VIN, ITEM_MAR, Barcode, AFF, AKD, CS_CACHE...
 *   Muốn tách sang file khác: thêm Script Property CS_SS_ID.
 * - Scheme Tết đọc ở file app (APP_SS_ID)
 * - Import PDF Vinpearl/Marriott cần bật dịch vụ nâng cao "Drive API" (v2) trong trình soạn Apps Script
 * ===================================================================== */
const CS_SS_ID = PropertiesService.getScriptProperties().getProperty('CS_SS_ID') || OPS_BARCODE_SS;
let CS_SS_MEMO_ = null;
function cs_ss_() { return CS_SS_MEMO_ || (CS_SS_MEMO_ = SpreadsheetApp.openById(CS_SS_ID)); }
let CS_USER_ = null;   // người đang gọi (đặt trong csRun) → ghi "Người tạo" phiếu giao, tên người import tồn kho

// Hàm của bản cũ được gọi từ giao diện → các màn hình (tính năng) được phép gọi
const CS_FUNCS = {
  searchCustomerLines: ['csassist'],
  executeProcess_VIN_WebApp: ['csorder'], executeProcess_MAR_WebApp: ['csorder'], getRawDataFromSheet: ['csorder'],
  pl_locInfo: ['csorder'], pl_saveLocMap: ['csorder'], pl_build: ['csorder'],
  tab4_processOrder: ['csassist', 'csorder'], tab4_fillBatch: ['csassist', 'csorder'], tab4_undoCommit: ['csassist', 'csorder'],
  tab4_importStock: ['csassist', 'csorder'], tab4_listStocks: ['csassist', 'csorder'],
  pgh_init: ['csslip'], pgh_nextNumber: ['csslip'], pgh_itemMap: ['csslip'], pgh_save: ['csslip'], pgh_list: ['csslip'], pgh_get: ['csslip'],
  clearDataCache: ['csassist', 'csorder', 'csslip'],
  csCustomers: ['csassist', 'csslip']   // mới: gợi ý tên khách hàng khi gõ
};
/** Danh sách khách hàng [[mã, tên]] từ BCGH Data (dùng chung với Lên đơn Tết) → gợi ý tên khi gõ. Cache 6 giờ. */
function csCustomers() {
  const hit = cs_cacheGet('cs_cust_v1', 21600);
  if (hit) return hit;
  const out = loadCustomers_().filter(r => r[1]);
  cs_cachePut('cs_cust_v1', out, 21600);
  return out;
}
/** Mã bản tồn kho của 1 tài khoản (cs.html cũng dùng 'u-' + username) */
function csStockKey_(u) { return 'u-' + String(u.username || '').toLowerCase(); }
/** Bản tồn kho mới nhất (còn hạn 36 giờ) của tài khoản; không có → '' (fill batch báo cần import) */
function csMyStockId_(u) {
  const key = csStockKey_(u), now = Date.now();
  const mine = t4_readStockIndex(cs_ss_()).filter(en => en.clientKey === key && now - en.time <= T4_STK_TTL_MS)
    .sort((a, b) => b.time - a.time);
  return mine.length ? mine[0].id : '';
}
function csRun(token, name, args) {
  const u = requireUser_(token);
  const need = CS_FUNCS[name];
  if (!need) throw new Error('Hàm không hợp lệ: ' + name);
  if (!need.some(f => hasFeature_(u, f))) throw new Error('Bạn không có quyền dùng chức năng này.');
  CS_USER_ = u;
  args = Array.isArray(args) ? args : [];
  if (name === 'tab4_importStock') args[1] = Object.assign({}, args[1] || {}, { name: u.name || u.username, clientKey: csStockKey_(u) });
  // Fill batch luôn dùng bản tồn kho mới nhất do chính người đang đăng nhập import (theo anh John 06/12/2026), không chọn nguồn
  if (name === 'tab4_fillBatch') args[1] = Object.assign({}, args[1] || {}, { stockId: csMyStockId_(u) });
  if (name === 'tab4_listStocks') args[0] = csStockKey_(u);
  const fn = globalThis[name];
  return fn.apply(null, args);
}



/**
 * ==========================================================================
 * TAB 1 - 2 - 3: TRA CỨU ĐƠN HÀNG / MÃ HÀNG / FORECAST ACCURACY (BẢN TỐI ƯU TỐC ĐỘ)
 * - Chỉ đọc các cột cần dùng (không đọc cả sheet), mỗi sheet đọc 1 lần
 * - Không dùng Utilities.formatDate cho từng dòng
 * - Cache dữ liệu đã xử lý trong CS_CACHE_SECONDS giây (bấm "Làm mới dữ liệu" để bỏ cache)
 * - Sắp xếp theo ngày tạo mới nhất trước (đọc được cả ngày dạng Date lẫn dạng chữ)
 * ==========================================================================
 */
const CS_CACHE_SECONDS = 28800;   // thời gian giữ dữ liệu tra cứu: 8 giờ (CacheService tối đa 6 giờ nên phần vượt được giữ thêm trong sheet ẩn CS_CACHE). Bấm "Làm mới dữ liệu" để lấy dữ liệu mới ngay   // thời gian giữ cache (giây). Đặt 0 để tắt cache, luôn đọc trực tiếp từ sheet
const CS_DATE_ORDER = 'MDY';    // thứ tự ngày dạng chữ trong sheet: 'MDY' = tháng/ngày/năm (như file của bạn), 'DMY' = ngày/tháng/năm, 'AUTO' = tự đoán theo cả file
const CS_LOOKBACK_DAYS = 90;    // tab Tra cứu đơn hàng / mã hàng / Trợ lý bán đơn chỉ quét đơn tạo trong N ngày gần nhất (tính từ hôm nay)
const CS_CACHE_SHEET = 'CS_CACHE';            // sheet ẩn: tầng cache thứ hai cho thời hạn dài hơn 6 giờ
const CS_AGG_SHEET = 'AFF_AGG';             // sheet ẩn lưu số thực tế đã gộp cho Forecast Accuracy
const CS_AGG_MAX_AGE_HOURS = 8;          // quá số giờ này thì tự tính lại từ sheet AFF
const CS_AGG_CACHE_SECONDS = 21600;      // tầng 1 tối đa 6 giờ; tầng 2 là chính sheet AFF_AGG (hạn CS_AGG_MAX_AGE_HOURS)
const CS_AGG_MONTHS_BACK = 8;            // chỉ gộp số thực tế N tháng gần nhất
const CS_MAX_ROWS = 5000;       // số dòng tối đa hiển thị trong 1 lần tra cứu (mới nhất trước). Đặt 0 để không giới hạn

// ---------------- Tiện ích chung ----------------
function cs_normHeader(h) {
  return String(h === null || h === undefined ? "" : h).toLowerCase().trim().replace(/\s+/g, ' ');
}

function cs_readHeaders(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(cs_normHeader);
}

/** Đọc riêng các cột cần dùng (gom các cột liền nhau thành 1 lần đọc). Trả về { n: số dòng dữ liệu, cols: {chỉ số cột: [giá trị theo dòng]} } */
function cs_readColumns(sheet, wanted, display, startRow) {
  startRow = startRow || 2;    // App Ân Nam: đọc từ dòng startRow (mặc định 2 = cả sheet)
  const out = { n: Math.max(sheet.getLastRow() - startRow + 1, 0), cols: {} };
  if (out.n === 0) return out;
  const list = Array.from(new Set(wanted.filter(i => i >= 0))).sort((a, b) => a - b);
  let i = 0;
  while (i < list.length) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    const start = list[i], width = list[j] - start + 1;
    const rng = sheet.getRange(startRow, start + 1, out.n, width);
    const vals = display ? rng.getDisplayValues() : rng.getValues();
    for (let c = 0; c < width; c++) {
      const arr = new Array(out.n);
      for (let r = 0; r < out.n; r++) arr[r] = vals[r][c];
      out.cols[start + c] = arr;
    }
    i = j + 1;
  }
  return out;
}

function cleanValueToString(val) {
  if (val === null || val === undefined || val === "") return "0";
  let cleaned = String(val).replace(/[^-0-9.]/g, '');
  return cleaned || "0";
}

// ---------------- Cache (nén + chia nhỏ để vượt giới hạn 100KB/khóa) ----------------
function cs_cachePut(key, obj, ttl) {
  if (!(CS_CACHE_SECONDS > 0)) return;
  ttl = ttl || CS_CACHE_SECONDS;
  let b64;
  try {
    b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(obj), 'application/octet-stream')).getBytes());
  } catch (e) { return; }
  try {                                                     // tầng 1: CacheService (tối đa 6 giờ)
    const cache = CacheService.getScriptCache();
    const SIZE = 90000, n = Math.ceil(b64.length / SIZE), pack = {};
    for (let i = 0; i < n; i++) pack[key + ':' + i] = b64.substr(i * SIZE, SIZE);
    pack[key + ':meta'] = String(n);
    cache.putAll(pack, Math.min(ttl, 21600));
  } catch (e) { /* cache lỗi hoặc dữ liệu quá lớn: bỏ qua */ }
  if (ttl > 21600) cs_sheetCachePut(key, b64);              // tầng 2: sheet ẩn, để giữ đủ thời hạn dài
}

function cs_cacheGet(key, ttl) {
  if (!(CS_CACHE_SECONDS > 0)) return null;
  ttl = ttl || CS_CACHE_SECONDS;
  try {
    const cache = CacheService.getScriptCache();
    const meta = cache.get(key + ':meta');
    if (meta) {
      const n = parseInt(meta, 10), keys = [];
      for (let i = 0; i < n; i++) keys.push(key + ':' + i);
      const got = cache.getAll(keys);
      let b64 = '';
      let ok = true;
      for (let i = 0; i < n; i++) { const part = got[key + ':' + i]; if (part === undefined || part === null) { ok = false; break; } b64 += part; }
      if (ok) return cs_unpack(b64);
    }
  } catch (e) { /* xuống tầng 2 */ }
  if (ttl > 21600) {
    const b64 = cs_sheetCacheGet(key, ttl);
    if (b64) {
      const obj = cs_unpack(b64);
      if (obj) {                                            // nạp lại tầng 1 cho lần sau
        try {
          const cache = CacheService.getScriptCache();
          const SIZE = 90000, n = Math.ceil(b64.length / SIZE), pack = {};
          for (let i = 0; i < n; i++) pack[key + ':' + i] = b64.substr(i * SIZE, SIZE);
          pack[key + ':meta'] = String(n);
          cache.putAll(pack, 21600);
        } catch (e) { /* bỏ qua */ }
        return obj;
      }
    }
  }
  return null;
}

function cs_unpack(b64) {
  try {
    const bytes = Utilities.base64Decode(b64);
    return JSON.parse(Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString());
  } catch (e) { return null; }
}

// ---- Tầng 2: sheet ẩn CS_CACHE (cột A khóa, B thời điểm lưu, C số mảnh, D thứ tự mảnh, E dữ liệu; mỗi mảnh <= 45.000 ký tự) ----
function cs_cacheSheet(create) {
  const ss = cs_ss_();
  let sh = ss.getSheetByName(CS_CACHE_SHEET);
  if (!sh && create) {
    sh = ss.insertSheet(CS_CACHE_SHEET);
    sh.getRange(1, 1, 1, 5).setValues([['key', 'savedAt', 'chunks', 'idx', 'data (cache tự động, đừng sửa)']]);
    sh.getRange(2, 1, sh.getMaxRows() - 1, 5).setNumberFormat('@');
    sh.hideSheet();
  }
  return sh;
}

function cs_sheetCachePut(key, b64) {
  try {
    const sh = cs_cacheSheet(true);
    cs_sheetCacheDrop(sh, [key], key.replace(/\d+$/, ''));      // xóa luôn bản của các ngày cũ (cùng tiền tố)
    const SIZE = 45000, n = Math.ceil(b64.length / SIZE), rows = [], now = String(Date.now());
    for (let i = 0; i < n; i++) rows.push([key, now, String(n), String(i), b64.substr(i * SIZE, SIZE)]);
    const start = sh.getLastRow() + 1;
    if (start + rows.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + rows.length - sh.getMaxRows());
    sh.getRange(start, 1, rows.length, 5).setNumberFormat('@').setValues(rows);
  } catch (e) { /* ghi sheet lỗi: vẫn còn tầng 1 */ }
}

function cs_sheetCacheGet(key, ttl) {
  try {
    const sh = cs_cacheSheet(false);
    if (!sh) return null;
    const n = sh.getLastRow() - 1;
    if (n < 1) return null;
    const meta = sh.getRange(2, 1, n, 4).getValues();
    const parts = [];
    let total = 0, saved = 0;
    for (let i = 0; i < meta.length; i++) {
      if (String(meta[i][0]) === key) { parts.push({ row: i + 2, idx: Number(meta[i][3]) }); total = Number(meta[i][2]); saved = Number(meta[i][1]); }
    }
    if (!parts.length || parts.length !== total) return null;
    if (!saved || (Date.now() - saved) > ttl * 1000) return null;
    parts.sort((a, b) => a.idx - b.idx);
    let b64 = '';
    parts.forEach(p => { b64 += String(sh.getRange(p.row, 5).getValue()); });
    return b64;
  } catch (e) { return null; }
}

function cs_sheetCacheDrop(sh, keys, prefix) {
  try {
    const n = sh.getLastRow() - 1;
    if (n < 1) return;
    const col = sh.getRange(2, 1, n, 1).getValues();
    const idx = [];
    for (let i = 0; i < n; i++) { const k = String(col[i][0]); if (keys.indexOf(k) !== -1 || (prefix && k.indexOf(prefix) === 0)) idx.push(i + 2); }
    let end = idx.length - 1;
    while (end >= 0) {
      let start = end;
      while (start > 0 && idx[start - 1] === idx[start] - 1) start--;
      sh.deleteRows(idx[start], end - start + 1);
      end = start - 1;
    }
  } catch (e) { /* bỏ qua */ }
}

/** Gọi từ nút "Làm mới dữ liệu" trên giao diện */
function clearDataCache() {
  try {
    const cache = CacheService.getScriptCache();
    [CS_SALES_KEY, 'cs_aff_v2', 'cs_fc_v1', 'pgh_items_v1', 'cs_cust_v1', CS_SB_KEY + '_dir'].forEach(key => {
      const meta = cache.get(key + ':meta');
      const keys = [key + ':meta'];
      if (meta) for (let i = 0; i < parseInt(meta, 10); i++) keys.push(key + ':' + i);
      cache.removeAll(keys);
    });
    const sh = cs_cacheSheet(false);
    if (sh) cs_sheetCacheDrop(sh, [CS_SALES_KEY, 'cs_aff_v2', 'cs_fc_v1', 'pgh_items_v1']);
    return "OK";
  } catch (e) { return "Lỗi: " + e; }
}

/** Mốc bắt đầu của khoảng quét N ngày gần nhất (theo múi giờ của script) */
function cs_lookback() {
  const tz = Session.getScriptTimeZone();
  const p = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd").split("-");
  const todayTs = Date.UTC(+p[0], +p[1] - 1, +p[2]);
  const ts = CS_LOOKBACK_DAYS > 0 ? todayTs - CS_LOOKBACK_DAYS * 86400000 : 0;
  const d = new Date(ts);
  return { ts: ts, key: p[0] + p[1] + p[2], str: cs_pad2(d.getUTCDate()) + "/" + cs_pad2(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() };
}

// ---------------- Ngày tháng ----------------
const CS_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function cs_pad2(n) { return (n < 10 ? "0" : "") + n; }

function cs_ymdToInfo(y, m, d) {
  if (!(y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const ts = Date.UTC(y, m - 1, d);
  const chk = new Date(ts);
  if (chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return null;     // loại ngày không tồn tại (31/02...)
  return { ts: ts, str: cs_pad2(d) + "/" + cs_pad2(m) + "/" + y };
}

/** Đọc ngày dạng chữ. Ngày > 12 tự nhận ra là ngày/tháng; chỉ khi cả hai ≤ 12 mới dùng dayFirst chung của file */
function cs_parseDateString(str, dayFirst) {
  const s = String(str === null || str === undefined ? "" : str).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);                  // yyyy-mm-dd
  if (m) return cs_ymdToInfo(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);                    // dd/mm/yyyy hoặc mm/dd/yyyy
  if (m) {
    const a = +m[1], b = +m[2];
    let y = +m[3]; if (y < 100) y += 2000;
    let d, mo;
    if (a > 12) { d = a; mo = b; }
    else if (b > 12) { d = b; mo = a; }
    else if (dayFirst) { d = a; mo = b; }
    else { d = b; mo = a; }
    return cs_ymdToInfo(y, mo, d);
  }
  m = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3,})[\s\-\/,.]*(\d{2,4})/);          // 15-Oct-26
  if (m && CS_MONTHS[m[2].substr(0, 3).toLowerCase()]) {
    let y = +m[3]; if (y < 100) y += 2000;
    return cs_ymdToInfo(y, CS_MONTHS[m[2].substr(0, 3).toLowerCase()], +m[1]);
  }
  m = s.match(/^([A-Za-z]{3,})[\s\-]+(\d{1,2}),?\s+(\d{2,4})/);                  // Oct 15, 2026
  if (m && CS_MONTHS[m[1].substr(0, 3).toLowerCase()]) {
    let y = +m[3]; if (y < 100) y += 2000;
    return cs_ymdToInfo(y, CS_MONTHS[m[1].substr(0, 3).toLowerCase()], +m[2]);
  }
  return null;
}

/** raw/disp: giá trị và chuỗi hiển thị của ô ngày. Trả về { ts (UTC nửa đêm, dùng để sắp xếp), str (dd/MM/yyyy) } */
function cs_dateInfo(raw, disp, dayFirst, tz, memo) {
  let info = null;
  // Ngày tạo đơn xuất từ hệ thống dạng giờ Mỹ (mm/dd/yyyy hh:mm AM/PM). Nếu Sheets tự nhận sai thứ tự ngày/tháng theo
  // vùng (locale) của file thì giá trị Date bị sai; chuỗi đang hiển thị mới là thứ nhìn thấy, nên ưu tiên đọc chuỗi này.
  if (disp && /^\s*\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(String(disp))) {
    info = cs_parseDateString(disp, dayFirst);
    if (info) return info;
  }
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const k = raw.getTime();
    info = memo.get(k);
    if (info === undefined) {
      const p = Utilities.formatDate(raw, tz, "yyyy-MM-dd").split("-");    // tính theo múi giờ của file, tránh lệch ngày
      info = cs_ymdToInfo(+p[0], +p[1], +p[2]);
      memo.set(k, info);
    }
  } else if (typeof raw === 'number' && raw > 20000 && raw < 80000) {         // số seri ngày của Excel / Sheets
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86400000);
    info = cs_ymdToInfo(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  } else {
    info = cs_parseDateString(disp || raw, dayFirst);
  }
  return info || { ts: 0, str: String(disp || "") };
}

/** So sánh tự nhiên: SO-9 < SO-10 */
function cs_natCompare(a, b) {
  const xs = String(a).match(/(\d+)|(\D+)/g) || [], ys = String(b).match(/(\d+)|(\D+)/g) || [];
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i++) {
    const p = xs[i], q = ys[i];
    if (p === q) continue;
    if (/^\d/.test(p) && /^\d/.test(q)) {
      const d = Number(p) - Number(q);
      if (d !== 0) return d;
      if (p.length !== q.length) return p.length - q.length;
    } else {
      return p < q ? -1 : 1;
    }
  }
  return xs.length - ys.length;
}

// ---------------- TAB 1 & TAB 2: TRA CỨU ĐƠN HÀNG / MÃ HÀNG ----------------
// Mỗi dòng dữ liệu: [0 salesNo, 1 custReq, 2 custName, 3 custCode, 4 itemCode, 5 itemName, 6 salesQty, 7 delivQty,
//                    8 status, 9 price, 10 linePct, 11 lineDisc, 12 netAmt, 13 ts, 14 dateStr, 15 thứ tự dòng]
function cs_buildSalesRows() {
  const ss = cs_ss_();
  const tz = ss.getSpreadsheetTimeZone();
  const pieces = [];
  let votesDay = 0, votesMonth = 0;

  ['AFF', 'AKD'].forEach(sheetName => {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) return;
    const headers = cs_readHeaders(sheet);
    const g = n => headers.indexOf(n);
    const idx = {
      salesNo: g('sales number'), custReq: g('customer requisition'), custName: g('customer name'), custCode: g('customer code'),
      itemCode: g('item code'), itemName: g('item name'), salesQty: g('sales qty'), delivQty: g('delivered qty'),
      status: g('sales status name'), price: g('sales price'), linePct: g('line percent'), lineDisc: g('line disc'),
      netAmt: g('net amount')
    };
    const dateIdx = g('date');
    // App Ân Nam (06/12/2026, tăng tốc): đọc trước riêng cột ngày (chữ đang hiển thị), tìm dòng ĐẦU TIÊN nằm trong
    // CS_LOOKBACK_DAYS ngày gần nhất, rồi chỉ đọc các cột khác từ dòng đó trở xuống. Mọi dòng phía trên đều cũ hơn mốc nên
    // kết quả y như đọc cả sheet (dòng cũ xen lẫn bên dưới vẫn bị lọc ở vòng lặp sau). Sheet AFF ~106.000 dòng → chỉ đọc phần cuối.
    const dateDisp = cs_readColumns(sheet, [dateIdx], true);
    const dispAll = dateIdx !== -1 && dateDisp.cols[dateIdx] ? dateDisp.cols[dateIdx] : [];
    let startRow = 2;
    const cut0 = cs_lookback().ts;
    if (cut0 && dispAll.length && CS_DATE_ORDER !== 'AUTO') {
      const df = CS_DATE_ORDER === 'DMY', memo0 = new Map();
      let k = -1;
      for (let i = 0; i < dispAll.length; i++) {
        const t = cs_dateInfo(dispAll[i], dispAll[i], df, tz, memo0).ts;
        if (t && t >= cut0) { k = i; break; }
      }
      startRow = k === -1 ? dispAll.length + 2 : k + 2;
    }
    const data = cs_readColumns(sheet, Object.keys(idx).map(k => idx[k]), false, startRow);
    const dateRaw = cs_readColumns(sheet, [dateIdx], false, startRow);
    const rawCol = dateIdx !== -1 && dateRaw.cols[dateIdx] ? dateRaw.cols[dateIdx] : [];
    const dispCol = dispAll.slice(startRow - 2);

    // Bỏ phiếu: file dùng ngày/tháng hay tháng/ngày (dựa trên các ngày không mơ hồ, toàn bộ dòng)
    for (let i = 0; i < dispCol.length; i++) {
      const parts = String(dispCol[i] || "").split(/[\/\-]/);
      if (parts.length >= 2) {
        const p0 = parseInt(parts[0], 10), p1 = parseInt(parts[1], 10);
        if (p0 > 12 && p1 <= 12) votesDay++;
        if (p1 > 12 && p0 <= 12) votesMonth++;
      }
    }
    pieces.push({ data: data, idx: idx, rawCol: rawCol, dispCol: dispCol });
  });

  const dayFirst = CS_DATE_ORDER === 'DMY' ? true : (CS_DATE_ORDER === 'MDY' ? false : !(votesMonth > votesDay));
  const memo = new Map();
  const rows = [];
  let seq = 0;
  const cutoff = cs_lookback().ts;
  pieces.forEach(p => {
    const c = k => (p.idx[k] !== -1 ? p.data.cols[p.idx[k]] : null);
    const C = {};
    Object.keys(p.idx).forEach(k => { C[k] = c(k); });
    const val = (k, i) => (C[k] && C[k][i] !== undefined) ? C[k][i] : "";
    for (let i = 0; i < p.data.n; i++) {
      const di = cs_dateInfo(p.rawCol[i], p.dispCol[i], dayFirst, tz, memo);
      if (cutoff && di.ts && di.ts < cutoff) continue;      // chỉ lấy đơn tạo trong CS_LOOKBACK_DAYS ngày gần nhất
      const pct = val('linePct', i);
      rows.push([
        val('salesNo', i), val('custReq', i), val('custName', i), val('custCode', i), val('itemCode', i), val('itemName', i),
        cleanValueToString(val('salesQty', i)), cleanValueToString(val('delivQty', i)),
        String(val('status', i)).trim(), cleanValueToString(val('price', i)),
        pct !== "" ? pct.toString() : "0", cleanValueToString(val('lineDisc', i)), cleanValueToString(val('netAmt', i)),
        di.ts, di.str, seq++
      ]);
    }
  });
  return rows;
}

/* App Ân Nam (06/12/2026, theo anh John): dữ liệu bán 90 ngày làm mới MỖI NGÀY 1 LẦN lúc 7:30 sáng (csWarm, trigger cài bằng
 * csWarmSetup). Khóa cache cố định (không theo ngày), giữ 26 giờ: tầng 1 CacheService 6 giờ, tầng 2 sheet ẩn CS_CACHE.
 * Chỉ đọc lại sheet AFF/AKD khi: trigger 7:30, bấm "Làm mới dữ liệu", hoặc cache mất hẳn. */
const CS_SALES_KEY = 'cs_sales_d1';
const CS_SALES_TTL = 26 * 3600;
function cs_getSalesRows() {
  let rows = cs_cacheGet(CS_SALES_KEY, CS_SALES_TTL);
  if (!rows) {
    rows = cs_buildSalesRows();
    cs_cachePut(CS_SALES_KEY, rows, CS_SALES_TTL);
    cs_salesIndexPut_(rows);
  }
  return rows;
}

/* ---- App Ân Nam (06/12/2026): lưu sẵn dữ liệu bán 90 ngày THEO KHÁCH HÀNG để Hỗ trợ tạo đơn tìm nhanh ----
 * Khách chia vào CS_SB_N ngăn theo mã KH; danh bạ [mã, tên, ngăn] lưu riêng. Tìm 1 khách chỉ giải nén danh bạ + ngăn của khách đó,
 * không giải nén cả bảng 90 ngày. Hết hạn 6 giờ; csWarm (trigger cài bằng csWarmSetup) làm mới sẵn ở nền. */
const CS_SB_N = 64;
const CS_SB_KEY = 'cs_sb2';
function cs_sbKey_() { return CS_SB_KEY; }
function cs_sbOf_(code, name) {
  const s = String(code || name || '').trim().toUpperCase();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % CS_SB_N;
}
function cs_salesIndexPut_(rows) {
  const k = cs_sbKey_(), dir = {}, bk = [];
  for (let b = 0; b < CS_SB_N; b++) bk.push([]);
  rows.forEach(r => {
    const b = cs_sbOf_(r[3], r[2]);
    bk[b].push(r);
    const dk = String(r[3]) + '|' + String(r[2]);
    if (!dir[dk]) dir[dk] = [String(r[3]), String(r[2]), b];
  });
  bk.forEach((x, b) => cs_cachePut(k + '_' + b, x, 21600));
  cs_cachePut(k + '_dir', Object.keys(dir).map(x => dir[x]), 21600);   // ghi danh bạ sau cùng: có danh bạ = các ngăn đã sẵn
}
/** Các dòng bán có thể khớp từ khóa (đã gập dấu): chỉ lấy ngăn của khách khớp; thiếu cache thì đọc cả bảng như cũ */
function cs_salesCandidates_(kw) {
  const k = cs_sbKey_();
  const dir = cs_cacheGet(k + '_dir', 21600);
  if (dir) {
    const want = {};
    dir.forEach(d => { if (cs_fold(d[0]).indexOf(kw) !== -1 || cs_fold(d[1]).indexOf(kw) !== -1) want[d[2]] = true; });
    let out = [], ok = true;
    Object.keys(want).some(b => { const part = cs_cacheGet(k + '_' + b, 21600); if (!part) { ok = false; return true; } out = out.concat(part); return false; });
    if (ok) return out;
  }
  const rows = cs_getSalesRows();
  if (!cs_cacheGet(k + '_dir', 21600)) cs_salesIndexPut_(rows);
  return rows;
}
/** Chạy theo lịch (trigger 7:30 sáng): đọc lại dữ liệu bán 90 ngày và lưu sẵn, người dùng mở Hỗ trợ tạo đơn không phải chờ */
function csWarm() {
  const t0 = Date.now(), lap = m => console.log(m + ' (' + Math.round((Date.now() - t0) / 1000) + ' giây)');
  const rows = cs_buildSalesRows(); lap('Đọc AFF/AKD 90 ngày: ' + rows.length + ' dòng');
  try { const sh = cs_cacheSheet(false); if (sh) cs_sheetCacheDrop(sh, [], 'cs_sales_v3_'); } catch (e) {}   // dọn bản cache cũ (khóa theo ngày)
  cs_cachePut(CS_SALES_KEY, rows, CS_SALES_TTL);
  cs_salesIndexPut_(rows); lap('Lưu dữ liệu Hỗ trợ tạo đơn');
  try { opsMasterBuild_(); lap('Dựng danh mục kho'); } catch (e) { console.warn('Dựng lại danh mục kho lỗi: ' + e.message); }   // cập nhật tên hàng/barcode mới trong sheet Barcode mỗi sáng
  try { cs_cachePut(TROLY_KEY, trolyBuild_(), 26 * 3600); lap('Dựng Trợ lý (khách lâu chưa đặt hàng)'); } catch (e) { console.warn('Dựng Trợ lý lỗi: ' + e.message); }
  return rows.length;
}
/** Chạy 1 lần trong trình soạn Apps Script: CHỈ cài lịch (xong trong vài giây).
 *  - csWarm mỗi ngày khoảng 7:30 sáng giờ Việt Nam (Google chạy lệch ±15 phút)
 *  - csWarmOnce chạy nền 1 lần sau ~1 phút để có dữ liệu ngay, không bắt trình soạn phải chờ */
function csWarmSetup() {
  ScriptApp.getProjectTriggers().filter(t => ['csWarm', 'csWarmOnce'].indexOf(t.getHandlerFunction()) !== -1).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('csWarm').timeBased().everyDays(1).atHour(7).nearMinute(30).inTimezone('Asia/Ho_Chi_Minh').create();
  ScriptApp.newTrigger('csWarmOnce').timeBased().after(60 * 1000).create();
  console.log('Đã cài lịch làm mới dữ liệu lúc 7:30 sáng mỗi ngày. Dữ liệu đang được tính chạy nền trong vài phút tới (xem ở mục Lần thực thi).');
}
/** Chạy nền 1 lần (do csWarmSetup hẹn giờ), xong thì tự xóa lịch hẹn của mình */
function csWarmOnce() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'csWarmOnce').forEach(t => ScriptApp.deleteTrigger(t));
  return csWarm();
}

/**
 * TAB 1 & TAB 2: TÌM KIẾM DỮ LIỆU GỐC
 * Trả về { rows: [...], total: tổng số dòng khớp, truncated: true/false }. Mới nhất trước (theo ngày tạo, rồi số SO giảm dần).
 */
function searchData(keyword, type) {
  try {
    const searchLower = keyword ? String(keyword).toLowerCase().trim() : "";
    const all = cs_getSalesRows();

    const matched = [];
    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      let ok;
      if (type === 'order') {
        ok = String(r[0]).toLowerCase().includes(searchLower) || String(r[1]).toLowerCase().includes(searchLower) ||
             String(r[2]).toLowerCase().includes(searchLower) || String(r[3]).toLowerCase().includes(searchLower);
      } else {
        ok = String(r[4]).toLowerCase().includes(searchLower);
      }
      if (ok) matched.push(r);
    }

    let ordered;
    if (type === 'order') {
      // Gom theo số SO; nhóm mới nhất lên trên, dòng trong 1 SO giữ nguyên thứ tự trong file
      const groups = new Map();
      matched.forEach(r => {
        const key = String(r[0]);
        let g = groups.get(key);
        if (!g) { g = { key: key, ts: 0, rows: [] }; groups.set(key, g); }
        if (r[13] > g.ts) g.ts = r[13];
        g.rows.push(r);
      });
      const list = Array.from(groups.values());
      list.sort((a, b) => (b.ts - a.ts) || cs_natCompare(b.key, a.key) || (a.rows[0][15] - b.rows[0][15]));
      ordered = [];
      let count = 0, truncated = false;
      for (let i = 0; i < list.length; i++) {
        if (CS_MAX_ROWS > 0 && count >= CS_MAX_ROWS) { truncated = true; break; }
        list[i].rows.sort((a, b) => a[15] - b[15]);
        list[i].rows.forEach(r => ordered.push(r));
        count += list[i].rows.length;
      }
      return JSON.stringify({ rows: ordered.map(cs_rowToObject), total: matched.length, truncated: truncated, since: cs_lookback().str, days: CS_LOOKBACK_DAYS });
    }

    matched.sort((a, b) => (b[13] - a[13]) || cs_natCompare(b[0], a[0]) || (a[15] - b[15]));
    const truncated = CS_MAX_ROWS > 0 && matched.length > CS_MAX_ROWS;
    ordered = truncated ? matched.slice(0, CS_MAX_ROWS) : matched;
    return JSON.stringify({ rows: ordered.map(cs_rowToObject), total: matched.length, truncated: truncated, since: cs_lookback().str, days: CS_LOOKBACK_DAYS });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}

/** So khớp không phân biệt hoa thường và dấu tiếng Việt */
function cs_fold(s) {
  return String(s === null || s === undefined ? "" : s).toLowerCase()
    .replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * TAB "TRỢ LÝ BÁN ĐƠN": tìm các dòng bán của 1 khách hàng (theo mã hoặc tên) trong CS_LOOKBACK_DAYS ngày gần nhất.
 * Mới nhất trước. Trả về { rows, total, truncated, since, days }.
 */
function searchCustomerLines(keyword) {
  try {
    const kw = cs_fold(keyword);
    if (!kw) return JSON.stringify({ error: "Nhập mã khách hàng hoặc tên khách hàng." });
    const all = cs_salesCandidates_(kw);    // App Ân Nam: chỉ lấy dữ liệu của khách khớp (nhanh hơn)
    const cache = new Map();
    const fold = v => { let f = cache.get(v); if (f === undefined) { f = cs_fold(v); cache.set(v, f); } return f; };
    const matched = [];
    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      if (fold(r[3]).indexOf(kw) !== -1 || fold(r[2]).indexOf(kw) !== -1) matched.push(r);
    }
    // mới nhất lên đầu (ngày tạo đơn đọc theo mm/dd/yyyy), cùng ngày thì số SO lớn hơn lên trước
    matched.sort((a, b) => (b[13] - a[13]) || cs_natCompare(b[0], a[0]) || (a[15] - b[15]));
    const MAXR = 20000;
    const truncated = matched.length > MAXR;
    const rows = (truncated ? matched.slice(0, MAXR) : matched).map(r => ({
      salesNo: r[0], custName: r[2], custCode: r[3], itemCode: r[4], itemName: r[5],
      salesQty: r[6], status: r[8], price: r[9], date: r[14], dateValue: r[13]
    }));
    return JSON.stringify({ rows: rows, total: matched.length, truncated: truncated, since: cs_lookback().str, days: CS_LOOKBACK_DAYS });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}

function cs_rowToObject(r) {
  return {
    salesNo: r[0], custReq: r[1], custName: r[2], custCode: r[3], itemCode: r[4], itemName: r[5],
    salesQty: r[6], delivQty: r[7], status: r[8], price: r[9], linePct: r[10], lineDisc: r[11], netAmt: r[12],
    dateValue: r[13], date: r[14]
  };
}

// ---------------- TAB 3: FORECAST ACCURACY ----------------
function getFilterOptions() {
  const ss = cs_ss_();
  const sheet = ss.getSheetByName("FC");
  const n = sheet.getLastRow() - 1;
  const depts = new Set(), channels = new Set(), brands = new Set();
  if (n > 0) {
    const data = sheet.getRange(2, 1, n, 4).getValues();       // chỉ cần cột A, B, D
    for (let i = 0; i < data.length; i++) {
      if (data[i][0]) depts.add(data[i][0]);
      if (data[i][1]) channels.add(data[i][1]);
      if (data[i][3]) brands.add(data[i][3]);
    }
  }
  return { depts: Array.from(depts).sort(), channels: Array.from(channels).sort(), brands: Array.from(brands).sort() };
}

/**
 * Gộp sẵn số thực tế (ACT) từ sheet AFF theo: mã hàng -> kênh -> tháng (yy-MMM).
 * Kết quả rất nhỏ nên cache được và không phải duyệt lại từng dòng AFF ở mỗi lần xem.
 */
function cs_buildAffAggregate() {
  const ss = cs_ss_();
  const sheet = ss.getSheetByName("AFF");
  const tz = Session.getScriptTimeZone();
  const agg = {};
  if (!sheet) return agg;
  const h = cs_readHeaders(sheet);
  const cIdx = {
    id: h.indexOf("item code"), chan: h.indexOf("channel code"), salesQty: h.indexOf("sales qty"),
    deliveredQty: h.indexOf("delivered qty"), status: h.indexOf("sales status name"),
    month: h.indexOf("month"), year: h.indexOf("year")
  };
  const data = cs_readColumns(sheet, Object.keys(cIdx).map(k => cIdx[k]), true);
  const col = k => (cIdx[k] !== -1 ? data.cols[cIdx[k]] : null);
  const C = {};
  Object.keys(cIdx).forEach(k => { C[k] = col(k); });
  const keyMemo = new Map();
  const nowD = new Date();
  const minTime = new Date(nowD.getFullYear(), nowD.getMonth() - CS_AGG_MONTHS_BACK, 1).getTime();   // bỏ qua tháng cũ hơn mức Forecast cần hiển thị

  for (let i = 0; i < data.n; i++) {
    const id = C.id ? String(C.id[i]).trim() : "";
    if (!id) continue;
    const valMonth = C.month ? C.month[i] : "", valYear = C.year ? C.year[i] : "";
    if (!valMonth || !valYear) continue;

    const mk = valMonth + "|" + valYear;
    let k = keyMemo.get(mk);
    if (k === undefined) {
      try {
        let d;
        if (!isNaN(valMonth) && !isNaN(valYear)) d = new Date(valYear, parseInt(valMonth) - 1, 1);
        else d = new Date(valMonth + " 1, " + valYear);
        k = d.getTime() < minTime ? null : Utilities.formatDate(d, tz, "yy-MMM");
      } catch (e) { k = null; }
      keyMemo.set(mk, k);
    }
    if (!k) continue;

    const status = String(C.status ? C.status[i] : "").toLowerCase();
    let add = 0;
    if (status.includes("open order")) add = parseSafeNumber(C.salesQty ? C.salesQty[i] : "");
    else if (status.includes("invoiced") || status.includes("delivered")) add = parseSafeNumber(C.deliveredQty ? C.deliveredQty[i] : "");
    if (!add) continue;

    const chan = String(C.chan ? C.chan[i] : "").trim().toUpperCase();
    if (!agg[id]) agg[id] = {};
    if (!agg[id][chan]) agg[id][chan] = {};
    agg[id][chan][k] = (agg[id][chan][k] || 0) + add;
  }
  return agg;
}

/**
 * Số thực tế (ACT) đã gộp sẵn. Thứ tự lấy: cache (6 giờ) -> sheet ẩn AFF_AGG (nếu chưa quá CS_AGG_MAX_AGE_HOURS giờ)
 * -> tính lại từ sheet AFF (chậm, chỉ làm khi hết hạn hoặc bấm "Cập nhật số liệu thực tế").
 * Trả về { meta: { builtAt }, data: { mã hàng: { kênh: { tháng: số lượng } } } }
 */
function cs_getAffAggregate(force) {
  if (!force) {
    const c = cs_cacheGet('cs_aff_v2', CS_AGG_CACHE_SECONDS);
    if (c) return c;
    const s = cs_readAggSheet();
    if (s) { cs_cachePut('cs_aff_v2', s, CS_AGG_CACHE_SECONDS); return s; }
  }
  const lock = LockService.getScriptLock();
  let locked = false;
  try { lock.waitLock(60000); locked = true; } catch (e) { /* vẫn tiếp tục tính */ }
  try {
    if (!force) {                                   // người khác vừa tính xong trong lúc chờ khóa
      const s2 = cs_readAggSheet();
      if (s2) { cs_cachePut('cs_aff_v2', s2, CS_AGG_CACHE_SECONDS); return s2; }
    }
    const data = cs_buildAffAggregate();
    const out = { meta: { builtAt: Date.now() }, data: data };
    cs_writeAggSheet(out);
    cs_cachePut('cs_aff_v2', out, CS_AGG_CACHE_SECONDS);
    return out;
  } finally { if (locked) lock.releaseLock(); }
}

function cs_readAggSheet() {
  try {
    const sh = cs_ss_().getSheetByName(CS_AGG_SHEET);
    if (!sh) return null;
    const builtAt = Number(sh.getRange(1, 2).getValue());
    if (!builtAt || (Date.now() - builtAt) > CS_AGG_MAX_AGE_HOURS * 3600000) return null;
    const n = sh.getLastRow() - 2;
    const data = {};
    if (n > 0) {
      const v = sh.getRange(3, 1, n, 4).getValues();
      for (let i = 0; i < v.length; i++) {
        const id = String(v[i][0]), ch = String(v[i][1]), mo = String(v[i][2]), q = Number(v[i][3]) || 0;
        if (!id || !mo) continue;
        if (!data[id]) data[id] = {};
        if (!data[id][ch]) data[id][ch] = {};
        data[id][ch][mo] = q;
      }
    }
    return { meta: { builtAt: builtAt }, data: data };
  } catch (e) { return null; }
}

function cs_writeAggSheet(out) {
  try {
    const ss = cs_ss_();
    let sh = ss.getSheetByName(CS_AGG_SHEET);
    if (!sh) { sh = ss.insertSheet(CS_AGG_SHEET); sh.hideSheet(); }
    const flat = [];
    Object.keys(out.data).forEach(id => Object.keys(out.data[id]).forEach(ch => Object.keys(out.data[id][ch]).forEach(mo => {
      flat.push([id, ch, mo, out.data[id][ch][mo]]);
    })));
    sh.clear();
    sh.getRange(1, 1, 2, 4).setValues([["builtAt", out.meta.builtAt, "(sheet tự động tạo - số thực tế đã gộp cho tab Forecast Accuracy, đừng sửa tay)", ""], ["Item code", "Channel", "Month", "Act"]]);
    if (flat.length) {
      sh.getRange(3, 3, flat.length, 1).setNumberFormat("@");
      sh.getRange(3, 1, flat.length, 4).setValues(flat);
    }
  } catch (e) { /* không ghi được sheet: vẫn dùng cache */ }
}

/** Nút "Cập nhật số liệu thực tế" trên tab Forecast Accuracy */
function forecastRefreshActual() {
  try {
    const r = cs_getAffAggregate(true);
    return JSON.stringify({ ok: true, builtAt: r.meta.builtAt, items: Object.keys(r.data).length });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

/** Bảng FC đọc 1 lần rồi cache (đọc cả sheet mỗi lần xem là phần chậm thứ hai) */
function cs_getFcValues() {
  let v = cs_cacheGet('cs_fc_v1');
  if (!v) {
    v = cs_ss_().getSheetByName("FC").getDataRange().getDisplayValues();
    cs_cachePut('cs_fc_v1', v);
  }
  return v;
}

function getForecastReportData(filters) {
  try {
    const fcDisplayValues = cs_getFcValues();
    const fcHeaders = fcDisplayValues[0];
    const allMonths = fcHeaders.slice(6);

    let targetChannels = [];
    if (filters.channel) {
      targetChannels = [String(filters.channel).trim().toUpperCase()];
    } else if (filters.dept) {
      const dept = String(filters.dept).trim().toUpperCase();
      if (dept === "RETAIL") targetChannels = ["GT", "MT"];
      else if (dept === "HORECA") targetChannels = ["HC"];
    }

    const now = new Date();
    const minTime = new Date(now.getFullYear(), now.getMonth() - 6, 1).getTime();
    const maxTime = new Date(now.getFullYear(), now.getMonth() + 3, 1).getTime();

    const displayMonths = allMonths.filter(m => {
      const parts = m.split('-');
      const year = 2000 + parseInt(parts[0]);
      const monthStr = parts[1];
      const d = new Date(monthStr + " 1, " + year);
      return d.getTime() >= minTime && d.getTime() <= maxTime;
    });

    const showSet = new Set(displayMonths);
    const monthCols = [];                                   // [{m, col}] chỉ các tháng cần hiển thị (giảm tính toán + dung lượng trả về)
    allMonths.forEach((m, idx) => { if (showSet.has(m)) monthCols.push({ m: m, col: 6 + idx }); });

    const avgKeys = [];
    for (let i = 1; i <= 3; i++) {
      let d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      avgKeys.push(Utilities.formatDate(d, Session.getScriptTimeZone(), "yy-MMM"));
    }

    const makeRegex = (str) => {
      if (!str) return null;
      return new RegExp("^" + str.split("*").map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(".*") + "$", "i");
    };
    const idReg = makeRegex(filters.itemID);
    const nameReg = makeRegex(filters.itemName);
    let resultObj = {};

    for (let i = 1; i < fcDisplayValues.length; i++) {
      const row = fcDisplayValues[i];
      const itemId = String(row[2] || "").trim();
      if (!itemId) continue;

      const rowChanCode = String(row[1]).trim().toUpperCase();
      if (targetChannels.length > 0 && !targetChannels.includes(rowChanCode)) continue;
      if (filters.brand && String(row[3]).trim() !== filters.brand) continue;
      if (idReg && !idReg.test(itemId)) continue;
      if (nameReg && !nameReg.test(String(row[4]))) continue;

      if (!resultObj[itemId]) {
        resultObj[itemId] = { id: itemId, name: String(row[4] || ""), values: {} };
        monthCols.forEach(mc => resultObj[itemId].values[mc.m] = { fc: 0, act: 0 });
      }
      for (let q = 0; q < monthCols.length; q++) {
        resultObj[itemId].values[monthCols[q].m].fc += parseSafeNumber(row[monthCols[q].col]);
      }
    }

    // ACT lấy từ bảng đã gộp sẵn của sheet AFF
    const aggAll = Object.keys(resultObj).length ? cs_getAffAggregate(false) : { meta: {}, data: {} };
    const agg = aggAll.data;
    Object.keys(resultObj).forEach(id => {
      const byChan = agg[id];
      if (!byChan) return;
      const chans = targetChannels.length > 0 ? targetChannels : Object.keys(byChan);
      chans.forEach(ch => {
        const byMonth = byChan[ch];
        if (!byMonth) return;
        Object.keys(byMonth).forEach(k => {
          if (resultObj[id].values[k]) resultObj[id].values[k].act += byMonth[k];
        });
      });
    });

    const finalData = Object.values(resultObj).map(item => {
      monthCols.forEach(mc => {
        const v = item.values[mc.m];
        v.fa = v.fc > 0 ? Math.round((v.act / v.fc) * 100) : 0;
      });

      let sFC = 0, sAct = 0;
      avgKeys.forEach(k => {
        if (item.values[k]) { sFC += item.values[k].fc; sAct += item.values[k].act; }
      });

      item.avg3m = {
        fc: Math.round(sFC / 3),
        act: Math.round(sAct / 3),
        fa: sFC > 0 ? Math.round((sAct / sFC) * 100) : 0
      };

      return item;
    }).filter(item => item.avg3m.fc > 0 || item.avg3m.act > 0);

    return JSON.stringify({ data: finalData, months: displayMonths, actBuiltAt: aggAll.meta ? aggAll.meta.builtAt : 0 });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}

function parseSafeNumber(val) {
  if (!val) return 0;
  let str = String(val).trim();
  if (str === "") return 0;

  // Nếu là chuỗi hiển thị, ta chỉ giữ lại số, dấu chấm và dấu phẩy
  // Bước quan trọng: Nếu có cả dấu chấm và dấu phẩy, ta xử lý như Logic thông minh trước đó
  const commaCount = (str.match(/,/g) || []).length;
  const dotCount = (str.match(/\./g) || []).length;

  if (commaCount > 0 && dotCount > 0) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (commaCount > 1) {
    str = str.replace(/,/g, '');
  } else if (dotCount > 1) {
    str = str.replace(/\./g, '');
  } else if (commaCount === 1) {
    const parts = str.split(',');
    if (parts[1].length !== 3) str = str.replace(',', '.');
    else str = str.replace(',', '');
  }

  let cleanVal = str.replace(/[^0-9.-]/g, '');
  return parseFloat(cleanVal) || 0;
}


// =====================================================================
// TAB "PHIẾU GIAO HÀNG": tạo phiếu giao hàng Manual / Biên bản bàn giao vận chuyển
// Dữ liệu lưu ở sheet PHIEU_GIAO (mỗi dòng hàng 1 dòng, cùng cấu trúc sheet "TẠO PHIẾU MANUAL" + vài cột bổ sung)
// Mẫu phiếu (AFF / AKD / AGM) và link logo nằm trong Index.html (TEMPLATE_LOGOS) như file TẠO PHIẾU GIAO HÀNG cũ. Sheet tự được tạo khi mở tab lần đầu.
// =====================================================================
const PGH_SHEET = 'PHIEU_GIAO';
const PGH_PREFIX = 'NTMDN';     // số phiếu tự động = NTMDN + số thứ tự
const PGH_PAD = 6;              // số chữ số của phần số thứ tự (NTMDN000001)
const PGH_HEADERS = ['Thời gian tạo', 'Trạng thái', 'Số PO', 'Số SO', 'Bên giao - Tên', 'Bên giao - Địa chỉ', 'Bên giao - SĐT', 'Bên giao - Đại diện',
  'Bên nhận - Tên', 'Bên nhận - Địa chỉ', 'Bên nhận - SĐT', 'Bên nhận - Đại diện', 'STT', 'Mã vạch', 'Mã hàng', 'Tên hàng', 'Batch',
  'Số lượng', 'ĐVT', 'Đơn giá', 'VAT (%)', 'Thành tiền', 'FINAL STATUS', 'Loại phiếu', 'Mẫu phiếu', 'Nội dung giao hàng', 'Hiện giá', 'Cập nhật lúc', 'Người tạo', 'Ghi chú dòng'];

function pgh_sheet(ss, name, headers, seed) {
  let sh = ss.getSheetByName(name);
  if (sh) {
    if (sh.getLastColumn() < headers.length) {            // bản cũ thiếu cột mới: bổ sung tiêu đề
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e9ecef');
    }
    return sh;
  }
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e9ecef');
  sh.setFrozenRows(1);
  sh.getRange(2, 1, sh.getMaxRows() - 1, headers.length).setNumberFormat('@');      // giữ nguyên chữ (batch, số điện thoại, số phiếu...)
  if (seed && seed.length) sh.getRange(2, 1, seed.length, headers.length).setValues(seed);
  return sh;
}

function pgh_ss() {
  const ss = cs_ss_();
  return { ss: ss, sh: pgh_sheet(ss, PGH_SHEET, PGH_HEADERS) };
}

function pgh_num(v) {
  if (typeof v === 'number') return v;
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return 0;
  return parseSafeNumber(s);
}

function pgh_next(sh) {
  const n = sh.getLastRow() - 1;
  let max = 0;
  if (n > 0) {
    const col = sh.getRange(2, 4, n, 1).getValues();
    const re = new RegExp('^' + PGH_PREFIX + '(\\d+)$', 'i');
    for (let i = 0; i < col.length; i++) {
      const m = String(col[i][0]).trim().match(re);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
  }
  return PGH_PREFIX + String(max + 1).padStart(PGH_PAD, '0');
}

/** Mở tab: tạo sheet nếu chưa có, trả về mẫu phiếu + số phiếu kế tiếp */
function pgh_init() {
  try {
    const o = pgh_ss();
    return JSON.stringify({ next: pgh_next(o.sh) });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

function pgh_nextNumber() {
  try { return JSON.stringify({ next: pgh_next(pgh_ss().sh) }); } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

/** Bản đồ mã hàng -> [tên, barcode] từ sheet Barcode để form tự điền tên hàng / mã vạch */
function pgh_itemMap() {
  try {
    let map = cs_cacheGet('pgh_items_v1');
    if (!map) {
      const bc = t4_readSheet(cs_ss_(), 'Barcode');
      const ci = t4_col(bc, 'item code', 'Barcode'), ni = t4_col(bc, 'item name', 'Barcode');
      let bi = -1; try { bi = t4_col(bc, 'barcode', 'Barcode'); } catch (e) { bi = -1; }
      map = {};
      for (let i = 1; i < bc.values.length; i++) {
        const c = t4_str(bc.values[i][ci]);
        if (c && !map[c.toUpperCase()]) map[c.toUpperCase()] = [c, t4_str(bc.values[i][ni]), bi >= 0 ? t4_str(bc.values[i][bi]) : ''];
      }
      cs_cachePut('pgh_items_v1', map);
    }
    return JSON.stringify({ map: map });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

function pgh_rowsToSlip(rows) {
  const r0 = rows[0];
  return {
    created: String(r0[0]), status: String(r0[1]), po: String(r0[2]), number: String(r0[3]),
    sender: { name: String(r0[4]), addr: String(r0[5]), phone: String(r0[6]), rep: String(r0[7]) },
    receiver: { name: String(r0[8]), addr: String(r0[9]), phone: String(r0[10]), rep: String(r0[11]) },
    finalStatus: String(r0[22]), type: String(r0[23]) === 'bienban' ? 'bienban' : 'manual', template: String(r0[24]),
    content: String(r0[25]), showPrice: String(r0[26]) === 'TRUE' || String(r0[26]) === '1', updated: String(r0[27]), user: String(r0[28]),
    lines: rows.map(r => ({
      barcode: String(r[13]), code: String(r[14]), name: String(r[15]), batch: String(r[16]),
      qty: pgh_num(r[17]), unit: String(r[18]), price: pgh_num(r[19]), vat: pgh_num(r[20]), total: pgh_num(r[21]), note: String(r[29] || '')
    }))
  };
}

function pgh_stamp() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"); }

/** Xóa toàn bộ dòng của 1 số phiếu (xóa theo từng khối liền nhau, từ dưới lên). Trả về thời gian tạo cũ nếu có. */
let PGH_OLD_FINAL = '';     // cột Final Status do bạn tự ghi chú trong sheet: giữ nguyên khi sửa phiếu
function pgh_deleteNumber(sh, number) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return '';
  const vals = sh.getRange(2, 1, n, 23).getValues();
  const idx = [];
  let created = '';
  PGH_OLD_FINAL = '';
  for (let i = 0; i < n; i++) if (String(vals[i][3]).trim().toUpperCase() === number.toUpperCase()) { idx.push(i + 2); if (!created) { created = String(vals[i][0]); PGH_OLD_FINAL = String(vals[i][22] || ''); } }
  let end = idx.length - 1;
  while (end >= 0) {
    let start = end;
    while (start > 0 && idx[start - 1] === idx[start] - 1) start--;
    sh.deleteRows(idx[start], end - start + 1);
    end = start - 1;
  }
  return created;
}

function pgh_numberExists(sh, number) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return false;
  const vals = sh.getRange(2, 4, n, 1).getValues();
  for (let i = 0; i < n; i++) if (String(vals[i][0]).trim().toUpperCase() === number.toUpperCase()) return true;
  return false;
}

/**
 * Lưu phiếu (tạo mới hoặc sửa).
 * slip: { number, autoNumber, editing (số phiếu gốc khi đang sửa), po, status, finalStatus, type, template, content, showPrice, sender{}, receiver{}, lines[] }
 */
function pgh_save(slip) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const o = pgh_ss();
    const sh = o.sh;
    slip = slip || {};
    let number = String(slip.number || '').trim();
    const editing = String(slip.editing || '').trim();
    if (!number) return JSON.stringify({ error: 'Chưa có số phiếu.' });
    let lines = (slip.lines || []).filter(l => String(l.code || l.name || '').trim() || pgh_num(l.qty) > 0);
    if (!lines.length) {
      if (slip.status !== 'DRAFT') return JSON.stringify({ error: 'Phiếu chưa có dòng hàng nào.' });
      lines = [{}];      // bản nháp chưa có hàng: vẫn lưu phần thông tin chung (giống file cũ)
    }

    let created = '';
    PGH_OLD_FINAL = '';
    let renumbered = false;
    if (editing) {
      if (number.toUpperCase() !== editing.toUpperCase() && pgh_numberExists(sh, number))
        return JSON.stringify({ error: 'Số phiếu "' + number + '" đã tồn tại, hãy chọn số khác.' });
      created = pgh_deleteNumber(sh, editing);
    } else if (pgh_numberExists(sh, number)) {
      if (slip.autoNumber) { number = pgh_next(sh); renumbered = true; }
      else return JSON.stringify({ error: 'Số phiếu "' + number + '" đã tồn tại, hãy chọn số khác.' });
    }

    const now = pgh_stamp();
    const s = slip.sender || {}, r = slip.receiver || {};
    const user = CS_USER_ ? CS_USER_.name : '';
    const rows = lines.map((l, i) => {
      const qty = pgh_num(l.qty), price = pgh_num(l.price), vat = pgh_num(l.vat);
      const total = l.total !== undefined && l.total !== '' ? pgh_num(l.total) : Math.round(qty * price * (1 + vat / 100));
      return [created || now, slip.status === 'DRAFT' ? 'DRAFT' : 'CONFIRMED', slip.po || '', number,
        s.name || '', s.addr || '', s.phone || '', s.rep || '',
        r.name || '', r.addr || '', r.phone || '', r.rep || '',
        String(i + 1), String(l.barcode || ''), String(l.code || ''), String(l.name || ''), String(l.batch || ''),
        qty, String(l.unit || ''), price, vat, total,
        (slip.finalStatus || PGH_OLD_FINAL || ''), slip.type === 'bienban' ? 'bienban' : 'manual', slip.template || '', slip.content || '',
        slip.showPrice ? 'TRUE' : 'FALSE', now, user, String(l.note || '')];
    });
    const start = sh.getLastRow() + 1;
    if (start + rows.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + rows.length - sh.getMaxRows());
    sh.getRange(start, 1, rows.length, PGH_HEADERS.length).setNumberFormat('@').setValues(rows);
    return JSON.stringify({ ok: true, number: number, renumbered: renumbered, next: pgh_next(sh) });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  } finally {
    try { lock.releaseLock(); } catch (e) { /* bỏ qua */ }
  }
}

/** Lịch sử: mỗi phiếu 1 dòng tóm tắt, mới nhất trước. q lọc theo số phiếu / PO / tên bên nhận / mã hoặc tên hàng. */
function pgh_list(q, limit) {
  try {
    const o = pgh_ss();
    const n = o.sh.getLastRow() - 1;
    if (n < 1) return JSON.stringify({ slips: [], total: 0 });
    const vals = o.sh.getRange(2, 1, n, PGH_HEADERS.length).getValues();
    const groups = new Map();
    for (let i = 0; i < vals.length; i++) {
      const key = String(vals[i][3]).trim().toUpperCase();
      if (!key) continue;
      let g = groups.get(key);
      if (!g) { g = { rows: [], idx: i }; groups.set(key, g); }
      g.rows.push(vals[i]);
    }
    const kw = cs_fold(q || '');
    const sortKey = s => { const m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4})\s*(\d{2}):(\d{2})/); return m ? m[3] + m[2] + m[1] + m[4] + m[5] : '0'; };
    let list = [];
    groups.forEach(g => {
      const s = pgh_rowsToSlip(g.rows);
      const lines = s.lines;
      const hay = cs_fold([s.number, s.po, s.sender.name, s.receiver.name, s.receiver.addr, s.finalStatus, s.content,
        lines.map(l => l.code + ' ' + l.name).join(' ')].join(' '));
      if (kw && hay.indexOf(kw) === -1) return;
      list.push({
        number: s.number, status: s.status, created: s.created, updated: s.updated, type: s.type, template: s.template, po: s.po, finalStatus: s.finalStatus,
        senderName: s.sender.name, receiverName: s.receiver.name, receiverAddr: s.receiver.addr,
        lineCount: lines.length, totalQty: lines.reduce((a, l) => a + l.qty, 0),
        preview: lines.slice(0, 3).map(l => (l.code ? l.code + ' ' : '') + l.name + ' ×' + l.qty).join('; ') + (lines.length > 3 ? '; +' + (lines.length - 3) + ' dòng nữa' : ''),
        _k: sortKey(s.created), _i: g.idx
      });
    });
    list.sort((a, b) => (a._k < b._k ? 1 : a._k > b._k ? -1 : b._i - a._i));
    const total = list.length;
    list = list.slice(0, limit || 200);
    list.forEach(x => { delete x._k; delete x._i; });
    return JSON.stringify({ slips: list, total: total });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

function pgh_get(number) {
  try {
    const o = pgh_ss();
    const n = o.sh.getLastRow() - 1;
    if (n < 1) return JSON.stringify({ error: 'Chưa có phiếu nào.' });
    const vals = o.sh.getRange(2, 1, n, PGH_HEADERS.length).getValues();
    const rows = vals.filter(r => String(r[3]).trim().toUpperCase() === String(number).trim().toUpperCase());
    if (!rows.length) return JSON.stringify({ error: 'Không tìm thấy phiếu ' + number });
    return JSON.stringify({ slip: pgh_rowsToSlip(rows) });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

/**
 * Hàm tự động chạy khi mở file để tạo Menu tùy chỉnh
 */





/**
 * HÀM TỔNG HỢP: IMPORT + THỐNG KÊ (DÀNH RIÊNG CHO KHÁCH HÀNG MARRIOTT)
 * Gán hàm này vào nút bấm tương ứng trên Sheet
 */

/**
 * HÀM 2: THỰC THI (SERVER-SIDE)
 */
function executeProcess_MAR(base64Data, fileName) {
  try {
    const spreadsheetId = CS_SS_ID;
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const dashSheet = ss.getSheetByName('Dashboard');
    const itemMarSheet = ss.getSheetByName('ITEM_MAR');
    const barcodeSheet = ss.getSheetByName('Barcode');

    const splitData = base64Data.split(',');
    const decoded = Utilities.base64Decode(splitData[1]);
    const blob = Utilities.newBlob(decoded, 'application/pdf', fileName);

    let finalData = [];
    let po = "", subject = "";

    // --- PHẦN 1: TRÍCH XUẤT FILE ---
    if (fileName.toLowerCase().endsWith(".pdf") || splitData[0].includes("pdf")) {
      const resource = { title: fileName, mimeType: 'application/vnd.google-apps.document' };
      const tempFile = Drive.Files.insert(resource, blob, { convert: true, ocrLanguage: "vi" });
      Utilities.sleep(4500); 
      const doc = DocumentApp.openById(tempFile.id);
      const rawText = doc.getBody().getText();
      const allCells = rawText.split("\n").map(item => item.trim()).filter(item => item !== "");

      let idxMa = allCells.findIndex(t => /Mã hàng/i.test(t));
      if (idxMa === -1) { Drive.Files.remove(tempFile.id); return "❌ Không tìm thấy tiêu đề 'Mã hàng' trong PDF."; }

      let offTen = (allCells.findIndex(t => /Tên mặt hàng/i.test(t)) - idxMa) || 1;
      let offQty = (allCells.findIndex(t => /S\.Lượng/i.test(t)) - idxMa) || 3;
      let offUnit = (allCells.findIndex(t => /ĐVT/i.test(t)) - idxMa) || 2;
      let offGia = (allCells.findIndex(t => /Đơn giá/i.test(t)) - idxMa) || 4;

      po = (rawText.match(/PO NUMBER\s*[:\-]?\s*([^<\n\r]+)/i) || ["", ""])[1].trim();
      subject = (rawText.match(/Subject\s*[:\-]?\s*([^<\n\r]+)/i) || ["", ""])[1].trim();

      for (let i = idxMa + 1; i < allCells.length; i++) {
        if (allCells[i].length > 2 && !/Mã hàng|Tên mặt hàng|ĐVT|S\.Lượng|Đơn giá|Trang|Page/i.test(allCells[i])) {
          let qty = cleanToNumber_Fixed(allCells[i + offQty]);
          if (qty > 0) {
            finalData.push([po, subject, allCells[i], allCells[i + offTen], qty, allCells[i + offUnit], cleanToNumber_Fixed(allCells[i + offGia])]);
          }
        }
      }
      doc.saveAndClose();
      Drive.Files.remove(tempFile.id);
    } else {
      const htmlContent = blob.getDataAsString("UTF-8");
      const cells = htmlContent.split(/<td[^>]*>/i).map(c => c.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()).filter(c => c !== "");
      po = (htmlContent.match(/PO NUMBER\s*[:\-]?\s*([^<\n\r]+)/i) || ["", ""])[1].trim();
      subject = (htmlContent.match(/Subject\s*[:\-]?\s*([^<\n\r]+)/i) || ["", ""])[1].trim();
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].startsWith("L00")) {
          finalData.push([po, subject, cells[i], cells[i+1], cleanToNumber_Fixed(cells[i+3]), cells[i+4], cleanToNumber_Fixed(cells[i+5])]);
        }
      }
    }

    if (finalData.length === 0) return "❌ Không tìm thấy dữ liệu trong file.";

    // --- PHẦN 2: GHI DASHBOARD ---
    const lastRowDash = dashSheet.getLastRow();
    if (lastRowDash >= 6) dashSheet.getRange(6, 1, lastRowDash - 5, 7).clearContent();
    dashSheet.getRange(6, 1, finalData.length, 7).setValues(finalData);

    // --- PHẦN 3: TRA CỨU MAP (TỐI ƯU THEO HÀM GỐC CỦA BẠN) ---
    
    // Tìm Header dòng 5 Dashboard
    const dashHeaders = dashSheet.getRange(5, 1, 1, dashSheet.getLastColumn()).getValues()[0].map(h => h.toString().trim().toLowerCase());
    const colIdxDCode = dashHeaders.indexOf("item code");
    const colIdxDSales = dashHeaders.indexOf("sales qty");
    const colIdxDName = dashHeaders.indexOf("item name");

    // Xóa dữ liệu cũ cột Map (từ cột 9)
    if (lastRowDash >= 6 && dashSheet.getLastColumn() >= 9) {
      dashSheet.getRange(6, 9, lastRowDash - 5, dashSheet.getLastColumn() - 8).clearContent();
    }

    // 1. Lấy Map từ ITEM_MAR (Dò theo tiêu đề để tránh lệch cột)
    const marFullData = itemMarSheet.getDataRange().getValues();
    const marHeaders = marFullData[0].map(h => h.toString().trim().toLowerCase());
    const mColItem = marHeaders.indexOf("item");
    const mColCode = marHeaders.indexOf("item code");
    
    const itemToCodeMap = new Map();
    if (mColItem !== -1 && mColCode !== -1) {
      for (let i = 1; i < marFullData.length; i++) {
        const key = marFullData[i][mColItem].toString().trim();
        if (key) itemToCodeMap.set(key, marFullData[i][mColCode]);
      }
    }

    // 2. Lấy Map từ Barcode
    const bcFullData = barcodeSheet.getDataRange().getValues();
    const bcHeaders = bcFullData[0].map(h => h.toString().trim().toLowerCase());
    const bColCode = bcHeaders.indexOf("item code");
    const bColName = bcHeaders.indexOf("item name");

    const codeToNameMap = new Map();
    if (bColCode !== -1 && bColName !== -1) {
      for (let i = 1; i < bcFullData.length; i++) {
        const key = bcFullData[i][bColCode].toString().trim();
        if (key) codeToNameMap.set(key, bcFullData[i][bColName]);
      }
    }

    // 3. Xử lý dữ liệu Map dựa trên mảng finalData
    const outCode = [], outSales = [], outName = [];
    for (let i = 0; i < finalData.length; i++) {
      const itemKey = finalData[i][2].toString().trim(); // Cột C (Item) trong Dashboard
      const qtyVal = finalData[i][4];                   // Cột E (Qty) trong Dashboard

      const matchedCode = itemToCodeMap.get(itemKey) || "";
      const matchedName = matchedCode ? (codeToNameMap.get(matchedCode.toString().trim()) || "Không có tên") : "";
      
      outCode.push([matchedCode]);
      outSales.push([qtyVal]);
      outName.push([matchedName]);
    }

    // 4. Ghi kết quả vào các cột đã tìm thấy theo tiêu đề
    if (colIdxDCode !== -1) dashSheet.getRange(6, colIdxDCode + 1, outCode.length, 1).setValues(outCode);
    if (colIdxDSales !== -1) dashSheet.getRange(6, colIdxDSales + 1, outSales.length, 1).setValues(outSales);
    if (colIdxDName !== -1) dashSheet.getRange(6, colIdxDName + 1, outName.length, 1).setValues(outName);

    return "✅ HOÀN TẤT!\n- Đã Import: " + finalData.length + " dòng.\n- Đã tra cứu mã và tên hàng thành công.";

  } catch (e) {
    return "❌ Lỗi: " + e.toString();
  }
}

function cleanToNumber_Fixed(val) {
  if (!val) return 0;
  let s = val.toString().replace(/[^\d,.]/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    if (lastDot > lastComma) s = s.replace(/,/g, '');
    else s = s.replace(/\./g, '').replace(',', '.');
  } else if (lastComma !== -1) {
    const parts = s.split(',');
    if (parts[parts.length - 1].length !== 3) s = s.replace(',', '.');
    else s = s.replace(',', '');
  }
  const res = parseFloat(s);
  return isNaN(res) ? 0 : res;
}

/**
 * HÀM 1: GIAO DIỆN (Gán vào nút bấm cho Vinpearl)
 */

/**
 * HÀM 2: THỰC THI CHÍNH (CẢI TIẾN PHẦN TRÍCH XUẤT - GIỮ NGUYÊN PHẦN MAP)
 */
function executeProcess_VIN(base64Data, fileName) {
  try {
    const spreadsheetId = CS_SS_ID;
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const dashSheet = ss.getSheetByName('Dashboard');
    const itemVinSheet = ss.getSheetByName('ITEM_VIN');
    const barcodeSheet = ss.getSheetByName('Barcode');

    const splitData = base64Data.split(',');
    const decoded = Utilities.base64Decode(splitData[1]);
    const blob = Utilities.newBlob(decoded, 'application/pdf', fileName);

    let finalData = [];

    // --- PHẦN 1: TRÍCH XUẤT DỮ LIỆU PDF (SỬA LỖI ĐƠN QUÉT ĐƯỢC ĐƠN KHÔNG) ---
    const resource = { title: fileName, mimeType: 'application/vnd.google-apps.document' };
    const tempFile = Drive.Files.insert(resource, blob, { convert: true, ocrLanguage: "vi" });
    Utilities.sleep(5000); 
    
    const doc = DocumentApp.openById(tempFile.id);
    const rawText = doc.getBody().getText();
    
    // 1.1 Lấy mã PO
    let po = (rawText.match(/Số đơn hàng\s*\(PO No\.\)\s*([\d]+)/i) || ["", ""])[1].trim();
    if (!po) po = (rawText.match(/410\d{7,}/) || [""])[0];

    // 1.2 Tách dữ liệu theo ô bảng thay vì dòng (giải quyết lỗi dính chữ "12 CAN")
    const cells = rawText.match(/"[^"]+"/g) || rawText.split('\n');
    const cleanCells = cells.map(c => c.replace(/"/g, '').trim()).filter(c => c !== "");

    for (let i = 0; i < cleanCells.length; i++) {
      let content = cleanCells[i];
      
      // Tìm mã hàng THP
      if (/THP\d+/i.test(content)) {
        let maHang = content.match(/THP\d+/i)[0].toUpperCase();
        let tenHang = cleanCells[i + 1] || "";
        
        // Tách số lượng (Qty) - Xử lý cả khi dính ĐVT
        let qtyCell = cleanCells[i + 2] || "";
        let qtyMatch = qtyCell.match(/[\d\.,]+/); 
        let qty = qtyMatch ? parseFloat(qtyMatch[0].replace(/,/g, '')) : 0;
        
        let dvt = qtyCell.replace(/[\d\.,\s]+/g, '') || (cleanCells[i + 3] || "");

        // Tìm đơn giá (Price)
        let price = 0;
        for (let k = 1; k <= 4; k++) {
          let pVal = (cleanCells[i + 2 + k] || "").replace(/[\.,]/g, '');
          if (/^\d+$/.test(pVal) && parseInt(pVal) > 1000) {
            price = parseInt(pVal);
            break;
          }
        }

        if (maHang && qty > 0) {
          finalData.push([po, "Vinpearl Order", maHang, tenHang, qty, dvt, price]);
        }
      }
    }

    doc.saveAndClose();
    Drive.Files.remove(tempFile.id);

    if (finalData.length === 0) return "❌ Không tìm thấy dữ liệu hàng hóa THP trong file.";

    // --- PHẦN 2: GHI DỮ LIỆU GỐC VÀO DASHBOARD (GIỮ NGUYÊN LOGIC CỦA BẠN) ---
    const lastRowDash = dashSheet.getLastRow();
    if (lastRowDash >= 6) dashSheet.getRange(6, 1, lastRowDash - 5, 7).clearContent();
    dashSheet.getRange(6, 1, finalData.length, 7).setValues(finalData);

    // --- PHẦN 3: TRA CỨU MAP (GIỮ NGUYÊN 100% LOGIC CỦA BẠN) ---
    const dashHeaders = dashSheet.getRange(5, 1, 1, dashSheet.getLastColumn()).getValues()[0].map(h => h.toString().trim().toLowerCase());
    const colIdxDCode = dashHeaders.indexOf("item code");
    const colIdxDSales = dashHeaders.indexOf("sales qty");
    const colIdxDName = dashHeaders.indexOf("item name");

    const vinFullData = itemVinSheet.getDataRange().getValues();
    const vinHeaders = vinFullData[0].map(h => h.toString().trim().toLowerCase());
    const vColItem = vinHeaders.indexOf("item");
    const vColCode = vinHeaders.indexOf("item code");
    
    const vinToCodeMap = new Map();
    if (vColItem !== -1 && vColCode !== -1) {
      for (let i = 1; i < vinFullData.length; i++) {
        const key = vinFullData[i][vColItem].toString().trim().toUpperCase();
        if (key) vinToCodeMap.set(key, vinFullData[i][vColCode]);
      }
    }

    const bcFullData = barcodeSheet.getDataRange().getValues();
    const bcHeaders = bcFullData[0].map(h => h.toString().trim().toLowerCase());
    const bColCode = bcHeaders.indexOf("item code");
    const bColName = bcHeaders.indexOf("item name");

    const codeToNameMap = new Map();
    if (bColCode !== -1 && bColName !== -1) {
      for (let i = 1; i < bcFullData.length; i++) {
        const key = bcFullData[i][bColCode].toString().trim();
        if (key) codeToNameMap.set(key, bcFullData[i][bColName]);
      }
    }

    const outCode = [], outSales = [], outName = [];
    for (let i = 0; i < finalData.length; i++) {
      const itemKey = finalData[i][2].toString().trim().toUpperCase(); 
      const qtyVal = finalData[i][4];

      const matchedCode = vinToCodeMap.get(itemKey) || "Chưa có trong ITEM_VIN";
      const matchedName = (matchedCode && matchedCode !== "Chưa có trong ITEM_VIN")
                          ? (codeToNameMap.get(matchedCode.toString().trim()) || "Chưa có tên trong Barcode")
                          : "N/A";
      
      outCode.push([matchedCode]);
      outSales.push([qtyVal]);
      outName.push([matchedName]);
    }

    if (colIdxDCode !== -1) dashSheet.getRange(6, colIdxDCode + 1, outCode.length, 1).setValues(outCode);
    if (colIdxDSales !== -1) dashSheet.getRange(6, colIdxDSales + 1, outSales.length, 1).setValues(outSales);
    if (colIdxDName !== -1) dashSheet.getRange(6, colIdxDName + 1, outName.length, 1).setValues(outName);

    return "✅ HOÀN TẤT TRA CỨU!\n- Đã quét: " + finalData.length + " dòng hàng hóa.\n- Đã map dữ liệu chính xác.";
  } catch (e) {
    return "❌ Lỗi: " + e.toString();
  }
}

/**
 * HÀM HIỂN THỊ GIAO DIỆN CHỌN FILE CHO ĐƠN ALMA
 */
/**
 * UI: Mở hộp thoại chọn file cho ALMA
 */



// ==========================================================================
// CENTRALIZED WEB APP CONTROLLER FOR TAB 4 (HỖ TRỢ TẠO ĐƠN CAO CẤP)
// Các hàm dưới đây phục vụ riêng cho Web App, KHÔNG ĐỘNG CHẠM hay ảnh hưởng đến Sheet gốc.
// ==========================================================================

/**
 * PHẦN 1: TIẾP NHẬN FILE TỪ WEB APP, TRÍCH XUẤT DỮ LIỆU THÔ VÀ TRẢ VỀ MA TRẬN NHÁP (5 CỘT)
 * (Item/Barcode, Product Desc, Qty, PO NUMBER, Subject)
 */

function executeProcess_VIN_WebApp(base64Data, fileName) {
  try {
    // 1. Gọi trực tiếp hàm xử lý Vinpearl để trích xuất và ghi dữ liệu thô xuống Sheet Dashboard
    var originalResult = executeProcess_VIN(base64Data, fileName);
    
    // 2. Trả về kết quả thông báo nguyên bản (để client nhận diện chuỗi ✅ hoặc ❌)
    return originalResult;
  } catch (e) {
    return "❌ Lỗi WebApp Vinpearl: " + e.toString();
  }
}

function executeProcess_MAR_WebApp(base64Data, fileName) {
  try {
    // 1. Gọi trực tiếp hàm xử lý Marriott để trích xuất và ghi dữ liệu thô xuống Sheet Dashboard
    var originalResult = executeProcess_MAR(base64Data, fileName);
    
    // 2. Trả về kết quả thông báo nguyên bản (để client nhận diện chuỗi ✅ hoặc ❌)
    return originalResult;
  } catch (e) {
    return "❌ Lỗi WebApp Marriott: " + e.toString();
  }
}

/**
 * PHẦN 2: TIẾP NHẬN MA TRẬN NHÁP ĐÃ SỬA TỪ WEB APP -> ĐỐI SOÁT DÒ TÌM -> XUẤT 8 CỘT KẾT QUẢ
 * (Item code, Item name, Batch number, Shelf-life %, Configuration, Location, Sales Qty, Note)
 */

/**
 * HÀM ĐIỀU PHỐI CHUNG CHO 4 NÚT
 */

/**
 * Trích xuất lịch sử đặt hàng theo Customer Code/Name tại ô D1 sheet Dashboard
 * Tính tổng Qty 3 tháng gần nhất và sắp xếp giảm dần theo số lượng.
 */



/**
 * HÀM XỬ LÝ VÀ XUẤT FILE CSV
 * - Copy công thức từ ô Q3 xuống từ ô Q6 đến hết dữ liệu.
 * - Lấy giá trị từ Q6 đến hết, kết hợp với template/dữ liệu để tạo và tải file CSV về máy.
 */

/**
 * HÀM XỬ LÝ VÀ XUẤT CSV CHỈ RIÊNG CỘT Q
 * - Xác định dòng cuối cùng dựa trên cột I hoặc J.
 * - Copy công thức từ Q3 xuống từ Q6 đến dòng cuối đó.
 * - Chỉ xuất dữ liệu cột Q vào file CSV.
 */
/**
 * HÀM XỬ LÝ VÀ XUẤT CSV CỘT Q
 * - Bước 1: Copy công thức từ ô Q3 dán từ Q6 đến dòng cuối (dựa theo cột I hoặc J).
 * - Bước 2: Lấy dữ liệu từ Q5 đến hết lastRow và xuất ra file CSV bắt đầu từ ô A1.
 */

/**
 * Hàm nhận dữ liệu mảng các cột được copy paste từ giao diện HTML
 * Ghi đè vào các cột tương ứng trên Sheet Dashboard từ dòng 6, sau đó tự động kích hoạt hàm mapToExportFormatByBarcode
 */

/**
 * Hàm xử lý dữ liệu hàng loạt từ Tab "HỖ TRỢ TẠO ĐƠN" trên Web App gửi lên
 * Đồng bộ 100% logic từ mapToExportFormatByBarcode và mapToExportFormatByItemCode
 * * @param {Array[]} parsedMatrix Mảng dữ liệu từ lưới nhập liệu [Item, Product Desc, Qty, PO, Subject]
 * @param {String} searchType Loại hình tìm kiếm nhận từ nút bấm ('ax' hoặc 'barcode')
 * @return {String} Chuỗi JSON chứa kết quả trả về cho Frontend hiển thị
 */
/**
 * Hàm xử lý dữ liệu hàng loạt từ Tab "HỖ TRỢ TẠO ĐƠN" trên Web App gửi lên
 * Cấu trúc đầu ra chuẩn hóa 100% theo danh sách cột của người dùng cung cấp.
 */

function getRawDataFromSheet() {
  var sheet = cs_ss_().getSheetByName('Dashboard');
  var lastRow = sheet.getLastRow();
  if (lastRow < 6) return [];
  
  // Lấy toàn bộ dữ liệu 7 cột
  var rawData = sheet.getRange(6, 1, lastRow - 5, 7).getValues();
  
  // Map lại thứ tự hiển thị: Đưa cột 0,1 ra cuối
  return rawData.map(function(row) {
    return [
      row[0], // PO
      row[1], // Subject
      row[2], // Item Code
      row[3], // Product Desc
      row[4], // Qty
      row[5], // Unit
      row[6], // Price
    ];
  });
}

// ==========================================================================
// TAB 4 - HỖ TRỢ TẠO ĐƠN: BACKEND MỚI (thay cho processGridOrder_Backend cũ)
// Bước 1 (4 nút): dò mã Barcode / AX / VIN / MAR  |  Bước 2 (nút riêng): fill batch theo tồn kho (FEFO)
// Không phụ thuộc ô I1 / I2 / L1 của Dashboard; tham số lấy từ giao diện
// ==========================================================================


// Tên cột chuẩn của sheet Stock -> các cách gọi tương đương trong file import (so khớp sau khi bỏ khoảng trắng, dấu chấm, hoa/thường)
const T4_STOCK_COLS = {
  "item number":        ["item number", "itemnumber", "item no", "item id", "itemid", "mã hàng"],
  "product name":       ["product name", "productname", "item name", "tên hàng", "tên sản phẩm"],
  "configuration":      ["configuration", "config", "cấu hình"],
  "warehouse":          ["warehouse", "kho"],
  "physical inventory": ["physical inventory", "physicalinventory", "physical", "on hand", "onhand"],
  "batch number":       ["batch number", "batchnumber", "batch no", "batch", "lot", "lot number", "số lô"],
  "shelf-life %":       ["shelf-life %", "shelf life %", "shelf-life", "shelf life", "shelflife", "shelflife %"],
  "location":           ["location", "wms location", "vị trí"],
  "on order":           ["on order", "onorder"],
  "order in total":     ["order in total", "orderintotal"]
};
const T4_STOCK_REQUIRED = ["item number", "physical inventory", "batch number", "shelf-life %", "location", "configuration"];

function t4_hkey(x) {
  return String(x === null || x === undefined ? "" : x).replace(/\u00A0/g, " ").toLowerCase().replace(/[.\s]+/g, "");
}
/** Tên tiêu đề bất kỳ -> tên cột chuẩn của Stock (hoặc "") */
function t4_canonOf(headerText) {
  const k = t4_hkey(headerText);
  if (!k) return "";
  for (const canon in T4_STOCK_COLS) {
    if (T4_STOCK_COLS[canon].some(a => t4_hkey(a) === k)) return canon;
  }
  return "";
}
/** Nhận diện gần đúng cho tiêu đề không khớp chính xác (chỉ dùng khi chưa tìm được cột chuẩn bằng tên chính xác) */
function t4_fuzzyCanon(headerText) {
  const k = String(headerText === null || headerText === undefined ? "" : headerText).toLowerCase();
  if (k.indexOf("order") !== -1 && k.indexOf("total") !== -1) return "order in total";
  if (k.indexOf("shelf") !== -1) return "shelf-life %";
  if (k.indexOf("batch") !== -1) return "batch number";
  if (k.indexOf("physical") !== -1 && k.indexOf("reserv") === -1 && k.indexOf("avail") === -1) return "physical inventory";
  return "";
}
/** Chỉ số cột của mỗi cột chuẩn trong 1 dòng tiêu đề: ưu tiên khớp chính xác, sau đó mới khớp gần đúng */
function t4_canonIndex(headerRow) {
  const map = {};
  headerRow.forEach((h, i) => { const c = t4_canonOf(h); if (c && map[c] === undefined) map[c] = i; });
  const used = new Set(Object.keys(map).map(k => map[k]));
  headerRow.forEach((h, i) => {
    if (used.has(i)) return;
    const c = t4_fuzzyCanon(h);
    if (c && map[c] === undefined) { map[c] = i; used.add(i); }
  });
  return map;
}

/**
 * IMPORT TỒN KHO: nhận bảng (mảng 2 chiều) đọc từ file Excel/CSV và ghi vào sheet "Stock".
 * - Tự tìm dòng tiêu đề trong 15 dòng đầu của file (dòng có Item number + Physical inventory).
 * - Ghép cột theo TÊN (có nhận các cách viết tương đương, xem T4_STOCK_COLS) với sheet Stock.
 * - Chỉ trả về thông báo số dòng đã import.
 */
function tab4_importStock(matrix, meta) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    meta = meta || {};
    const clientKey = t4_str(meta.clientKey);
    if (!clientKey) return JSON.stringify({ error: "Thiếu mã định danh người dùng (clientKey). Hãy tải lại trang rồi import lại." });
    if (!matrix || matrix.length < 2) return JSON.stringify({ error: "File không có dữ liệu." });

    let hr = -1, fileIdx = null;
    for (let i = 0; i < Math.min(matrix.length, 15); i++) {
      const m = t4_canonIndex(matrix[i]);
      if (m["item number"] !== undefined && m["physical inventory"] !== undefined) { hr = i; fileIdx = m; break; }
    }
    if (hr === -1) return JSON.stringify({ error: "Không tìm thấy dòng tiêu đề có 'Item number' và 'Physical inventory' trong file." });

    const missingFile = T4_STOCK_REQUIRED.filter(n => fileIdx[n] === undefined);
    if (missingFile.length) {
      return JSON.stringify({ error: "File thiếu cột: " + missingFile.join(", ") + ". Các tiêu đề đọc được trong file: " +
        matrix[hr].map(h => String(h).trim()).filter(Boolean).join(" | ") });
    }

    const itemCol = fileIdx["item number"];
    const data = matrix.slice(hr + 1).filter(r => t4_str(r[itemCol]) !== "");
    if (data.length === 0) return JSON.stringify({ error: "File không có dòng dữ liệu nào có Item number." });

    const ss = cs_ss_();
    t4_cleanupStocks(ss);
    t4_dropStockOf(ss, clientKey);                       // mỗi người chỉ giữ 1 bản tồn kho (bản mới thay bản cũ)

    const id = Utilities.getUuid().replace(/-/g, "").slice(0, 8);
    const sheetName = T4_STK_PREFIX + id;
    const sh = ss.insertSheet(sheetName);
    sh.hideSheet();
    const header = T4_SNAP_HEADER;
    if (sh.getMaxRows() < data.length + 1) sh.insertRowsAfter(sh.getMaxRows(), data.length + 1 - sh.getMaxRows());
    if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, header.length).setNumberFormat('@').setValues([header]);
    const sheetIdx = t4_canonIndex(header);

    // [canon, cột trong snapshot, cột trong file]
    const pairs = [];
    for (const canon in sheetIdx) if (fileIdx[canon] !== undefined) pairs.push([canon, sheetIdx[canon], fileIdx[canon]]);

    // Cột dạng mã phải ghi ở định dạng văn bản (@) và giá trị chuỗi, nếu không Sheets tự đổi "00123" thành số 123
    const TEXT_CANON = { "item number": 1, "product name": 1, "batch number": 1, "configuration": 1, "location": 1 };
    pairs.forEach(p => {
      const isText = !!TEXT_CANON[p[0]];
      const col = data.map(r => {
        const v = r[p[2]] === undefined || r[p[2]] === null ? "" : r[p[2]];
        return [isText ? String(v) : v];
      });
      const rg = sh.getRange(2, p[1] + 1, col.length, 1);
      if (isText) rg.setNumberFormat('@');
      rg.setValues(col);
    });
    SpreadsheetApp.flush();

    const name = t4_str(meta.name) || t4_str(meta.email) || ("Máy " + clientKey.slice(0, 5));
    const ix = t4_getStockIndex(ss, true);
    ix.appendRow([id, clientKey, name, t4_str(meta.email), Date.now(), data.length, sheetName]);
    return JSON.stringify({ message: "Đã import " + data.length + " dòng tồn kho (bản của " + name + ").", stockId: id, owner: name, rows: data.length });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// ---------------- Tồn kho theo từng người (mỗi lần import = 1 sheet ẩn STK_xxxxxxxx) ----------------
const T4_STK_PREFIX = 'STK_';
const T4_STK_INDEX = 'STK_INDEX';
const T4_STK_TTL_MS = 36 * 3600 * 1000;      // bản tồn kho cũ hơn 36 giờ sẽ bị xóa tự động
const T4_SNAP_HEADER = ["Item number", "Product name", "Warehouse", "Configuration", "Physical inventory", "Batch number",
                        "Shelf-life %", "Location", "On order", "Order in total"];

function t4_getStockIndex(ss, create) {
  let sh = ss.getSheetByName(T4_STK_INDEX);
  if (!sh && create) {
    sh = ss.insertSheet(T4_STK_INDEX);
    sh.getRange(1, 1, 1, 7).setValues([["id", "clientKey", "owner", "email", "time", "rows", "sheet"]]);
    sh.hideSheet();
  }
  return sh;
}

function t4_readStockIndex(ss) {
  const ix = t4_getStockIndex(ss, false);
  if (!ix || ix.getLastRow() < 2) return [];
  return ix.getRange(2, 1, ix.getLastRow() - 1, 7).getValues().map((r, i) => ({
    row: i + 2, id: String(r[0]), clientKey: String(r[1]), owner: String(r[2]), email: String(r[3]),
    time: Number(r[4]), rows: Number(r[5]), sheet: String(r[6])
  }));
}

function t4_removeStockEntries(ss, entries) {
  if (!entries.length) return;
  const ix = t4_getStockIndex(ss, false);
  const log = t4_getLogSheet(ss, false);
  entries.forEach(en => {
    const sh = ss.getSheetByName(en.sheet);
    if (sh) { try { ss.deleteSheet(sh); } catch (e) {} }
  });
  const names = {}; entries.forEach(en => { names[en.sheet] = true; });
  // xóa nhật ký trừ tồn của các snapshot đã bỏ
  if (log && log.getLastRow() > 1) {
    const vals = log.getRange(2, 1, log.getLastRow() - 1, 5).getValues();
    const keep = vals.filter(r => !names[String(r[4])]);
    if (keep.length !== vals.length) {
      log.getRange(2, 1, vals.length, 5).clearContent();
      if (keep.length) log.getRange(2, 1, keep.length, 5).setValues(keep);
    }
  }
  // xóa dòng index (từ dưới lên)
  entries.map(en => en.row).sort((a, b) => b - a).forEach(r => ix.deleteRow(r));
}

function t4_dropStockOf(ss, clientKey) {
  t4_removeStockEntries(ss, t4_readStockIndex(ss).filter(en => en.clientKey === clientKey));
}

function t4_cleanupStocks(ss) {
  const now = Date.now();
  t4_removeStockEntries(ss, t4_readStockIndex(ss).filter(en => now - en.time > T4_STK_TTL_MS));
}

/** Danh sách các bản tồn kho đã import (mới nhất trước) để người dùng chọn / xem của mình */
function tab4_listStocks(clientKey) {
  try {
    const ss = cs_ss_();
    const now = Date.now();
    const list = t4_readStockIndex(ss).filter(en => now - en.time <= T4_STK_TTL_MS)
      .sort((a, b) => b.time - a.time)
      .map(en => ({ id: en.id, owner: en.owner, time: Utilities.formatDate(new Date(en.time), Session.getScriptTimeZone(), "dd/MM HH:mm"),
                    rows: en.rows, mine: en.clientKey === String(clientKey || "") }));
    return JSON.stringify({ list: list });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}

/** Tìm sheet tồn kho theo stockId. stockId = "SHARED" -> sheet Stock chung (cũ). Trả về { sheet, name } */
function t4_resolveStockSheet(ss, stockId) {
  stockId = t4_str(stockId);
  if (stockId === "SHARED") {
    const sh = ss.getSheetByName('Stock');
    if (!sh) throw new Error("Không tìm thấy sheet 'Stock'.");
    return { sheet: sh, name: 'Stock' };
  }
  if (!stockId) throw new Error("Bạn chưa import file tồn kho (hoặc bản đã import quá 36 giờ). Hãy import ở Bước 1 rồi Fill batch lại.");
  const en = t4_readStockIndex(ss).filter(x => x.id === stockId)[0];
  const sh = en && ss.getSheetByName(en.sheet);
  if (!sh) throw new Error("Bản tồn kho đã chọn không còn (quá 36 giờ hoặc đã bị thay). Hãy import lại file tồn kho.");
  return { sheet: sh, name: en.sheet };
}

// =====================================================================
// BÁN HÀNG TẾT 2027 - tra chương trình (sheet Scheme của file "ÂN NAM NHA TRANG")
// Logic sao chép từ project ÂN NAM NHA TRANG (parseSchemeRows_ / computePromotion_).
// Nếu quy tắc Scheme bên đó thay đổi, cần đồng bộ lại 2 hàm tet_parseScheme / tet_computePromotion.
// =====================================================================

const TET_SCHEME_SHEET = 'Scheme';

function tet_loadCatalog() {
  const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName(TET_SCHEME_SHEET);
  if (!sh) throw new Error("Không tìm thấy sheet '" + TET_SCHEME_SHEET + "' trong file chương trình Tết.");
  const last = sh.getLastRow();
  if (last < 3) return { GT: {}, MTI: {} };
  return tet_parseScheme(sh.getRange(3, 1, last - 2, 11).getDisplayValues());
}

function tet_parseScheme(rows) {
  const clean = s => String(s == null ? '' : s).replace(/[​-‍﻿]/g, '').trim();
  const num = s => { s = clean(s).replace(/[^\d.]/g, ''); return s === '' ? null : Number(s); };
  const out = { GT: {}, MTI: {} };
  let block = null, schemes = [], seq = 0;
  rows.forEach(r => {
    const grp = clean(r[0]).toUpperCase();
    if (!out[grp]) return;
    const b = clean(r[1]), c = clean(r[2]), d = clean(r[3]);
    const isHeader = c.toUpperCase() === 'MOQ' || (!b && !c && d);
    if (isHeader) {
      const moq = [6, 7, 8, 9, 10].map(i => num(r[i]));
      if (moq.some(x => x !== null)) {
        block = { id: grp + '-B' + (++seq), name: c.toUpperCase() === 'MOQ' ? '' : d, moq: moq };
        schemes = [];
      }
      return;
    }
    if (!c || !block) return;
    const texts = [7, 8, 9, 10].map(i => clean(r[i]).replace(/"/g, '').replace(/\s+/g, ' '));
    if (texts.some(t => t)) {
      schemes = [];
      texts.forEach((t, k) => {
        const m = t.match(/buy\s*(\d+)\s*get\s*(\d+)/i);
        const moq = block.moq[k + 1];
        if (m && moq !== null) {
          schemes.push({ idx: k + 1, buy: Number(m[1]), get: Number(m[2]),
                         mix: /mix\s*flavou?r/i.test(t), moq: moq, text: t });
        }
      });
    }
    if (!block.name) block.name = d.split(/\s+/).slice(0, 2).join(' ');
    out[grp][c] = {
      code: c, desc: d, type: clean(r[4]), price: num(r[5]) || 0, pmf: clean(r[6]),
      itemGroup: b || c, blockId: block.id, blockName: block.name, schemes: schemes
    };
  });
  return out;
}

function tet_computePromotion(lines, catalog) {
  function best(schemes, qty, mix) {
    let b = null;
    schemes.forEach(s => { if (!!s.mix === mix && qty >= s.moq && (!b || s.idx > b.idx)) b = s; });
    return b;
  }
  function next(schemes, qty, mix) {
    let n = null;
    schemes.forEach(s => { if (!!s.mix === mix && s.moq > qty && (!n || s.moq < n.moq)) n = s; });
    return n;
  }
  const clean = [], blockQty = {};
  (lines || []).forEach((l, i) => {
    const it = catalog[l.code];
    if (!it) return;
    let q = Math.floor(Number(l.qty)); if (!(q > 0)) q = 0;
    clean.push({ index: i, code: l.code, qty: q, item: it });
    blockQty[it.blockId] = (blockQty[it.blockId] || 0) + q;
  });
  const pools = {}, poolOrder = [], pmf = {}, pmfOrder = [];
  clean.forEach(l => {
    const it = l.item;
    const mixBest = best(it.schemes, blockQty[it.blockId], true);
    const key = mixBest ? it.blockId + '|*MIX*' : it.blockId + '|' + it.itemGroup;
    let p = pools[key];
    if (!p) {
      p = pools[key] = { key: key, blockId: it.blockId, blockName: it.blockName, itemGroup: it.itemGroup,
                         mix: !!mixBest, schemes: it.schemes, qty: 0, blockQty: blockQty[it.blockId], items: [], lastIndex: -1 };
      poolOrder.push(key);
    }
    p.qty += l.qty;
    const found = p.items.find(x => x.code === l.code);
    if (found) found.qty += l.qty; else p.items.push({ code: l.code, qty: l.qty, desc: it.desc });
    p.lastIndex = l.index;
    if (it.pmf && l.qty > 0) {
      if (!(it.pmf in pmf)) { pmf[it.pmf] = 0; pmfOrder.push(it.pmf); }
      pmf[it.pmf] += l.qty;
    }
  });
  poolOrder.forEach(key => {
    const p = pools[key];
    p.scheme = best(p.schemes, p.qty, p.mix);
    p.free = p.scheme ? Math.floor(p.qty / p.scheme.buy) * p.scheme.get : 0;
    const sorted = p.items.filter(x => x.qty > 0).sort((a, b) => b.qty - a.qty);
    p.giftCodes = !sorted.length ? [] : (p.free >= 4 && sorted.length >= 2 ? [sorted[0].code, sorted[1].code] : [sorted[0].code]);
    p.hints = [];
    if (p.mix) {
      const nm = next(p.schemes, p.qty, true);
      if (nm) p.hints.push({ need: nm.moq - p.qty, scheme: nm, scope: 'cả khối' });
    } else {
      const ng = next(p.schemes, p.qty, false);
      if (ng) p.hints.push({ need: ng.moq - p.qty, scheme: ng, scope: 'nhóm' });
      const nb = next(p.schemes, p.blockQty, true);
      if (nb) p.hints.push({ need: nb.moq - p.blockQty, scheme: nb, scope: 'cả khối (mix)' });
    }
  });
  return { pools: pools, poolOrder: poolOrder,
           pmf: pmfOrder.map(c => ({ code: c, qty: pmf[c] })) };
}

/** Áp chương trình Tết cho danh sách dòng đã dò mã AX. Trả về mảng dòng kết quả (bán + tặng + PMF). */
function tet_buildRows(lines, group, layout) {
  const inline = layout === 'inline';
  group = group === 'MTI' ? 'MTI' : 'GT';
  const catalog = tet_loadCatalog()[group] || {};
  const upper = {};
  Object.keys(catalog).forEach(k => { upper[k.toUpperCase()] = k; });

  // tên hàng từ sheet Barcode (nếu có) cho các mã tặng
  const nameOf = (() => {
    try {
      const bc = t4_readSheet(cs_ss_(), 'Barcode');
      const ci = t4_col(bc, 'item code', 'Barcode'), ni = t4_col(bc, 'item name', 'Barcode');
      const m = new Map();
      for (let i = 1; i < bc.values.length; i++) {
        const k = t4_str(bc.values[i][ci]).toUpperCase();
        if (k && !m.has(k)) m.set(k, t4_str(bc.values[i][ni]));
      }
      return code => m.get(String(code).toUpperCase()) || "";
    } catch (e) { return () => ""; }
  })();

  // gom theo đơn (PO + Subject), giữ thứ tự xuất hiện
  const orders = new Map();
  lines.forEach(l => {
    const k = l.po + "\u0001" + l.subject;
    if (!orders.has(k)) orders.set(k, []);
    orders.get(k).push(l);
  });

  const out = [];
  orders.forEach(ls => {
    const base = ls[0];
    const note = [base.po, base.subject].filter(Boolean).join(" - ");
    const promoLines = ls.map(l => {
      const key = l.itemCode ? upper[l.itemCode.toUpperCase()] : null;
      return { code: key || "", qty: l.qty };
    });
    const res = tet_computePromotion(promoLines, catalog);

    const saleRows = [], after = {}, tail = [];   // inline: dòng tặng chèn ngay sau dòng bán tương ứng
    const pushGift = (idx, row) => { if (inline && idx >= 0) (after[idx] = after[idx] || []).push(row); else tail.push(row); };

    ls.forEach((l, i) => {
      let status = "OK", reason = "", tip = "";
      if (!l.itemCode) { status = "KHÔNG TÌM THẤY MÃ"; reason = "Không tìm thấy mã trong danh mục"; }
      else if (!(l.qty > 0)) { status = "THIẾU SỐ LƯỢNG"; reason = "Số lượng trống hoặc bằng 0"; }
      else if (!upper[l.itemCode.toUpperCase()]) reason = "Mã không thuộc chương trình Tết (" + group + ") - không có hàng tặng";
      saleRows.push({
        itemCode: l.itemCode || "", itemName: l.itemName || "",
        batch: "", shelfLife: "", config: l.itemCode ? "NA" : "", location: "",
        qty: l.qty, note: note, status: status, reason: reason, tip: tip, po: l.po, subject: l.subject
      });
    });

    const giftByCode = {};
    res.poolOrder.forEach(k => {
      const p = res.pools[k];
      if (!p.scheme || !(p.free > 0)) return;
      const bought = p.items.filter(x => x.qty > 0).sort((a, b) => b.qty - a.qty);
      if (!bought.length) return;
      // Chia tạm hàng tặng theo tỷ lệ số lượng mua (phần dư ưu tiên mã mua nhiều); nhóm >= 2 mã thì hiện 1 dòng cho MỖI mã để sale tự cân đối
      const shares = bought.map(x => ({ x: x, q: Math.floor(p.free * x.qty / p.qty), r: (p.free * x.qty) % p.qty }));
      let left = p.free - shares.reduce((s, y) => s + y.q, 0);
      shares.slice().sort((a, b) => b.r - a.r || b.x.qty - a.x.qty).forEach(y => { if (left > 0) { y.q++; left--; } });
      const multi = bought.length >= 2;
      const head = "Hàng tặng " + (p.mix ? p.blockName + " (mix flavour) " : "nhóm " + p.itemGroup + " ") +
                   "mua " + p.qty + " → Scheme " + p.scheme.idx + " (" + p.scheme.text + "): TỔNG TẶNG " + p.free;
      shares.forEach(y => {
        const code = y.x.code, it = catalog[code];
        giftByCode[code] = (giftByCode[code] || 0) + y.q;
        pushGift(p.lastIndex, {
          itemCode: code, itemName: nameOf(code) || (it ? it.desc : ""),
          batch: "", shelfLife: "", config: "NA", location: "",
          qty: y.q, note: note + " - Hàng tặng Scheme " + p.scheme.idx,
          status: y.q > 0 ? "OK" : "CHƯA CHIA",
          reason: multi ? "Tổng tặng " + p.free + " – cân đối giữa các dòng" : "Tặng Scheme " + p.scheme.idx + " (mua " + p.qty + ")",
          tip: head + (multi ? ". Đang chia tạm theo tỷ lệ mua; sửa SL từng mã sao cho tổng các dòng tặng = " + p.free : ""),
          po: base.po, subject: base.subject
        });
      });
    });
    // Quà PMF = (SL hàng bán + SL hàng tặng) của các mã có PMF, cộng theo từng mã PMF
    const pmfTotal = {}, pmfOrder = [], pmfLast = {};
    promoLines.forEach((pl, i) => {
      const it = catalog[pl.code];
      if (!it || !it.pmf || !(pl.qty > 0)) return;
      if (!(it.pmf in pmfTotal)) { pmfTotal[it.pmf] = 0; pmfOrder.push(it.pmf); }
      pmfTotal[it.pmf] += pl.qty;
      pmfLast[it.pmf] = i;
    });
    Object.keys(giftByCode).forEach(code => {
      const it = catalog[code];
      if (it && it.pmf && giftByCode[code] > 0) {
        if (!(it.pmf in pmfTotal)) { pmfTotal[it.pmf] = 0; pmfOrder.push(it.pmf); }
        pmfTotal[it.pmf] += giftByCode[code];
      }
    });
    pmfOrder.map(c => ({ code: c, qty: pmfTotal[c] })).forEach(x => {
      pushGift(pmfLast[x.code] !== undefined ? pmfLast[x.code] : -1, {
        itemCode: x.code, itemName: nameOf(x.code) || "Quà tặng kèm (Scheme 0)",
        batch: "", shelfLife: "", config: "NA", location: "",
        qty: x.qty, note: note + " - Quà PMF Scheme 0", status: "OK",
        reason: "Quà PMF (Scheme 0)", tip: "Quà tặng kèm (Scheme 0): 1 quà / hộp, tính trên tổng hàng bán + hàng tặng", po: base.po, subject: base.subject
      });
    });
    saleRows.forEach((r, i) => { out.push(r); (after[i] || []).forEach(x => out.push(x)); });
    tail.forEach(r => out.push(r));
  });
  return out;
}


/**
 * BƯỚC 1 - 4 NÚT BẤM: chỉ dò Item code / Item name, CHƯA fill batch.
 * Mỗi dòng hợp lệ có Configuration = NA, Note = "PO - Subject" (chưa có batch).
 * @param {Array[]} rows  [[PO, Subject, Item/Barcode, Desc, Qty], ...]
 * @param {string} actionType 'vin' | 'mar' | 'barcode' | 'ax' | 'tet' (Tết 2027: như 'ax' + hàng tặng theo Scheme)
 * @param {string} tetGroup 'GT' | 'MTI' (chỉ dùng cho 'tet')
 */
function tab4_processOrder(rows, actionType, tetGroup, tetLayout) {
  try {
    const ss = cs_ss_();

    const lines = [];
    (rows || []).forEach(r => {
      const item = t4_str(r[2]);
      if (!item) return;
      lines.push({
        po: t4_str(r[0]), subject: t4_str(r[1]), input: item,
        desc: t4_str(r[3]), qty: t4_parseQty(r[4])
      });
    });
    if (lines.length === 0) return JSON.stringify({ error: "Bảng nhập chưa có dòng nào có Item / Barcode." });

    t4_mapItems(ss, lines, actionType === 'tet' ? 'ax' : actionType);
    const cfgMap = t4_configByStock();     // Item code -> configuration đang có tồn (sheet Stock của file ÂN NAM NHA TRANG)

    const out = actionType === 'tet' ? tet_buildRows(lines, tetGroup, tetLayout) : lines.map(l => {
      const note = [l.po, l.subject].filter(Boolean).join(" - ");
      let status = "OK";
      if (!l.itemCode) status = "KHÔNG TÌM THẤY MÃ";
      else if (!(l.qty > 0)) status = "THIẾU SỐ LƯỢNG";
      return {
        itemCode: l.itemCode || "", itemName: l.itemName || "",
        batch: "", shelfLife: "", config: l.itemCode ? (cfgMap[l.itemCode.toUpperCase()] || "NA") : "", location: "",
        qty: l.qty, note: note, status: status, po: l.po, subject: l.subject,
        reason: status === "OK" ? "" : (status === "THIẾU SỐ LƯỢNG" ? "Số lượng trống hoặc bằng 0" : "Không tìm thấy mã trong danh mục")
      };
    });

    if (actionType === 'tet') {      // dòng bán + hàng tặng của Tết cũng lấy config theo tồn
      out.forEach(r => { if (r.itemCode) r.config = cfgMap[String(r.itemCode).toUpperCase()] || "NA"; });
    }
    return JSON.stringify({
      rows: out,
      summary: { total: out.length, ok: out.filter(r => r.status === "OK").length,
                 bad: out.filter(r => r.status !== "OK").length }
    });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}

/**
 * BƯỚC 2 - NÚT "FILL BATCH NUMBER": nhận lại kết quả bước 1 (baseRows) và fill batch theo tồn kho.
 * @param {Object[]} baseRows kết quả của tab4_processOrder
 * @param {Object} params { shelfLife: số %, fillType: 'Chẵn'|'Lẻ', location: chuỗi location được phép,
 *                          locPriority: chuỗi location ưu tiên theo thứ tự (VD "R03, R01"), useTFO: true/false,
 *                          commit: true = cộng số đã fill vào cột "On order" của sheet Stock (để đơn sau không lấy trùng),
 *                          prevCommitId: mã lần trừ tồn trước của CÙNG đơn này (sẽ được hoàn tác trước khi tính lại) }
 */
function tab4_fillBatch(baseRows, params) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    params = params || {};
    const ss = cs_ss_();
    const cfg = {
      shelfLife: t4_normShelfLife(params.shelfLife),
      fillType: params.fillType === "Lẻ" ? "Lẻ" : "Chẵn",
      location: String(params.location || "").split(/[,;\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean),
      locPriority: String(params.locPriority || "").split(/[,;\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean),
      useTFO: params.useTFO === true
    };

    // Hoàn tác lần trừ tồn trước của cùng đơn (nếu có) rồi mới đọc tồn kho
    const reverted = params.prevCommitId ? t4_revertCommit(ss, String(params.prevCommitId)) : 0;

    const stock = t4_loadStock(ss, params.stockId);
    const out = [];
    (baseRows || []).forEach(r => {
      if (r.status !== "OK") { out.push(r); return; }      // dòng lỗi mã / thiếu SL: giữ nguyên
      const line = {
        itemCode: r.itemCode, itemName: r.itemName, qty: Number(r.qty),
        po: r.po || "", subject: r.subject || "", reason: r.reason || "", tip: r.tip || "",
        note: (r.note !== undefined && r.note !== null) ? String(r.note) : [r.po, r.subject].filter(Boolean).join(" - ")
      };
      t4_allocate(line, stock, cfg, out);
    });

    let commit = { id: "", count: 0 }, commitWarn = "";
    if (params.commit === true) {
      if (stock.S.onOrder === -1) commitWarn = "Sheet Stock không có cột 'On order' nên không trừ tồn được.";
      else commit = t4_commit(ss, stock);
    }

    return JSON.stringify({
      rows: out,
      commitId: commit.id, committed: commit.count, reverted: reverted, commitWarn: commitWarn,
      summary: {
        total: out.length,
        ok: out.filter(r => r.status === "OK").length,
        short: out.filter(r => r.status === "Thiếu hàng").length,
        bad: out.filter(r => r.status !== "OK" && r.status !== "Thiếu hàng").length
      }
    });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/** Hoàn tác phần tồn đã trừ ở lần fill trước (nút "Hoàn tác trừ tồn") */
function tab4_undoCommit(commitId) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const n = t4_revertCommit(cs_ss_(), String(commitId || ""));
    return JSON.stringify({ message: n > 0 ? "Đã hoàn tác trừ tồn (" + n + " lô)." : "Không có phần trừ tồn nào để hoàn tác." });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// ---------------- Trừ tồn vào sheet Stock (cột On order) ----------------
// Mỗi lần trừ được ghi vào sheet ẩn "T4_LOG" (mã lần trừ, dòng trong Stock, số lượng) để hoàn tác khi chạy lại cùng đơn.
const T4_LOG_SHEET = 'T4_LOG';

function t4_getLogSheet(ss, create) {
  let sh = ss.getSheetByName(T4_LOG_SHEET);
  if (!sh && create) {
    sh = ss.insertSheet(T4_LOG_SHEET);
    sh.getRange(1, 1, 1, 5).setValues([["commitId", "stockRow", "qty", "time", "sheet"]]);
    sh.hideSheet();
  }
  return sh;
}

/** Cộng/trừ cột "On order" của sheet Stock. deltas = [[số dòng trong sheet, +/- số lượng], ...] */
function t4_adjustOnOrder(ss, deltas, sheetName) {
  const sh = ss.getSheetByName(sheetName || 'Stock');
  if (!sh) throw new Error("Không tìm thấy sheet tồn kho '" + (sheetName || 'Stock') + "' (bản import có thể đã bị xóa).");
  const ci = t4_canonIndex(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  if (ci["on order"] === undefined) throw new Error("Sheet Stock không có cột 'On order'.");
  deltas.forEach(d => {
    const cell = sh.getRange(d[0], ci["on order"] + 1);
    cell.setValue(Math.max(0, t4_parseQty(cell.getValue()) + d[1]));
  });
  SpreadsheetApp.flush();
}

function t4_commit(ss, stock) {
  const deltas = [];
  stock.reserved.forEach((q, j) => { if (q > 0) deltas.push([stock.rows[j]._rn, q]); });
  if (deltas.length === 0) return { id: "", count: 0 };
  t4_adjustOnOrder(ss, deltas, stock.sheetName);
  const id = Utilities.getUuid();
  const log = t4_getLogSheet(ss, true);
  const now = new Date();
  log.getRange(log.getLastRow() + 1, 1, deltas.length, 5).setValues(deltas.map(d => [id, d[0], d[1], now, stock.sheetName]));
  return { id: id, count: deltas.length };
}

function t4_revertCommit(ss, id) {
  if (!id) return 0;
  const log = t4_getLogSheet(ss, false);
  if (!log || log.getLastRow() < 2) return 0;
  const vals = log.getRange(2, 1, log.getLastRow() - 1, 5).getValues();
  const mine = vals.filter(r => r[0] === id);
  if (mine.length === 0) return 0;
  const bySheet = {};
  mine.forEach(r => { const n = String(r[4] || 'Stock'); (bySheet[n] = bySheet[n] || []).push([Number(r[1]), -Number(r[2])]); });
  for (const n in bySheet) { if (ss.getSheetByName(n)) t4_adjustOnOrder(ss, bySheet[n], n); }   // bản tồn đã bị xóa thì bỏ qua
  const keep = vals.filter(r => r[0] !== id);
  log.getRange(2, 1, vals.length, 5).clearContent();
  if (keep.length) log.getRange(2, 1, keep.length, 5).setValues(keep);
  return mine.length;
}

// ---------------- Configuration theo tồn (đọc sheet Stock của file ÂN NAM NHA TRANG) ----------------
/** Trả về { ITEMCODE: "config" }: config đang có tồn (Physical inventory > 0), nhiều config thì lấy config có tồn lớn nhất.
 *  Mã không có tồn hoặc không đọc được file -> không có trong map (người gọi dùng "NA"). */
function t4_configByStock() {
  const sv = shrStockVer_();
  const d = cs_cacheGet(SHR_CFG_KEY, SHR_TTL);
  if (d && d.map && d.sv === sv) return d.map;
  return t4_cfgBuild_();
}
function t4_cfgBuild_() {
  const map = {}, sv = shrStockVer_();
  try {
    const sh = SpreadsheetApp.openById(APP_SS_ID).getSheetByName('Stock');
    if (!sh || sh.getLastRow() < 2) return map;
    const width = Math.min(sh.getLastColumn(), 12);
    const rng = sh.getRange(1, 1, sh.getLastRow(), width);
    const vals = rng.getValues(), disp = rng.getDisplayValues();
    const ci = t4_canonIndex(vals[0]);
    const cItem = ci["item number"], cCfg = ci["configuration"], cPhys = ci["physical inventory"];
    if (cItem === undefined || cCfg === undefined || cPhys === undefined) return map;
    const sum = {};                       // item -> { config: tổng tồn }
    for (let i = 1; i < vals.length; i++) {
      const item = t4_str(disp[i][cItem]).toUpperCase();
      const cfg = t4_str(disp[i][cCfg]);
      const q = t4_parseQty(vals[i][cPhys]);
      if (!item || !cfg || !(q > 0)) continue;
      const o = sum[item] = sum[item] || {};
      o[cfg] = (o[cfg] || 0) + q;
    }
    for (const item in sum) {
      let best = "", bq = -1;
      for (const cfg in sum[item]) if (sum[item][cfg] > bq) { bq = sum[item][cfg]; best = cfg; }
      map[item] = best;
    }
    try { cs_cachePut(SHR_CFG_KEY, { sv: sv, map: map }, SHR_TTL); } catch (e) {}
  } catch (e) { /* không đọc được tồn: dùng NA */ }
  return map;
}

// ---------------- Dò mã ----------------
function t4_mapItems(ss, lines, actionType) {
  const bc = t4_readSheet(ss, 'Barcode');
  const bcCode = t4_col(bc, 'item code', 'Barcode');
  const bcName = t4_col(bc, 'item name', 'Barcode');

  // item code -> item name (từ sheet Barcode)
  const codeToName = new Map();
  for (let i = 1; i < bc.values.length; i++) {
    const k = t4_str(bc.values[i][bcCode]).toUpperCase();
    if (k && !codeToName.has(k)) codeToName.set(k, t4_str(bc.values[i][bcName]));
  }

  if (actionType === 'ax') {
    // Dò theo Item code AX (khớp hoàn toàn, không phân biệt hoa thường)
    const codeOriginal = new Map();
    for (let i = 1; i < bc.values.length; i++) {
      const orig = t4_str(bc.values[i][bcCode]);
      if (orig && !codeOriginal.has(orig.toUpperCase())) codeOriginal.set(orig.toUpperCase(), orig);
    }
    lines.forEach(l => {
      const orig = codeOriginal.get(l.input.toUpperCase());
      l.itemCode = orig || "";
      l.itemName = orig ? (codeToName.get(orig.toUpperCase()) || "") : "Không tìm thấy mã";
    });

  } else if (actionType === 'barcode') {
    // Dò theo đuôi Barcode (barcode kết thúc bằng chuỗi nhập)
    const bcBarcode = t4_col(bc, 'barcode', 'Barcode');
    const list = [];
    for (let i = 1; i < bc.values.length; i++) {
      const b = t4_str(bc.values[i][bcBarcode]);
      const c = t4_str(bc.values[i][bcCode]);
      if (b && c) list.push({ barcode: b, code: c, name: t4_str(bc.values[i][bcName]) });
    }
    lines.forEach(l => {
      const m = list.find(x => x.barcode.endsWith(l.input));
      l.itemCode = m ? m.code : "";
      l.itemName = m ? m.name : "Không tìm thấy đuôi mã";
    });

  } else if (actionType === 'vin' || actionType === 'mar') {
    // Dò theo bảng ITEM_VIN / ITEM_MAR (cột "item" -> "item code"), tên hàng lấy từ Barcode
    const sheetName = actionType === 'vin' ? 'ITEM_VIN' : 'ITEM_MAR';
    const mp = t4_readSheet(ss, sheetName);
    const mItem = t4_col(mp, 'item', sheetName);
    const mCode = t4_col(mp, 'item code', sheetName);
    const itemToCode = new Map();
    for (let i = 1; i < mp.values.length; i++) {
      const k = t4_str(mp.values[i][mItem]).toUpperCase();
      if (k && !itemToCode.has(k)) itemToCode.set(k, t4_str(mp.values[i][mCode]));
    }
    lines.forEach(l => {
      const code = itemToCode.get(l.input.toUpperCase()) || "";
      l.itemCode = code;
      l.itemName = code ? (codeToName.get(code.toUpperCase()) || "Chưa có tên trong Barcode") : "Chưa có trong " + sheetName;
    });

  } else {
    throw new Error("Loại xử lý không hợp lệ: " + actionType);
  }
}

// ---------------- Tồn kho ----------------
function t4_loadStock(ss, stockId) {
  const rs = t4_resolveStockSheet(ss, stockId);
  const sheet = rs.sheet;
  const last = sheet.getLastRow();
  if (last < 2) throw new Error("Sheet 'Stock' chưa có dữ liệu.");
  const colCount = sheet.getLastColumn();
  const rng = sheet.getRange(1, 1, last, colCount);
  const all = rng.getValues();
  const ci = t4_canonIndex(all[0]);
  const gi = n => ci[n] === undefined ? -1 : ci[n];
  const S = {
    item: gi("item number"), sl: gi("shelf-life %"),
    phys: gi("physical inventory"), onOrder: gi("on order"),
    batch: gi("batch number"), conf: gi("configuration"),
    loc: gi("location"), orderInTotal: gi("order in total")
  };
  // Các cột dạng "mã" (Item number, Batch number, Configuration, Location): nếu ô bị Sheets lưu thành số (vd 00123 -> 123 nhưng
  // đang hiển thị 00123 nhờ định dạng) thì lấy chuỗi đang hiển thị để KHÔNG làm mất số 0 ở đầu
  const codeCols = [S.item, S.batch, S.conf, S.loc].filter(c => c !== -1);
  if (codeCols.length) {
    const disp = rng.getDisplayValues();
    for (let r = 1; r < all.length; r++) {
      codeCols.forEach(c => { if (typeof all[r][c] === 'number' && disp[r][c] !== '') all[r][c] = disp[r][c]; });
    }
  }
  const missing = ["item", "sl", "phys", "batch", "conf", "loc"].filter(k => S[k] === -1);
  if (missing.length) {
    const names = { item: "Item number", sl: "Shelf-life %", phys: "Physical inventory", onOrder: "On order",
                    batch: "Batch number", conf: "Configuration", loc: "Location" };
    throw new Error("Sheet 'Stock' thiếu cột: " + missing.map(k => names[k]).join(", "));
  }

  const rows = all.slice(1);
  rows.forEach((r, i) => { r._rn = i + 2; });   // số dòng gốc trong sheet Stock (để trừ On order đúng dòng)
  // FEFO: shelf-life thấp nhất trước
  rows.sort((a, b) => t4_normShelfLife(a[S.sl]) - t4_normShelfLife(b[S.sl]));

  const byItem = new Map();
  rows.forEach((r, i) => {
    const k = t4_str(r[S.item]).toUpperCase();
    if (!k) return;
    if (!byItem.has(k)) byItem.set(k, []);
    byItem.get(k).push(i);
  });
  return { sheet: sheet, sheetName: rs.name, rows: rows, colCount: colCount, S: S, byItem: byItem, reserved: new Array(rows.length).fill(0) };
}

/** Fill batch cho 1 dòng đơn hàng (logic giống fillBatchNumber / fillBatchNumberTFO) */
function t4_allocate(line, stock, cfg, out) {
  const S = stock.S;
  const code = line.itemCode.toUpperCase();
  const isW = code.startsWith("W");               // mã W: bỏ qua kiểm tra shelf-life
  const idxList = stock.byItem.get(code) || [];
  // Ưu tiên location theo thứ tự người dùng chỉ định (location không có trong danh sách xếp sau); cùng location vẫn theo FEFO
  const rankOf = loc => { const p = cfg.locPriority.indexOf(t4_str(loc).toLowerCase()); return p === -1 ? cfg.locPriority.length : p; };
  const order = cfg.locPriority.length
    ? idxList.slice().sort((x, y) => rankOf(stock.rows[x][S.loc]) - rankOf(stock.rows[y][S.loc]))
    : idxList;
  let remain = line.qty;
  let guard = 0;

  while (remain > 0 && guard++ < 1000) {
    let pick = null;

    for (let n = 0; n < order.length; n++) {
      const j = order[n];
      const s = stock.rows[j];

      const physical = t4_parseQty(s[S.phys]);
      const onOrder = (S.onOrder !== -1 ? t4_parseQty(s[S.onOrder]) : 0) + stock.reserved[j];
      const orderInTotal = S.orderInTotal !== -1 ? t4_parseQty(s[S.orderInTotal]) : 0;
      const step1 = physical - onOrder;
      const step2 = physical - onOrder + orderInTotal;

      let available = 0, tfo = false;
      if (step1 > 0) { available = step1; }
      else if (cfg.useTFO && step2 > 0) { available = step2; tfo = true; }
      else continue;

      const stockLoc = t4_str(s[S.loc]).toLowerCase();
      const locOk = t4_locOk(cfg, stockLoc);
      const slOk = isW ? true : (t4_normShelfLife(s[S.sl]) >= cfg.shelfLife);
      if (!locOk || !slOk) continue;

      if (cfg.fillType === "Lẻ") {
        pick = { j: j, qty: Math.min(available, remain), tfo: tfo, avail: available };
        break;
      } else if (available >= remain) {            // Chẵn: lô phải đủ toàn bộ số lượng còn lại
        pick = { j: j, qty: remain, tfo: tfo, avail: available };
        break;
      }
    }

    if (!pick) break;

    const s = stock.rows[pick.j];
    out.push(t4_outRow(line, {
      batch: t4_cellStr(s[S.batch]),
      shelfLife: t4_fmtShelfLife(s[S.sl]),
      config: t4_cellStr(s[S.conf]),
      location: t4_cellStr(s[S.loc]),
      avail: pick.avail, slNum: t4_normShelfLife(s[S.sl]),
      qty: pick.qty,
      note: pick.tfo ? (line.note ? line.note + " - tfo" : "tfo") : line.note,
      status: "OK"
    }));
    stock.reserved[pick.j] += pick.qty;   // trừ tồn ảo (chỉ trong bộ nhớ)
    remain -= pick.qty;
  }

  if (remain > 0) {
    out.push(t4_outRow(line, { config: "NA", location: "R11", qty: remain, status: "Thiếu hàng",
      reason: t4_whyShort(idxList, stock, cfg, isW) }));
  }
}

/** Giải thích vì sao không chia được lô (hiển thị ở cột "Lý do") */
/** Location hợp lệ: danh sách trống = tất cả; ngược lại phải trùng chính xác 1 location trong danh sách (không phân biệt hoa thường) */
function t4_locOk(cfg, loc) {
  const list = cfg.location || [];
  return list.length === 0 || (loc !== "" && list.indexOf(String(loc).toLowerCase()) !== -1);
}
function t4_whyShort(idxList, stock, cfg, isW) {
  if (idxList.length === 0) return "Mã hàng không có trong sheet Stock";
  const S = stock.S;
  const c = { avail: 0, loc: 0, sl: 0, qty: 0 };
  idxList.forEach(j => {
    const s = stock.rows[j];
    const physical = t4_parseQty(s[S.phys]);
    const onOrder = (S.onOrder !== -1 ? t4_parseQty(s[S.onOrder]) : 0) + stock.reserved[j];
    const orderInTotal = S.orderInTotal !== -1 ? t4_parseQty(s[S.orderInTotal]) : 0;
    const step1 = physical - onOrder, step2 = step1 + orderInTotal;
    const available = step1 > 0 ? step1 : (cfg.useTFO && step2 > 0 ? step2 : 0);
    if (available <= 0) { c.avail++; return; }
    const loc = t4_str(s[S.loc]).toLowerCase();
    if (!t4_locOk(cfg, loc)) { c.loc++; return; }
    if (!isW && t4_normShelfLife(s[S.sl]) < cfg.shelfLife) { c.sl++; return; }
    c.qty++;
  });
  const parts = [];
  if (c.avail) parts.push(c.avail + " lô hết tồn khả dụng");
  if (c.loc) parts.push(c.loc + " lô sai location");
  if (c.sl) parts.push(c.sl + " lô shelf-life < " + cfg.shelfLife + "%");
  if (c.qty) parts.push(c.qty + " lô không đủ SL (kiểu Chẵn)");
  return "Trong " + idxList.length + " lô: " + parts.join(", ");
}

function t4_outRow(line, o) {
  return {
    itemCode: line.itemCode || "",
    itemName: o.itemName !== undefined ? o.itemName : (line.itemName || ""),
    batch: o.batch || "",
    shelfLife: o.shelfLife || "",
    config: o.config || "",
    location: o.location || "",
    avail: o.avail, slNum: o.slNum,
    qty: o.qty,
    note: o.note !== undefined ? o.note : (line.note || ""),
    status: o.status,
    tip: line.tip || "",
    reason: [o.reason, line.reason].filter(Boolean).join(" | "),   // giữ lại ghi chú Scheme / gợi ý của bước 1
    po: line.po || "",
    subject: line.subject || ""
  };
}

// ---------------- Tiện ích ----------------
function t4_readSheet(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error("Không tìm thấy sheet '" + name + "'.");
  const values = sh.getDataRange().getValues();
  return { values: values, header: values[0].map(h => String(h).trim().toLowerCase()) };
}
function t4_col(sheetObj, name, sheetName) {
  const i = sheetObj.header.indexOf(name);
  if (i === -1) throw new Error("Sheet '" + sheetName + "' thiếu cột '" + name + "'.");
  return i;
}
function t4_str(v) { return (v === null || v === undefined) ? "" : String(v).trim(); }
function t4_cellStr(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), "dd/MM/yyyy");
  return t4_str(v);
}
/** Số lượng: hiểu cả "1.200", "1,200", "12,5", "12.5", 12 */
function t4_parseQty(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = t4_str(v).replace(/[^\d,.\-]/g, "");
  if (!s) return 0;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  const nDot = (s.match(/\./g) || []).length, nComma = (s.match(/,/g) || []).length;
  if (lastDot !== -1 && lastComma !== -1) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (nComma > 0) {
    s = (nComma === 1 && s.split(",")[1].length !== 3) ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (nDot > 0) {
    if (nDot > 1 || s.split(".")[1].length === 3) s = s.replace(/\./g, "");
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
/** Shelf-life về thang 0-100 (0.85 -> 85, "85%" -> 85) */
function t4_normShelfLife(v) {
  if (typeof v === 'number') return v <= 1 ? v * 100 : v;
  const n = t4_parseQty(v);
  return n;
}
function t4_fmtShelfLife(v) {
  // Giữ NGUYÊN giá trị Shelf-life như trong sheet Stock (không thêm dấu %)
  if (v === "" || v === null || v === undefined) return "";
  return typeof v === 'number' ? v : t4_str(v);
}


// ==========================================================================
// IN MANUAL PICKING LIST (theo sheet "Manual PL" + macro Chay_PL của file Confirm Đơn hàng)
// ==========================================================================
const PL_LOCMAP_SHEET = 'LOC_MAP';          // sheet ẩn: Item code | Item name | Zone (tương đương Ref!J:L)

function pl_locSheet(create) {
  const ss = cs_ss_();
  let sh = ss.getSheetByName(PL_LOCMAP_SHEET);
  if (!sh && create) {
    sh = ss.insertSheet(PL_LOCMAP_SHEET);
    sh.getRange(1, 1, 1, 4).setValues([['Item code', 'Item name', 'Zone / Location', 'Cập nhật']]);
    sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#d9ead3');
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  return sh;
}

function pl_loadLocMap() {
  const sh = pl_locSheet(false);
  const map = {};
  if (!sh) return map;
  const n = sh.getLastRow() - 1;
  if (n < 1) return map;
  const v = sh.getRange(2, 1, n, 3).getValues();
  v.forEach(r => { const c = String(r[0]).trim().toUpperCase(); if (c) map[c] = String(r[2]).trim(); });
  return map;
}

/** Thông tin bảng vị trí (hiển thị trên giao diện) */
function pl_locInfo() {
  try {
    const sh = pl_locSheet(false);
    const n = sh ? Math.max(0, sh.getLastRow() - 1) : 0;
    let updated = '';
    if (n > 0) updated = String(sh.getRange(2, 4).getValue() || '');
    return JSON.stringify({ count: n, updated: updated });
  } catch (e) { return JSON.stringify({ error: e.toString() }); }
}

/** Lưu bảng vị trí. rows: [[itemCode, itemName, zone], ...]. mode 'replace' = thay toàn bộ, 'merge' = gộp (mã trùng thì cập nhật) */
function pl_saveLocMap(rows, mode) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const clean = [];
    const seen = new Map();
    (rows || []).forEach(r => {
      const code = String(r[0] === undefined || r[0] === null ? '' : r[0]).trim();
      const zone = String(r[2] === undefined || r[2] === null ? '' : r[2]).trim();
      if (!code || !zone) return;
      const rec = [code, String(r[1] === undefined || r[1] === null ? '' : r[1]).trim(), zone];
      const k = code.toUpperCase();
      if (seen.has(k)) clean[seen.get(k)] = rec; else { seen.set(k, clean.length); clean.push(rec); }
    });
    if (!clean.length) return JSON.stringify({ error: 'Không có dòng hợp lệ (cần ít nhất Mã hàng và Location/Zone).' });
    const sh = pl_locSheet(true);
    let all = clean;
    if (mode === 'merge') {
      const n = sh.getLastRow() - 1;
      const old = n > 0 ? sh.getRange(2, 1, n, 3).getValues() : [];
      const idx = new Map();
      all = [];
      old.forEach(r => { const k = String(r[0]).trim().toUpperCase(); if (k) { idx.set(k, all.length); all.push([r[0], r[1], r[2]]); } });
      clean.forEach(r => { const k = r[0].toUpperCase(); if (idx.has(k)) all[idx.get(k)] = r; else { idx.set(k, all.length); all.push(r); } });
    }
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
    const out = all.map((r, i) => [r[0], r[1], r[2], i === 0 ? stamp : '']);
    const last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, 4).clearContent();
    if (out.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), out.length + 1 - sh.getMaxRows());
    sh.getRange(2, 1, out.length, 4).setNumberFormat('@').setValues(out);
    return JSON.stringify({ ok: true, count: out.length, added: clean.length });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/** So sánh kiểu Excel (không phân biệt hoa thường) cho khóa sắp xếp Zone */
function pl_cmp(a, b) {
  a = String(a).toUpperCase(); b = String(b).toUpperCase();
  return a < b ? -1 : (a > b ? 1 : 0);
}

/**
 * Dựng picking list từ dữ liệu file Order detail do người dùng import (không tra sheet Stock). payload:
 *  { orders: [{ so, customer, po, lines: [{ itemCode, barcode, name, unit, qty, price, batch, shelf, avail, focNote }] }],
 *    warnPct: 50, fill: { enabled, shelfLife, location, locPriority, fillType, useTFO } }
 * Quy tắc theo macro Chay_PL:
 *  - hàng tặng: Unit price = 0 -> Picking Note "Hàng tặng, " (tô nền, chữ nghiêng)
 *  - Shelf-life % < ngưỡng (và > 0) -> Picking Note "SL < ngưỡng%, " (đỏ, đậm)
 *  - Zone = Zone tra theo mã hàng (bảng vị trí) + " _ " + ký tự cuối của mã hàng; sắp xếp tăng dần theo Zone (giữ thứ tự cũ khi bằng nhau)
 */
function pl_build(payload) {
  try {
    payload = payload || {};
    const warn = Number(payload.warnPct) > 0 ? Number(payload.warnPct) : 50;
    const locMap = pl_loadLocMap();
    const orders = (payload.orders || []).map(o => {
      const rows = [];
      (o.lines || []).forEach(l => {
        const qty = Number(l.qty) || 0;
        if (!(qty > 0)) return;
        const code = String(l.itemCode || '').trim();
        const base = { itemCode: code, barcode: String(l.barcode || ''), name: String(l.name || ''), unit: String(l.unit || ''),
                       foc: Number(l.price) === 0, focNote: String(l.focNote || '') };
        rows.push(Object.assign({}, base, {
          qty: qty, batch: String(l.batch || ''), shelf: l.shelf === '' || l.shelf === undefined ? '' : Number(l.shelf),
          avail: l.avail === '' || l.avail === undefined ? '' : Number(l.avail), short: false, shortWhy: ''
        }));
      });
      rows.forEach((r, i) => {
        const notes = [];
        if (r.foc) notes.push('Hàng tặng');
        r.low = typeof r.shelf === 'number' && r.shelf > 0 && r.shelf < warn;
        if (r.low) notes.push('SL < ' + warn + '%');
        if (r.short) notes.push('THIẾU HÀNG');
        r.note = notes.length ? notes.join(', ') + ', ' : '';
        const z = locMap[r.itemCode.toUpperCase()] || '';
        r.zone = z + ' _ ' + r.itemCode.slice(-1);
        r.noZone = !z;
        r._i = i;
      });
      rows.sort((a, b) => pl_cmp(a.zone, b.zone) || (a._i - b._i));
      rows.forEach(r => { delete r._i; r.zone = r.zone.trim(); });
      return { so: o.so, customer: o.customer, po: o.po, rows: rows, count: rows.length };
    });
    return JSON.stringify({ orders: orders, warnPct: warn, locCount: Object.keys(locMap).length });
  } catch (e) {
    return JSON.stringify({ error: e.toString() });
  }
}


/** Tra tên khách hàng theo mã (từ dữ liệu bán hàng 90 ngày gần nhất) để điền sẵn vào picking list */
function pl_custNames(codes) {
  try {
    const want = new Set((codes || []).map(c => String(c).trim().toUpperCase()).filter(Boolean));
    const out = {};
    if (!want.size) return JSON.stringify({ names: out });
    const rows = cs_getSalesRows();
    for (let i = 0; i < rows.length && Object.keys(out).length < want.size; i++) {
      const c = String(rows[i][3]).trim().toUpperCase();
      if (want.has(c) && !out[c] && rows[i][2]) out[c] = String(rows[i][2]);
    }
    return JSON.stringify({ names: out });
  } catch (e) { return JSON.stringify({ names: {}, error: e.toString() }); }
}

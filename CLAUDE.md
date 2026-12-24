# HỆ THỐNG ÂN NAM NHA TRANG – TÀI LIỆU TỔNG HỢP

> Cập nhật: 24/12/2026 · Phiên bản hiện tại: **giao diện 24/12/2026-a · máy chủ 2026-12-23b**
>
> File này là tài liệu gốc của hệ thống, Claude đọc đầu tiên mỗi phiên làm việc. Sửa hệ thống thì cập nhật file này luôn.

---

## 0. Repo và quy tắc làm việc

**Cấu trúc repo** (`cuongnq-9/An-Nam-NT`, repo **công khai**, giao diện chạy trên GitHub Pages)

```
index.html             ← toàn bộ giao diện (một file, ~6.200 dòng)
cs-confirm-form.xlsx   ← mẫu sheet Confirm cho tab Kiểm tra & Confirm ĐH (chỉ tiêu đề, không có dữ liệu)
cs.html                ← giao diện Trợ lý CS chuyển nguyên từ app cũ (Hỗ trợ tạo đơn, Xử lý đơn hàng, Phiếu giao hàng), index.html nạp vào khung
manifest.json          ← cấu hình PWA (tên, màu, icon)
icon-192.png, icon-512.png ← icon cài app, làm từ logo Ân Nam (PR #2)
sw.js                  ← service worker cho app mở được khi mất mạng (PR #4)
.github/workflows/deploy-apps-script.yml ← tự đẩy Code.gs lên Apps Script khi main thay đổi
apps-script/
├── README.md          ← cách đồng bộ code Apps Script (copy tay hoặc clasp) và cài Script Properties
├── TU-DONG-CAP-NHAT.md ← hướng dẫn cài tự động cập nhật (một lần) cho anh John
├── .clasp.json.example
├── .claspignore
└── src/Code.gs        ← code máy chủ (PR #1)
CLAUDE.md              ← tài liệu này
```

`config.js` (chứa `APP_API_URL`, link `/exec`) được `index.html` gọi nhưng **không nằm trong repo**. Nếu thiếu, `index.html` dùng link dự phòng trong dòng `API_URL`.

**Quy tắc bắt buộc**

- **Không viết ID Google Sheet / thư mục Drive vào repo**, kể cả trong tài liệu. `Code.gs` đọc ID từ **Script Properties** qua `cfg_('TEN_KHOA')`. ID mới thì thêm khóa mới (xem mục 2 và `apps-script/README.md`).
- Không đưa mật khẩu, token, `.clasp.json`, `.clasprc.json` lên GitHub.
- `index.html` dùng xuống dòng **CRLF**, giữ nguyên khi sửa.
- Mỗi lần sửa `index.html` phải **tăng `APP_VER`** để máy người dùng tự cập nhật. Sửa `Code.gs` thì tăng `CODE_VERSION`, và nếu giao diện cần bản máy chủ mới thì tăng `NEED_SERVER`.
- Hàm mới gọi từ giao diện phải được thêm vào `API_FUNCS` trong `Code.gs`.
- **Không sửa phần nhận diện mã QR/barcode** ở màn hình quét (đang chạy ổn).
- Chủ dự án (anh John Nguyen, quản lý logistics/vận hành) trao đổi bằng **tiếng Việt**.

**Thay đổi ngày 24/12/2026**

- **Confirm ĐH: đọc PO GO!/Big C có tên hàng dài** (giao diện `24/12/2026-a`, chỉ sửa `cs.html`, máy chủ giữ nguyên), anh John báo PO GO lỗi khi tên hàng dài dính sang cột kế tiếp. Ghép PO vẫn **chỉ theo barcode, không dò theo tên** (tên chỉ để hiện). Lỗi ở bước đọc dòng PO: regex cũ đòi tên, Type và LV cách nhau, nên dòng có tên dính cột (`…1.5GPack1`) hoặc tên xuống 2 dòng bị bỏ, barcode đó thành "Không có trong PO". Nay `cfParsePo` (GO!) đọc các cột số từ cuối dòng, LV dính vào tên vẫn nhận, và dòng barcode chưa đủ cột số thì ghép thêm tối đa 2 dòng kế tiếp (dừng khi gặp barcode khác).

**Thay đổi ngày 23/12/2026**

- **Báo cáo giao hàng: khách MNT007, MNT002, CNTR00077 không vào nhóm cảnh báo nợ quá hạn** (máy chủ `2026-12-23b`; bản `2026-12-23a` chỉ có MNT007; giao diện giữ nguyên, không cần `setup()`), theo anh John: danh sách mã KH loại trừ là hằng `BC_OVERDUE_SKIP` trong `Code.gs`, thêm mã khác thì thêm vào đây và đổi khóa cache `bc_od_v…` để có hiệu lực ngay. Chỉ áp dụng cho nhóm "Khách hàng nợ quá hạn cần kiểm tra!"; đơn của khách vẫn hiện ở các nhóm trạng thái và vẫn được theo dõi trong Công nợ.

**Thay đổi ngày 21/12/2026**

- **Tem rã đông: sửa lỗi ngày in quá nhỏ, ngày to 150%** (giao diện `21/12/2026-a`, chỉ sửa giao diện, máy chủ giữ nguyên), anh John gửi ảnh tem in thật: ngày nhỏ hơn cả dòng chữ "Ngày rã đông". Nguyên nhân: ngày đặt `font-weight:900`, trên Windows là **Arial Black** có chiều cao chữ 1,41em, lớn hơn giãn dòng 1.05 → `ptFit` luôn thấy tràn chiều cao và co ngày từ 5,5 mm xuống khoảng **2 mm** (trên điện thoại/xem trước không bị). Nay dòng ngày `line-height:1.45` (không còn tràn giả), cỡ ngày **2,95 mm** = 150% cỡ đang in thật (theo anh John), ngày cách nhãn 0,3 mm. Muốn to nữa thì tăng `data-max` của `.v` trong `ptLabel` (tối đa khoảng 5 mm vẫn vừa tem).

**Thay đổi ngày 19/12/2026**

- **Trạm in vẫn nhận lệnh nhanh khi Chrome thu nhỏ / tắt màn hình** (giao diện `19/12/2026-b`, chỉ sửa giao diện, máy chủ giữ nguyên), anh John báo nhiều lệnh không in, mất thời gian: Chrome thu nhỏ/ẩn làm chậm hẹn giờ của trang tới 1 phút, có khi đóng băng trang.
  - Hẹn giờ hỏi lệnh (`tsLater`/`tsCancel`/`tsSleep`) chạy trong **Web Worker** (`TSW`, không bị làm chậm), dự phòng `setTimeout` nếu không tạo được Worker. Cả các chờ 150 ms / 1 giây trong `tsPrint` dùng `tsSleep`; `fonts.ready` chờ tối đa 3 giây.
  - `tsWatch` canh 15 giây/lần: quá 20 giây chưa hỏi máy chủ thì hỏi ngay. `tsKick` hỏi ngay khi `visibilitychange`, `focus`, `online`, `pageshow`.
  - Wake Lock xin lại mỗi khi trang hiện lại (`tsWakeLock`, Chrome tự nhả khi ẩn). Giữ 1 Web Lock khi trạm chạy (`tsHoldLock`) để Chrome không đóng băng trang.
  - Shortcut máy trạm thêm cờ `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`; Chrome Cài đặt → Hiệu suất → Luôn giữ các trang web này hoạt động → thêm `cuongnq-9.github.io`; Windows Sleep: Never (tắt màn hình, khóa máy vẫn in; máy ngủ thì không in được).
- **In tem tùy chỉnh: sửa font phần 3, thêm mẫu 1 ô** (giao diện `19/12/2026-a`, máy chủ `2026-12-19a`, không có sheet/cột mới, không cần `setup()`), theo anh John:
  - Phần 3 tem tùy chỉnh in sai dấu tiếng Việt, phần 1 thì đúng. Nguyên nhân: phần 3 đặt `font-weight:900`, Chrome trên Windows đổi Arial 900 sang **Arial Black**, font này thiếu chữ có dấu tiếng Việt nên trộn font khác. Nay phần 3 dùng `700` như phần 1 (cùng Arial đậm). Không dùng 900 cho chữ tiếng Việt trên tem.
  - Tem Tùy chỉnh có ô **Mẫu tem**: **3 nội dung** (như cũ) hoặc **1 NỘI DUNG** (tên nút từ giao diện `19/12/2026-b`, ví dụ "VD: CO.OP NHA TRANG"): 1 ô chữ đậm cả tem 50×50, xuống dòng được, tự co cho vừa (`.lb-one`, tối đa 15 mm). Lệnh in lưu `content = {f:'1', c1}` (`printRequest` nhận `req.f`), trạm in vẽ theo `f`. Danh sách lệnh ghi "tem tùy chỉnh 1 ô".

**Thay đổi ngày 15/12/2026**

- **Trợ lý: khách lâu chưa đặt hàng** (giao diện `15/12/2026-h`, máy chủ `2026-12-15c`, không có sheet/cột mới, không cần `setup()`), theo anh John: ô **Trợ lý** (`troly`) ở nhóm tính năng chung, ngay sau Tra cứu đơn, chỉ vai trò **sale, manager, admin** (`TROLY_ROLES`, `commonOf_`). Sale chỉ thấy khách có sale phụ trách trùng tên mình; manager/admin lọc theo sale, có lựa chọn "(Chưa rõ sale)". 3 nhóm theo **mã khách hàng** và ngày đặt hàng gần nhất: **1 tuần** (7–13 ngày, vàng), **2 tuần** (14–29 ngày, cam), **1 tháng** (từ 30 ngày, đỏ), dải tiêu đề màu như Quản lý chứng từ.
  - Ngày đặt: đơn có trong AFF/AKD 90 ngày (`cs_getSalesRows`, cột Date kiểu Mỹ `CS_DATE_ORDER`) lấy ngày đó; đơn khác (AGM, cũ hơn) lấy `Created date and time` của BC Giao hang / BCGH Data kiểu Mỹ mm/dd; ô đã là kiểu Ngày thì xét cả 2 cách hiểu ngày/tháng, bỏ cách rơi vào tương lai hoặc sau ngày giao, lấy ngày gần nhất (`troCreatedDay_`). Bỏ đơn Đã hủy, dòng hàng hủy và đơn sample (ký tự 4–5 là `TO`, `troSampleSo_`).
  - Sale của khách = sale của đơn gần nhất có ghi sale, thiếu thì Sales in charge ở `KH Cong no`.
  - Dựng sẵn mỗi ngày: `csWarm` lúc 7:30 gọi `trolyBuild_` (khóa `troly_d1`, 2 tầng cache). Thiếu bản của hôm nay thì lần mở đầu tiên dựng (giao diện chờ tối đa 3 phút cho `trolyList`). Admin có nút **Tính lại**.
- **Báo cáo giao hàng: nhóm đầu "Khách hàng nợ quá hạn cần kiểm tra!"** (cùng bản): khách (theo Mã KH) có đơn trong `Cong no` chưa Hoàn thành/chưa xóa, chưa thu đủ, quá **Hạn thu** từ 7 ngày (`BC_OVERDUE_DAYS`), bỏ term 000 và đơn sample `TO` (`bcOverdueCust_`, cache 10 phút). Hiện các đơn của khách đó trong BC Giao hang (theo bộ lọc Dept/Sale) có trạng thái khác Đã giao, Đã hủy, RETURN (`bcOverdueGroup_`), gom theo khách kèm số ngày quá hạn, số đơn nợ, số còn nợ.
- **Pallet: sàn F1–F5 còn 4 cột, tab Sửa hàng** (giao diện `15/12/2026-a`, máy chủ `2026-12-15a`, không có sheet/cột mới, không cần `setup()`), theo anh John:
  - `PL_ZCOLS = 4` (trước là 5): mỗi dãy F 4 cột × 4 tầng, sức chứa sàn F = 80 chỗ. `plLoc_` không nhận cột 05 khu F nữa. Pallet đang ở `F*-05-T*` hiện ở nút **Vị trí cũ** trên Sơ đồ kệ (gộp cả khu R0 cũ, `plIsOld`), không tính vào lấp đầy, vẫn Chuyển / Lấy ra / Sửa được; dùng tab Chuyển đưa sang vị trí mới.
  - Tab **Sửa hàng** (giữa Lấy ra và Lịch sử): quét tem pallet đang trên kệ, hoặc bấm pallet trên sơ đồ → nút **Sửa hàng**. Sửa batch, số lượng từng dòng, ✕ bỏ mã (↶ Giữ lại), thêm mã mới từ danh mục Barcode, **Hoàn tác**, **Lưu thay đổi**. Bỏ hết hàng thì hỏi lại rồi đóng tem.
  - Máy chủ `plEdit(token, {tem, lines:[{item,name,batch,qty,orig}], reqId})`: `lines` là toàn bộ hàng sau khi sửa; `orig` = `MÃ|BATCH` dòng cũ (sửa tại chỗ, giữ giờ cất; tăng SL thì cộng SL cất). Dòng không còn → SL còn 0, "Đã lấy hết", Ghi chú "Bỏ khi sửa pallet". Mỗi dòng đổi ghi `Pallet Log` thao tác **SUA**: Từ vị trí = vị trí pallet, Đến vị trí = ghi chú (batch cũ → mới / bỏ khỏi pallet), SL thay đổi = chênh lệch. Lịch sử và chi tiết pallet hiện "Sửa hàng".
- **Công nợ: loại đơn hàng sample marketing** (máy chủ `2026-12-15b`, giao diện giữ nguyên, không cần `setup()`), theo anh John: đơn có **ký tự thứ 4-5 của mã đơn là `TO`** (VD `AFFTO…`, `RWHTO…`, hàng sample marketing/TFO) không đưa vào quản lý công nợ. `debtSample_(so)`: `debtSync_` bỏ qua khi lấy đơn mới từ BC và **xóa luôn các dòng TO đã có trong sheet `Cong no`** ở lần đồng bộ kế tiếp (tối đa 10 phút sau khi cập nhật), `debtOpenList_` bỏ qua đơn TO trong `Don no phai thu`, `debtLateList_` không nhắc quá hạn đơn TO. Do đó mọi danh sách, tổng tiền, dư nợ khách hàng (Balance due), xuất Excel và thông báo đều không còn đơn TO.
- **Confirm ĐH: PO khác Co.op bắt buộc ghép theo barcode, Co.op ghép theo thứ tự dòng** (giao diện `15/12/2026-g`, chỉ sửa `cs.html`, máy chủ giữ nguyên), theo anh John (thay cho PR 57 chưa merge): `cfPriceCheck` với PO **Co.op** (JDA, không có barcode) ghép theo thứ tự dòng; nếu số dòng PO khác số dòng hệ thống thì vẫn ghép nhưng màn hình hiện cảnh báo nhỏ màu cam (`info.warns`, không vào file Excel/bảng copy email) "Việc đối chiếu chỉ dựa theo thứ tự dòng, CS vui lòng kiểm tra lại tính chính xác!". PO khác (WinMart, GO!/Big C, Lotte) **chỉ ghép theo barcode**, bỏ ghép dự phòng theo số lượng + giá gần nhất. Dòng không khớp ghi "Không có trong PO" / "Không có trong đơn" trong bảng đối chiếu.

**Thay đổi ngày 12/12/2026**

- **Hết báo "mất mạng" sai khi vẫn có mạng** (giao diện `12/12/2026-b`, chỉ sửa giao diện, máy chủ giữ nguyên), anh John báo app luôn hiện "📴 Đang mất mạng" dù có mạng. Không liên quan PR 60. Nguyên nhân: lúc mở app, nếu lệnh `getSession` lỗi vì bất kỳ lý do gì (máy chủ Google trả trang lỗi HTML thay vì JSON, vd quá nhiều lệnh cùng lúc vì mọi máy chạy dưới tài khoản chủ script; khởi động chậm; lỗi có chữ "failed"), `run` đều đổi thành "Không kết nối được máy chủ" và `boot` coi là mất mạng. Sau đó app chỉ hỏi lại khi có sự kiện `online`, mà máy vốn đang có mạng thì không bao giờ có sự kiện này. Nay: `run` gắn loại lỗi `e.net` (không gửi được), `e.slow` (quá 45 giây), `e.srv` (máy chủ trả không phải JSON, kèm `e.detail` là chữ trang lỗi; thông báo vẫn có chữ "kết nối" để hàng chờ quét/kiểm kê tự gửi lại). `boot` thử lại `getSession` 1 lần sau 2 giây, chỉ đăng xuất khi `SESSION_EXPIRED`, báo đúng loại lỗi (chỉ nói mất mạng khi thật sự mất mạng, lỗi máy chủ thì hiện chi tiết). `recheckSession` hỏi lại mỗi 20 giây và khi quay lại app, được thì báo "✅ Đã kết nối lại máy chủ".
- **Công nợ: đúng nguyên nhân kế toán không thấy ô chọn người thu nợ** (giao diện `12/12/2026-a`, chỉ sửa giao diện, máy chủ giữ nguyên), anh John báo đơn AFFSO001960883 "Chưa có sale" mà hộp Gửi YC thu nợ không cho chọn người thu: kế toán thường **sửa Số tiền rồi bấm Gửi YC thu nợ**. `dbAction` lưu số vừa sửa trước (`dbSaveEdits` → `loadDebt` xóa `DB.sel`), sau đó lại lọc đơn chưa có sale theo `DB.sel` nên ra rỗng, không hiện ô chọn. Admin không sửa số nên vẫn thấy. Nay lọc theo danh sách đơn đã chọn lấy trước khi lưu (`sos`), cả kiểm tra số tiền chính xác khi Hoàn thành.

**Thay đổi ngày 10/12/2026**

- **Công nợ: sửa lỗi kế toán không thấy ô chọn người thu nợ** (giao diện `10/12/2026-a`, máy chủ `2026-12-10a`, không có sheet/cột mới, không cần `setup()`), anh John báo (VD đơn AFFSO001957645):
  - Nguyên nhân nghi nhất: cách so "có sale phụ trách" quá dễ dãi (`sameMan_` cả 2 chiều). Tài khoản sale có tên ngắn 1 chữ (VD "Hùng", hoặc trống Tên nhân viên nên lấy username) làm mọi đơn có cột D kết thúc bằng tên đó bị coi là có sale.
  - Nay `debtOwnerOf_`: có sale khi cột D **trùng đủ họ tên** 1 tài khoản sale đang hoạt động, hoặc cột D chỉ là tên gọi 1 chữ và đúng 1 tài khoản sale có tên gọi đó. `debtOwnerOk_` = có kết quả. `debtReport` trả thêm `owner` (tài khoản sale khớp).
  - Bấm **Gửi YC thu nợ** luôn hiện hộp liệt kê từng đơn → gửi cho ai (`dbAskList`, `dbAskRows`): đơn có sale hiện tên cột D kèm "(tài khoản sale …)" nếu khớp theo tên gọi, đơn chưa có sale vẫn hiện ô chọn người thu như cũ.
  - Anh John báo thêm: admin thấy ô chọn, kế toán không thấy trên cùng đơn. Ô chọn không phân quyền riêng admin/kế toán (cùng `debtCanEdit_`), nên 2 khả năng: (1) máy kế toán đang chạy **giao diện cũ** (trước `05/12/2026-e`, chỉ hiện ô chọn khi cột D trống), máy chủ báo lỗi "chưa có sale" mà không có ô chọn; (2) tài khoản kế toán bị đặt Phạm vi dữ liệu "chỉ của mình" nên không thấy đơn không có sale. Sửa (2): `debtOwn_` = phạm vi own **và không phải** kế toán/admin, dùng cho `debtReport`, `debtView_`, `debtExport`, `debtCustList`. Với (1): lỗi máy chủ nay nhắc tải lại app (Ctrl+F5); kiểm tra dòng phiên bản trong Cài đặt của máy kế toán.

**Thay đổi ngày 08/12/2026**

- **Confirm ĐH: PO Lotte Mart, đối chiếu thêm thuế** (giao diện `08/12/2026-e`, chỉ sửa `cs.html`, máy chủ giữ nguyên), theo anh John:
  - Nhận dạng `LOTTE` + `Ord slip no` → **Lotte** (mẫu "Ord sheet", trang PDF xoay ngang). Mỗi mặt hàng 3 dòng: Prod cd + BarCode / Seq, Spec, Uom, Ord unit, Ord qty, Sply qty, Sply prc, Sply amt, Tax rt / tên hàng. Số PO = Ord slip no (`261207-01013-00025`); chia nhiều PO so cả dạng chỉ có số (`cfReqMatch`).
  - Ghép theo barcode. Đơn giá = **Sply prc** (giá 1 đơn vị lẻ). **Thuế**: Tax rt 8 = 8%, so với `Item sales tax group` của order line (VATIT8 = 8%, VATIT10 = 10%, VATITKKT = 0%, nhóm khác lấy số trong tên). Lệch thì Comment ghi `Sai thuế (HT 10%, PO 8%)`. Bảng đối chiếu thêm 2 cột **Thuế hệ thống / Thuế PO** (chỉ khi PO có cột thuế), tiêu đề "ĐỐI CHIẾU GIÁ, THUẾ".
  - Số lượng PO = Ord qty × Uom (quy cách), chỉ đọc để hiểu, **không đối chiếu** (anh John); dùng khi ghép dự phòng theo số lượng.
  - `cfPdfText` đổi tọa độ chữ theo trang đã xoay (`page.getViewport().transform`), PDF không xoay ra chữ y như cũ.
- **Confirm ĐH: đọc thêm PO Co.op mẫu "Purchase Order"** (giao diện `08/12/2026-d`, chỉ sửa `cs.html`, máy chủ giữ nguyên), theo anh John: ngoài mẫu JDA POM346 `P.O. Confirmation Report` (có cột Retail), Co.op còn gửi mẫu POM343 `Purchase Order` (chỉ có Cost, `P/O Number:` có dấu hai chấm). `cfParsePo` nhận cả 2 mẫu khi có `JDA Software` + `P/O Number`; số lượng = Qty Ord Pcs, đơn giá = Extended Cost / số lượng. Đã thử trên file thật anh gửi (PO 105761104-00).
- **Tem rã đông in 2 hàng mỗi trang** (giao diện `08/12/2026-a`, chỉ sửa giao diện, máy chủ giữ nguyên), theo anh John: trước đây mỗi trang in 1 hàng (108 × 22 mm) nhưng driver máy trạm đặt khổ cao hơn nên Chrome canh giữa, chữ rơi vào khe giữa 2 hàng tem. Nay `PT_TYPES.thaw.rows = 2`: mỗi trang = 2 hàng × 3 tem, cao `tsPageH` = 22 + khe + 22 mm. Trạm in có ô **Khe giữa 2 hàng (mm)** (`annt_ts_cfg['35'].vg`, mặc định 3) và hiện khổ giấy cần đặt trong driver (mặc định 108 × 47 mm). Số tem rã đông làm tròn lên bội số 6 (mặc định 6, tối đa 198). Tem 50×50 giữ 1 hàng/trang.
- **Tem rã đông: ngày in to hơn** (giao diện `08/12/2026-b`), theo anh John (xin gấp đôi): ngày đặt tối đa 7,8 mm, `ptFit` tự co cho vừa bề ngang tem nên thực tế khoảng 6,7 mm (gần 1,7 lần bản cũ 3,9 mm, to nhất mà vẫn vừa 35 mm). Chữ nhãn 2,5 mm, lề ngang 0,8 mm, khoảng cách dòng thu lại cho vừa cao 22 mm.
- **Tem rã đông: ngày 1,4 lần** (giao diện `08/12/2026-c`), anh John chốt: ngày 5,5 mm (1,4 × 3,9), chữ nhãn trở lại 2,8 mm, lề ngang 1,5 mm, chữ cách ngày 0,8 mm, 2 cụm cách 2 mm.

**Thay đổi ngày 07/12/2026**

- **Trợ lý CS: tab Kiểm tra & Confirm ĐH** (giao diện `07/12/2026-a`, **máy chủ giữ nguyên**, không có sheet/cột mới), theo anh John, chuyển từ code Python `confirm_don_hang.py` anh làm ở dự án khác:
  - Tab con thứ 2 trong màn hình Xử lý đơn hàng (`csorder`), giữa "Xử lý đơn hàng" và "In manual picking list" (`showSub('confirm')`, khung `#subConfirm`).
  - CS chọn 1 hoặc nhiều file **order line** D365 (cần các cột Sales order, Customer requisition, Bar code, Item number, Product name, Batch number, Shelf-life %, Quantity, Unit, Unit price, Discount, Discount percent, Deliver remainder, Available physical, Reason Cancel/Return, Item sales tax group, Net amount; Comment2 nếu có) và PO gốc PDF (không bắt buộc).
  - Chạy **hoàn toàn trên trình duyệt** (hàm `cf*` trong `cs.html`): SheetJS đọc order line, pdf.js 3.11.174 đọc chữ PDF (dựng lại dòng giống pdfplumber), ExcelJS 4.4.0 ghi file. Thư viện tải khi mở tab (jsDelivr). PDF dạng ảnh scan chưa đọc được.
  - Nhận dạng PO: `JDA Software` + `P/O Number` (mẫu `P.O. Confirmation Report` hoặc `Purchase Order`, từ `08/12/2026-d`) → **Co.op** (JDA, ghép theo thứ tự dòng, lệch số dòng thì cảnh báo, từ `15/12/2026-g`), `PURCHASE NOTE` + `Order No` → **GO!/Big C**, `LOTTE` + `Ord slip no` → **Lotte** (đối chiếu cả thuế, từ `08/12/2026-e`), còn lại **WinMart**. PO khác Co.op **chỉ ghép theo barcode** (từ `15/12/2026-g`). Nhiều PO thì chia dòng theo Customer requisition.
  - Đánh dấu giống Python: hàng tặng (Unit price = 0), SL < ngưỡng (ô D2 mẫu, mặc định 50%), thiếu hàng, lý do hủy (dịch tiếng Việt), Comment2, **Sai giá**. File kết quả `.xlsx` (anh John bỏ macro): bảng đối chiếu giá trên cùng + sheet Confirm như FORM. Đã so từng ô với kết quả Python trên file thật anh gửi (PO GO!).
  - Mẫu FORM là `cs-confirm-form.xlsx` (làm từ file confirm mẫu anh gửi, đã xóa dữ liệu), tải từ GitHub Pages. Muốn đổi mẫu thì thay file này.
  - Từ giao diện `07/12/2026-b` (theo anh John): **1 ô chọn file chung** (bấm hoặc kéo thả, `cfPicked`), app tự phân loại theo đuôi: `.xlsx/.xls/.xlsm` = order line, `.pdf` = PO; chọn thêm nhiều lần được, bấm ✕ bỏ từng file. Kết quả **hiện trên màn hình** đúng như sheet Confirm (bảng đối chiếu giá + bảng confirm, `cfSheetHtml` dựng từ chính file Excel, style nội tuyến), nút **Copy bảng (dán email)** chép HTML giữ màu/chữ đậm/khung (`cfCopy`, ClipboardItem, dự phòng bôi đen + execCommand), nút **Tải file Excel** riêng (không còn tự tải).
  - Từ giao diện `07/12/2026-c` (theo anh John): **sửa / ghi chú ngay trên bảng**. Ô của dòng hàng `contenteditable` (`data-r`/`data-c`), Enter hoặc rời ô là lưu vào workbook đang giữ (`cfLast.wb`, `cfEdited`). Cột **Comment** khác nội dung gốc và không trống → cả dòng chữ đỏ như quy tắc Comment2; xóa ghi chú thì trả lại định dạng cũ (`cfLast.edit[row].st`). Sửa Đơn giá / SL giao → tính lại Thành tiền và Giá trị giao hàng + VAT (Tổng giá trị đơn hàng giữ theo Net amount). Copy email và file Excel lấy theo bảng đã sửa.

**Thay đổi ngày 06/12/2026**

- **`csWarmSetup()` chỉ cài lịch** (máy chủ `2026-12-06c`, giao diện giữ nguyên): trước đây hàm chạy luôn `csWarm` (đọc AFF ~106.000 dòng) nên trình soạn chờ rất lâu (anh John báo). Nay chỉ cài trigger 7:30 và hẹn `csWarmOnce` chạy nền 1 lần sau ~1 phút (tự xóa lịch hẹn sau khi chạy). `csWarm` ghi thời gian từng bước vào nhật ký.
- **Tồn kho chung dựng sẵn khi import** (giao diện `06/12/2026-b`, máy chủ `2026-12-06b`, không có sheet/cột mới, không cần `setup()`), theo anh John: dữ liệu chung tính 1 lần lúc cập nhật, người dùng chỉ đọc.
  - Admin import tồn kho chung (Quản trị, `adminImportStock`) → máy chủ dựng ngay **danh mục kho** (`opsMasterBuild_`: sheet Barcode + batch từ `Stock`/`Stock Kiem ke`, dùng cho Hủy hàng, Kiểm kê, Soạn hàng) và **Configuration theo tồn** của Trợ lý CS (`t4_cfgBuild_`). Lưu cache 2 tầng (`shr_master`, `shr_cfg`, CacheService + sheet ẩn CS_CACHE, 40 ngày). Bản dựng gắn dấu `shrStockVer_()` (giờ import + số dòng + tên file), import bản mới thì bản cũ tự bỏ.
  - `getOpsMaster(token, {ver})`: máy gửi mã bản đang lưu (`annt_opsm` trên máy), trùng thì chỉ nhận `{same:true}`. Link **Tải lại** gửi `{fresh:1}` để dựng lại (vd vừa sửa sheet Barcode). `csWarm` lúc 7:30 cũng dựng lại danh mục. Đăng xuất xóa `annt_opsm`.
  - Tạo đợt kiểm kê → dựng sẵn tồn kho của đợt (`kkStock_`, khóa `shr_kk_<mã đợt>_s`), `kkBatches` và báo cáo kiểm kê đọc bản này, không lọc lại cả sheet `Ton kho Kiem ke`.
  - **Không đụng** tồn kho fill batch của từng nhân viên (STK_*/STK_INDEX, `u-<username>`). Sửa tay sheet `Stock` không đổi dấu bản dựng: nên import qua app, hoặc bấm Tải lại.
- **Trợ lý CS: fill batch theo tồn kho của chính mình, Hỗ trợ tạo đơn nhanh hơn** (giao diện `06/12/2026-a`, máy chủ `2026-12-06a`, không có sheet/cột mới, không cần `setup()`; nên chạy `csWarmSetup()` 1 lần):
  - Xử lý đơn hàng / Hỗ trợ tạo đơn: bỏ ô "Tên bạn" và "Fill từ" (cả lựa chọn "Sheet Stock chung (cũ)"). `csRun` tự đặt `stockId` = bản tồn kho mới nhất (còn hạn 36 giờ) do chính tài khoản đang đăng nhập import (`csMyStockId_`, khóa `u-<username>`), và ép `clientKey` khi import/xem danh sách. Màn hình chỉ báo "Tồn kho của bạn: import lúc … · N dòng" hoặc nhắc import.
  - Hỗ trợ tạo đơn: `cs_buildSalesRows` đọc riêng cột Date, tìm dòng đầu tiên trong 90 ngày rồi chỉ đọc các cột khác từ dòng đó (sheet AFF xếp theo ngày tăng dần, ~106.000 dòng). Kết quả giống đọc cả sheet.
  - Dữ liệu 90 ngày lưu sẵn **theo khách hàng** (`cs_salesIndexPut_`: danh bạ `cs_sb2_dir` + 64 ngăn theo mã KH, CacheService 6 giờ). `searchCustomerLines` chỉ giải nén ngăn của khách khớp (`cs_salesCandidates_`); hết hạn thì dựng lại từ bảng 90 ngày đã lưu.
  - **Làm mới mỗi ngày 1 lần lúc 7:30 sáng** (theo anh John): `csWarm()` đọc lại AFF/AKD; `csWarmSetup()` (chạy tay 1 lần trong trình soạn) cài trigger 7:30 giờ Việt Nam (Google lệch ±15 phút). Bảng 90 ngày lưu khóa cố định `cs_sales_d1` 26 giờ (CacheService + sheet ẩn CS_CACHE), nên trong ngày không đọc lại AFF trừ khi bấm "Làm mới dữ liệu" hoặc cache mất hẳn.

**Thay đổi ngày 11/12/2026**

- **Kiểm kê: sửa tay sheet `Ton kho Kiem ke` có hiệu lực khi tổng hợp** (máy chủ `2026-12-11a`, giao diện giữ nguyên, không cần `setup()`), anh John báo: đã sửa tồn trong sheet đúng Mã đợt mà báo cáo vẫn lấy tồn cũ. Nguyên nhân: từ `2026-12-06b` tồn kho của đợt dựng sẵn 1 lần lúc tạo đợt (`shr_kk_<mã đợt>_s`, giữ 40 ngày), báo cáo đọc bản này chứ không đọc lại sheet. Nay `kkBuildReport_` dùng `kkStockFresh_`: mỗi lần **Tổng hợp kết quả mới nhất** hoặc **Hoàn tất** đọc lại sheet theo Mã đợt và lưu đè bản dựng sẵn (danh sách batch khi đếm cũng cập nhật theo). Sửa sheet xong phải bấm Tổng hợp kết quả mới nhất.
- **Pallet: nút Xuất Excel ở Sơ đồ kệ** (giao diện `11/12/2026-b`, chỉ sửa giao diện, máy chủ giữ nguyên), theo anh John: nút "📥 Xuất Excel" bên phải ô "Tổng đang chứa: N pallet". Xuất mọi hàng đang trên kệ R1–R4 và dãy F1–F5 từ sơ đồ đã tải (`PL.map`), mỗi dòng = 1 mã hàng + batch trên 1 pallet, xếp theo kệ/dãy → cột → tầng. Cột: Khu · Kệ/Dãy · Cột · Tầng · Vị trí · Mã tem · Mã hàng · Tên hàng · Batch · SL còn · SL cất · Cất lúc · Cất bởi. Không theo ô tìm (luôn xuất hết). Dùng `xlsDownload`.

**Thay đổi ngày 05/12/2026**

- **Pallet: sơ đồ Tổng hợp khi tìm vẽ phẳng** (giao diện `05/12/2026-h`, chỉ sửa giao diện): khối chồng theo tầng che mất tầng khớp nằm dưới (chỉ lộ 1 vạch, anh John báo). Khi ô tìm có chữ, `plOverview` vẽ mỗi cột 1 ô phẳng đúng vị trí: hồng đậm + số pallet khớp (`2 pl`, `●` nếu 1) hoặc xám. Không tìm thì vẫn khối chồng như cũ.

- **Báo cáo kiểm kê: nhóm 1 xếp theo lệch nhiều nhất, tô màu tách mã** (máy chủ `2026-12-05d`, giao diện giữ nguyên, không cần `setup()`), theo anh John: trong sheet `BC Kiem ke` (ghi khi Hoàn tất kiểm kê / Tổng hợp), Nhóm 1 Lệch số lượng xếp các mã theo **|tổng chênh lệch của mã|** giảm dần (bằng nhau thì theo mã hàng), các dòng batch của cùng mã đứng liền nhau. Mỗi mã 1 dải màu xen kẽ trắng / xanh nhạt `#e3efe7` (`kkWriteReport_`, `setBackgrounds` 1 lần). Nhóm 2, 3 giữ như cũ. Sheet chỉ ghi lại khi bấm **Tổng hợp kết quả mới nhất** hoặc **Hoàn tất**, mỗi lần ghi lại mọi đợt (từ bản tổng hợp đã lưu). Từ giao diện `05/12/2026-i`: danh sách mã lệch trong app (màn hình kết quả kiểm kê) cũng xếp lệch nhiều nhất lên trên.

- **Pallet: bỏ ô Tra mã tem, ô tìm hàng to rõ** (giao diện `05/12/2026-g`, chỉ sửa giao diện, máy chủ giữ nguyên), theo anh John: bỏ ô "Tra mã tem pallet (P-…)" và nút quét ở đầu màn hình Pallet (xem chi tiết pallet bằng cách bấm ô trên sơ đồ). Ô tìm hàng `#pl-filter` (`.pl-search`) lên đầu tab Sơ đồ kệ, to, có nút ✕. Khi tìm hiện khung kết quả `#pl-fres`: số pallet khớp, tổng SL, nút từng kệ/Sàn F (bấm để mở). Pallet khớp tô **hồng đậm** (`PL_HIT_C`, ô lưới nhấp nháy nhẹ), pallet khác xám nhạt (`PL_DIM_C`), áp dụng cho Tổng hợp, lưới kệ và 3D Sàn F (`plFindColors`).

- **Công nợ: chọn người thu nợ trong mọi user đang hoạt động** (giao diện `05/12/2026-f`, máy chủ `2026-12-05c`), theo anh John: hộp chọn ở Gửi YC thu nợ liệt kê **mọi tài khoản đang hoạt động** (trừ tài khoản Trạm in `tramin`), không chỉ vai trò sale. Người được giao nhận thông báo; muốn mở đơn trong app thì người đó cần tính năng **Công nợ** (admin tick thêm ở Tính năng riêng nếu vai trò không có sẵn). Quy tắc "đơn có sale phụ trách" vẫn theo user vai trò sale.

- **Công nợ: "chưa có sale" tính theo danh sách user** (giao diện `05/12/2026-e`, máy chủ `2026-12-05b`, không cần `setup()`), theo anh John: đơn được coi là **có sale phụ trách** chỉ khi cột D khớp tên 1 tài khoản **vai trò sale đang hoạt động** trong sheet User (`debtOwnerOk_`). Cột D trống **hoặc** là tên không có trong danh sách user sale → hộp chọn Sale thu nợ hiện khi Gửi YC thu nợ, ghi cột P. Trước đây chỉ khi cột D trống nên kế toán không thấy hộp chọn với các đơn có tên sale cũ/không có tài khoản. Bảng hiện tên gốc màu xám + "Chưa có sale". `debtColl_`, `debtSale_`, `debtMine_` dùng chung quy tắc này.

- **Pallet: gọn lại tab Sơ đồ kệ** (giao diện `05/12/2026-b`/`-c`/`-d`, chỉ sửa giao diện, máy chủ giữ nguyên), theo anh John:
  - Bỏ dòng tổng "Lấp đầy kho" và các ô số từng kệ/dãy. Còn **2 thanh lớn** (`.pl-fbig`, `.pl-ftrk`, có sọc chạy, tắt khi máy bật giảm chuyển động): **Kệ R1–R4** (tầng 2 trở lên, 96 chỗ) và **Sàn F1–F5** (đủ tầng, 100 chỗ), màu xanh < 75%, cam 75–89%, đỏ ≥ 90%. Ô thống kê chỉ còn "Tổng đang chứa: N pallet".
  - Anh John xác nhận **cột 01 của R1–R4 ở đầu sát lối đi chính**. Lưới từng kệ: **R2, R4 đảo chiều** (cột 01 bên phải màn hình, trong hàm `grid` của `plRenderMap`), R1, R3 giữ cột 01 bên trái.
  - Sơ đồ **Tổng hợp** cắt bỏ phần bên trái (khu A, kho mát/đông, tập kết xuất, racking B/C/D), chỉ còn khu sàn F, kệ R1–R4, phòng nghỉ/họp, văn phòng, lối đi chính và **khu nhập hàng** (`X0 = 680`). Không còn cuộn ngang. Từ `-d`: dải lối đi chính nằm giữa khu sàn F và kệ R1–R4.
  - Vị trí dãy F dồn sang trái: **F1, F2, lối đi, F3 trước phòng họp; F4, F5 trước văn phòng**; bên phải chừa **khu nhập hàng** (`PL_OV_F`, `PL_OV_FW = 24`).
  - 3D Sàn F (`plZone3D`): lối đi hẹp lại (`AISLE = 26`) và dừng trước phòng, không che phòng họp. Phòng họp sau F1–F3, văn phòng sau F4–F5 kéo sang khu nhập hàng (`RECV`).

- **Chuyển Trợ lý CS vào app** (giao diện `05/12/2026-a`, máy chủ `2026-12-05a`, không có sheet/cột mới, không cần `setup()`): 3 tính năng của web app cũ "TRỢ LÝ CS" (link Apps Script riêng) nay nằm trong app, theo đăng nhập và phân quyền của app:
  - **Hỗ trợ tạo đơn** (`csassist`, tab "Trợ lý bán đơn" cũ), **Xử lý đơn hàng** (`csorder`, gồm cả "In manual picking list"), **Phiếu giao hàng** (`csslip`). Mặc định chỉ vai trò **customer service** và **admin** có; gán thêm qua Tính năng riêng. Người dùng có Tính năng riêng tự đặt thì admin phải tick thêm 3 tính năng này.
  - Giao diện **giữ nguyên bản cũ** (Bootstrap) trong file `cs.html`. `index.html` tải `cs.html` 1 lần vào khung `#cs-frame` (srcdoc, cùng nguồn, `csShow`), 3 màn hình dùng chung khung nên trạng thái giữ nguyên khi chuyển qua lại (vd Phiếu giao hàng "Lấy từ kết quả xử lý đơn"). Đăng xuất thì xóa khung (`csReset`).
  - `cs.html` có lớp giả `google.script.run` → `window.parent.api('csRun', tên hàm, đối số)`. Máy chủ `csRun(token, name, args)` chỉ cho gọi hàm trong `CS_FUNCS` và kiểm tra tính năng. Lệnh `csRun` chờ tối đa 5,5 phút (fill batch, đọc PDF lâu), lệnh khác vẫn 45 giây.
  - Code máy chủ bản cũ chép vào cuối `Code.gs` (bỏ `doGet`, menu Sheet, các hàm chỉ dùng từ menu). Dữ liệu vẫn ở **file TRỢ LÝ CS** = Script Property `OPS_BARCODE_SS` (muốn tách thì thêm `CS_SS_ID`): Dashboard, Stock, STK_*/STK_INDEX (bản tồn kho import), T4_LOG, PHIEU_GIAO (số phiếu `NTMDN000001`), LOC_MAP, ITEM_VIN, ITEM_MAR, Barcode, AFF, AKD, CS_CACHE. Scheme Tết đọc ở file app (`APP_SS_ID`).
  - Khác bản cũ: tên người import tồn kho và cột "Người tạo" phiếu giao lấy theo **tài khoản đăng nhập**; bản tồn kho import gắn theo tài khoản (`u-<username>`), không theo trình duyệt.
  - **Gợi ý tên khách hàng khi gõ** (theo anh John) ở ô Bên nhận (Phiếu giao hàng) và ô tìm khách hàng (Hỗ trợ tạo đơn): `csCustomers` lấy [mã, tên] từ BCGH Data (`loadCustomers_`, cache 6 giờ), máy lưu `annt_cscust` 12 giờ, gõ không dấu, nhiều chữ.
  - Import PDF Vinpearl/Marriott dùng **dịch vụ nâng cao Drive API v2** (`Drive.Files.insert` OCR): phải bật trong trình soạn Apps Script (Dịch vụ → Drive API, phiên bản v2, tên `Drive`).
  - Chưa chuyển (anh John để sau): Tra cứu đơn hàng, Tra cứu mã hàng, Forecast accuracy của app cũ. Hàm máy chủ của các tab này đã có trong `Code.gs` nhưng chưa mở trong `CS_FUNCS`.

**Thay đổi ngày 04/12/2026**

- **Bản gộp** (giao diện `04/12/2026-k`, máy chủ `2026-12-04g`): PR 32 gộp mọi thay đổi ngày 04/12 bên dưới (PR 28, 29, 30, 31 và nhắc công nợ quá hạn) để chỉ merge 1 lần. Các số phiên bản ghi trong từng mục là số của PR riêng lúc làm.

- **Tự nhắc công nợ quá hạn** (giao diện `04/12/2026-f`, máy chủ `2026-12-04f`, sheet `Cong no` thêm cột Q **YC thu nợ lúc**, máy chủ tự thêm cột, không cần `setup()`, **không cần trigger**):
  - Đơn trạng thái "Yêu cầu thu nợ" quá **6 ngày** (`DEBT_LATE_DAYS`) kể từ lúc kế toán Gửi YC thu nợ mà chưa Hoàn thành / chưa xóa → thông báo loại `late` (⏰) **mỗi ngày 1 lần**, từ 8 giờ sáng (`DEBT_LATE_HOUR`). Đơn thu một phần vẫn nhắc (hiện số còn lại). Nội dung theo demo anh John duyệt 04/12/2026.
  - Sale phụ trách (không có thì sale thu nợ cột P): 1 thông báo gộp liệt kê đơn của mình (mã đơn · KH · còn lại · ngày YC · số ngày). Mọi kế toán + admin: 1 bản tổng hợp theo sale.
  - Chạy ở lần gọi `notifList` đầu tiên trong ngày sau 8 giờ (`debtLateCheck_`, khóa ngày ở Script Property `DEBT_LATE_DAY`). Thử tay: chạy `testDebtLate()` trong trình soạn Apps Script (gửi ngay).
  - Ngày YC lấy ở cột Q (`debtSetStatus` ghi khi Gửi YC, gửi lại YC thì tính lại từ đầu). Đơn YC trước bản này lấy giờ thông báo `ask` gần nhất trong `Thong bao`, cuối cùng là cột M. Không dùng cột M làm mốc chính vì Lưu thay đổi ghi đè cột M.
  - Bấm thông báo → Công nợ, ô tìm điền sẵn các mã đơn cách nhau dấu phẩy (`debtMatch` hiểu danh sách mã).
- **Chứng từ bàn giao dạng thẻ** (giao diện `04/12/2026-c`, máy chủ `2026-12-04b`, không có sheet/cột mới, không cần `setup()`):
  - Màn hình Chứng từ chờ hoàn trả (cả 3 khung: chờ xác nhận, đang giữ, đã giao) hiện **đơn hàng dạng thẻ** giống Báo cáo giao hàng: mã đơn, tên khách hàng (nếu có), **số tiền**, số ngày, kèm tổng tiền mỗi nhóm. **Chứng từ khác** giữ dạng bảng như cũ, nằm dưới mục "Chứng từ khác".
  - `docsPending(token, {info:1})` gắn `order/cust/amt/est` qua `hoInfo_`: sổ `Cong no` (Tên KH, Số tiền) trước, thiếu thì BC Giao hang (tên KH) + Sales amount × 1.08 (hiện "tạm tính"). Mã là đơn hàng nếu có trong sổ hoặc khớp `HO_ORDER_RX` (AFF/AGM/RWH). Cache 6 giờ mỗi mã (`hoi1_…`, chỉ lưu khi đủ tên + số tiền). Ô đếm trang chủ gọi không có `info` nên không chậm thêm.
  - Từ giao diện `04/12/2026-d` (theo anh John): màn hình chia rõ **3 nhóm** có dải tiêu đề màu và số thứ tự: **1. Chứng từ giao cho tôi – chờ nhận** (cam), **2. Chứng từ tôi đang giữ** (xanh dương), **3. Chứng từ tôi đã giao** (xám), mỗi nhóm có số đếm, luôn hiện kể cả khi trống.
  - Màn hình quét Bàn giao có nút chọn **Mã đơn hàng / Chứng từ khác** (`qrKind`). Chứng từ khác: gõ tên/nội dung chứng từ (tối đa 200 ký tự), ghi vào cột Mã chứng từ như cũ.
- **Pallet: khu sàn F1–F5 thay khu R0, sơ đồ tổng hợp kho và sơ đồ 3D khu sàn** (giao diện `04/12/2026-g`/`-h`, máy chủ `2026-12-04c`, không có sheet/cột mới, không cần `setup()`), theo bản vẽ bố trí kho của anh John (bản sao trong thư mục dự án `pallet-san-3d/layout-kho-anh-john.jpg`, không nằm trong repo):
  - Khu sàn mới **F1–F5**, mỗi dãy 5 cột × 4 tầng (`PL_ZONES`, `PL_ZCOLS`, `PL_ZLEVELS`), mã vị trí `F1-01-T2` = dãy F1, cột 01, tầng 2. Mỗi ô 1 pallet như kệ. Vị trí thật: trước phòng họp (F1, F2) và một phần văn phòng (F3–F5), giữa có lối đi; dãy chạy bắc–nam, **cột 01 ở đầu phía racking** (sát lối đi chính xe nâng).
  - **Khu R0 bỏ hẳn**: `plLoc_` từ chối R0 (không cất/chuyển vào được). Pallet còn ở R0 hiện ở nút **R0 cũ** trên Sơ đồ kệ (chỉ khi còn), dùng tab Chuyển để đưa sang vị trí mới; lấy ra vẫn được.
  - Kệ **R1–R4** là 4 làn ở góc dưới bên phải bản vẽ: R1 sát tường phải (Sữa, nước ép), sang trái R2, R3, R4 (Mì & hàng khô). Cột 01 ở đầu phía lối đi chính (anh John xác nhận 05/12/2026).
  - `plMap` trả thêm `zones`, `zcols`, `zlevels`; giao diện có giá trị mặc định nếu máy chủ cũ chưa gửi.
  - Sơ đồ kệ mở đầu bằng **Tổng hợp** (`plOverview`, SVG theo tọa độ bản vẽ): khu A, kho mát, kho đông, tập kết xuất, phòng, văn phòng, lối đi chính, racking B/C/D (chỉ vẽ, không quản lý pallet), kệ R1–R4 và khu F với khối chồng theo tầng. Bấm kệ R hoặc khu F để mở chi tiết (`data-plgo`, không dùng `data-go` vì `data-go` là điều hướng màn hình chung). Điện thoại: sơ đồ rộng tối thiểu 640px, cuộn ngang, tự cuộn sang phải.
  - **Lấp đầy kho** (giao diện `04/12/2026-h`, theo anh John): khung đầu Sơ đồ kệ tính tổng = kệ R1–R4 chỉ tầng 2 trở lên (96 chỗ) + khu sàn F1–F5 **đủ cả tầng 1** (100 chỗ) = 196, kèm 2 thanh con Kệ / Sàn và số từng kệ, từng dãy F.
  - Nút **Sàn F**: 3D (`plZone3D`, SVG thuần, phép chiếu xiên; phòng họp sau F1–F2, văn phòng sau F3–F5) hoặc **Lưới** (5 lưới cột × tầng như kệ), lựa chọn lưu ở `annt_pl3d`. Ô tìm làm mờ pallet không khớp, chấm vàng pallet khớp.
- **Pallet: tỷ lệ lấp đầy kệ** (giao diện `04/12/2026-e`, chỉ sửa giao diện, máy chủ giữ nguyên): đầu tab Sơ đồ có khung "Lấp đầy kệ" = số pallet / sức chứa và %, kèm thanh màu (xanh < 75%, cam 75–89%, đỏ ≥ 90%) và số từng kệ. **Chỉ tính 4 kệ R1–R4, chỉ tầng 2 trở lên** (tầng 1 dành cho soạn hàng), không tính sàn R0 (theo anh John). Sức chứa = số kệ × số cột × (số tầng − 1) = 96 ô.
- **Đổi tên, ẩn Đơn Tết, KPI giao hàng** (giao diện `04/12/2026-i`, chỉ sửa giao diện, máy chủ giữ nguyên):
  - Ô "Chứng từ chờ hoàn trả" đổi tên thành **Quản lý chứng từ** (mã màn hình vẫn là `docs`).
  - **Ẩn Lên đơn Tết và Đơn Tết đã gửi**: hằng `HIDDEN_VIEWS` trong `index.html` bỏ 2 ô khỏi trang chủ, mở bằng link `#tetnew`/`#tetlist` thì về trang chủ. Quyền, dữ liệu `DonTet` và hàm máy chủ giữ nguyên; muốn mở lại thì xóa mã khỏi `HIDDEN_VIEWS`.
  - **KPI giao hàng (Đơn của tôi)**: `getMyDelivery` vốn đã đếm **mọi mã** quét "Đã giao" trong Log Detail, kể cả mã không phải đơn bán (`AFFTO…`, `RWHTO…`). Không trùng: mỗi mã chỉ đếm 1 lần trong tháng (`seen[key_(code)]`, không phân biệt hoa thường) và màn hình quét chặn quét lại cùng trạng thái (`SCAN_ALLOW_DUPLICATE = false`). Giao diện ghi "Hàng marketing/sample/TFO" ở cột Khách hàng cho mã `xxxTO…` không có trong BC Giao hàng.

**Thay đổi ngày 03/12/2026**

- **Trạm in luôn đăng nhập, tem không còn chữ "Ân Nam Nha Trang"** (giao diện `04/12/2026-a`, máy chủ `2026-12-04a`, không có sheet/cột mới, không cần `setup()`):
  - Tài khoản vai trò `tramin` có phiên **365 ngày** (`STATION_SESSION_DAYS`, `sessHours_`), tự gia hạn mỗi lần trạm hỏi lệnh. Người dùng thường vẫn 8 giờ. An toàn vì tài khoản trạm chỉ gọi được `STATION_FUNCS`. Muốn đăng xuất máy trạm từ xa: đổi Trạng thái tài khoản trong sheet User sang ngừng hoạt động (có hiệu lực trong 5 phút).
  - `tsPrint` để trống tiêu đề trang (iframe và trang chính) lúc in, vì Chrome bật "Đầu trang và chân trang" sẽ in tên trang "Ân Nam Nha Trang" lên tem. Cách triệt để: trên máy trạm tắt "Đầu trang và chân trang" trong hộp thoại in của Chrome (cùng hồ sơ `C:\TramIn`), Chrome kiosk dùng lại thiết lập in lần trước.
  - Tem rã đông in **4 dòng**: "Ngày rã đông:" / ngày (đậm, to) / "HSD sau rã đông:" / ngày, canh giữa (theo anh John). Từ `04/12/2026-b`: chữ cách ngày 1 mm, 2 cụm cách nhau 2,6 mm, giãn dòng 1.05, cỡ ngày giữ 3,9 mm.
  - **Máy trạm tự cập nhật** (giao diện `04/12/2026-b`): trước đây màn hình Trạm in bị coi là "đang thao tác" nên chỉ hiện thanh Cập nhật, không ai bấm, máy trạm in mãi bản cũ (xem trước đúng mà in ra sai). Nay `checkUpdate` tự tải lại khi đang ở `tramin` và không in dở (`TS.busy`), trạm tự chạy lại nhờ `annt_ts_auto`. Kiểm tra mỗi 10 phút.
- **Sửa lỗi "Bạn không thể đặt định dạng số của các ô trong một cột đã nhập" khi lưu user** (máy chủ `2026-12-03c`, giao diện giữ nguyên): sheet User ở dạng Bảng có cột định kiểu, Sheets tự đổi định dạng khi ghi ngày (`new Date()`, ngày sinh `25/12`) nên báo lỗi. Mọi lệnh ghi sheet User (`adminSaveUser`, `adminResetPassword`, `changePassword`, `setDob_`) đi qua `userWrite_`: gặp lỗi đó thì ghi lại dạng văn bản (`'...`), vẫn lỗi thì ghi từng ô và báo đúng ô cần sửa loại cột.
- **Pop-up Yêu cầu thu nợ và Bàn giao chứng từ khi mở app** (giao diện `03/12/2026-c`, máy chủ `2026-12-03b`, sheet `Hand Over` thêm cột L **Đã nhận lúc**, máy chủ tự thêm cột ở lần gọi đầu, không bắt buộc chạy `setup()`):
  - Thứ tự pop-up ở trang chủ: sinh nhật → lời nhắn → yêu cầu thu nợ → bàn giao chứng từ (`runPopups`, `HOME_POPS`). Mỗi pop-up hiện 1 lần mỗi lần mở app (sessionStorage `annt_askpop_<user>`, `annt_hopop_<user>`), có nút **Để sau** và **Chi tiết**.
  - Hàm mới `homeRemind(token)` (gọi song song với `bdHome`): `asks` = đơn trạng thái "Yêu cầu thu nợ" của chính sale (`debtMine_`, gồm cả đơn được giao ở cột P Sale thu nợ), chỉ người có tính năng Công nợ và không phải kế toán/admin; `hos` = chứng từ giao cho mình chưa bấm Đã nhận. Chỉ đọc sổ, không đồng bộ BC.
  - Thu nợ: Chi tiết mở Công nợ chế độ Tất cả; bấm 1 đơn trong pop-up thì lọc đúng đơn đó. Pop-up còn nhắc đến khi đơn Hoàn thành.
  - Bàn giao: Chi tiết mở **Quản lý chứng từ**, khung mới "Chứng từ mới bàn giao cho tôi – chờ xác nhận" có nút **Đã nhận** từng chứng từ và **Đã nhận tất cả** (`hoAck(token, [{row, code}] | 'all')`, ghi cột L). Chưa bấm thì lần mở app sau nhắc lại. Chỉ nhắc bàn giao từ `HO_ACK_FROM` = 01/12/2026, bỏ qua dòng "Đã hoàn lại". Người giao thấy cột "Người nhận" (✔ Đã nhận lúc …) ở khung chứng từ đã giao. Số trên ô Chứng từ = đang giữ + chưa xác nhận.
- **Pallet: tab Lịch sử** (giao diện `03/12/2026-b`, máy chủ `2026-12-03a`, không có sheet/cột mới, không cần `setup()`): tab thứ 5 trong Quản lý pallet liệt kê mọi thao tác Cất / Thêm / Chuyển / Lấy ra trộn chung, mới nhất trước, nhóm theo ngày. Mặc định 3 ngày gần nhất, nút **Xem thêm 3 ngày trước**. Ô tìm lọc theo đúng 1 mã hàng (quét barcode, gõ mã hoặc tên rồi chọn gợi ý), khớp cả lần Chuyển của pallet nhiều mã. Bấm mã tem mở chi tiết pallet. Hàm mới `plHistory(token, {before, days, item})` đọc `Pallet Log` từ cuối sheet lên theo khối 400 dòng, gặp dòng cũ hơn mốc thì dừng (tối đa 2.000 dòng mỗi lần). Log không có cột batch nên lịch sử không hiện batch.
- **Công nợ: sửa ghi chú riêng ngay trong tab Đơn hàng** (giao diện `03/12/2026-a`, máy chủ giữ `2026-12-02a`, không cần cập nhật máy chủ, không cần `setup()`): cột Ghi chú riêng thành ô nhập, Enter hoặc rời ô là lưu qua `debtSaveNote` (dùng chung với tab Quản lý công nợ). Ô gắn theo **mã đơn** (`data-dxnote`), không theo số dòng, nên lọc lại hay tải lại không lưu nhầm đơn. Máy chủ ghi theo đơn + username người đăng nhập, nên mỗi người chỉ sửa được ghi chú của mình.

**Thay đổi ngày 02/12/2026**

- **Pallet: ô tìm ở Lấy ra chỉ tìm hàng đang trên kệ** (giao diện `02/12/2026-b`, chỉ sửa giao diện, máy chủ giữ nguyên): `pkShelfFind` tìm trong `PL.map.items` theo mã hàng, tên, batch, mã tem, vị trí; gõ nhiều chữ theo thứ tự nào cũng được, không dấu, `*` coi như dấu cách. Barcode quét được đổi sang mã hàng qua danh mục Barcode (nếu đã tải). Mỗi gợi ý hiện số pallet và tổng SL. Không còn chờ danh mục Barcode mới tìm được. Cất hàng vẫn tìm theo danh mục Barcode như cũ.
- **Công nợ: tab Đơn hàng hiện ghi chú riêng** (giao diện `02/12/2026-a`, máy chủ `2026-12-02a`, không cần chạy `setup()`): xem theo đơn có thêm cột cuối **Ghi chú riêng** (cũng có trong file Excel xuất ra). `debtOrders` trả `myNote` lấy qua `debtTalkStats_`, **chỉ ghi chú do chính người đang xem viết**, ghi chú của người khác không bao giờ gửi xuống máy. Xem theo khách hàng không có cột này.

**Thay đổi ngày 01/12/2026**

- **Công nợ: giao sale thu nợ cho đơn không có sale phụ trách** (giao diện `01/12/2026-a`, máy chủ `2026-12-01a`, không cần chạy `setup()`):
  - Sheet `Cong no` thêm cột P **Sale thu nợ** (máy chủ tự thêm cột và tiêu đề ở lần đồng bộ đầu). Cột D Sale phụ trách vẫn do đồng bộ BC ghi lại như cũ.
  - Kế toán/admin tick đơn → Gửi YC thu nợ: nếu có đơn **không có sale phụ trách**, app hiện hộp chọn sale (tài khoản vai trò sale đang hoạt động, `debtReport` trả `collectors`). `debtSetStatus(token, sos, 'ask', collector)` chỉ ghi cột P cho đơn không có sale. **Đơn đã có sale phụ trách thì không đổi được** (theo anh John). Đơn không có sale mà không chọn người thu thì máy chủ báo lỗi.
  - Sale thấy đơn của mình **và** đơn được giao thu (`debtMine_`), nhận thông báo, xem tệp, nhắn tin như đơn của mình. Lọc theo sale, xuất Excel, tab Đơn hàng tính theo `debtSale_` (sale phụ trách, không có thì sale thu nợ). Bảng hiện nhãn "thu nợ" cạnh tên sale được giao, và "Chưa có sale" (chỉ kế toán thấy).

**Thay đổi ngày 29/11/2026**

- **1 pallet chứa nhiều mã hàng** (giao diện `29/11/2026-a`, máy chủ `2026-11-29a`, không có sheet/cột mới, không cần chạy `setup()`):
  - Sheet `Pallet` ghi **mỗi mã hàng + batch là 1 dòng**, nhiều dòng cùng Mã tem và cùng vị trí. Trạng thái "Đã lấy hết" tính theo từng dòng.
  - Cất hàng: nút "➕ Thêm mã khác vào pallet" đưa mã đang nhập vào danh sách, bấm Cất hàng gửi cả danh sách (`plPutaway` nhận `lines: [{item,name,batch,qty}]`, vẫn nhận kiểu cũ 1 mã). Cùng mã + batch thì cộng dồn.
  - Quét tem của pallet **đang trên kệ** ở Cất hàng → chế độ **Thêm hàng** vào pallet đó, giữ nguyên vị trí (ô Vị trí ẩn). Thao tác ghi Pallet Log là `THEM`.
  - Chuyển: chuyển mọi dòng của tem, ghi 1 dòng log (cột Mã hàng gộp các mã).
  - Lấy ra: `plPick` nhận `item` + `batch`. Pallet nhiều mã thì app hiện danh sách mã trên pallet để chọn. Lấy hết 1 mã thì pallet vẫn trên kệ (`lineDone`, `rest`), lấy hết mọi mã thì tem "Đã đóng" (`closed`).
  - Sơ đồ: ô có nhiều mã hiện kẻ sọc "N mã" + tổng số lượng; đếm pallet theo tem. `plInfo` trả thêm `lines`.

**Thay đổi ngày 27/11/2026**

- **Pallet: đồng bộ sơ đồ ngay cho mọi người, tên hàng lấy từ sheet Barcode** (giao diện `27/11/2026-d`, máy chủ `2026-11-27d`, không có sheet mới):
  - Mỗi lần Cất/Chuyển/Lấy ra, máy chủ đổi **mã phiên bản sơ đồ** (`pl_ver` trong CacheService). Máy đang mở màn hình Pallet hỏi `plPoll(ver)` mỗi 8 giây (và ngay khi quay lại app): mã không đổi thì chỉ nhận `{same:true}`, có đổi thì nhận sơ đồ mới và vẽ lại. Lệnh hỏi chỉ đọc cache, không đọc sheet.
  - Danh mục tên hàng của Pallet lấy bằng hàm mới `plProducts`: **chỉ sheet Barcode** (đọc 3 cột Item number / Bar code / Description), không gộp mã từ tồn kho. Máy chủ lưu cache 30 phút (`pl_prod_v1`, chia nhỏ), máy người dùng lưu `annt_plcat` 12 giờ. Màn hình Pallet không còn gọi `getOpsMaster`. Gợi ý batch khi Cất hàng lấy từ các pallet cùng mã đang trên kệ.
- **Công nợ cho phép khách trả dư** (giao diện `27/11/2026-c`, máy chủ `2026-11-27c`): Đã thu được nhập lớn hơn Số tiền, sheet giữ đúng số Đã thu. **Không tự chuyển Hoàn thành** (kể cả thu đủ, thu thiếu hay trả dư): đơn vẫn mở để theo dõi, chỉ Hoàn thành khi kế toán tick chọn và bấm Hoàn thành. Cột Còn lại hiện chữ xanh "Trả dư …" (số âm trong Excel). Bấm Hoàn thành không ghi đè số trả dư.
- **Tăng tốc Quản lý pallet** (giao diện `27/11/2026-b`, máy chủ `2026-11-27b`, cùng bản với sửa batch kiểm kê, không có sheet mới):
  - Máy chủ lưu sơ đồ kệ vào CacheService (`pl_map_v1`, 10 phút), ghi lại ngay sau mỗi lần Cất/Chuyển/Lấy ra. Sửa tay sheet `Pallet` thì sơ đồ có thể chậm cập nhật tối đa 10 phút.
  - `plPutaway`/`plMove`/`plPick` trả luôn sơ đồ mới (`map`), giao diện không gọi `plMap` lần hai.
  - `plInfo` và `plTemRow_` tìm bằng TextFinder, không đọc cả sheet `Pallet Log` / `Tem pallet`. Lịch sử tối đa 50 dòng gần nhất.
  - Bỏ định dạng cột sheet `Pallet` ở mỗi lệnh gọi (chỉ làm trong `setup()`). `appSheet_` mở file app 1 lần mỗi lệnh.
  - Giao diện: vẽ ngay sơ đồ đã lưu trên máy (`annt_plmap_<user>`) và danh mục hàng đã lưu (`annt_plmaster`, 12 giờ), rồi tải bản mới song song ở nền, không che màn hình. Bấm vào pallet trên sơ đồ mở chi tiết ngay, lịch sử tải sau.

**Thay đổi ngày 24/11/2026**

- Tính năng **Quản lý pallet** (giao diện `24/11/2026-b`, máy chủ `2026-11-24b`): màn hình `pallet` gồm Sơ đồ kệ, Cất hàng, Chuyển, Lấy ra (FEFO). Sheet mới `Pallet`, `Pallet Log` → chạy `setup()` một lần. Chi tiết ở mục 5.8.
- Tính năng **In tem** (giao diện `24/11/2026-a`, máy chủ `2026-11-24a`): màn hình `intem` gửi lệnh in, màn hình `tramin` chạy trên máy tính cạnh máy in tem Xprinter XP-TT426B. Sheet mới `Lenh in`, `Tem pallet` → chạy `setup()` một lần. Chi tiết ở mục 5.7.

**Thay đổi ngày 23/11/2026**

- PR #1 (đã merge): đưa `Code.gs` vào `apps-script/src/`, chuyển toàn bộ ID file/thư mục Drive sang Script Properties.
- PR #2 (đã merge): thêm `icon-192.png`, `icon-512.png` theo logo chính thức.
- PR #3 (đã merge): thêm tài liệu `CLAUDE.md` này.
- PR #4 (đã merge, giao diện `23/11/2026-d`): service worker `sw.js` để app mở được khi mất mạng.
  - `index.html`, `config.js`, `manifest.json`: tải mạng trước (chờ tối đa 6 giây), mất mạng hoặc mạng chậm thì mở bản đã lưu. Cơ chế tự cập nhật `APP_VER` vẫn chạy như cũ, **không cần sửa `sw.js` mỗi lần sửa `index.html`**.
  - Font Google và thư viện CDN được lưu sau lần tải đầu.
  - Lệnh gọi máy chủ (POST) và lệnh kiểm tra phiên bản (`?vc=`) không đi qua bộ nhớ đệm, nên hàng đợi quét QR và kiểm kê vẫn như trước.
  - Mất mạng vẫn vào được app bằng tài khoản dùng gần nhất (lưu trong `annt_last_user`), có mạng lại thì tự kiểm tra lại phiên.
  - Muốn xóa sạch bộ nhớ đệm cũ trên máy người dùng thì đổi tên `CACHE` trong `sw.js`.

---

## 1. Mục đích

Web app nội bộ cho chi nhánh **Ân Nam Group – Nha Trang** (FMCG). App gom các công cụ trước đây nằm rời rạc (web app Giao hàng, web Quét QR, Operation/Kiểm kê, DashboardCheck) vào **một ứng dụng duy nhất**, dùng được trên điện thoại và máy tính:

- Theo dõi **giao hàng** từ lúc xuất kho đến khi giao thành công và hoàn chứng từ.
- **Quét mã QR/Barcode** để ghi trạng thái đơn, không phải nhập tay.
- **Kho:** kiểm kê, báo cáo hủy hàng, soạn hàng và chụp ảnh soạn hàng.
- **Công nợ:** nhắc thu theo hạn thanh toán, trao đổi giữa Kế toán và Sale.
- **Lịch giao hàng** theo tuyến và xe, tuyến ưu tiên trong ngày.
- **Gắn kết nội bộ:** thông báo, lời nhắn, chúc mừng sinh nhật.
- **Lên đơn hàng Tết** theo chương trình (Scheme) cho Sale.

---

## 2. Kiến trúc kỹ thuật

| Thành phần | Nơi đặt | Ghi chú |
|---|---|---|
| **Máy chủ** – `Code.gs` | Apps Script gắn file Google Sheet **"AN NAM NHA TRANG"**. Bản lưu trong repo: `apps-script/src/Code.gs` | Triển khai dạng Web app. Mọi lệnh đi qua `doPost` (API dạng JSON `{ fn, args }` → `{ ok, data, error }`) |
| **Giao diện** – `index.html` | **GitHub Pages** (cùng `config.js`, `manifest.json`, `icon-192.png`, `icon-512.png`) | Gọi máy chủ bằng `fetch` POST (chờ tối đa 45 giây). Cài được lên màn hình chính như một ứng dụng (PWA) |
| **File app** | Script Property `APP_SS_ID` | User, Scheme, DonTet, Kiểm kê, Công nợ, Thông báo… |
| **File dữ liệu giao hàng** | Script Property `DATA_SS_ID` | BC Giao hang, BCGH Data, AFF/AGM/AKD, Orders, Log Detail, Hoan chung tu |
| **Ảnh soạn hàng (BCS)** | Script Property `BCS_FOLDER_ID` (thư mục Drive) | Tự tạo thư mục con theo tháng |
| **Tệp đính kèm công nợ** | Script Property `QLCN_FOLDER_ID` (thư mục "QL Cong no") | |
| **Barcode sản phẩm** | Script Property `OPS_BARCODE_SS` | File TRỢ LÝ CS, sheet Barcode |
| **File tồn kho import** | Script Property `STOCK_FOLDER_ID` (thư mục Drive) | Admin nhập tồn kho |
| **BC hủy hàng** | Script Property `WRITE_OFF_SS` | Sheet Write-off |
| **Ảnh lời chúc sinh nhật** | Thư mục "Ân Nam – Sinh nhật (ảnh lời chúc)" | `setup()` tự tạo, ID lưu trong thuộc tính `BD_FOLDER_ID` |

**ID không nằm trong code.** 7 khóa `APP_SS_ID`, `DATA_SS_ID`, `OPS_BARCODE_SS`, `STOCK_FOLDER_ID`, `WRITE_OFF_SS`, `QLCN_FOLDER_ID`, `BCS_FOLDER_ID` phải được cài trong **Apps Script → Cài đặt dự án (⚙) → Thuộc tính tập lệnh**. Thiếu khóa nào thì nhật ký thực thi báo `Thiếu Script Property "..."`. Giá trị thật chỉ xem trong Apps Script, không chép vào repo.

**Thông số chính trong Code.gs**

- `SESSION_HOURS = 8`: phiên đăng nhập giữ 8 giờ kể từ lần thao tác cuối. Riêng tài khoản Trạm in (`tramin`) giữ 365 ngày (`STATION_SESSION_DAYS`). Mật khẩu được băm `sha256` kèm salt, 500 vòng.
- `CS_EMAIL = cs.nhatrang@annam-group.com`: nhận đơn Tết.
- `VAT_RATE = 0.08`, `SALES_AMT_FACTOR = 1.08`: số tiền nợ gần đúng = Sales amount × 1.08.
- `DEBT_START_DATE = 2026-11-01`: công nợ chỉ tính đơn giao từ ngày này. `DEBT_SYNC_MIN = 10`: tự đồng bộ tối đa 10 phút một lần.
- Kiểm tra máy chủ còn chạy không: mở `<link /exec>?ping=1`.

**Tự cập nhật phiên bản**

- Trong `index.html` có 2 dòng `APP_VER` và `NEED_SERVER`.
- Khi mở app, hoặc quay lại app ở trang chủ, app so phiên bản trên máy với file `index.html` mới nhất trên GitHub. Khác thì **tự tải lại**. Nếu người dùng đang thao tác thì hiện thanh "🔄 Đã có phiên bản mới – Cập nhật" để họ bấm. Ngoài ra cứ 10 phút app tự kiểm tra một lần.
- Khi Quản trị viên đăng nhập mà máy chủ cũ hơn `NEED_SERVER`, app hiện cảnh báo "⚠ Máy chủ chưa cập nhật".

---

## 3. Màn hình và chức năng

### 3.1 Trang chủ

- Lời chào và lưới biểu tượng lớn (khoảng 3 ô mỗi hàng trên điện thoại), màu xanh rêu theo logo.
- **Lịch hôm nay** (vuốt sang để xem ngày mai): mọi người đều thấy, trừ nhân viên giao hàng.
  - Hiện tuyến theo xe và các **tuyến ưu tiên**, có nhãn nghiêng ghi tên người phụ trách.
  - Nhân viên giao hàng thấy **kế hoạch của riêng mình**: xe máy hay xe tải, tuyến ưu tiên, buổi sáng hay buổi chiều.
- **Thẻ Sinh nhật**: chỉ hiện vào ngày có người sinh nhật.
- **Thẻ "✉️ Thông báo & lời nhắn"**: hiện vào các ngày khác.
- Nhóm ô **Chung**, nhóm **Công việc của tôi** (theo tính năng được cấp) và nhóm **Tài khoản** (Quản trị, Cài đặt, Cài ứng dụng).
- **Chuông thông báo** 🔔: kiểm tra 60 giây một lần, có âm thanh khi mở app. Bấm vào một thông báo thì mở thẳng đến đơn hoặc bài liên quan.

### 3.2 Danh sách màn hình

| Mã | Màn hình | Chức năng chính |
|---|---|---|
| `bc` | **Báo cáo giao hàng** | Lọc theo ngày/Dept/Sale. Nhóm theo trạng thái: Chưa xác nhận, Đang soạn, Đang giao, Đã giao, Hủy… |
| `update` | **Yêu cầu kiểm tra** | Đơn cần cập nhật hoặc kiểm tra dữ liệu (từ DashboardCheck cũ) |
| `lookup` | **Tra cứu đơn hàng** | Tìm theo SO, PO hoặc tên khách hàng |
| `troly` | **Trợ lý** (sale, manager, admin, từ 15/12/2026) | Khách 1 tuần / 2 tuần / 1 tháng chưa đặt hàng, dựng sẵn 7:30 sáng |
| `bank` | **Thông tin tài khoản** | Thông tin tài khoản ngân hàng để gửi khách |
| `schedule` | **Lịch giao hàng** | Lịch tuần theo xe và tuyến. Admin sửa lịch và gán người phụ trách tuyến ưu tiên |
| `scan` | **Quét mã QR** | Nút: Xuất hàng / Giao hàng / Hoàn chứng từ / Bàn giao chứng từ (xem mục 5) |
| `waiting` | **Đơn chờ giao** | Đơn đã xuất kho, đang chờ giao |
| `mine` | **Đơn của tôi** | Đơn nhân viên giao hàng đã giao, KPI theo loại xe, ngày hoàn chứng từ |
| `docs` | **Quản lý chứng từ** (trước 04/12/2026 tên là Chứng từ chờ hoàn trả) | Mọi nhân viên: chứng từ đang giữ hoặc được bàn giao |
| `kiemke` | **Kiểm kê** | Đếm theo vị trí, nhiều đợt kiểm kê song song, nhận khu vực, đếm lại |
| `huyhang` | **BC Hủy hàng** | Ghi nhận hàng hủy (Write-off) |
| `soanhang` | **Soạn hàng** | Soạn theo đơn và batch, xác nhận, lịch sử soạn |
| `bcsoan` | **Báo cáo soạn hàng** | Chụp ảnh đơn đã soạn bằng camera trong app, gắn vị trí CCTV, tìm lại ảnh |
| `congno` | **Công nợ** | 4 tab: Nhắc thu nợ / Khách hàng / Đơn nợ cũ / Đơn hàng (xem mục 5.4) |
| `tetnew` / `tetlist` | **Lên đơn hàng Tết / Đơn Tết đã gửi** (**đang ẩn** từ 04/12/2026, `HIDDEN_VIEWS`) | Lên đơn theo Scheme (GT/MTI), tự tính khuyến mãi, gửi email cho CS |
| `msg` | **Lời nhắn** | Hộp thư / Đã gửi / Soạn lời nhắn nhiều người nhận, thông báo toàn bộ (Admin) |
| `bday` | **Sinh nhật** | Bài đăng sinh nhật, dòng thời gian lời chúc kèm ảnh, bảng tin 60 ngày |
| `admin` | **Quản trị** | Người dùng (vai trò, tính năng riêng, phạm vi dữ liệu, ngày sinh, đặt lại mật khẩu), đợt kiểm kê, nhập tồn kho, CCTV |
| `intem` | **In tem** | 3 loại tem: Rã đông 35×22 (3 tem/hàng, 2 hàng/trang), Tem pallet 50×50 (mã ngẫu nhiên → QR), Tùy chỉnh 50×50 (3 phần 50/20/30% hoặc 1 ô). Xem trước, Lệnh in của tôi (đếm ngược 5 phút, Hủy) |
| `tramin` | **Trạm in tem** | **Không có ô trên trang chủ** (từ giao diện `25/11/2026-c`), chỉ mở bằng link `<link app>#tramin` trên máy tính cạnh máy in: hỏi lệnh mỗi 5 giây, in thẳng (Chrome `--kiosk-printing`), căn khổ giấy, **Xoay trang in** 0/90/270/180° cho từng cuộn (lưu trong `annt_ts_cfg.rot`, từ `25/11/2026-d`), In thử |
| `pallet` | **Quản lý pallet** | Sơ đồ **Tổng hợp** theo bố trí kho thật, kệ R1–R4 (8 cột × 4 tầng) và khu sàn F1–F5 (4 cột × 4 tầng, xem **3D** hoặc lưới), tô màu theo mặt hàng (pallet nhiều mã kẻ sọc), lọc bằng `*`. 1 pallet chứa được nhiều mã hàng. Cất hàng, Chuyển vị trí, Lấy ra theo FEFO, **Sửa hàng** trên pallet. Tra mã tem xem lịch sử. Tab **Lịch sử** xem mọi biến động theo thời gian, lọc theo mã hàng |
| `csassist` / `csorder` / `csslip` | **Hỗ trợ tạo đơn / Xử lý đơn hàng / Phiếu giao hàng** (Trợ lý CS, từ 05/12/2026) | Giao diện bản cũ trong `cs.html`: bán đơn theo lịch sử khách (thường/Tết), import đơn Vinpearl/Marriott/Excel, dò mã, fill batch theo tồn kho import, xuất CSV WMS/Excel, **Kiểm tra & Confirm ĐH** (đối chiếu PO gốc, xuất file confirm, từ 07/12/2026), in manual picking list, tạo/sửa/in phiếu giao hàng và biên bản bàn giao vận chuyển |
| `settings` | **Cài đặt** | Tài khoản, đổi mật khẩu, ngày sinh của tôi, phiên bản giao diện và máy chủ, đăng xuất |

### 3.3 Hiển thị trên điện thoại

- Bảng nhiều cột luôn **cuộn ngang được**.
- **Danh sách đơn hàng** (BC giao hàng, Yêu cầu kiểm tra, Tra cứu, Đơn chờ giao, Đơn của tôi) hiện **dạng thẻ** khi màn hình hẹp hơn 720px:
  - **Số SO** to, màu xanh, nằm đầu thẻ. **Tên khách hàng** in đậm ngay dưới.
  - Dưới cùng là Ngày ĐH, PO, Ngày giao, NV thực hiện và **Hoàn chứng từ**: ✔ kèm ngày nếu đã hoàn, "Chưa hoàn" nếu chưa.
- **Bảng công nợ** gọn còn 10 cột. Cột Khách hàng **cố định bên trái** khi kéo ngang.
- Sau khi tải lại trang, app quay về đúng màn hình đang xem (lưu trong `annt_view`).
- Không hiển thị vai trò hay thông tin kỹ thuật cho người dùng thường.

---

## 4. Cấu trúc Google Sheet

### 4.1 File app "AN NAM NHA TRANG" (`APP_SS_ID`)

| Sheet | Cột / Nội dung |
|---|---|
| **User** (đang ở dạng *Bảng* Bảng_1) | Username · Role · Tên nhân viên · Email · Mật khẩu · Salt · Trạng thái · Đổi MK lần cuối · Tính năng riêng · Phạm vi dữ liệu · **Ngày sinh** (cột K, dd/MM, kiểu văn bản) |
| **Scheme** | Chương trình khuyến mãi Tết (GT/MTI) |
| **DonTet** | Mã đơn · Thời gian gửi · Username · Nhân viên · Nhóm KH · Mã KH · Tên KH · Ngày giao · Ghi chú · STT · Loại dòng · Mã hàng · Mô tả · Chương trình… |
| **Stock / Stock Kiem ke / Ton kho Kiem ke** | Tồn kho làm căn cứ kiểm kê. `Ton kho Kiem ke` có thêm cột **Mã đợt** (gộp mọi đợt) |
| **Chi tiet Kiem ke** | Mã đợt · Thời gian · Username · Nhân viên · Vị trí · Lần đếm · Barcode · Mã hàng · Tên hàng · Batch number · Số lượng |
| **BC Kiem ke** | Báo cáo kiểm kê: **mỗi đợt một khối** trong cùng một sheet |
| **KK Cache** | Bộ nhớ tạm (JSON chia nhỏ) giúp mở kiểm kê nhanh |
| **TFO / Order / Lich su soan hang** | Soạn hàng: Khách hàng · Item · Product · Batch · SL đặt · Đã soạn · Còn lại. Lịch sử thao tác soạn |
| **BC Soan hang** | Thời gian · Username · Nhân viên · Mã đơn · Hình thức · Số ảnh · ID ảnh · Link ảnh · Vị trí CCTV · Ghi chú |
| **CCTV** | Mã CCTV · Vị trí · Ghi chú |
| **Hand Over** | Thời gian · Người thao tác · Giao từ (username/tên) · Giao cho (username/tên) · Mã chứng từ · Yêu cầu hoàn lại · Trạng thái · Hoàn lại lúc · Ghi chú · **Đã nhận lúc** (cột L, người nhận bấm Đã nhận) |
| **Cong no** (sổ theo dõi, 17 cột) | Mã đơn · Mã KH · Tên KH · Sale phụ trách · Payment term · Ngày giao · Số tiền · Nguồn số tiền · Hạn thu · Ngày nhắc · Trạng thái · Cập nhật bởi · Cập nhật lúc · Ghi chú · Đã thu · **Sale thu nợ** (chỉ cho đơn không có sale phụ trách) · **YC thu nợ lúc** (cột Q, mốc nhắc quá hạn) |
| **KH Cong no** | Customer Account · Customer Name · Invoice account · Sales in charge · Payment term · Balance due (tự tính) · Cập nhật lúc/bởi |
| **Don no phai thu** | Đơn nợ cũ trước 01/11/2026 do kế toán import: Mã đơn · Mã KH · Tên KH · Sale · Ngày giao · Số tiền · Ghi chú · Thêm lúc/bởi |
| **So tien thuc te** | Mã đơn · Số tiền thực tế · Cập nhật bởi · Cập nhật lúc |
| **Cong no trao doi** | Thời gian · Mã đơn · Loại (lời nhắn / ghi chú riêng / tệp) · Username · Người · Nội dung · File ID · Tên file · Kiểu file |
| **Thong bao** | Thời gian · Người nhận · Loại (`ask` / `msg` / `bd` / `late` nhắc quá hạn) · Mã đơn · Nội dung · Người gửi · Đã đọc · Đọc lúc |
| **Loi chuc** | Thời gian · Mã bài (`BD-<username>-<năm>`) · Username · Người gửi · Nội dung · ID ảnh |
| **Loi nhan** | Thời gian · Mã (`MSG-…`) · Loại (Thông báo / Lời nhắn) · Người gửi · Tên người gửi · Người nhận (`*` = tất cả) · Tên người nhận · Nội dung |
| **Loi nhan da xem** | Mã · Username · Thời gian |
| **Lenh in** | Mã lệnh (`IN-yyMMddHHmmss-nnn`) · Gửi lúc · Username · Người gửi · Loại tem (Rã đông / Pallet / Tùy chỉnh) · Khổ · Số tem · Nội dung (JSON) · Hạn in · Trạng thái (Chờ in / Đang in / Đã in / Đã hủy / Lỗi) · Trạm in · Nhận lúc · In lúc · Ghi chú |
| **Pallet** (mỗi mã hàng + batch trên pallet là 1 dòng; pallet nhiều mã có nhiều dòng cùng Mã tem) | Mã tem · Mã hàng · Tên hàng · Batch · HSD (dd/MM/yyyy) · SL cất · SL còn · Kệ · Cột · Tầng · Vị trí (`R2-05-T3` / `F1-01-T2`; `R0-03` là khu cũ đã bỏ) · Trạng thái (Trên kệ / Đã lấy hết) · Cất lúc · Cất bởi · Cập nhật lúc · Đóng lúc · Ghi chú |
| **Pallet Log** | Thời gian · Username · Nhân viên · Thao tác (CAT / THEM / CHUYEN / LAY / LAY_HET / SUA) · Mã tem · Mã hàng · Từ vị trí · Đến vị trí · SL thay đổi · SL còn · reqId |
| **Tem pallet** | Mã tem (`P-` + 6 ký tự, bỏ 0/O/1/I/5/S/8/B) · Lệnh in · Ngày tạo · Trạng thái (Chưa dùng / Đã hủy (không in); sau này tính năng Pallet ghi Đang dùng / Đã đóng) · Dùng lúc · Đóng lúc |

**Thuộc tính Script (PropertiesService):** `SCHEDULE_JSON` (lịch giao hàng), `KK_CAMPAIGNS` (các đợt kiểm kê), `KKLC_*`, `DEBT_SYNC_AT`, `BD_FOLDER_ID`, các khóa chống ghi trùng.

### 4.2 File dữ liệu giao hàng (`DATA_SS_ID`)

| Sheet | Vai trò |
|---|---|
| **BC Giao hang** | Báo cáo chính. Created date and time · Sales order · Customer requisition · Customer account · Customer name · Sales responsible · Dept · Status · Delivery Status · Delivery date · Delivery man · **Document** (ngày hoàn trả chứng từ). Dòng của người khác bị che bằng `***` |
| **BCGH Data** | Dữ liệu gốc của báo cáo |
| **AFF / AGM / AKD / Orders** | Lấy **Sales amount** theo tiền tố mã đơn: AFF… → AFF · AGM… → AGM · RWH… → AKD |
| **Log Detail** | Log quét: A thời gian · B user · C mã · D ghi chú · E trạng thái · F người thực hiện |
| **Hoan chung tu** | A ngày · B Sales order · C ghi chú |

**Quy ước ngày:** cột **ngày tạo đơn là kiểu Mỹ mm/dd/yyyy**, cột **ngày giao là kiểu Việt dd/mm/yyyy**. Code đọc mỗi cột theo đúng định dạng của nó, không tự đoán.

---

## 5. Quy trình nghiệp vụ

### 5.1 Giao hàng và chứng từ

```
Đặt đơn → Soạn hàng (+ chụp ảnh BC soạn hàng)
       → Quét XUẤT  → "Đang giao"     (Log Detail)
       → Quét GIAO  → "Đã giao"       (Log Detail) → vào sổ Công nợ
       → Quét HOÀN CT → "Hoàn chứng từ" (Hoan chung tu) → cột Document của BC
       ↔ Quét BÀN GIAO → chuyển chứng từ giữa nhân viên (Hand Over)
```

- Quét một đơn thì hiện 2 nút chọn. Màn hình quét dùng thư viện qr-scanner kết hợp vòng đọc barcode. **Không sửa phần nhận diện mã** vì đang chạy ổn.
- Camera tắt khi đóng cửa sổ quét. Sau mỗi lần lưu, app quay lại màn hình quét.
- Mỗi lệnh ghi mang một mã yêu cầu riêng (`reqId`), nên mạng chập chờn gửi lại cũng không bị ghi trùng.

### 5.2 Báo cáo soạn hàng (BCS)

- Chụp ảnh trực tiếp bằng camera trong app. Ảnh được nén rồi lưu vào thư mục Drive theo tháng, kèm vị trí CCTV. Chỉ Admin và Thủ kho được ghi.
- Tìm lại theo mã đơn. Ảnh đã xóa trên Drive thì không hiện nữa.
- Chế độ ghi nhận "CCTV" vẫn dùng được khi mạng yếu.

### 5.3 Kiểm kê

1. **Admin tạo đợt**: nhập tồn kho → `Ton kho Kiem ke` (cột Mã đợt). Hai đợt tạo trong cùng giây được thêm hậu tố `-2`.
2. Nhân viên thấy **mọi đợt đang mở** và tự chọn đợt.
3. Bắt buộc **quét hoặc nhập vị trí** trước khi đếm.
   - **Batch khi đếm** (từ 27/11/2026) chỉ lấy từ **tồn kho kiểm kê của đợt** (file mục 2 lúc tạo đợt, sheet `Ton kho Kiem ke` theo Mã đợt) qua hàm `kkBatches`, **không** lấy từ tồn kho tổng (mục 1, sheet `Stock`). Mục 1 vẫn dùng cho Hủy hàng. Mã không có trong tồn kiểm kê của đợt thì nhập batch tay.
4. **Nhận** vị trí hoặc mã hàng để đếm: giữ 15 phút, tự nhả khi thoát. Mã đang có người khác đếm sẽ bị ẩn với người còn lại.
5. Lưu số đếm vào **hàng đợi trên máy** (`annt_kkq_<user>`), app tự gửi lên lại khi mạng có trở lại. Danh sách tự làm mới mỗi 20 giây.
6. Đếm lại: danh sách chỉ ghi số lượng, dùng dữ liệu tạm cho nhanh. Mã người khác đã đếm lại thì tự ẩn.
7. **Thủ kho chốt đợt** → ghi một khối báo cáo vào `BC Kiem ke`. Admin có thể **mở lại** đợt.
8. **Quét liên tục** (giao diện `23/11/2026-e`): ô "Hình thức nhập" chọn giữa *Nhập từng mã* (cách cũ) và *⚡ Quét mã liên tục* (ghi chú "+1 sau mỗi lần quét mã thành công"). Vẫn bắt buộc chọn đợt đang mở và có Vị trí.
   - Điện thoại: camera mở toàn màn hình, luôn chờ quét, nghỉ 1,5 giây sau mỗi lần đọc. Dùng lại `camStart`, không sửa phần nhận diện mã.
   - PC/tablet: con trỏ luôn ở ô quét (máy quét kiểu bàn phím, kết thúc bằng Enter). Chưa có Vị trí thì con trỏ ở ô Vị trí.
   - Mỗi lần quét đúng mã (khớp barcode hoặc mã hàng) = +1, batch mặc định **`Noexp`**. Sai mã thì kêu còi 2 tông (`beep('miss')`). Thẻ sản phẩm hiện 2 giây, 6 lần quét gần nhất (bấm ↶ Bỏ để xóa lần quét chưa lưu), nút Lịch sử quét mã.
   - **Không cộng dồn** (từ 25/11/2026, giao diện `25/11/2026-a`, máy chủ `2026-11-25a`): mỗi lượt quét là **1 dòng riêng SL 1** trong `Chi tiet Kiem ke`, cột Thời gian là đúng giờ quét của lượt đó (gửi qua `entries[].ts`, `kkSave` đọc bằng `scanTime_`), để xem lại thứ tự quét. Báo cáo kiểm kê vẫn cộng các dòng như cũ.
   - Các lượt quét được gom theo đợt + vị trí rồi đưa vào **cùng hàng chờ** `annt_kkq_<user>` → `kkSave`, khi ngừng quét 15 giây, bấm Lưu ngay, đủ 40 lần, đổi màn hình hoặc ẩn app. Lịch sử quét lưu trên máy ở `annt_kkcs_<user>` (tối đa 2.000 lần).

### 5.4 Công nợ

**Đưa đơn vào sổ**

- Đơn **giao từ 01/11/2026** được đưa vào sổ `Cong no`. Đơn trước ngày đó thì kế toán import vào `Don no phai thu`.
- Khách có Payment term **000** bị loại khỏi báo cáo nhắc nợ.
- Đơn có ký tự thứ 4-5 của mã là **`TO`** (hàng sample marketing, VD `AFFTO…`) không đưa vào công nợ (từ 15/12/2026).

**Số tiền, theo thứ tự ưu tiên**

1. **Thực tế**: kế toán nhập.
2. **Danh sách nợ phải thu**: kế toán import.
3. **Sales amount × 1.08**: số tham khảo. **Không dùng Total amount** vì số trong báo cáo không đúng.

Đơn chỉ có số tham khảo thì phải nhập số chính xác trước khi nhập "Đã thu". Đã thu **được phép lớn hơn** Số tiền (khách trả dư): Còn lại âm, hiện "Trả dư …".

**Hạn thu** = ngày giao + Payment term (COD, TBD, N7, N15, N20).

**Trạng thái:** Chờ thu → **Yêu cầu thu nợ** (gửi thông báo cho Sale) → **Hoàn thành**, hoặc **Đã xóa khỏi danh sách**. Yêu cầu thu nợ quá 6 ngày chưa xong → mỗi ngày tự nhắc sale + tổng hợp cho kế toán/admin (từ 04/12/2026).

**Đơn không có sale phụ trách** (từ 01/12/2026): khi Gửi YC thu nợ, kế toán chọn sale thu nợ (cột P). Sale đó thấy và thu đơn như đơn của mình. Đơn đã có sale phụ trách thì không đổi người thu.

**Thao tác trên danh sách**

- Sửa số tiền, Đã thu, sau đó bấm **Lưu thay đổi**.
- Các nút theo thứ tự: Lưu thay đổi · Gửi YC thu nợ · Hoàn thành · Xóa khỏi danh sách.
- Mỗi đơn có 📎 tệp đính kèm (chụp ảnh, PDF, XML), **lời nhắn hai chiều** Kế toán ↔ Sale (Enter để gửi, 🕘 xem lịch sử) và **ghi chú riêng** chỉ người viết thấy.
- Tìm kiếm hỗ trợ `*` thay cho chuỗi bất kỳ. Xuất Excel được.

**Các tab:** Nhắc thu nợ · Khách hàng (dư nợ > 0, sửa hàng loạt, dán từ Excel) · Đơn nợ cũ · **Đơn hàng** (xem theo đơn hoặc theo khách; xem theo đơn có cột Ghi chú riêng của chính người xem, sửa được tại chỗ).

**Ngày giao:**

- Đọc theo định dạng cố định của từng cột.
- Ngày giao trong tương lai bị đánh dấu.
- Không đọc được ngày thì **không tự loại đơn** để tránh sót, mà ghi chú "cần kiểm tra".
- Tên khách hàng và Sale được làm mới từ BC mỗi lần đồng bộ, kể cả dòng bị che `***`.

### 5.5 Thông báo, lời nhắn, sinh nhật

**Lời nhắn**

- Thành viên chọn **1 hoặc nhiều người nhận**. Chỉ người được chọn mới thấy.
- **Chỉ Admin** được gửi **Thông báo đến toàn bộ** người dùng.
- Khi mở app có popup hiện các tin chưa xem. Bấm "Đã xem" thì lần sau không hiện nữa, bấm "Để sau" thì lần mở app sau hiện lại. Mở Hộp thư cũng tính là đã xem.
- Tab Đã gửi hiện số người đã xem, ví dụ "👁 Đã xem 1/2".

**Sinh nhật**

- Vào ngày sinh nhật, popup có pháo giấy hiện **mỗi ngày một lần trên mỗi máy**.
- Mọi người gửi lời chúc, kèm ảnh nếu muốn. Tất cả lời chúc nằm trong **một bài đăng** theo dòng thời gian, mới nhất ở trên.
- Người có sinh nhật nhận thông báo 🎂 khi có lời chúc mới.
- Không hiện danh sách sinh nhật sắp tới.

**Thứ tự popup khi mở app:** sinh nhật → lời nhắn → yêu cầu thu nợ (sale có đơn đang Yêu cầu thu nợ) → bàn giao chứng từ (chưa bấm Đã nhận, nhắc lại mỗi lần mở app).

### 5.6 Đơn hàng Tết

- Sale chọn nhóm khách hàng (GT/MTI), app tính khuyến mãi theo Scheme. Cùng một hàm tính khuyến mãi chạy ở cả máy chủ và giao diện.
- Gửi đơn → ghi vào `DonTet` và email cho CS.

### 5.7 In tem

```
Người dùng (intem) ── printRequest ──▶ sheet "Lenh in" (Chờ in, hạn = gửi + 5 phút)
Máy trạm (tramin) ── printNext mỗi 5 giây ──▶ nhận lệnh cũ nhất còn hạn (Đang in) ──▶ in ──▶ printDone (Đã in / Lỗi)
```

- **Quyền:** tính năng `intem` cho Thủ kho, Customer service, Admin, Kế toán. Tính năng `tramin` (Trạm in) cho Admin, hoặc gán riêng cho một tài khoản dùng trên máy trạm (Quản trị → Tính năng riêng).
- **Quy tắc 5 phút:** lệnh chưa in sau 5 phút tự chuyển "Đã hủy", không dồn lại. "Đang in" quá 3 phút mà trạm không báo lại → "Lỗi" (không in lại tự động để tránh in trùng). Lệnh tem pallet bị hủy thì mã tem của lệnh đó chuyển "Đã hủy (không in)".
- Số tem làm tròn lên cho đủ hàng (2 hoặc 3 tem/hàng), tối đa 200 tem/lệnh. Người dùng tự kiểm tra máy đang lắp đúng cuộn giấy, app chỉ nhắc khổ giấy.
- **Máy trạm:** cài driver Xprinter XP-TT426B làm máy in mặc định, tạo 2 khổ giấy 104×50 mm và 108×22 mm. Mở Chrome bằng `chrome.exe --kiosk-printing --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --user-data-dir="C:\TramIn" <link app>#tramin` (thu nhỏ Chrome, tắt màn hình vẫn in; Windows Sleep: Never), đăng nhập tài khoản có `tramin`, bấm Bắt đầu. Trạm nhớ trạng thái (`annt_ts_auto`), mở lại tự chạy. Căn khổ lưu ở `annt_ts_cfg`, tên trạm ở `annt_ts_name`.
- Mỗi hàng tem in thành 1 trang (`@page` = rộng trang × cao tem). QR tạo bằng thư viện `qrcode-generator@1.4.4` (jsDelivr), mã hóa đúng chuỗi mã nên màn hình quét hiện tại đọc được.
- Máy chủ chỉ đọc 400 dòng cuối của `Lenh in`. Khi không có lệnh mới, `printNext` chỉ ghi nhịp "còn sống" vào bộ nhớ tạm và đọc sheet tối đa 60 giây một lần.

---

### 5.8 Quản lý pallet

```
In tem pallet (5.7) → tem "Chưa dùng" → CẤT HÀNG (tem + mặt hàng + batch + số lượng + vị trí) → tem "Đang dùng", pallet "Trên kệ"
                                     → CHUYỂN (quét tem → quét vị trí mới)
                                     → LẤY RA (chọn hàng → gợi ý FEFO → quét tem → số lượng). Lấy hết → pallet "Đã lấy hết", tem "Đã đóng"
```

- **Quyền:** tính năng `pallet` cho Thủ kho và Admin (gán thêm qua Tính năng riêng).
- **Vị trí:** kệ R1–R4, mỗi kệ 8 cột × 4 tầng. Tem dán trên kệ chỉ có Kệ-Cột (`R2-05`), nhân viên bấm chọn tầng T1–T4, tầng đã có pallet bị khóa. Mỗi ô kệ chứa **1 pallet**. Khu sàn F1–F5 (từ 04/12/2026, thay khu R0 8 dãy đã bỏ): mỗi dãy 4 cột × 4 tầng (`F1-03-T2`; 5 cột đến 15/12/2026), tem trên dãy ghi `F1-03`, nhân viên chọn tầng, mỗi ô 1 pallet. Bố cục nằm trong hằng `PL_RACKS`, `PL_COLS`, `PL_LEVELS`, `PL_ZONES`, `PL_ZCOLS`, `PL_ZLEVELS` của `Code.gs`, vị trí trên sơ đồ tổng hợp trong `PL_OV_R`, `PL_OV_F` của `index.html`.
- **Tem:** chỉ nhận tem có trong sheet `Tem pallet` ở trạng thái "Chưa dùng". Tem đã dùng hoặc đã đóng không dùng lại.
- **Tìm hàng:** quét barcode, gõ mã, hoặc gõ tên có `*` (VD `*sua*hop`), không phân biệt dấu. Danh mục lấy từ **sheet Barcode** qua `plProducts` (không lấy từ tồn kho). Riêng **Lấy ra** chỉ tìm trong hàng đang trên kệ (mã, tên, batch, tem, vị trí; nhiều chữ theo thứ tự bất kỳ), từ 02/12/2026.
- **Nhiều mã trên 1 pallet** (từ 29/11/2026): Cất hàng nhập nhiều mã bằng nút "➕ Thêm mã khác vào pallet". Quét tem pallet đang trên kệ thì thêm hàng vào pallet đó tại chỗ. Lấy ra chọn đúng mã + batch trên pallet. Tem chỉ "Đã đóng" khi mọi mã trên pallet đã lấy hết.
- **Batch = HSD** (từ giao diện `25/11/2026-h`): màn hình Cất hàng chỉ có ô **Batch** (không còn ô HSD), nhãn **Số lượng** (không phải số thùng). Cột `HSD` trong sheet `Pallet` để trống với pallet mới.
- **Quét tem pallet mới** ở Cất hàng thì xóa trống mặt hàng, batch, số lượng để nhân viên nhập lại từ đầu.
- **FEFO:** danh sách pallet (từng dòng mã + batch) của mặt hàng xếp theo batch gần hết hạn nhất (`plBatchKey` đọc batch dạng dd/mm/yyyy, dd-mm-yy, yyyymmdd, ddmmyyyy, ddmmyy; batch không đọc được xếp sau), pallet đầu có nhãn "Lấy trước". Quét tem khác mà có pallet batch gần hơn thì app cảnh báo (vẫn cho lấy).
- **Lịch sử** (từ 03/12/2026): tab riêng, mọi thao tác trộn theo thời gian, 3 ngày gần nhất + Xem thêm, lọc theo 1 mã hàng (`plHistory`).
- Máy chủ: `plMap`, `plInfo`, `plPutaway`, `plMove`, `plPick`, `plHistory`. Mọi lệnh ghi có `reqId` chống ghi trùng và khóa `LockService`.
- Tốc độ: sơ đồ kệ lấy từ cache máy chủ (`pl_map_v1`) và bản lưu trên máy (`annt_plmap_<user>`). Lệnh ghi trả sơ đồ mới trong cùng lệnh. Máy khác đang mở sơ đồ tự cập nhật trong khoảng 8 giây nhờ `plPoll`. Sửa tay sheet `Pallet` thì có thể chậm tối đa 10 phút. Xem thay đổi 27/11/2026.

## 6. Phân quyền

Vai trò chạy ngầm, **không hiển thị** cho người dùng. Admin có thể ghi đè **Tính năng riêng** và **Phạm vi dữ liệu** cho từng người.

**Tính năng chung (mọi vai trò):** Báo cáo giao hàng · Yêu cầu kiểm tra · Tra cứu · Thông tin tài khoản · Lịch giao hàng · Quản lý chứng từ · Lời nhắn · Sinh nhật.

| Vai trò (`Role`) | Tính năng riêng | Nút quét | Ghi chú |
|---|---|---|---|
| **admin** | Tất cả | Xuất, Giao, Hoàn CT, Bàn giao | Quản trị, tạo đợt kiểm kê, gửi thông báo toàn bộ |
| **manager** | Quét, Đơn Tết, Công nợ | Giao, Bàn giao | Xem "Đơn của tôi" của mọi NV giao hàng |
| **sale** | Quét, Đơn Tết, Công nợ | Giao, Bàn giao | Phạm vi **chỉ khách hàng của mình** (`own`) |
| **deliveryman** | Quét, Đơn chờ giao, Đơn của tôi | Xuất, Giao, Bàn giao | Không thấy lịch chung, thấy kế hoạch riêng |
| **store keeper** | Quét, Đơn chờ giao, Kiểm kê, Hủy hàng, Soạn hàng, BC soạn hàng, In tem, Quản lý pallet | Xuất, Giao, Bàn giao | Chốt đợt kiểm kê, ghi ảnh soạn hàng |
| **customer service** | Quét, Đơn Tết, BC soạn hàng, In tem, Hỗ trợ tạo đơn, Xử lý đơn hàng, Phiếu giao hàng | Hoàn CT, Bàn giao | |
| **accountant** | Quét, Công nợ, In tem | Hoàn CT, Bàn giao | Ngang Admin trong Công nợ: sửa số tiền, import, khách hàng |
| **tramin** (từ máy chủ `2026-11-25d`; trước đó là `print station`, vẫn được hiểu là `tramin`) | Chỉ Trạm in tem | Không | Tài khoản riêng cho máy tính cạnh máy in (VD user `tramin`). Đăng nhập vào thẳng Trạm in, không có trang chủ, tính năng chung, thông báo. Máy chủ chặn mọi hàm ngoài `STATION_FUNCS` (`stationGuard_`). Từ máy chủ `2026-11-25c`. Giao diện cũng coi là máy trạm khi tài khoản (không phải admin) chỉ có đúng 1 tính năng riêng `tramin` (`isStation`, từ `25/11/2026-f`). Admin vẫn có tính năng `tramin` nhưng không có ô trên trang chủ |

> Trong sheet User, vai trò ghi là `store keeper`, `customer service` và `tramin`. Trong code, khóa vai trò viết liền: `storekeeper`, `customerservice`.

---

## 7. Quy ước đặt tên

**Mã nguồn**

- Hàm nội bộ ở máy chủ có dấu gạch dưới ở cuối (`debtSync_`, `appSheet_`). Hàm gọi từ giao diện thì không có, và **phải nằm trong `API_FUNCS`**.
- Tiền tố theo module:

| Tiền tố | Module |
|---|---|
| `kk` | Kiểm kê |
| `debt` | Công nợ |
| `bcs` | Báo cáo soạn hàng |
| `pick` | Soạn hàng |
| `bd` | Sinh nhật |
| `msg` | Lời nhắn |
| `notif` | Thông báo |
| `ho` | Hand Over |
| `print` / `pt` / `ts` | In tem (máy chủ) / màn hình In tem / Trạm in |
| `pl` | Quản lý pallet |
| `cs` / `tab4_`, `t4_`, `pgh_`, `pl_` (chữ thường, có gạch dưới) | Trợ lý CS (code bản cũ, giữ tên hàm cũ) |

- Hằng số tên sheet: `SH_*`. Tiêu đề cột: `*_HEADERS`.

**Sheet và mã**

- Tên sheet viết **tiếng Việt không dấu**, ví dụ `Cong no`, `Loi nhan`.
- Tiêu đề cột viết tiếng Việt có dấu, hoặc tiếng Anh theo hệ thống ERP.
- Mã đơn có tiền tố `AFFSO…`, `AGMSO…`, `RWH…`. Mã bài sinh nhật: `BD-<username>-<năm>`. Mã lời nhắn: `MSG-yyMMddHHmmss-nnn`.

**Phiên bản**

- Máy chủ: `CODE_VERSION = 'yyyy-mm-dd' + chữ cái`, ví dụ `2026-11-23b`.
- Giao diện: `APP_VER = 'dd/mm/yyyy-chữ cái'`, ví dụ `23/11/2026-c`.

**Lưu trên máy người dùng:** khóa bắt đầu bằng `annt_`, ví dụ `annt_view`, `annt_kkq_<user>`, `annt_bdpop_…`, `annt_msgpop_…`.

---

## 8. Quy trình cập nhật (mỗi lần sửa)

**Tự động (từ 25/11/2026):** GitHub Actions `Cập nhật Apps Script` chạy mỗi khi `apps-script/src/**` trên `main` thay đổi: `clasp pull` toàn bộ dự án (giữ file `index`, `appsscript.json` chỉ có trên Apps Script), thay file code chính trên Apps Script (tên là **`Mã`**, file `.gs` có `CODE_VERSION`) bằng `Code.gs` của repo, `clasp push`, `clasp deploy -i <DEPLOYMENT_ID>` (giữ link `/exec`), rồi ping kiểm tra `CODE_VERSION`. Cần 2 GitHub Secrets `CLASPRC_JSON`, `SCRIPT_ID` (cài theo `apps-script/TU-DONG-CAP-NHAT.md`, 4 bước). `DEPLOYMENT_ID` không bắt buộc (từ 04/12/2026): bỏ trống thì workflow lấy mã trong link `/exec` ở dòng `API_URL` của `index.html`. Apps Script giữ tối đa 200 phiên bản, mỗi lần tự cập nhật tạo 1 phiên bản, đầy thì xóa bớt ở Lịch sử dự án. Chưa có Secrets thì workflow chỉ cảnh báo và bỏ qua. Khi đã bật: **repo là bản gốc**, sửa trực tiếp trên Apps Script sẽ bị ghi đè. Vẫn phải chạy `setup()` bằng tay khi có sheet/cột mới. Khi đó chỉ cần bước 4 và 5 bên dưới cho máy chủ; bước 1 đến 3 là cách làm tay dự phòng.

1. Dán **Code.gs** vào Apps Script và lưu (Ctrl+S), hoặc `clasp push` (xem `apps-script/README.md`). Lần cập nhật nào **có sheet hoặc cột mới** thì chạy `setup()` một lần. Code có ID mới thì thêm khóa vào Script Properties trước.
2. **Triển khai → Quản lý triển khai → ✏️ → Phiên bản: "Phiên bản mới" → Triển khai.** Không chọn "Triển khai mới", vì làm vậy tạo ra link khác. (Dùng clasp: `clasp deploy -i <DEPLOYMENT_ID>`.)
3. Cập nhật bản lưu `apps-script/src/Code.gs` trong repo cho khớp với Apps Script.
4. Upload **index.html** lên GitHub → **Commit changes** → chờ tab **Actions** có dấu ✅. Máy người dùng sẽ tự cập nhật.
5. Vào **Cài đặt**, kiểm tra dòng "Phiên bản … · máy chủ …" đúng với bản vừa cập nhật.

> Báo lỗi **"Hàm không hợp lệ: X"** = máy chủ chưa triển khai Phiên bản mới.

---

## 9. Lỗi đã sửa (tóm tắt)

| Vấn đề | Nguyên nhân | Cách sửa |
|---|---|---|
| "Hàm không hợp lệ …" (nhiều lần) | Dán code nhưng chưa tạo Phiên bản mới | Hướng dẫn triển khai đúng cách. Thêm hiển thị phiên bản trong Cài đặt và cảnh báo cho Admin |
| Ngày 11/4 bị đọc thành 4/11. Đơn tháng 6 bị đọc thành 6/11 | Đoán sai kiểu ngày. Ô Date trong BCGH Data bị tự chuyển đổi sai | Cố định định dạng theo cột (ngày giao dd/mm, ngày tạo mm/dd), bỏ dùng ngày tạo làm mốc chặn dưới, đánh dấu ngày giao trong tương lai. Đã kiểm tra trên dữ liệu thật: loại đúng 36 đơn tháng 6, giữ 230 đơn |
| Công nợ vẫn hiện đơn trước 01/11 | Lỗi đọc ngày như trên, và máy chủ chưa cập nhật | `debtDecide_` và mốc `DEBT_START_DATE` |
| Dòng `***` có số tiền 0 | Báo cáo che dòng của người khác | Làm mới tên, mã KH, sale, số tiền ở mỗi lần đồng bộ |
| Ảnh đã xóa trên Drive vẫn hiện | Không kiểm tra thùng rác | Kiểm tra trạng thái trashed trước khi trả ảnh |
| Camera vẫn chạy, app không quay lại màn hình quét | Luồng camera chưa được đóng | `CAM_STREAMS` + `stopAllCams`, xử lý khi đóng cửa sổ |
| Mất số đếm kiểm kê khi mạng yếu | Gửi một lần, lỗi là mất | Hàng đợi trên máy + `kkPump` + lưu không trùng (`kkSave`) |
| Hai đợt kiểm kê trùng mã | Tạo trong cùng một giây | Thêm hậu tố `-2` |
| CSS `.pr-tag.empty` đè `.empty` | Trùng tên class | Đổi thành `pr-none` |
| GitHub "không cập nhật" | GitHub giữ bản cũ khoảng 10 phút, và trình duyệt cũng lưu bản cũ | Thêm cơ chế tự cập nhật `APP_VER` |
| `setup()` lỗi "Thao tác này không được phép ở các ô trong các cột đã nhập" | Sheet User ở dạng **Bảng** có cột định kiểu | Thêm cột "Ngày sinh" vào Bảng qua Sheets API. `setup()` bỏ qua lỗi định dạng |
| Ngày sinh nằm ở sheet riêng | Thiết kế ban đầu | Chuyển vào cột K của sheet User, tự chép dữ liệu từ sheet cũ rồi xóa sheet cũ |
| Bảng công nợ quá rộng | Ghi chú dưới mã đơn không xuống dòng, 13 cột | Gộp còn 10 cột, cho ghi chú xuống dòng, thu nhỏ ô nhập, cố định cột Khách hàng |
| Số tiền nợ sai | Lấy Total amount, chưa tính VAT | Chỉ dùng Sales amount × 1.08 |

---

## 10. Việc còn dở / đề xuất

- [ ] **Quản lý pallet** (đã làm 24/11/2026, chờ anh John chạy thử): xác nhận mỗi ô kệ chỉ 1 pallet; làm thêm loại tem **vị trí kệ** có QR (`R1-01`…`R4-08`, `R0-01`…`R0-08`) ở màn hình In tem, hiện tại nhân viên có thể gõ tay mã vị trí.
- [ ] Căn khổ in thật trên máy XP-TT426B (In thử ở màn hình Trạm in) và xác nhận Chrome chọn đúng khổ giấy theo `@page`.

- [ ] **Tích hợp GPS Gotrack365 và camera Hikvision** vào dashboard. Đã bàn bước 1 (kiểm tra API, link xem trực tiếp), **chưa làm**, đang chờ anh quyết định.
- [ ] **Đơn đang mở từng lấy số tiền từ Total amount** mà không có Sales amount: hiện vẫn giữ số cũ. Cần quyết định có tự xóa về trống hay không.
- [ ] Các bảng trong **Công nợ** (Khách hàng, Đơn nợ cũ, Đơn hàng) chưa có dạng thẻ trên điện thoại. Bảng Nhắc thu nợ mới chỉ được thu gọn.
- [ ] **Nhập ngày sinh** cho toàn bộ nhân viên (cột K sheet User). Chưa có ngày sinh thì thẻ Sinh nhật không hoạt động.
- [ ] Gộp nốt các tool cũ còn chạy riêng (web app Giao hàng cũ, Test QR, Operation) nếu còn người dùng. Sau đó tắt bản cũ.
- [ ] Sheet User dạng Bảng chỉ phủ đến dòng 22. User mới thêm từ app nằm ngoài Bảng. App vẫn chạy bình thường, nhưng nên **kéo rộng Bảng** cho đồng bộ định dạng.
- [ ] Sao lưu định kỳ hai file Google Sheet, vì sổ Công nợ được ghi lại toàn bộ mỗi lần đồng bộ.

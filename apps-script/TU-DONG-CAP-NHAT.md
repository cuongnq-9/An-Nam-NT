# Tự động cập nhật máy chủ (Apps Script) mỗi khi Merge

Cài **một lần** (khoảng 10 phút, làm trên **máy tính**, không cần cài phần mềm). Từ đó trở đi, mỗi khi anh bấm **Merge** một PR có sửa `Code.gs`, GitHub tự làm thay anh:

1. Đưa code mới lên Apps Script (không phải dán tay nữa).
2. Cập nhật bản triển khai đang dùng lên **Phiên bản mới**. Link `/exec` **giữ nguyên**.
3. Mở thử `?ping=1` để chắc máy chủ đã chạy đúng bản mới.

Các file chỉ có trên Apps Script (`index`, `appsscript.json`) được giữ nguyên, GitHub chỉ thay `Code.gs`.

> Dùng **đúng tài khoản Google anh vẫn dùng để mở file Sheet "AN NAM NHA TRANG"** cho mọi bước.

---

## Bước 1. Bật Apps Script API (1 nút gạt)

1. Mở https://script.google.com/home/usersettings
2. Gạt **Google Apps Script API** sang **Bật (On)**.

## Bước 2. Lấy Mã tập lệnh (Script ID)

1. Mở file Sheet "AN NAM NHA TRANG" → menu **Tiện ích mở rộng → Apps Script**.
2. Cột bên trái bấm biểu tượng **⚙ Cài đặt dự án**.
3. Mục **Mã nhận dạng** → **Mã tập lệnh** → bấm **Sao chép**.
4. Mở https://github.com/cuongnq-9/An-Nam-NT/settings/secrets/actions/new
   - Ô **Name**: gõ `SCRIPT_ID`
   - Ô **Secret**: dán mã vừa sao chép (Ctrl+V)
   - Bấm nút xanh **Add secret**.

## Bước 3. Lấy "chìa khóa" đăng nhập (CLASPRC_JSON)

Làm trên trình duyệt, trong Google Cloud Shell (máy tính ảo miễn phí của Google):

1. Mở https://shell.cloud.google.com . Lần đầu: tick đồng ý điều khoản → **Start / Bắt đầu**, chờ hiện khung đen có dấu nhắc `$` (khoảng 30 giây). Nếu hỏi **Authorize**, bấm **Authorize**.
2. Copy dòng dưới, bấm chuột vào khung đen, dán (Ctrl+V), bấm **Enter**:
   ```
   npx -y @google/clasp@3.4.1 login --no-localhost
   ```
3. Khung đen hiện một đường link dài bắt đầu bằng `https://accounts.google.com/...`. Bấm vào link (hoặc giữ Ctrl rồi bấm) → chọn tài khoản Google → **Tiếp tục / Cho phép (Allow)** ở mọi màn hình.
4. Trình duyệt chuyển sang trang báo lỗi kiểu *"Không thể truy cập trang web này" / localhost*. **Như vậy là đúng.** Bấm vào thanh địa chỉ của trang đó, copy **toàn bộ địa chỉ** (bắt đầu bằng `http://localhost`).
5. Quay lại khung đen, dán địa chỉ vừa copy, bấm **Enter**. Thấy chữ `You are logged in as ...` là xong.
6. Dán tiếp dòng này, bấm **Enter**:
   ```
   cat ~/.clasprc.json
   ```
7. Bôi đen **toàn bộ** đoạn chữ hiện ra, từ dấu `{` đầu tiên đến dấu `}` cuối cùng, bấm Ctrl+C.
8. Mở https://github.com/cuongnq-9/An-Nam-NT/settings/secrets/actions/new
   - Ô **Name**: gõ `CLASPRC_JSON`
   - Ô **Secret**: dán đoạn vừa copy
   - Bấm **Add secret**.

Đoạn này là chìa khóa đăng nhập Google của anh: **chỉ dán vào GitHub Secrets**, không gửi cho ai, không dán vào chat. GitHub mã hóa Secrets, không ai xem lại được, kể cả khi repo công khai.

> Không mở được Cloud Shell (công ty chặn)? Cài Node.js từ https://nodejs.org (bấm Next đến hết), mở **Command Prompt** rồi chạy `npx -y @google/clasp@3.4.1 login`: trình duyệt tự mở, bấm Cho phép là xong. Sau đó chạy `type %USERPROFILE%\.clasprc.json | clip` (đã copy sẵn), dán vào Secret `CLASPRC_JSON` như mục 8.

## Bước 4. Chạy thử

1. Mở https://github.com/cuongnq-9/An-Nam-NT/actions/workflows/deploy-apps-script.yml
2. Bấm nút **Run workflow** (bên phải) → bấm nút xanh **Run workflow**.
3. Chờ 1–2 phút, tải lại trang. Dòng mới nhất có dấu **✅ xanh** là thành công. Mở app → **Cài đặt** xem dòng "máy chủ …" đúng bản mới nhất.

Nếu thấy dấu **❌ đỏ**: bấm vào dòng đó, chụp màn hình gửi Claude.

---

## Từ nay trở đi

- **Không cần** dán Code.gs và tạo Phiên bản mới bằng tay nữa. Anh chỉ bấm **Merge pull request → Confirm merge** trên link PR Claude gửi, chờ 1–2 phút là máy chủ tự cập nhật. Giao diện app cũng tự cập nhật như trước.
- ⚠️ **Đừng sửa code trực tiếp trên trang Apps Script.** Lần cập nhật tự động sau sẽ ghi đè bằng bản trên GitHub.
- Lần cập nhật nào **có sheet hoặc cột mới** thì vẫn phải mở Apps Script và chạy `setup()` **một lần** bằng tay (Claude sẽ nhắc).
- Muốn đẩy lại bản hiện tại bất cứ lúc nào: làm như Bước 4.

## Khi có lỗi

| Thông báo trong GitHub Actions | Cách xử lý |
|---|---|
| `Chưa cài Secrets: ...` | Thiếu Secret ở Bước 2 hoặc 3. Làm lại bước đó. |
| `Secret CLASPRC_JSON chưa đúng` | Copy thiếu. Làm lại Bước 3 mục 6–8, bấm **Update** Secret cũ (https://github.com/cuongnq-9/An-Nam-NT/settings/secrets/actions). |
| `User has not enabled the Apps Script API` | Làm lại Bước 1, chờ 5 phút rồi chạy lại Bước 4. |
| `invalid_grant` / `Unauthorized` | Chìa khóa hết hạn (đổi mật khẩu Google hoặc thu hồi quyền). Làm lại Bước 3. |
| `maximum number of versions` / `200 versions` | Apps Script giữ tối đa 200 phiên bản. Mở Apps Script → biểu tượng **🕘 Lịch sử dự án** → xóa bớt phiên bản cũ, rồi chạy lại Bước 4. |
| `Không tìm được Mã triển khai` hoặc lỗi deployment | Thêm Secret `DEPLOYMENT_ID`: Apps Script → **Triển khai → Quản lý triển khai** → copy **Mã triển khai** của bản Web app đang dùng. |

`DEPLOYMENT_ID` không bắt buộc: bỏ trống thì GitHub lấy mã trong link `/exec` ở dòng `API_URL` của `index.html` (link app vẫn đang dùng).

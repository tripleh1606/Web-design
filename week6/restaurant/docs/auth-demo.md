# Tuần 6 · Kiểm tra xác thực trên SSR

Chạy app theo [README](../README.md). Mở http://localhost:3001 trong cửa sổ thường A và cửa sổ ẩn danh B để có hai bộ cookie độc lập. Dùng email thử nghiệm mà bạn kiểm soát. Khi chụp màn hình, che địa chỉ cá nhân, mật khẩu, OTP, giá trị cookie, đường dẫn reset và token.

## 1. Đăng ký và kích hoạt

```mermaid
flowchart TD
  A[POST /register] --> B{CSRF, dữ liệu và CAPTCHA hợp lệ?}
  B -->|Không| C[Báo lỗi]
  B -->|Có| D{Trạng thái tài khoản}
  D -->|Mới| E[Tạo tài khoản pending]
  D -->|Pending| F[Lưu hash OTP và gửi email]
  E --> F
  D -->|Active| G[Thông báo chung]
  F --> G
  G --> H[POST /activate]
  H --> I{Mã đúng, còn hạn và chưa dùng?}
  I -->|Có| J[Đánh dấu đã dùng, kích hoạt và mời đăng nhập]
  I -->|Không| K[Tăng số lần sai và kiểm tra giới hạn]
```

Mở [Đăng ký](http://localhost:3001/register) ở A, hoàn thành CAPTCHA và dùng email mới. Nhập sai một lần để kiểm tra đồng hồ gửi lại, rồi nhập mã đúng. Mã gồm 6 số, có hiệu lực 10 phút. Sau 60 giây có thể yêu cầu mã mới. Gửi lại làm mã cũ mất hiệu lực và giữ nguyên số lần nhập sai. Sai 5 lần sẽ bị khóa 15 phút.

Email đã kích hoạt không nhận thêm OTP đăng ký. Phản hồi chung giúp giữ kín trạng thái tài khoản. Nếu dùng lại tài khoản của nhóm, chuyển sang đăng nhập hoặc quên mật khẩu.

## 2. Đăng nhập và truy cập CRUD

```mermaid
flowchart TD
  A[POST /login và kiểm tra CSRF] --> B{Đang bị khóa?}
  B -->|Có| C[HTTP 429]
  B -->|Không| D{Đã sai từ 3 lần?}
  D -->|Có| E{CAPTCHA hợp lệ?}
  E -->|Không| F[Yêu cầu xác minh lại]
  E -->|Có| G{Mật khẩu đúng?}
  D -->|Không| G
  G -->|Không| H[Tăng bộ đếm, khóa 5 phút ở lần thứ 10]
  G -->|Có| I{Tài khoản đã kích hoạt?}
  I -->|Không| J[Mời xác minh email]
  I -->|Có| K[Đổi sid, lưu phiên PostgreSQL và chuyển tới trang quản lý]
```

Trước khi đăng nhập, mở `/admin/dishes` ở B. Trong Network, kiểm tra phản hồi 303 tới `/login`. Với tài khoản thử riêng, nhập sai mật khẩu ba lần để thấy CAPTCHA. Sau khi đăng nhập đúng, kiểm tra cookie `sid` đã đổi, có HttpOnly và SameSite=Lax. Khi chạy HTTPS, cookie có Secure. Trình duyệt giữ cookie, server tra hash của sid trong PostgreSQL để xác định tài khoản. Thử F5 ở trang quản lý.

## 3. Đăng xuất

```mermaid
flowchart TD
  A[GET /logout/confirm] --> B[Hiển thị xác nhận, giữ phiên]
  B --> C[POST /logout]
  C --> D{Session và CSRF hợp lệ?}
  D -->|Không| E[Từ chối thao tác]
  D -->|Có| F[Xóa phiên hiện tại trong PostgreSQL]
  F --> G[Xóa cookie và chuyển tới /login]
```

Đăng nhập cùng tài khoản ở A và B. Xác nhận đăng xuất tại A. Mở lại `/admin/dishes` ở A phải về đăng nhập. Tải lại trang ở B vẫn vào được. Trang xác nhận không tải reCAPTCHA.

## 4. Quên và đặt lại mật khẩu

```mermaid
flowchart TD
  A[POST /forgot] --> B[Trả thông báo chung]
  A --> C[Email đủ điều kiện nhận liên kết mới nhất]
  C --> D[GET /reset kiểm tra token và mở form]
  D --> E[POST /reset kiểm tra CSRF, token và mật khẩu]
  E --> F{Còn hạn và chưa dùng?}
  F -->|Không| G[Từ chối và mời yêu cầu liên kết mới]
  F -->|Có| H[Đổi mật khẩu, vô hiệu token và thu hồi mọi phiên]
  H --> I[Gửi thông báo và yêu cầu đăng nhập lại]
```

Giữ B đăng nhập. Tại A mở [Quên mật khẩu](http://localhost:3001/forgot), yêu cầu liên kết rồi mở trong A. Tải lại form trước khi gửi vẫn phải dùng được. Liên kết hết hạn sau 15 phút. Sau khi đổi mật khẩu, tải lại B phải về đăng nhập. Mở lại liên kết đã dùng phải báo lỗi. Đăng nhập bằng mật khẩu mới để hoàn tất.

## Lỗi đã sửa và cách kiểm tra lại

Trước đây, khi truy cập thẳng `/login/` từ trình duyệt chưa có cookie, Express vẫn mở form nhưng middleware chỉ nhận đúng `/login`. Form thiếu phiên và token CSRF nên POST bị từ chối. Middleware hiện chuẩn hóa chữ hoa và dấu gạch chéo cuối trước khi xác định form. Mở `/login/` trong cửa sổ mới và kiểm tra có cookie cùng trường ẩn `_csrf`. Gửi form hợp lệ phải qua được bước kiểm tra CSRF. Test tự động nằm trong `tests/csrf-recovery.test.js`.

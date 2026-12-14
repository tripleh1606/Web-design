# Đăng xuất trên tuần 6

Chọn **Đăng xuất** để mở `GET /logout/confirm`. Trang này hiển thị email, nút **Xác nhận đăng xuất** và liên kết **Tiếp tục sử dụng**. Mở trang không làm mất phiên.

Khi xác nhận, form gửi `POST /logout` cùng token CSRF. Server kiểm tra phiên và nguồn yêu cầu, xóa đúng phiên hiện tại trong PostgreSQL, xóa cookie `sid` rồi chuyển hướng 303 tới `/login`. Nếu thao tác xóa trong database thất bại, server trả lỗi và giữ cookie. Các phiên khác không bị ảnh hưởng.

Đăng xuất không tải hoặc xác minh CAPTCHA. Các biến `LOGOUT_RECAPTCHA_V2_SITE_KEY` và `LOGOUT_RECAPTCHA_V2_SECRET_KEY` trong cấu hình cũ vẫn được đăng ký và đăng nhập dùng nếu chưa có cặp khóa chung. Không cần sửa `.env`.

## Kiểm tra

1. Đăng nhập cùng một tài khoản ở cửa sổ thường và cửa sổ ẩn danh.
2. Xác nhận đăng xuất ở cửa sổ thường. Trong Network, kiểm tra POST trả 303 về `/login` và cookie hết hạn. Không có yêu cầu reCAPTCHA ở bước này.
3. Mở lại `/admin/dishes` ở cửa sổ thường phải về đăng nhập. Tải lại cửa sổ ẩn danh vẫn vào được.
4. Chạy `node --test tests/auth-logout.test.js tests/auth-integration.test.js` để kiểm tra CSRF sai, phiên đã thu hồi và lỗi lưu trữ.

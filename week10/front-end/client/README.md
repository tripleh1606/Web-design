# FlowChat · Week 10 FE Core

Frontend React + TypeScript cho ứng dụng trò chuyện theo phòng. Chạy các lệnh sau trong `week10/front-end/client` với Node.js 22 LTS (từ 22.13) hoặc 24+, và npm.

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Mở địa chỉ Vite in ra. Khởi chạy Backend theo README của BE Core trên `origin/chat-room`. Proxy Vite trong `.env.example` trỏ đến cổng 8000 của Backend. Sửa target và khởi động lại Vite nếu BE chạy ở địa chỉ khác.

| Biến | Giá trị mặc định | Mục đích |
| --- | --- | --- |
| `FLOWCHAT_DEV_BACKEND_URL` | `http://127.0.0.1:8000` trong `.env.example` | Target cho proxy Vite. |
| `VITE_API_BASE_URL` | `/api/` | Đường dẫn cơ sở HTTP. Có thể đặt URL đầy đủ khi Backend chạy riêng. |
| `VITE_WS_URL` | `/ws` | Đường dẫn WebSocket. |
| `VITE_MEDIA_BASE_URL` | Origin của API | Base cho `imageUrl` tương đối. |

Frontend gọi `GET /api/rooms` và `GET /api/rooms/:id/messages`. Backend tại `8525243` cung cấp các route tương ứng ở `/rooms` và `/rooms/:id/messages`, trả JSON dạng mảng. Proxy Vite bỏ tiền tố `/api`, giữ nguyên `/ws` và `/uploads/`. Khi phục vụ bản build, dùng reverse proxy tương ứng cho HTTP và WebSocket upgrade. Nếu trỏ trình duyệt trực tiếp đến API khác origin, máy chủ cần bật CORS cho frontend.

## Luồng chat

- `src/types/chat.ts` là contract phía frontend. `src/core/chatApi.ts` và `src/core/protocol.ts` kiểm tra dữ liệu REST và WebSocket trước khi đưa vào state.
- `src/core/WebSocketClient.ts` giữ một kết nối cho phiên chat, dọn callback khi đóng socket và reconnect theo dãy 1, 2, 4, 8, 16, 30 giây. Khi trình duyệt online trở lại, client thử kết nối ngay. `src/core/ChatSession.ts` gửi leave cho phòng cũ, join phòng hiện tại và hủy history request đã lỗi thời.
- Sau reconnect, client chụp cursor trước khi gửi join rồi tải các trang REST sau cursor theo `limit=100`. Mỗi trang đầy dẫn đến một yêu cầu mới theo ID cuối. Cursor lưu trong state chỉ tiến khi toàn bộ lần tải thành công. WS có thể đến sớm và được merge theo ID server, nên lần recovery tiếp theo đôi khi đọc lại các ID đã nhận qua WS. UI sắp xếp tin đã xác nhận theo server ID.
- Tin optimistic giữ payload gốc trong phiên chat. Nếu mất kết nối hoặc sau 8 giây chưa có xác nhận, người dùng có thể gửi lại từ phòng gốc với cùng UUID và payload. Ack hợp lệ hiển thị **Đã gửi**. Broadcast hoặc history chứng minh tin đã lưu sẽ thay bản optimistic và hiển thị **Đã lưu trên máy chủ** cho đến khi có ack. Lỗi WS thiếu UUID nên được hiển thị ở cấp cuộc hội thoại.
- Phiên lưu tên và phòng đã chọn trong `sessionStorage`. Nhận diện tin tự gửi theo các UUID do phiên đang chạy tạo. Khi reload, tin đã lưu lấy lại từ REST, còn trạng thái optimistic và quyền nhận diện tin tự gửi bắt đầu lại.
- Client bật gửi khi socket mở và đã đưa frame join vào hàng đợi. BE hiện xử lý join trước send cùng kết nối và kiểm tra idempotency theo `clientMessageId`. BE còn phát `room:joined` và `room:left` ngoài contract FE Core. Frontend bỏ qua các frame này, nên join WebSocket và snapshot REST vẫn đi trên hai luồng độc lập.

## Bàn giao composer cho Người 4

Khi tích hợp rich editor tại `src/components/Composer/RichComposer.tsx`, giữ phần chọn ảnh và `RichComposerProps` từ `src/types/chat.ts`. Composer gọi `POST /api/images` với một file JPEG/PNG qua multipart. Nút Gửi được khóa trong lúc upload. Nếu upload lỗi, người dùng có thể thử lại hoặc bỏ ảnh và tiếp tục với bản nháp. `onSend({ contentHtml, imageId })` nhận HTML có văn bản hoặc một `imageId` hợp lệ. Chat core xử lý gửi, optimistic và retry. UI dựng ảnh từ `imageUrl` của máy chủ. Danh sách định dạng frontend hiển thị gồm `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, `a`.

## Kiểm tra frontend

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Vitest chạy logic FE Core. Playwright mở Chromium và chặn endpoint REST/WS bằng fixture test để kiểm tra UI, nhiều tab và lỗi kết nối. Ảnh QA được ghi vào `test-results/`.

| Hạng mục | Kết quả |
| --- | --- |
| Typecheck, lint và build Vite | PASS |
| Vitest | 16/16 PASS |
| Chromium với fixture | 7/7 PASS. Kiểm tra ở 1440, 1280, 768 và 375 px. |
| Chromium với FastAPI `8525243` và SQLite tạm | PASS. Hai cửa sổ gửi nhận realtime, cách ly phòng và tải lại lịch sử sau F5. |
| Mất mạng và restart Uvicorn trên Backend thật | PASS. Khôi phục đủ 105 tin qua hai trang và tiếp tục gửi nhận sau restart. Gửi lại UUID của tin đã lưu nhận cùng ID server. |
| Media và sanitization phía Backend ở commit `8525243` | Kết quả lịch sử. Frontend đã kiểm tra render HTML, ảnh tương đối và ảnh lỗi bằng fixture. Xem README backend để cấu hình SeaweedFS cho luồng upload hiện tại. |

Lúc kiểm tra, route REST của BE thiếu tiền tố `/api` so với đường dẫn frontend và giới hạn mỗi trang ở 100 bản ghi. Proxy và phân trang của adapter xử lý hai điểm này. Chromium cũng phát hiện hai bản sidebar cùng tồn tại trong DOM. UI giờ chỉ dựng sidebar phù hợp với viewport.

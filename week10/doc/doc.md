Block 11, tuần 10

# Realtime Web Application

Xây dựng ứng dụng chat nhiều phòng với tin nhắn cập nhật tức thời, hỗ trợ định dạng văn bản và đính kèm ảnh.

MSc. Ngô Ngọc Đăng Khoa

WebSocket theo room

Rich content an toàn

Ảnh đính kèm message

Phím trái, phải để chuyển slide; phím N mở ghi chú giảng; phím F để toàn màn hình.

Bài học kết hợp kiến thức các tuần trước: component và state, REST API, database, upload ảnh của tuần 9, editor của bên thứ ba, sanitization và làm việc với coding agent.

Trọng tâm là phân chia trách nhiệm, chọn contract và kiểm tra hệ thống, không phải cú pháp WebSocket hay API của một editor. Dữ liệu trên các slide tương tác là minh họa, chạy trong browser, không gọi server.

Mở đầu

## Câu hỏi lớn

Chat room có rich text và ảnh phải phối hợp các thành phần dưới đây thế nào để message được lưu đúng, phát đúng room và hiển thị an toàn?

Kênh realtime

Phát message mới theo room

HTTP

Tải lịch sử, upload ảnh

Database

Lưu room, message, metadata

File storage

Lưu bytes của ảnh

Editor bên thứ ba

Soạn nội dung rich text

Mỗi thành phần giữ một trách nhiệm. Toàn bộ bài học trả lời câu hỏi này theo luồng dữ liệu của một message: soạn, upload ảnh, gửi, lưu, phát, hiển thị, khôi phục sau gián đoạn.

Mở đầu

## Chat Room cần làm được gì

Room

# Chung

# Web

# ChungAnđã kết nối

Bình09:12

Nhóm đọc **chương 3** trước buổi họp.

Chi09:14

Sơ đồ ERD của nhóm:
  erd.png

Dũng09:15

Tôi đã đọc tài liệu MDN.

Soạn message

 Gửi

Display name là nhãn người dùng tự nhập, không phải danh tính đã xác thực.

Ít nhất hai room tạo sẵn
Nhập display name rồi chọn room
Mỗi room có lịch sử riêng, được giữ nguyên sau reload
Message mới hiển thị mà không cần reload
Editor: đoạn văn, đậm, nghiêng, danh sách, link
Tối đa một ảnh trong mỗi message
Nội dung hiển thị an toàn

Bấm từng yêu cầu để chỉ vào phần tương ứng trên giao diện mẫu. Hai yêu cầu "giữ nguyên sau reload" và "hiển thị an toàn" không thể xác nhận qua một ảnh chụp; cần kiểm tra bằng reload, restart và payload nguy hiểm.

Hai tab có thể cùng nhập tên An. Hệ thống không chứng minh được ai là An, nên không dùng display name cho quyết định phân quyền nào.

Phần 1

# Realtime

Giới thiệu realtime như hành vi trước, sau đó so sánh bốn kỹ thuật theo cùng tiêu chí rồi mới chốt lựa chọn cho Chat Room.

Phần 1: Realtime

## Realtime là hành vi quan sát được

Chỉ cập nhật UI ở AGửi qua server

Browser A

Server

Browser B

A gửi message Làm lại

Chọn chế độ rồi bấm gửi message.

Thay đổi vừa được server chấp nhận đến các browser liên quan đủ nhanh để người dùng không phải reload.

Dấu hiệu kiểm tra được

* A tạo thay đổi
* Server xác lập trạng thái mới
* B nhận cập nhật mà không reload
* A và B có cùng trạng thái
* Sau khi mất kết nối, vẫn đồng bộ lại được (phần 2)

Chạy chế độ "Chỉ cập nhật UI ở A" trước: A thấy message, B không thấy gì. Chuyển sang "Gửi qua server": dữ liệu đi qua server và đến B. Bằng chứng realtime phải cho thấy dữ liệu đã qua server và đến một browser khác.

Đây là near realtime theo kỳ vọng của web. Hard realtime đòi hỏi thời hạn đáp ứng tuyệt đối, như hệ thống điều khiển phanh, và nằm ngoài môn học. Dấu hiệu thứ năm được kiểm tra ở phần 2.

Câu hỏi cho lớp: realtime khác auto refresh ở điểm nào? Auto refresh vẫn là browser tự tải lại toàn trang theo chu kỳ và làm mất trạng thái đang nhập.

Phần 1: Realtime

## Mỗi feature cần một mức realtime khác nhau

Thay đổi thưa, chấp nhận chậmThay đổi liên tục, cần nhanh

Trạng thái đơn hàngNotificationChatSoạn thảo cộng tác

Hướng truyền

Hai phía, thường xuyên

Tần suất thay đổi

Theo nhịp hội thoại

Độ trễ chấp nhận

Khoảng một giây

Khi mất kết nối

Tải lịch sử bỏ lỡ

Thường dùng

WebSocket

Độ trễ trong bảng là mức gợi ý để so sánh, không phải chuẩn.

Bấm lần lượt bốn điểm trên thanh. Kỹ thuật được chọn theo hướng truyền, tần suất thay đổi, độ trễ chấp nhận được, số connection, khả năng khôi phục và hạ tầng vận hành.

Soạn thảo cộng tác cần thuật toán hợp nhất như OT hoặc CRDT, nằm ngoài phạm vi môn học. Chat nằm ở khoảng giữa: hai phía gửi thường xuyên nhưng mỗi message là một bản ghi độc lập.

Phần 1: Realtime

## Browser biết có dữ liệu mới bằng cách nào?

PollingLong pollingSSEWebSocket

Chu kỳ: **10 giây**

0s10s20s30s40s50s60sBrowserServer

Dữ liệu mới ở serverCó dữ liệuResponse rỗngĐộ trễ chờ poll

7

HTTP request

4

Response rỗng

5,8 s

Độ trễ trung bình

Không

Connection dài hạn

### Polling

Browser định kỳ gửi request hỏi dữ liệu mới.

* Chạy trên hạ tầng HTTP sẵn có
* Chu kỳ ngắn thì nhiều request thừa, chu kỳ dài thì cập nhật chậm
* Mỗi lần hỏi cần biết dữ liệu nào mới từ lần trước

Kịch bản giả định trong 60 giây: server có dữ liệu mới ở giây 4, 6, 23, 41 và 47; người dùng gửi thao tác ở giây 15 và 35. Long polling chờ tối đa 20 giây. Số đo chỉ để so sánh trong kịch bản này.

Kéo chu kỳ polling từ 2 lên 20 giây để thấy đánh đổi giữa response rỗng và độ trễ. Long polling gần như hết response rỗng nhưng vẫn là chuỗi request và response, cần xử lý timeout và request chồng nhau. SSE và WebSocket giữ một connection; khác nhau ở chiều browser gửi.

Phần 1: Realtime

## So sánh bốn kỹ thuật

| Kỹ thuật | Ai chủ động gửi | Connection | Phù hợp | Cần cân nhắc |
| --- | --- | --- | --- | --- |
| Polling | Browser hỏi định kỳ | Nhiều request độc lập | Dữ liệu thay đổi thưa | Request thừa hoặc cập nhật chậm |
| Long polling | Server trả lời khi có dữ liệu | Request giữ lâu rồi mở lại | Cập nhật không liên tục | Timeout, request chồng nhau |
| SSE | Server | Một HTTP connection dài hạn | Notification, progress, dashboard | Chiều browser gửi vẫn dùng HTTP riêng |
| WebSocket | Cả hai phía | Một connection hai chiều | Chat, game, cộng tác | Phải quản lý lifecycle của connection |

SSE: API EventSource tự kết nối lại; server gán id cho event để browser báo event cuối đã nhận qua header Last-Event-ID. WebSocket: bắt đầu bằng HTTP request có header Upgrade (RFC 6455); WebSocket API của browser không tự kết nối lại.

WebSocket không thay thế database, HTTP API hay upload file, và không tự giải quyết thứ tự, trùng lặp, phân quyền hay lưu trữ. Các phần sau lần lượt phân tích từng vấn đề.

Phần 1: Realtime

## Chọn kỹ thuật từ requirement

Ví dụ

Trạng thái đơn hàngNotificationChat Room

[ ] Người dùng cần thấy thay đổi trong vài giây
[ ] Browser cũng gửi dữ liệu thường xuyên trong phiên
[ ] Server cần biết connection nào đang mở và đang ở nhóm nào

### Polling

Hỏi định kỳ

### Long polling

Giữ request chờ

### SSE

Server đẩy một chiều

### WebSocket

Hai chiều

Dữ liệu thay đổi thưa và chấp nhận độ trễ: polling trên hạ tầng HTTP sẵn có là đủ.

Chọn lần lượt ba feature mẫu, rồi tự bật tắt từng requirement. Mục đích là chọn từ requirement, không chọn vì công nghệ mới hơn hay vì framework hỗ trợ sẵn.

Với Chat Room, SSE kết hợp HTTP POST vẫn đáp ứng được. WebSocket được chọn vì trao đổi hai chiều diễn ra liên tục và room membership gắn với connection đang mở. Kết luận này chỉ áp dụng cho requirement đã nêu.

Phần 2

# Chat room với WebSocket

Connection, room, lưu và phát, mất kết nối.

Dựng mental model tổng thể trước, sau đó đi vào connection, room, luồng gửi message và các tình huống mạng ngắt.

Phần 2: WebSocket

## Kiến trúc tổng thể của Chat Room

Tất cả1. Tải lịch sử (HTTP)2. Upload ảnh (HTTP)3. Realtime (WebSocket)4. Lưu trữ (DB, Storage)

BrowserGiao diện, trình soạnServerHTTP API và WebSocketDatabasePhòng, tin nhắn, ảnhFile storageTệp hình ảnh1. GET phòng, lịch sử2. POST upload ảnh3. Frame WebSocket4. Đọc và ghi

Dữ liệu lâu dài nằm ở database và file storage; WebSocket chỉ chuyển tiếp tin nhắn theo phiên đang mở.

Máy chủ giữ danh sách kết nối theo từng phòng để chỉ phát tin nhắn trong đúng phạm vi phòng.

Máy chủ ghi tin nhắn vào database thành công rồi mới phát tới các tab khác trong phòng.

Bấm từng luồng để xem kênh tương ứng. Luồng 1 và 2 là HTTP request thông thường, quan sát ở bộ lọc Fetch/XHR trong tab Network. Luồng 3 quan sát ở bộ lọc WS, mỗi tin nhắn là một frame. Luồng 4 diễn ra ở phía sau máy chủ, kiểm chứng bằng bản ghi trong database và tệp ảnh trong kho lưu trữ.

Câu hỏi cho lớp: khi khởi động lại máy chủ, luồng nào mất trạng thái? Luồng 3 mất toàn bộ kết nối và danh sách thành viên trong phòng; dữ liệu ở luồng 4 vẫn còn. Khi kết nối lại, trình duyệt tham gia lại phòng và tải lịch sử qua luồng 1.

Phần 2: WebSocket

## Request và connection

HTTP
request, response
request, response
request, response
WebSocket

mở khi tải trang
đóng khi tab đóng hoặc mất mạng
frame browser gửi
frame server gửi
thời gian

Request kết thúc sau response. Mỗi request mang đủ thông tin để server xử lý.

Connection tồn tại suốt phiên. Server giữ trạng thái gắn với nó: `connectionId`, display name, room đang tham gia.

Lịch sử message và message realtime là hai cách truy cập cùng một nguồn dữ liệu: GET lịch sử đọc bản ghi đã lưu; message:new mang đúng bản ghi vừa lưu, cùng cấu trúc.

Mỗi tab mở một connection riêng. Một người mở ba tab là ba connection, có thể ở ba room khác nhau. Slide sau minh họa điều này.

Phần 2: WebSocket

## Connection và room

[ ] Không leave room cũ
[ ] Phát toàn hệ thống, client tự lọc
[ ] Không kiểm tra room đích

**Tab 1: An**c-7a1

ChungWeb
 Gửi
     Ngắt

Chưa có message

0 frame đã nhận

**Tab 2: Bình**c-7a2

ChungWeb
 Gửi
     Ngắt

Chưa có message

0 frame đã nhận

**Tab 3: An**c-7a3

ChungWeb
 Gửi
     Ngắt

Chưa có message

0 frame đã nhận

| Room | Connection trong room (server) |
| --- | --- |
| Chung | c-7a1, c-7a2 |
| Web | c-7a3 |

Tab 3 sửa frame: gửi vào Chung Làm lại

connect c-7a3 (Tab 3), join Web

connect c-7a2 (Tab 2), join Chung

connect c-7a1 (Tab 1), join Chung

Tab 1 và Tab 3 cùng tên An nhưng là hai connection. Khi Tab 1 gửi, chỉ Tab 2 cùng room nhận được. Bật "Không leave room cũ" rồi chuyển Tab 3 sang Chung và trở về Web: Tab 3 vẫn nhận message của Chung.

Bật "Phát toàn hệ thống": giao diện có vẻ đúng vì client lọc, nhưng dòng trạng thái cuối mỗi tab cho thấy frame của room khác vẫn đến browser; bất kỳ ai mở DevTools đều đọc được. Bật "Không kiểm tra room đích" rồi bấm nút sửa frame: Tab 3 chưa join room đó nhưng vẫn phát được.

Ngắt một tab: server xóa membership của connection đó. Kết nối lại: connection mới có id mới, client tự join lại.

Phần 2: WebSocket

## Lifecycle của connection

1Connect2Join, tải lịch sử3Gửi và nhận4Đổi room5Disconnect6Reconnect

Server: connectionIdc-7a1Server: roomchưa cóClient: trạng tháiconnectedClient: id cuốichưa có

ClientServerGET /ws, Upgrade1101 Switching Protocolsroom:join chung2GET lịch sử chungmessage:send3message:new (cả room)room:leave chung4room:join webmất mạng5connect mới, room:join web6GET lịch sử sau id 1057

Browser mở connection bằng HTTP request có header Upgrade. Server gán `connectionId`.

Bước 2: join qua WebSocket và tải lịch sử qua HTTP là hai thao tác riêng. Join trước rồi tải lịch sử thì message đến trong lúc tải không bị lọt; client hợp nhất hai nguồn theo id.

Bước 5: khi mạng mất đột ngột, server không nhận được thông báo; server chỉ phát hiện khi gửi thất bại hoặc khi ping hết hạn. Membership có thể còn tồn tại một khoảng thời gian sau khi tab đã mất mạng.

Bước 6: reconnect tạo connection mới. Server không nhớ room cũ; client phải join lại và lấy phần bỏ lỡ.

Phần 2: WebSocket

## Ghi vào database trước khi phát tin nhắn

Bình thườngDB lỗiMất ackPhát trước khi lưu

[x] Chống trùng theo `clientMessageId`

A hiện message, nhãn đang gửi

A gửi `message:send`, `clientMessageId` c-81f2

Server kiểm tra room, connection, nội dung

Ghi DB thành công, id 1042

Server gửi ack cho A; A đổi nhãn đã gửi

Server phát `message:new`; B hiển thị

Bước tiếp Làm lại

Tab A, người gửi

Trống

Tab B, cùng room

Trống

Bảng messages

Trống

Bấm Bước tiếp. Còn 6 bước.

Chạy bốn kịch bản theo thứ tự. Bình thường: ack và message:new mang id do server cấp; tab A khớp message đang chờ bằng clientMessageId. DB lỗi: server trả lỗi, không phát; nội dung của A còn để gửi lại.

Mất ack: bản ghi đã lưu nhưng A không biết, nên gửi lại cùng clientMessageId. Tắt công tắc chống trùng để thấy bản ghi thứ hai. Cách làm phổ biến: ràng buộc unique trên clientMessageId; khi trùng, server trả lại bản ghi cũ trong ack.

Phát trước khi lưu: tab B thấy một message không tồn tại trong DB; sau khi reload, message này biến mất. Lỗi này thường xuất hiện khi agent tối ưu độ trễ.

Phần 2: WebSocket

## Khi nào giao diện được báo đã gửi?

Hiển thị

Lạc quanChờ xác nhận

Server

Trả ackMất kết nối

Vừa bấm gửi

Họp nhóm lúc 9 giờđang gửi

Soạn message

Đang chờ server

Họp nhóm lúc 9 giờđang gửi

Soạn message

Kết quả

Họp nhóm lúc 9 giờđã gửi

Soạn message

Message hiển thị ngay và chuyển sang trạng thái đã gửi khi nhận ack chứa id 1042.

Hiển thị lạc quan tạo cảm giác phản hồi nhanh nhưng cần khớp ack bằng clientMessageId và có nút gửi lại khi lỗi. Chờ xác nhận đơn giản hơn nhưng người dùng nhận thấy độ trễ. Cả hai cách đều hợp lệ; nhóm chọn và ghi lý do.

Điều kiện chung: chỉ báo đã gửi sau khi nhận ack chứa id do server cấp, không phải sau khi gọi hàm gửi.

Phần 2: WebSocket

## Dựa vào đâu để sắp xếp thứ tự tin nhắn?

Theo giờ máy gửiTheo id server

Bìnhgiờ máy 09:14:58

Chào An

Angiờ máy 09:15:01

Chào cả lớp

Chigiờ máy 09:15:06

Có ai làm bài 2 chưa?

Câu trả lời của Bình đứng trước câu chào của An, vì đồng hồ máy Bình chậm.

Giá trị minh họa Đồng hồ máy của Bình chậm 5 giây.

Thứ tự client gửi, server lưu và client nhận không phải lúc nào cũng giống nhau. WebSocket giữ thứ tự trong một connection, nhưng ba người dùng là ba connection.

Giờ do client gửi lên chỉ dùng để hiển thị phụ. Message lạc quan đang chờ ack chưa có id; nhóm quyết định đặt nó cuối danh sách cho tới khi có ack.

Phần 2: WebSocket

## Khôi phục tin nhắn bỏ lỡ sau khi mất mạng

Sau khi kết nối lại

Không đồng bộTải lại 3 message gần nhấtTải sau id cuối đã nhận

[x] Gỡ listener cũ trước khi gắn listener mới

Room Web trong DB

101102103104       mất kết nối105106107108    nối lại109110

Giao diện của tab

101102103104105106107108109110

id nhận qua WebSocketid tải qua HTTPid bị mấtid hiện trùng

Mất 105 đến 108 cho tới khi người dùng reload.

Giả định: tab đã nhận tới message 104 thì mất mạng; trong thời gian đó room có thêm 105 đến 108; tab kết nối lại, sau đó 109 và 110 đến qua WebSocket. Trang gần nhất dùng kích thước 3 để khoảng thiếu dễ nhận thấy; ứng dụng thực tế dùng 20 đến 50 nhưng vẫn thiếu message khi số message bỏ lỡ lớn hơn kích thước trang.

Tắt "Gỡ listener cũ": mỗi lần reconnect gắn thêm một listener nên message mới hiện hai lần dù server chỉ gửi một frame. Lỗi này xuất hiện khi gắn listener trong effect mà không có hàm cleanup.

Phần 2: WebSocket

## Sáu ngộ nhận phổ biến về WebSocket

Bấm vào từng nhận định để xem cách hiểu đúng.

Có WebSocket thì không cần REST API.  Connection còn mở nghĩa là message đã được lưu.  Mỗi user chỉ có một connection.  Client gửi `roomId` nào thì server phát vào room đó.  Reconnect tự động bảo đảm không mất, không trùng message.  WebSocket bảo đảm thứ tự nghiệp vụ.

Chọn một thẻ bên trái.

Cho lớp giải thích vì sao nhận định sai trước khi bấm. Mỗi nhận định đã có một mô phỏng làm phản ví dụ; nếu lớp chưa trả lời được, quay lại mô phỏng đó.

Phần 2: WebSocket

## Các quyết định thiết kế cho WebSocket

Bắt buộcphải làmNhóm tự chọnchọn và ghi lý doGiá trị minh họaví dụ, không phải quy định

Room tạo sẵn hay tạo động?Bắt buộc  Lịch sử qua HTTP hay WebSocket?Tự chọn  Hiển thị lạc quan hay chờ ack?Tự chọn  Chống trùng khi retry thế nào?Bắt buộc  Đồng bộ sau reconnect bằng cách nào?Tự chọn  Sắp xếp message theo trường nào?Tự chọn  Server lưu room membership ở đâu?Tự chọn  Xử lý listener khi đổi room thế nào?Bắt buộc

Chọn một thẻ bên trái.

Không bắt buộc mọi nhóm chọn cùng phương án. Lưu membership trong bộ nhớ chỉ đúng khi có một application server; nhiều instance cần message broker, nằm ngoài phạm vi bài này.

Phần 3

# Văn bản có định dạng

Cách chọn trình soạn thảo, lưu trữ định dạng và làm sạch dữ liệu trước khi hiển thị.

Không hướng dẫn API của editor cụ thể. Trọng tâm: editor sinh ra dữ liệu gì, dữ liệu nào là nguồn chuẩn, server làm gì để nội dung hiển thị an toàn.

Phần 3: Rich content

## Trình soạn thảo xuất ra dữ liệu gì?

Đậm
  Nghiêng
     Danh sách
 Link

Nhóm đọc **chương 3** trước buổi họp.

Tài liệu tham khảo ở trang MDN.

Chọn một đoạn văn bản rồi bấm nút định dạng. Nút Link gắn địa chỉ trang MDN.

Output

HTMLJSON

```
<p>Nhóm đọc <strong>chương 3</strong> trước buổi họp.</p><p>Tài liệu tham khảo ở trang MDN.</p>
```

Server chỉ nhận chuỗi bên phải. Bất kỳ ai cũng có thể gửi chuỗi khác mà không qua editor, nên editor không phải ranh giới tin cậy.

Ô bên trái là contenteditable của browser, đóng vai trò editor. Editor thực tế như Tiptap hay Quill giữ document model riêng và xuất HTML hoặc JSON theo quy định của từng thư viện. Output JSON ở đây mô phỏng cấu trúc kiểu ProseMirror.

Câu hỏi cho lớp: nếu editor lỗi hoặc chưa tải xong, người dùng có mất draft không? Nhóm phải chỉ ra nơi lưu giữ draft.

Phần 3: Rich content

## So sánh bốn thư viện soạn thảo phổ biến

| Editor | Output chính | License |
| --- | --- | --- |
| Tiptap | JSON theo ProseMirror, hoặc HTML | MIT cho phần lõi |
| Quill | Delta (một dạng JSON), hoặc HTML | BSD-3-Clause |
| CKEditor 5 | HTML | GPL-2.0-or-later hoặc thương mại |
| Editor.js | JSON theo block | Apache-2.0 |

License, tình trạng bảo trì và cách nâng major version là một phần của quyết định chọn editor.

Tổng hợp từ tài liệu chính thức, tháng 11/2026. Kiểm tra lại khi chọn.

Tiptap: getJSON() và getHTML(); một số extension và dịch vụ trả phí. Quill: getContents() trả Delta, getSemanticHTML() trả HTML. CKEditor 5: getData() trả HTML; từ v44, bản tự host phải khai báo licenseKey, dùng 'GPL' khi theo giấy phép mã nguồn mở. Editor.js: mỗi block là một object, định dạng inline nằm trong chuỗi HTML của block.

GPL ảnh hưởng tới việc phân phối mã nguồn của sản phẩm. Đối với bài tập môn học, điều này không gây ảnh hưởng, nhưng nhóm vẫn ghi license vào tài liệu.

Phần 3: Rich content

## Nên lưu định dạng HTML hay JSON?

HTMLEditor JSON

```
"content": {
  "format": "html",
  "version": 1,
  "body": "<p>Đọc <strong>chương 3</strong>.</p>"
}
```

|  |  |
| --- | --- |
| Hiển thị | Chèn vào DOM sau khi sanitize |
| Kiểm tra | Parse rồi lọc theo allowlist |
| Chuyển đổi | Biến đổi chuỗi HTML, dễ sót trường hợp |
| Đổi editor | Hầu hết editor nhập được HTML |

Chỉ một format là nguồn chuẩn. Bản khác, ví dụ text thuần để tìm kiếm, phải sinh lại được từ nguồn chuẩn.

Cả hai lựa chọn đều hợp lệ. Trường format và version cho renderer biết đọc message cũ thế nào sau khi editor nâng version hoặc bị thay.

Câu hỏi cho lớp: nếu năm sau chuyển từ Quill sang Tiptap, nhóm xử lý 50.000 message cũ (số giả định) thế nào? Câu trả lời phụ thuộc vào format chuẩn và việc có lưu version hay không.

Phần 3: Rich content

## Kiểm tra hợp lệ khác gì làm sạch nội dung?

### Validation

Sai cấu trúc hoặc vượt giới hạn thì từ chối cả message.

### Sanitization

Loại phần có thể gây hại khi hiển thị, giữ phần hợp lệ.

Server nhận message nào?

Chỉ có textNhậnTừ chối

Chỉ có ảnh, không có textNhậnTừ chối

`<p></p>`, không có ảnhNhậnTừ chối

Chỉ khoảng trắng, không có ảnhNhậnTừ chối

Text dài 50 KBNhậnTừ chối

Đoạn văn có link `https`NhậnTừ chối

Chỉ validate mà không sanitize: payload đúng cấu trúc vẫn có thể chứa href javascript. Chỉ sanitize mà không validate: message rỗng hoặc 5 MB text vẫn được lưu.

Rỗng phải xét trên nội dung sau khi trích text, không phải trên độ dài chuỗi. Giới hạn 10 KB là giả định.

Phần 3: Rich content

## Vì sao phải làm sạch HTML theo allowlist?

Payload

1. Link hợp lệ2. onerror3. javascript:4. script5. style, iframe

Server

Không xử lýChỉ chặn thẻ scriptAllowlist

1. Server nhận

```
<p>Xem <a href="https://developer.mozilla.org">tài liệu MDN</a> và <strong>đọc trước</strong>.</p>
```

2. Lưu vào DB

```
<p>Xem <a href="https://developer.mozilla.org">tài liệu MDN</a> và <strong>đọc trước</strong>.</p>
```

3. Tab khác hiển thị

Xem [tài liệu MDN](https://developer.mozilla.org/) và **đọc trước**.

Nội dung hợp lệ được giữ nguyên.

Allowlist của ví dụ: p, br, strong, em, ul, ol, li, a; thẻ a chỉ giữ href với scheme https, http, mailto. Bước 2 chạy bằng DOMParser trong browser; trang không chèn nội dung nguy hiểm vào DOM.

Với "Chỉ chặn thẻ script", chỉ payload 4 bị chặn. Link là dữ liệu không tin cậy: cả href lẫn chữ hiển thị đều do người gửi đặt. Ứng dụng thật dùng sanitizer được bảo trì như DOMPurify. Với format JSON, bước 2 là kiểm tra schema. Cookie HttpOnly giảm thiệt hại khi bị XSS nhưng không thay sanitization.

Phần 3: Rich content

## Sáu ngộ nhận về bảo mật nội dung định dạng

Bấm vào từng nhận định để xem cách hiểu đúng.

Editor không cho nhập script nên server không cần sanitize.  Dữ liệu do frontend của nhóm gửi luôn đáng tin.  `dangerouslySetInnerHTML` tự làm sạch HTML.  Chặn thẻ `script` là đủ để ngăn XSS.  Mọi URL trong `href` đều an toàn.  Thư viện bên thứ ba chịu trách nhiệm khi dữ liệu bị khai thác.

Chọn một thẻ bên trái.

Nhận định về dangerouslySetInnerHTML và về thẻ script có phản ví dụ trực tiếp ở slide sanitize. MIT, BSD, Apache và GPL đều cung cấp phần mềm "as is", không bảo hành.

Phần 3: Rich content

## Các quyết định thiết kế cho rich content

Bắt buộcphải làmNhóm tự chọnchọn và ghi lý doGiá trị minh họaví dụ, không phải quy định

Chọn editor nào?Tự chọn  HTML hay editor JSON làm nguồn chuẩn?Tự chọn  Có lưu format và version không?Bắt buộc  Hỗ trợ những định dạng nào?Bắt buộc  Validate và sanitize ở đâu?Bắt buộc  Hiển thị message cũ thế nào?Tự chọn  Giới hạn kích thước bao nhiêu?Tự chọn  Xử lý message rỗng thế nào?Bắt buộc

Chọn một thẻ bên trái.

Bài cốt lõi chốt một chính sách: server validate và sanitize theo allowlist trước khi lưu và trước khi phát. DB không chứa phần nguy hiểm và mọi tab nhận cùng nội dung đã làm sạch. Hệ quả cần ghi vào giới hạn: khi mở rộng allowlist sau này, dữ liệu cũ đã bị cắt theo allowlist cũ.

Phần 4

# Đính kèm ảnh trong tin nhắn

Upload qua HTTP, message tham chiếu ảnh qua WebSocket.

Kiểm tra file, xử lý ảnh, lưu trữ và phân phối đã học ở tuần 9. Phần này chỉ bàn cách ghép ảnh với message.

Phần 4: Ảnh

## Quy trình tải ảnh lên rồi gắn vào tin nhắn

Thành côngUpload xong, không gửi

TrướcTiếp

BrowserServerStorageDBchọn ảnh1POST /images2kiểm tra3ghi fileINSERT image4imageIdmessage:send5lưu message, gắn ảnh6message:new7

**Bước 1.** Người dùng chọn ảnh. Nút gửi bị khóa; rich text đang soạn giữ nguyên.

Bảng images

Trống

Storage

Trống

Bảng messages

Trống

Kịch bản thành công: bước 6 kiểm tra imageId và gắn ảnh vào message trong cùng transaction lưu message. Kịch bản thất bại: ảnh đã nằm trong storage và DB nhưng message không được lưu; bản ghi ở trạng thái unattached cho tới khi job dọn dẹp xóa. Hạn 24 giờ là giả định.

Không có đăng nhập nên server không biết ai upload. imageId phải khó đoán để người khác không gắn được ảnh chưa dùng của người khác; đây là giới hạn cần ghi vào tài liệu.

Phần 4: Ảnh

## So sánh ba cách truyền ảnh đính kèm

Base64 trong documentBinary trong eventMultipart, message mang imageId

Gửi một message có ảnh**2 MB**

Tải lịch sử 50 message**20 MB**

Gửi lại khi retry**2 MB**

* Ảnh nằm trong cột nội dung, dung lượng DB tăng nhanh
* Mỗi lần tải lịch sử phải tải kèm bytes ảnh
* Không cache ảnh riêng, không dùng được CDN
* Allowlist phải cho phép thẻ img với data URL

Giá trị minh họa Ảnh 1,5 MB; phần text của message 1 KB; lịch sử 50 message, trong đó 10 message có ảnh.

Base64 làm dữ liệu lớn thêm khoảng một phần ba (4 byte cho mỗi 3 byte gốc). Hai phương án đầu đều hoạt động trong demo nhỏ nên agent thường đề xuất; lý do loại bỏ là chi phí tăng theo lượng dữ liệu và việc mất các cơ chế sẵn có của HTTP.

Tên file, MIME type và phần mở rộng từ client không chứng minh file hợp lệ; server kiểm tra nội dung như tuần 9.

Phần 4: Ảnh

## Mô hình dữ liệu: Room, Message và Image

Tô sáng trường do

Client gửi lênServer tự đặt

Room

`id`seed tạo

`name`tên hiển thị

1 room
nhiều message

Message

`id`server cấp

`roomId`server kiểm tra

`clientMessageId`unique

`displayName`nhãn tự nhập

`content`validate, sanitize

`imageId`server kiểm tra

`createdAt`giờ server

0 hoặc 1
ảnh

Image

`id`ngẫu nhiên

`storageKey`server sinh

`mimeType`theo nội dung file

`width, height`server đo

`status`unattached, attached

`createdAt`giờ server

Client chỉ gửi năm trường này, và server vẫn kiểm tra từng trường.

Bytes ảnh nằm trong storage tại storageKey, không nằm trong DB. Message tham chiếu imageId, không tham chiếu đường dẫn file. URL ảnh do server tạo từ storageKey khi trả message, nên đổi từ local filesystem sang object storage không phải sửa bản ghi message.

Nếu sau này cho phép xóa message, nhóm cần quyết định xóa ảnh theo message hay giữ lại.

Phần 4: Ảnh

## Các quyết định thiết kế cho ảnh đính kèm

Bắt buộcphải làmNhóm tự chọnchọn và ghi lý doGiá trị minh họaví dụ, không phải quy định

Local filesystem hay object storage?Tự chọn  Giới hạn loại file và dung lượng?Tự chọn  Chuẩn hóa ảnh hay giữ nguyên?Tự chọn  Storage key và URL do ai sinh?Tự chọn  Gắn ảnh vào message lúc nào?Tự chọn  Ảnh đã upload nhưng không được dùng?Tự chọn  Khi upload lỗi, nội dung đang soạn được xử lý thế nào?Bắt buộc

Chọn một thẻ bên trái.

Bài cốt lõi cho phép dùng local filesystem. Nhóm có thể dùng lại object storage của tuần 9 nếu đã có.

Phần 5

# Bài tập thực hành

Tự thiết kế giao ước, xây dựng và kiểm chứng ứng dụng Chat Room.

Phần này chỉ nêu yêu cầu đầu ra và tiêu chí kiểm chứng. Nhóm tự thiết kế API, sự kiện WebSocket, lược đồ dữ liệu và kịch bản kiểm thử dựa trên bốn phần trước.

Phần 5: Bài tập

## Yêu cầu ứng dụng cần xây dựng

### Chức năng Bắt buộc

* Có sẵn tối thiểu hai phòng chat; mỗi phòng lưu lịch sử độc lập và giữ nguyên dữ liệu sau khi tải lại trang hoặc khởi động lại máy chủ.
* Người dùng nhập tên hiển thị rồi chọn phòng; tin nhắn mới xuất hiện ngay trên các tab cùng phòng, không lọt sang phòng khác.
* Trình soạn thảo hỗ trợ đoạn văn, in đậm, in nghiêng, danh sách và liên kết; nội dung hiển thị an toàn trước mã độc.
* Mỗi tin nhắn đính kèm tối đa một hình ảnh; nội dung đang soạn không bị mất khi tải ảnh thất bại.

### Ràng buộc hệ thống Bắt buộc

* Máy chủ lưu tin nhắn thành công vào cơ sở dữ liệu rồi mới phát tới các tab trong phòng; gửi lại cùng một tin nhắn không tạo bản ghi trùng.
* Kết nối chỉ được gửi và nhận tin nhắn của phòng đã tham gia; đổi phòng hoặc kết nối lại sau khi mất mạng không bỏ lỡ hay lặp tin nhắn.
* Máy chủ tự kiểm tra, làm sạch nội dung văn bản và xác thực nội dung tệp ảnh thay vì tin dữ liệu từ trình duyệt.

Ngoài phạm vi bài này: đăng nhập, phân quyền, quản lý phòng, trạng thái trực tuyến, sửa hoặc xóa tin nhắn, nhiều ảnh trong một tin nhắn.

Không cung cấp sẵn endpoint hay tên event mẫu để sinh viên tự thiết kế contract từ yêu cầu hành vi.

Phần 5: Bài tập

## Nhóm tự thiết kế và tự kiểm thử

### Phần nhóm tự quyết định Ghi rõ lý do

* Thiết kế đặc tả giao tiếp HTTP và WebSocket, cấu trúc tin nhắn và lược đồ cơ sở dữ liệu.
* Chọn thư viện soạn thảo (kèm phiên bản, giấy phép), định dạng lưu trữ chuẩn và chính sách lọc nội dung.
* Chọn nơi lưu tệp ảnh, giới hạn dung lượng và cách xử lý ảnh đã tải lên nhưng chưa gắn tin nhắn.
* Chọn cách hiển thị trạng thái gửi trên giao diện và cách đồng bộ phần bị bỏ lỡ khi kết nối lại.

### Yêu cầu kiểm thử Bắt buộc

* Kiểm thử đồng thời trên nhiều tab ở cùng phòng và khác phòng; đối chiếu giao diện với cơ sở dữ liệu và kho lưu tệp.
* Tự xây dựng kịch bản kiểm thử các tình huống sự cố: lỗi ghi dữ liệu, mất mạng giữa chừng, gửi lặp, giả mạo tệp ảnh, chèn mã độc và khởi động lại máy chủ.
* Ghi nhận thẳng thắn các giới hạn còn tồn tại của hệ thống sau khi kiểm thử.

Nhóm có thể dùng coding agent trong quá trình làm nhưng phải tự chốt thiết kế trước và tự kiểm thử độc lập trên trình duyệt, cơ sở dữ liệu và kho lưu tệp.

Phần 5: Bài tập

## Sản phẩm và bằng chứng cần nộp

### Mã nguồn và tài liệu Bắt buộc

* Mã nguồn chạy được kèm hướng dẫn cài đặt và khởi chạy.
* Tài liệu ngắn trình bày kiến trúc, đặc tả giao tiếp, các quyết định thiết kế và giới hạn còn lại.
* Ghi rõ phần nào được sinh bằng coding agent và phần nào nhóm đã tự rà soát hoặc chỉnh sửa.

### Bằng chứng kiểm chứng Bắt buộc

* Video chạy thử trên nhiều tab có mở tab Network, gồm cả thao tác tải lại trang, ngắt kết nối và khởi động lại máy chủ.
* Bằng chứng đối chiếu giữa giao diện, bản ghi trong cơ sở dữ liệu và tệp ảnh trong kho lưu trữ.
* Kết quả thử nghiệm dữ liệu lỗi hoặc mã độc kèm tối thiểu một báo cáo lỗi (bug report) nhóm phát hiện khi làm bài.

Khi vấn đáp, nhóm mở mã nguồn và bằng chứng trực tiếp để giải thích cách hệ thống bảo đảm từng yêu cầu.

Ôn tập

## Câu hỏi trắc nghiệm ôn tập

Câu 1 / 6

Trang hiển thị tiến độ xử lý video; chỉ server gửi cập nhật. Kỹ thuật nào phù hợp nhất?

WebSocketServer-Sent EventsPolling mỗi 100 msLong polling, timeout 1 giây

Chọn một đáp án.

Câu tiếp Làm lại

Cho lớp chọn trước khi bấm. Nếu trả lời sai, quay lại mô phỏng tương ứng.

Đọc thêm

## Tài liệu tham khảo

* [RFC 6455: The WebSocket Protocol](https://www.rfc-editor.org/rfc/rfc6455)
* [MDN: The WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
* [WHATWG HTML: Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
* [OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
* [DOMPurify](https://github.com/cure53/DOMPurify)

* [Tiptap: Output JSON and HTML](https://tiptap.dev/docs/guides/output-json-html)
* [Quill: Delta](https://quilljs.com/docs/delta)
* [CKEditor 5: License and legal terms](https://ckeditor.com/docs/ckeditor5/latest/getting-started/licensing/license-and-legal.html)
* [Editor.js: Base concepts](https://editorjs.io/base-concepts)

RFC 6455 và đặc tả SSE là nguồn cho phần so sánh kỹ thuật. OWASP XSS Prevention Cheat Sheet là nguồn cho phần sanitize và URL scheme.

#### Ghi chú giảng

Bài học kết hợp kiến thức các tuần trước: component và state, REST API, database, upload ảnh của tuần 9, editor của bên thứ ba, sanitization và làm việc với coding agent.

Trọng tâm là phân chia trách nhiệm, chọn contract và kiểm tra hệ thống, không phải cú pháp WebSocket hay API của một editor. Dữ liệu trên các slide tương tác là minh họa, chạy trong browser, không gọi server.

1 / 39

Realtime Web Application     Ghi chú

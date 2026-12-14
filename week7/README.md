# Week 7 — Soucha | Xác thực cho REST API và SPA

Bài 1 dùng Express và Prisma trong `api/`, giao diện JavaScript chạy trong trình duyệt ở `web/`. Thư mục `restaurant/` là bản tham khảo cũ. Tuần này mọi tài khoản đã kích hoạt đều có quyền CRUD. Phần phân quyền theo vai trò và MFA nằm ở tuần 8.

## Chạy ứng dụng

Dùng Node.js 20 trở lên và npm. Mở terminal tại thư mục gốc repository. Dừng server tuần 6 nếu đang dùng cổng 3001.

```powershell
cd week7
npm ci
npm run setup
npm run dev
```

Mở [thực đơn](http://localhost:5173/dishes), [đăng nhập](http://localhost:5173/login) hoặc [quản trị](http://localhost:5173/admin/dishes). API mặc định chạy ở `http://localhost:3001/api`.

- **Máy mới** — Khi thiếu `api/.env`, setup tạo file từ [mẫu cấu hình](api/.env.example), sinh khóa JWT ngẫu nhiên 32 byte và dùng SQLite cục bộ. Setup tạo hai Prisma Client, đồng bộ SQLite và thêm dữ liệu mẫu. Có thể xem thực đơn và tìm theo tên ngay.
- **Supabase dùng chung** — Giữ `api/.env` hiện có. Khi `DATABASE_URL` là PostgreSQL, setup mặc định chỉ tạo Prisma Client. Dùng `npm run test:live` để kiểm tra kết nối chỉ đọc. Tài khoản và dữ liệu của tuần 6 dùng được nếu schema đã đầy đủ. Xem [hướng dẫn SQL](api/sql/README.md) nếu cần bổ sung bảng. Chỉ dùng `npm run setup -- --init-postgres` cho PostgreSQL mới cần khởi tạo, vì lệnh này thay đổi schema và thêm dữ liệu.
- **Cấu hình thủ công** — Nếu file cũ thiếu `JWT_ACCESS_SECRET`, tạo giá trị bằng `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`. Lưu riêng trong `api/.env`. Không commit file này. Setup giữ nguyên các file môi trường đã có.
- **Hai origin** — `SPA_ORIGIN` phải khớp chính xác origin của web, mặc định `http://localhost:5173`. `web/.env` chứa `WEB_PORT` và `API_BASE_URL`. Đổi cấu hình xong cần khởi động lại. API xử lý preflight OPTIONS cho JSON và Authorization.

Để đăng ký thật, đặt `RECAPTCHA_V2_SITE_KEY`, `RECAPTCHA_V2_SECRET_KEY` loại Checkbox cho hostname của web. Nếu cả hai trống, hệ thống dùng cặp `LOGOUT_RECAPTCHA_V2_*` cũ. Điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM` và cặp `SMTP_USER`, `SMTP_PASS` theo nhà cung cấp. Không gửi khóa qua chat hay đưa vào ảnh nghiệm thu.

Để thử đăng nhập trên SQLite khi chưa có SMTP, đặt `AUTH_SEED_EMAIL` và `AUTH_SEED_PASSWORD` trong `api/.env`, sau đó chạy `npm run db:seed:auth --workspace @soucha/api`. Lệnh tạo tài khoản viewer đã kích hoạt nếu email chưa tồn tại. Chỉ chạy trên database thử nghiệm.

## Luồng JWT

```mermaid
sequenceDiagram
    participant Web as SPA
    participant API as Express
    participant DB as Database
    Web->>API: POST /api/auth/login
    API->>DB: Đọc bộ đếm, tài khoản và hash mật khẩu
    API->>API: Kiểm tra giới hạn, CAPTCHA nếu cần, mật khẩu và trạng thái
    alt Tài khoản active và email đã xác minh
        API-->>Web: 200, ok=true, accessToken, expiresIn=60
        Web->>Web: Giữ JWT trong bộ nhớ
        Web->>API: GET /api/chefs với Bearer
        API->>API: Kiểm tra chữ ký, iss, aud, exp và sub
        API->>DB: Đọc lại user, trạng thái và role theo sub
        API-->>Web: 200 nếu hợp lệ, 401 nếu mất xác thực
    else Sai thông tin hoặc chưa kích hoạt
        API-->>Web: 200, ok=false, không cấp JWT
    end
```

SPA giữ JWT trong biến của module `web/src/api.js` để token mất khi tải lại trang hoặc đóng tab. Không ghi vào cookie hay Web Storage. XSS vẫn có thể gửi request bằng phiên đang mở, vì vậy giao diện đưa dữ liệu người dùng vào DOM qua thuộc tính văn bản. Không dùng refresh token. Khi đăng xuất hoặc đổi mật khẩu, SPA xóa JWT. Bản sao vẫn có hiệu lực tối đa đến `exp` nếu tài khoản còn active và đã xác minh. Đổi mật khẩu cũng hủy các session SSR của tài khoản trong database chung.

| Thao tác | Kết quả cần kiểm tra |
| --- | --- |
| Khách xem `GET /api/dishes`, `/api/dishes/paged`, `/api/dishes/:id` | 200, có thể tìm kiếm và phân trang. Chi tiết công khai ẩn dữ liệu nhân viên và tồn kho. |
| Ghi món, đọc hoặc ghi chefs, ingredients và quan hệ | Yêu cầu Bearer của tài khoản active. Thiếu hoặc sai JWT trả 401 `UNAUTHENTICATED`, hết hạn trả 401 `TOKEN_EXPIRED`. |
| SPA nhận 401 / 403 | 401 xóa token và về đăng nhập. 403 giữ phiên và báo thiếu quyền. |
| `POST /api/auth/register` | Kiểm tra CAPTCHA trước khi băm mật khẩu. Bỏ qua role do client gửi, luôn tạo viewer pending. Email mới và đã có cùng thông báo. |
| `POST /api/auth/activate`, `/api/auth/activate/resend` | OTP 6 số, lưu hash, hạn 10 phút, dùng một lần. Gửi lại sau 60 giây, giữ số lần sai. Sai, hết hạn hoặc đã dùng trả `INVALID_OTP`. Kích hoạt xong cần đăng nhập riêng. |
| `POST /api/auth/login` | `INVALID_CREDENTIALS` hoặc `ACCOUNT_NOT_ACTIVATED`. Từ 3 lần sai cần CAPTCHA. Thiếu trả `CAPTCHA_REQUIRED`, sai trả `INVALID_CAPTCHA`. Lần sai thứ 10 khóa 5 phút trong cửa sổ đếm 15 phút. |
| `POST /api/auth/forgot` | Cùng phản hồi cho email có và không có tài khoản. Tối đa 3 yêu cầu mỗi email trong 15 phút. |
| `GET /api/auth/reset`, `POST /api/auth/reset` | Link email mở trang SPA. GET chỉ kiểm tra. POST thành công tiêu thụ token, không tự đăng nhập. Link cũ, hết hạn hoặc đã dùng trả `INVALID_RESET_TOKEN`. |
| `POST /api/auth/logout` | Cần Bearer còn hiệu lực. Khi thành công, SPA xóa token khỏi bộ nhớ. |

Các lỗi nghiệp vụ trong biểu mẫu trả HTTP 200 với `ok: false`. Vượt hạn mức trả 429 `RATE_LIMITED` cùng `Retry-After`. Sự cố nhà cung cấp khi kiểm tra CAPTCHA hay thiếu cấu hình mail trả 503. Trường CAPTCHA trong JSON là `g-recaptcha-response`. Đăng ký và reset gửi cả `password` và `confirmPassword`.

## Chuyển từ tuần 6 và kiểm tra trước khi nộp

| Thành phần từ SSR | Thay đổi tại tuần 7 |
| --- | --- |
| `credentials.js`, `captcha.js`, `recaptcha-v2.js`, `mail.js` | Giữ cách băm, xác minh và gửi thư. Link reset dùng origin của SPA. |
| `registration.js`, `login.js`, `password-reset.js`, `throttle.js` | Dùng lại vòng đời tài khoản, OTP và giới hạn thử. Các route nhận JSON và trả mã lỗi cho SPA. |
| Session và cookie | `api/src/auth/access-token.js` cấp và xác thực JWT. `router.js` kiểm tra các API cần đăng nhập. |
| Form EJS | `web/src/auth.js` dựng form. `app.js` bảo vệ đường dẫn quản trị và `api.js` gửi Bearer. |

**Lỗi đã sửa có thể tái hiện trên bản cũ** — Mở cửa sổ ẩn danh, truy cập `/dishes` và gọi `GET /api/dishes/paged?pageSize=12`. Bản cũ chuyển trang về login và trả 401. Sau sửa, giao diện hiện món và API trả 200. Vẫn trong cửa sổ đó, mở `/admin/dishes` phải chuyển về login và `GET /api/chefs` phải trả 401. Hai bài kiểm tra ở `tests/auth.test.js` và `tests/auth-browser.js` chạy lại các bước này.

Khi nghiệm thu, đối chiếu giao diện, Network, Application, kết quả gọi API trực tiếp và bản ghi DB. Che Authorization, email, OTP, token CAPTCHA, link reset, hash và thông tin kết nối. Kiểm thử tự động dùng dịch vụ giả lập cho CAPTCHA và email. Cần kiểm tra riêng việc nhận thư và giải CAPTCHA thật.

## Dữ liệu giả lập để thử tìm kiếm

Dataset `soucha-demo-beverages-v1` có **1.200 món/biến thể**, chia đều 400 `coffee`, 400 `matcha`, 400 `houjicha`. Tên phân biệt công thức, loại sữa, nóng/đá, cỡ M/L và mức đường; giá 28.000–59.000 VND. Đây là món giả lập, không phải đơn hàng hoặc dữ liệu crawl. Mô tả có tag `[soucha-demo-beverages-v1]` để nhận biết; ảnh matcha/houjicha dùng ảnh có sẵn làm minh họa, coffee dùng placeholder của web.

Chạy trong thư mục `week7` trên database thử nghiệm riêng.

```powershell
npm run db:seed:beverages -- --preview
npm run db:seed:beverages
npm run db:seed:beverages -- --apply
```

`--preview` xem mẫu không cần database. Lệnh không có cờ chỉ kiểm tra số món sẽ thêm, không ghi. Chỉ `--apply` mới nhập vào database theo `api/.env`. Script chạy trong transaction, chỉ thêm tên chưa có, chạy lại không tạo trùng và không xóa/sửa món cũ hay quan hệ hiện tại. Nếu trùng tên với món không thuộc dataset, script dừng thay vì ghi đè. Bộ lọc giao diện có thêm Coffee; thử `/dishes?category=coffee`, tìm `Cà phê sữa`, `Matcha`, `Houjicha` hoặc sắp xếp theo giá. Dữ liệu mới không tự thêm công thức, gán đầu bếp hay thay đổi tồn kho.

Nếu nhiều tuần dùng chung database, dữ liệu thêm vào sẽ hiển thị ở mọi ứng dụng cùng kết nối.

## Tối ưu tải món, FTS và danh sách Chef

API phân trang lấy items và total trong một câu SQL. Tải thêm/Cuộn liên tục chuẩn bị trước tối đa một trang, dùng lại request đang chạy và hủy khi đổi điều kiện. Ảnh/font được cache 24 giờ; dữ liệu API/config/source vẫn được tải mới. Xem số đo và chi tiết tại [performance-and-search-setup.md](./docs/performance-and-search-setup.md).

FTS dùng cột `tsvector` khớp Prisma và trigger tự cập nhật từ name/description. Chạy `npm run db:search-setup` để đồng bộ database hiện có; `npm run db:push --workspace @soucha/api` tự chạy setup trước/sau. Helper thực thi nguyên file SQL; giữ cả function/DO block và comment.

Danh sách 28 Chef đã chuyển sang thứ tự tên Việt Nam, chuyên môn Pha chế, được thêm không trùng bằng `npm run db:seed:chefs -- --apply`. Xem trước tên bằng `npm run db:seed:chefs -- --preview`. Người đã có không bị ghi đè.

## Cấu trúc

```text
week7/
  api/
    prisma/schema.prisma     PostgreSQL, quan hệ kế thừa và cột/index tìm kiếm
    prisma/search-setup.sql  Extension, helper và trigger cập nhật FTS
    prisma/schema.sqlite.prisma  Database local/test độc lập
    prisma/seed.js           Tám món Soucha, đầu bếp, nguyên liệu, liên kết mẫu
    src/auth/               Đăng ký, OTP, login JWT, logout, forgot và reset
    src/app.js              Route, response, CORS, lỗi kỹ thuật
    src/validation.js       Validate JSON, whitelist, partial PATCH, parse id
    src/relations.js        Công thức, gán đầu bếp, giao dịch nguyên tử
    src/database.js         Chọn Prisma Client từ DATABASE_URL
    sql/                    Schema và seed PostgreSQL
    src/soucha-menu.js      Dữ liệu món kế thừa
    server.js              Chạy Express + Prisma
  web/
    index.html             Document duy nhất của SPA
    server.js              Static server, fallback index.html, cấu hình public
    src/auth.js            Form tài khoản và reCAPTCHA
    src/app.js             History router và các trang
    src/api.js             Lớp fetch, ba tầng lỗi
    src/menu-pagination.js Ba UI phân trang, tìm kiếm và lọc thực đơn
    src/resources.js       Cấu hình form và validate phía client
    src/dom.js             Dựng DOM an toàn bằng textContent/DOM properties
    src/recipe-editor.js   Nguyên liệu có sẵn/tạo mới trong form món
    src/search-select.js   Dropdown gõ tìm kiếm cho nguyên liệu và món đầu bếp
    src/relations.js       Công thức, sửa lượng, xác nhận gỡ, gán đầu bếp
    public/                Logo, ảnh và CSS
  tests/                   Kiểm tra API, fallback và browser
  docs/requests.http       Request mẫu để trình diễn
  REQUIREMENT.md           Yêu cầu bài tập đã trích
  BAO-CAO-DOI-CHIEU.md      Phần đã làm và đối chiếu nghiệm thu
```

Frontend dùng JavaScript ES modules thuần và router tự viết bằng History API (`pushState`, `popstate`). Không có SSR, framework server render, kho dữ liệu toàn cục hay bước build. `web/server.js` chỉ phục vụ file và cấu hình URL API công khai; không đọc model hoặc database. Font Kodchasan được lưu cục bộ ở `web/public/fonts`, dùng thống nhất cho chữ tiếng Việt, không tải font bên ngoài khi mở trang.

## Các trang

| Đường dẫn | Chức năng |
| --- | --- |
| `/dishes?q=matcha` | Danh sách người dùng, tìm theo tên, lưu query trong URL |
| `/dishes/:id` | Chi tiết đầy đủ các trường món |
| `/admin/dishes` | Danh sách quản trị món |
| `/admin/chefs` | Danh sách đầu bếp |
| `/admin/ingredients` | Danh sách nguyên liệu |
| `/admin/:resource/new` | Thêm bản ghi |
| `/admin/:resource/:id/edit` | Đọc theo id rồi sửa |
| `/admin/:resource/:id/delete` | Đọc theo id, xác nhận rồi mới xóa |
| `/admin/dishes/:id` | Công thức, tồn kho, số phần làm được, đầu bếp |
| `/admin/dishes/:id/ingredients/new` | Thêm nguyên liệu có sẵn hoặc tạo mới vào công thức |
| `/admin/dishes/:id/ingredients/:ingredientId/edit` | Sửa lượng dùng cho một phần |
| `/admin/dishes/:id/ingredients/:ingredientId/delete` | Xác nhận gỡ nguyên liệu, giữ nguyên liệu trong kho |
| `/admin/chefs/:id` | Danh sách món phụ trách và form gán món |
| `/admin/chefs/:id/dishes/:dishId/delete` | Xác nhận gỡ món khỏi đầu bếp |

`:resource` là `dishes`, `chefs` hoặc `ingredients`. Sau thêm/sửa món, chuyển tới chi tiết; sau thêm/sửa đầu bếp và nguyên liệu, chuyển tới danh sách. Sau xóa luôn chuyển danh sách. Trang đích tự GET dữ liệu mới.

Ngay trong form thêm/sửa món, bấm **Thêm dòng nguyên liệu**, chọn nguồn **Chọn từ kho** hoặc **Tạo nguyên liệu mới**, rồi nhập lượng dùng. Có thể thêm nhiều dòng. Món, nguyên liệu mới và các dòng công thức được lưu trong cùng transaction; nếu một dòng sai thì không ghi dữ liệu dang dở. Gỡ dòng trong form chỉ có hiệu lực khi lưu. Số phần = giá trị nhỏ nhất của `floor(stock / amount)`; công thức trống = 0; thêm công thức không tự trừ kho.

Ô **Nguyên liệu** khi chọn từ kho và ô **Món ăn** khi gán cho đầu bếp đều có tìm kiếm ngay trong danh sách xổ xuống. Bấm ô để mở, gõ tên để lọc tức thì, chấp nhận cả không dấu và không phân biệt hoa/thường (ví dụ `sua`, `duong`, `TRA DAO`). Chọn bằng chuột hoặc phím mũi tên + Enter; Esc hoặc chuyển ra ngoài để đóng. Phải chọn một kết quả hợp lệ, chỉ nhập từ khóa không được coi là đã chọn; đổi từ khóa sẽ bỏ ID cũ để tránh lưu nhầm. Món đã gán cho đầu bếp không xuất hiện trong danh sách để gán thêm.

## Ba cách phân trang

Trang thực đơn có thanh chọn **Số trang / Tải thêm / Cuộn liên tục**. Cả ba lấy từng phần dữ liệu qua `/api/dishes/paged`; số trang thay danh sách, hai kiểu còn lại nối thêm. Có chọn số món mỗi lượt, lọc category/trạng thái/khoảng giá và sort tên/giá trên toàn bộ tập phù hợp tại server.

- `/dishes?view=pages&page=2&pageSize=12`: Reload/copy link/Back giữ đúng trang và điều kiện.
- `/dishes?view=more&pageSize=12`: Tải thêm theo nút; khi mở lại link bắt đầu từ page 1.
- `/dishes?view=infinite&pageSize=12`: Cuộn gần cuối để tải tiếp; khi mở lại link bắt đầu từ page 1; có nút Tải thêm dự phòng.

UI mặc định 12 món/lượt, chọn 12 / 24 / 36 / 48 / 96 để khớp 4 món/hàng. Liên kết cũ có kích thước chưa phù hợp được làm tròn lên bội số 4, tối thiểu 12 và khởi động lại từ trang 1; filter/sort được giữ nguyên. API vẫn nhận 1–100 theo hợp đồng cũ.

Ở kiểu Số trang, bấm dấu `…` để mở hộp nhập số trang cần đến. Số trang phải là số nguyên trong phạm vi hiện có; chuyển trang giữ nguyên từ khóa, bộ lọc, sắp xếp và số món mỗi lượt.

Đổi điều kiện hoặc kiểu xem bắt đầu lại từ đầu, không trộn response cũ. Tải tiếp lỗi giữ cards cũ và thử lại đúng trang. [Đối chiếu HTML bài giảng](./docs/doi-chieu-html-pagination.md). Kiểm tra riêng UI bằng `npm run test:pagination:browser`; ảnh và báo cáo tạo trong `tests/results/`.

## UI và chuyển động

Hero dùng logo Soucha. Đổi bộ lọc giữ vị trí và focus, đổi trang số đưa tới vùng kết quả, và hero được tái sử dụng khi chỉ đổi query. Back/Forward khôi phục vị trí trong nội dung hiện có. Hai kiểu nối thêm vẫn bắt đầu lại từ trang 1.

Chạy `npm run test:pagination:browser` để kiểm tra điều hướng, vị trí cuộn và bàn phím.

## API contract

**Tìm kiếm thông minh tự động:** `mode=smart` kết hợp full-text với bỏ dấu tiếng Việt, Levenshtein và trigram trên từng từ. UI không có ô Cách tìm. `houjicha whisk`, `houcha` và `houjcha whsik` tìm được **Houjicha Cold Whisk**; `kswh` là gợi ý ký tự yếu khi không có kết quả tốt hơn. Các ca `báh bì → Bánh bò` được kiểm tra trên database test riêng. Ô Sắp xếp chỉ cho chọn tên/giá/mới nhất; nếu chưa chọn thì hệ thống tự sắp xếp phù hợp. Cả ba kiểu phân trang giữ từ khóa và điều kiện. [Cách sử dụng, điểm tương đồng và giới hạn](./docs/full-text-search.md). Chỉ chạy `npm run db:search-setup` nếu PostgreSQL cần cài các hàm tìm kiếm và nhóm đã thống nhất thay đổi schema. `npm run test:fulltext:browser` kiểm tra UI bằng PostgreSQL cục bộ.

API **`GET /api/dishes/paged?page=1&pageSize=10`** dùng chung cho UI số trang, Load More và Infinite Scroll. API phân trang tại database, trả `{ ok: true, data: { items, total, page, pageSize }, error: null }`; tối đa 100 món/trang. Hỗ trợ `q`, `category`, `minPrice`, `maxPrice`, `available`, `sort`, áp dụng trước phân trang. Contract và hướng dẫn tích hợp: [docs/pagination-api.md](./docs/pagination-api.md). Chạy `npm run test:pagination:live` để xác nhận từng trang trên Supabase mà không sửa dữ liệu.

Cho mỗi resource trong ba tên trên:

| Method | URL | Kết quả thành công |
| --- | --- | --- |
| GET | `/api/:resource?q=...` | `{ "ok": true, "data": [] }` hoặc mảng bản ghi |
| GET | `/api/:resource/:id` | Bản ghi |
| POST | `/api/:resource` | Bản ghi đã tạo |
| PATCH | `/api/:resource/:id` | Bản ghi sau cập nhật từng phần |
| DELETE | `/api/:resource/:id` | `{ "ok": true, "data": null }` |

Handler thành công hoặc lỗi nghiệp vụ đều trả **200** theo quy ước đề. Lỗi nghiệp vụ: `{ "ok": false, "error": { "code": "NOT_FOUND", "message": "..." } }`, hoặc `VALIDATION_FAILED` với `fields`. URL/method sai trả **404**, JSON không đọc được **400**, database/hệ thống lỗi **500**; các lỗi kỹ thuật không có `ok`. Preflight OPTIONS trả **204**. Origin không được phép trả **403** và không có header cho phép origin đó.

API kiểm tra kiểu JSON: `price`/`stock` là số nguyên không âm, `available` là boolean, không tự đổi chuỗi số thành số. `name` bắt buộc cả ba model; `specialty` và `unit` cũng bắt buộc theo form tuần 3. Trường tùy chọn có giới hạn độ dài; đường dẫn ảnh chỉ cho phép `/beverages/...`. Id sai định dạng trả `NOT_FOUND` trước khi query database. PATCH bỏ qua trường không thuộc whitelist; body không có trường cập nhật hợp lệ trả lỗi `_form`.

GET món hỗ trợ thêm `category`, `sort=price-asc|price-desc` như tuần 3. GET chi tiết món trả thêm `ingredients` và `servings`. Với JWT hợp lệ, phản hồi còn có `chefs` và chi tiết kho. POST/PATCH món có thể nhận:

```json
{
  "name": "Matcha mới",
  "price": 35000,
  "ingredients": [
    { "ingredientId": 1, "amount": 10 },
    { "ingredient": { "name": "Sữa mới", "unit": "ml", "stock": 1000 }, "amount": 200 }
  ]
}
```

`ingredients` vắng mặt khi PATCH thì giữ công thức; gửi mảng thay thế toàn bộ công thức; gửi `[]` để gỡ hết liên kết. Nguyên liệu gỡ ra vẫn ở trong kho. Không chấp nhận dòng trùng, lượng không phải integer ≥ 1 hoặc id không tồn tại. Lỗi từng dòng có khóa như `ingredients.0.amount` để form hiển thị đúng vị trí.

API quan hệ: GET/POST `/api/dishes/:id/ingredients`; GET/PATCH/DELETE `/api/dishes/:id/ingredients/:ingredientId`; GET/POST `/api/chefs/:id/dishes`; GET/DELETE `/api/chefs/:id/dishes/:dishId`. Đều giữ contract 200 + ok/data/error như các API chính.

## Kiểm tra

```powershell
npm test
npm run test:auth:browser
npm run test:browser
npm run test:pagination:browser
npm run test:fulltext:browser
npm run test:live
```

### Bruno cho CRUD trên database thử nghiệm

Collection cũ có thao tác ghi. Chỉ chạy với database thử nghiệm, cấu hình Bearer cho các request cần xác thực. API mặc định chạy ở cổng 3001.

```powershell
npm run test:bruno
```

Collection: `bruno/restaurant-api`.
Báo cáo: `bruno/restaurant-api/TEST-PLAN.md`.
Ma trận: `bruno/restaurant-api/TEST-MATRIX.md`.


Browser test mặc định dùng Google Chrome đã cài. Có thể chỉ định Chromium/Edge bằng `BROWSER_EXECUTABLE` nếu máy không có Chrome:

```powershell
$env:BROWSER_EXECUTABLE = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm run test:browser
```

`npm test` và browser test tự chạy server trên cổng ngẫu nhiên, tạo SQLite riêng trong `tests/.tmp`; không dùng hay sửa database demo. Ngoài CRUD, JSON, CORS, 404/500 và fallback, có kiểm tra giao dịch công thức, đầu bếp, schema tuần 3 và chạy SQL trên PostgreSQL cục bộ. Browser test kiểm tra form nguyên liệu, gỡ có xác nhận, glyph tiếng Việt, navigation và preflight. Ảnh và báo cáo JSON tạo tại `tests/results/`, được gitignore. Test 500 chỉ làm hỏng bảng trong database test riêng.

`npm run test:live` là lệnh riêng, chỉ đọc số bản ghi từ database thật theo `api/.env`; không ghi/xóa và không in URL. Nếu kết quả vẫn có `provider: sqlite` thì `.env` chưa đổi sang PostgreSQL.

Request HTTP để chạy lại nằm ở `docs/requests.http`. Báo cáo phần mở rộng week5 xem [BAO-CAO-DOI-CHIEU.md](./BAO-CAO-DOI-CHIEU.md); đối chiếu lộ trình từ restaurant tuần 3 đến tuần 5 xem [DOI-CHIEU-WEEK4.md](./DOI-CHIEU-WEEK4.md).

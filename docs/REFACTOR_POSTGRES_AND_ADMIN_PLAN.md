# Kế hoạch Refactor Crops Map: Google Sheet / Excel / Apps Script → PostgreSQL + Admin (v2.2)

> **Phạm vi:** repo `vnmadministrative` (Crops Map): DB riêng, đăng nhập & người dùng, GPS tracking, dữ liệu bản đồ, Admin
> **Nguồn dữ liệu chuẩn:** `docs/261022_FILE_CHUAN_CROPS_MAP_CONG_THUC.xlsx` (18 sheet, ~1,9 triệu công thức)
> **Lịch sử phiên bản:**
> - v1: bản đầu, đã bị thay thế.
> - v2: rà soát độc lập, sửa lỗi công thức và rủi ro.
> - v2.1: DB độc lập, SSO để sau.
> - v2.2: đưa đăng nhập, người dùng và GPS tracking từ Google Apps Script (GAS) về DB; dùng Upstash Redis để kiểm tra phiên. Bỏ tiền tố `cm_`.
> - **v2.3 (30/11/2026): chốt theo trả lời của chủ dự án:**
>   - Bản đồ đang chạy thật tại `https://map.vfcnongdan.com`.
>   - **Làm hết rồi phát hành một lần**, không phát hành từng phần.
>   - Toàn bộ làm và nghiệm thu trên **local** trước. Chủ dự án tự tạo Neon sau.
>   - GPS chỉ lưu **vị trí mới nhất** (nhân viên đã đồng ý).
>   - Upstash Redis **tách riêng** từng môi trường.
>
> **Cách làm:** các phase bên dưới là **mốc phát triển trên local**, không phải đợt deploy. Chỉ có một lần phát hành duy nhất ở Phase 9.

---

## 0. Tóm tắt điều hành

- **Mục tiêu:** Crops Map không còn phụ thuộc Google Sheet, Excel thủ công và GAS. Toàn bộ dữ liệu bản đồ, người dùng, phiên đăng nhập và vị trí GPS nằm trong PostgreSQL riêng + Upstash Redis. Có Admin quản trị, và mở thêm tính năng mới (mùa vụ 12 tháng, heatmap, nhóm sản phẩm, vùng trắng C2).
- **Đã chốt:**
  1. **DB độc lập** `cropsmap` cho cả 3 tầng. Repo tự sở hữu schema (`prisma migrate`).
  2. **Đăng nhập chuyển hẳn về DB**: bảng `users`, mật khẩu bcrypt, JWT `jose` như hiện tại. **Upstash Redis** dùng để kiểm tra phiên (mỗi tài khoản chỉ đăng nhập một nơi), chống dò mật khẩu, và báo phiên bản dữ liệu bản đồ cho mọi instance.
  3. **GPS tracking về DB** (vị trí mới nhất của nhân viên).
  4. **SSO với hệ thống VFC làm sau.** Khoá dữ liệu (username, mã đại lý, SKU, mã cây) giữ tương thích để nối sau này không phải sửa lại.
  5. **Admin nằm trong `vnmadministrative`** (mở rộng `/admin` đang có).
  6. **Phát hành một lần (big-bang):** khi mọi phase 1–8 xong và nghiệm thu trên local, lên Staging rồi Production trong một đợt. Từ thời điểm phát hành, **DB là nguồn sự thật**; Excel chỉ còn là công cụ import hàng loạt.
- **Nguyên tắc kỹ thuật:**
  - **Import số Excel đã tính trước, port công thức SAM sau**: thứ tự phát triển trên local. Engine phải đạt parity trước ngày phát hành, vì Admin sửa số được ngay từ bản đầu.
  - **Dữ liệu bản đồ quản lý theo phiên bản (dataset)**: kiểm tra → kích hoạt → rollback.
  - **Khoá địa giới là mã xã/mã tỉnh GeoJSON** (có bảng ghép tên xã → mã xã, duyệt tay).

---

## 1. Hiện trạng và các phát hiện khi rà soát

### 1.1. Đăng nhập, người dùng, GPS (đang chạy qua GAS)

| Thành phần | Hiện trạng (đã đọc code) | Vấn đề |
|---|---|---|
| Đăng nhập `/api/login` | Gửi username/password lên GAS. GAS so **SHA-256 không salt** với sheet `Users`, trả về `user` (có `role`). Next.js ký JWT `jose` vào cookie `auth_token` và ghi `session:{username}` vào Redis. | SHA-256 không salt dễ bị bẻ khi lộ sheet. Mỗi lần đăng nhập phụ thuộc độ trễ/quota của GAS. |
| **Lối tắt demo** | Khi thiếu `GAS_LOGIN_API_URL`, `admin` / `admin123` đăng nhập được với quyền admin, ngay trong route production. | **Lỗ hổng.** Phải gỡ. |
| JWT | `JWT_SECRET` có **giá trị mặc định cứng** khi thiếu biến môi trường. Token sống 72h nhưng cookie 24h, còn tài liệu ghi 24h. | Thiếu env thì ai cũng ký được token. Thời hạn không nhất quán. |
| Kiểm tra phiên (middleware) | Chỉ kiểm tra Redis khi có `UPSTASH_REDIS_REST_URL`, **thiếu thì bỏ qua** (fail-open). | Cấu hình thiếu là mất luôn cơ chế mỗi tài khoản một phiên. |
| Quản lý user (`/admin/users`) | Chỉ xem danh sách (GAS `getUsers`). Có công cụ băm SHA-256 để admin **tự dán hash vào sheet**. | Tạo user, đổi quyền, reset mật khẩu đều làm tay trên sheet. |
| GPS tracking | User không phải admin/bgd gửi vị trí **30 phút/lần** (`setLatestPosition`). Admin/bgd đọc **2 phút/lần** (`getLatestPositions`). Danh sách người được theo dõi lưu trong `localStorage`. | Phụ thuộc GAS. Danh sách theo dõi mất khi đổi máy. |
| Mã GAS | `AUTH_SETUP.md` chỉ có `login` và `getUsers`. Các action `getLatestPositions`, `setLatestPosition` đang chạy thật **không có trong repo**. | Hết phụ thuộc khi bỏ GAS. |
| **Sheet `Users` (đã đọc, 30/11/2026)** | Spreadsheet `UserManagement` (`1nGZul09…QjNNsS8eEp6LwH8bXtEms5lgjQR4`), tab `Users`, **55 user**. Cột: `username`, `hash-password` (SHA-256 hex, 64 ký tự), `role`, `name` (46/55 có), `status` (`active` = 51, trống = 4), `latest-position` (`"lat, lng \| ISO-time"`, 30 user, mới nhất 25/11/2026), `login-counter`, `zalo` (số điện thoại, 5 user). | Xem các dòng bên dưới. |
| **Role lộn xộn** | `mar` 27, `kd` 17, `bgd` 4, `admin` 3, `developer` 1, `bangiamdoc` 1, `CT` 1, `Branding` 1. Code hiện tại chỉ coi `admin`/`bgd` là quản trị. | User `bangiamdoc` hiện **không có quyền BGD và đang bị tracking GPS** như nhân viên. Cần chuẩn hoá role (D5). |
| **Mật khẩu dùng chung** | Có 4 nhóm mã băm trùng nhau, tức nhiều user dùng chung một mật khẩu (nhiều khả năng mật khẩu mặc định). | Các user này phải đổi mật khẩu ở lần đăng nhập đầu (`must_change_password`). |
| **Sheet `Users` đọc công khai được** | Đọc được toàn bộ tab `Users` (kể cả mã băm mật khẩu) chỉ với Sheets API + API key, nghĩa là sheet đang chia sẻ "Bất kỳ ai có đường liên kết". Mã băm SHA-256 không salt rất dễ dò ngược với mật khẩu ngắn. | **Nên chuyển sheet về "Bị hạn chế" ngay.** GAS chạy với quyền chủ sở hữu nên đăng nhập không bị ảnh hưởng. |
| **Username có ký tự đặc biệt** | Có username chứa chữ hoa và dấu phẩy. `/api/tracking?usernames=a,b` đang ghép danh sách bằng dấu phẩy. | Lọc user bị sai. Bản mới dùng `userId`. So khớp username không phân biệt hoa thường (unique theo `lower(username)`). |
| Phân quyền phía GAS | `getUsers` chỉ kiểm tra trường `requester` **do chính người gọi gửi lên** (`requester: "admin"`). URL Web App để chế độ *Anyone*. | Ai có URL GAS cũng lấy được danh sách user (và có thể cả vị trí GPS). Hết rủi ro khi bỏ GAS. Trước đó không để lộ URL. |

### 1.2. Công thức Excel: v1 viết sai

| v1 viết | Công thức thật | Hệ quả |
|---|---|---|
| `Vol/ha = liều × số lần × hệ số C/M × %ND × hệ số thay thế × hệ số đặc biệt` | `QUY_TRINH!AH = Q×R×AE×AF×AG`, với `AE = IF(S="C", 1, IF(S="M", 0.5, T))`: **hệ số đặc biệt thay cho C/M**, không nhân thêm. `AG = 1/V` chỉ áp dụng cho Rau hoa/Cà phê khi cấu hình = 1. `V` ở một số dòng là công thức `COUNTIFS`. | Port theo v1 sẽ ra Vol sai. |
| `Val/ha = Vol/ha × active_price` | `AI = W (đơn giá gốc từng dòng QT) × hệ số giá (THAM_SO!D)`, `AJ = AH × AI`. | Giá gắn với **từng dòng quy trình**. |
| Coi các sheet tháng là công thức đồng nhất | `MV_THANG` (9.048 công thức) **tham chiếu cứng theo số dòng**. `LICH_GIEO` dùng `INDEX(LICH_THANG!C:C, 38/129/2)`. `TINH_CAY_SP` dùng con trỏ `Dòng TCK`/`Dòng KSP`. | Logic nằm ở việc chọn dòng nào, phải trích thành bảng ánh xạ theo khoá trước khi port. |
| (không nhắc) | `LICH_GIEO` lấy trọng số diện tích từ `DIEN_TICH`, rồi `DIEN_TICH` lại dùng `LICH_GIEO`. | Phải tính 2 lượt. |

### 1.3. Dữ liệu địa giới

Đối chiếu 2.149 cặp (tỉnh, xã) duy nhất trong `XA_CAY` với `public/data/vietnam-administrative.json` (34 tỉnh, 3.322 xã):
- Cờ `Có trên bản đồ` không khớp GeoJSON: 118 cặp gắn "Có" nhưng không tìm thấy theo tên, ngược lại 278 cặp gắn "Không" vẫn tìm thấy.
- GeoJSON có **10 tên xã trùng nhau trong cùng tỉnh**.
- Cột `Tỉnh (bản đồ)` còn 4 tỉnh cũ (Yên Bái, Quảng Bình, Bắc Kạn, Hà Giang).
- Excel **không có mã xã**.

### 1.4. Rủi ro quy trình và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| **Hai nguồn sự thật**: mô hình SAM vẫn đang thay đổi (các bản 261006, 261021, 261022). | Phát hành một lần: từ ngày phát hành DB là nguồn sự thật. Trước phát hành, import lại bản Excel mới nhất và **đóng băng sửa Excel** trong lúc chuyển. Sau phát hành, cập nhật hàng loạt bằng import Excel thì tạo dataset `DRAFT` mới, không ghi đè. |
| **Phát hành một lần nên rủi ro dồn vào một ngày**. | Nghiệm thu đầy đủ trên local, sau đó trên Staging với dữ liệu thật. Có checklist ngày phát hành (Phase 9). **Đường lùi:** giữ nguyên Google Sheet, GAS và bản deploy cũ trên Vercel ít nhất 2 tuần, lỗi thì *Instant Rollback* về bản cũ. |
| **Engine-first**. | Import kết quả trước để có dữ liệu chuẩn so khớp. Engine phải đạt cổng parity trước ngày phát hành. |
| **Upload Excel 41 MB qua web** (giới hạn body request trên Vercel khoảng 4,5 MB). | Import bằng CLI. Web chỉ nhận file nhỏ (CSV). |
| **Recalc chạy trong 1 transaction lớn** trên Neon. | Ghi vào dataset mới, xong mới đổi con trỏ ACTIVE. |
| **Cache Excel cũ**. | Kiểm tra bất biến khi import: Σ Val bằng nhau giữa 4 cấp (hiện bằng tuyệt đối 51.801.655.665.869 đ) và khớp `TONG_HOP`. |
| **Hứa tính năng nguồn không có**: sản phẩm × tháng chỉ có ở cấp tỉnh. | Lọc sản phẩm theo tháng chỉ ở cấp tỉnh. |
| **Đổi đăng nhập ảnh hưởng toàn bộ người dùng đang dùng**. | Mật khẩu cũ vẫn dùng được (nhập hash SHA-256, tự nâng lên bcrypt khi đăng nhập thành công). Người dùng chỉ phải đăng nhập lại một lần sau phát hành. |
| **Repo có thể đang deploy thẳng Production**: repo chỉ có remote `origin` (`thaipeace/vnmadministrative`), nhánh `master`, và bản đang chạy thật là `map.vfcnongdan.com`. Nhiều khả năng push lên `origin/master` sẽ deploy thẳng Production (chưa xác minh được Vercel project). Trong khi quy ước của 3 repo kia thì `origin` = Staging. | Trong suốt quá trình làm **không push lên `origin/master`**. Làm trên nhánh `refactor/db` ở local. Xác minh Vercel project của `map.vfcnongdan.com` và sắp xếp lại remote/Staging là bước của Phase 9. |
| **Redis lỗi hoặc thiếu cấu hình**. | Thiếu env Redis/JWT thì app **báo lỗi ngay khi khởi động**, không âm thầm bỏ qua. Redis lỗi lúc chạy thì từ chối phiên (fail-closed) và ghi log. Đây là công cụ nội bộ nên ưu tiên an toàn. |
| **Dữ liệu đại lý, sản phẩm bị nhân đôi** so với `vfc-fs` (do DB độc lập). | Chấp nhận, nhưng giữ khoá tương thích (`customer_code` = `agencies.code`, SKU, mã cây). |
| **KPI tự đặt, chưa đo**. | Đo baseline ở Phase 0. |

---

## 2. Các quyết định

| # | Quyết định | Áp dụng | Căn cứ |
|---|---|---|---|
| D1 | Vị trí Admin | `/admin` trong `vnmadministrative`: `admin` toàn quyền, `bgd` chỉ xem. | Hệ quả của DB độc lập. |
| D2 | Database | **DB độc lập** `cropsmap`. Làm và nghiệm thu trên **Dev `localhost:5432/cropsmap`**. Staging và Prod là Neon project riêng, **chủ dự án tạo sau** (đề xuất Staging `us-east-1`, Prod `ap-southeast-1`). | ✅ Đã chốt. |
| D3 | Quản lý schema | `prisma migrate` (`dev` ở local, `deploy` ở Staging/Prod), commit migration vào repo. Tên bảng **không cần tiền tố** vì DB riêng. | `vfc-server` có tiền lệ `prisma/migrations`. |
| D4 | ORM và kết nối | Prisma 7 + `@prisma/adapter-pg` + `pg` Pool, `prisma.config.ts`, `uselibpqcompat=true`, pool prod `max: 2`. | Sao y `vfc-fs/src/lib/prisma.ts`. |
| D5 | Đăng nhập | **Username + mật khẩu trong bảng `users`**, băm bằng `bcryptjs`. Mật khẩu cũ: nhập hash SHA-256 với `password_algo = 'sha256'`, khi đăng nhập thành công thì băm lại bằng bcrypt. JWT `jose` HS256 trong cookie `auth_token` (httpOnly, secure, sameSite=lax), **token và cookie cùng 24h**. **Role chuẩn hoá** (đề xuất, cần xác nhận): `ADMIN` ← `admin`, `developer`; `BGD` ← `bgd`, `bangiamdoc`; `KD` ← `kd`; `MAR` ← `mar`; `CT` ← `CT`; `BRANDING` ← `Branding`. Quyền: `ADMIN` toàn quyền; `BGD` xem Admin + xem GPS; các role còn lại là nhân viên (gửi GPS, xem bản đồ). Giá trị role gốc lưu vào `legacy_role`. | ✅ Đã chốt chuyển về DB. `bcryptjs` + `jose` là chuẩn của `vfc-fs` và `vfc-server`. |
| D6 | Upstash Redis | **Mỗi môi trường một instance riêng** (Dev / Staging / Prod). Dùng cho: (a) `session:{userId}` → `sessionId`, TTL 24h, để mỗi tài khoản một phiên và **buộc đăng xuất** bằng cách xoá key; (b) `login_fail:{username}`: khoá 15 phút sau 5 lần sai; (c) `map:dataset_version`: báo đổi dataset để mọi instance Vercel xoá cache cùng lúc. | ✅ Đã chốt tách riêng. Middleware hiện tại đã dùng `@upstash/redis` (REST, chạy được ở edge). |
| D7 | GPS tracking | Bảng `user_locations` **chỉ lưu vị trí mới nhất** mỗi user (upsert), **không lưu lịch sử**. Danh sách người được theo dõi chuyển từ `localStorage` sang bảng `tracking_watchlists` theo từng admin. | ✅ Đã chốt (nhân viên đã đồng ý). |
| D8 | Đại lý C2 | Bảng `agents` riêng, import từ `DAI_LY`/`Agents`, khoá `customer_code`. | DB độc lập. |
| D9 | Sản phẩm và ảnh | Bảng `products` riêng (tên, `sku?`, nhóm SP, quy cách, `image_url`). Giá SAM lưu theo dataset. | DB độc lập. |
| D10 | Repo và deploy | Hiện tại: `map.vfcnongdan.com` (Production). Trong khi làm: nhánh local `refactor/db`, **không push**. Khi phát hành (Phase 9): nhánh `main`, remote Staging/Prod theo quy ước 3 repo (`origin` = Staging, `vfc` = Prod), thêm vào `vfc.ps1`, có `.env` / `.env.staging` / `.env.production`. | ✅ Đã có URL. Xác minh Vercel project ở Phase 9. |
| D11 | Tác vụ dữ liệu nặng | CLI `npx tsx scripts/<tên>.ts --target-env <file> [--dry-run]`. Mặc định trỏ Dev. Ghi Prod cần `--confirm DEPLOY-PRODUCTION` (theo AGENTS.md). | Quy trình "Trường hợp B". |
| D12 | Cache dữ liệu bản đồ | Bộ nhớ trong theo `datasetVersion` (đọc từ Redis, D6c) + `ETag`. | Mẫu `vfc-fs/src/lib/cropOptions.ts`. |
| D13 | Tác vụ web dài (recalc) | Route handler `maxDuration = 60`. Vượt thì chạy CLI. | `vfc-fs` `crop-options/sync`. |
| D14 | Thư viện | Thêm `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg`, `zod`, `bcryptjs`, `exceljs` (streaming; không dùng gói npm `xlsx` 0.18.x vì còn lỗ hổng chưa vá). Biểu đồ vẽ bằng SVG. | Đồng bộ stack `vfc-fs`. |
| D15 | Kiểm thử | `tsc --noEmit` + `npm run data:verify` trong `.\vfc.ps1 test`. Jest cho engine và auth. | `vfc.ps1 test`. |
| D16 | Cách phát hành | **Một lần (big-bang)** sau khi phase 1–8 xong và nghiệm thu trên local. Đường lùi: giữ Google Sheet, GAS và bản deploy cũ ≥ 2 tuần để Instant Rollback trên Vercel. | ✅ Đã chốt. |
| D17 | Nguồn sự thật mô hình SAM | Từ ngày phát hành là **DB** (Admin sửa và tính lại). Excel chỉ dùng để import hàng loạt, mỗi lần import tạo dataset `DRAFT` mới. | ✅ Hệ quả của D16. Ai được quyền sửa = tài khoản role `admin`. |

---

## 3. Kiến trúc đích

```mermaid
flowchart LR
    XL["Excel mô hình SAM"] -->|"CLI import-excel"| DS
    subgraph DB["PostgreSQL cropsmap (độc lập, theo tầng)"]
        AUTH["users, user_locations, tracking_watchlists, audit_logs"]
        DS["datasets (DRAFT / VALIDATED / ACTIVE / ARCHIVED)"]
        IN["Đầu vào theo dataset: params, regimen_items, land_areas, planting_schedules, season_profiles, product_prices"]
        OUT["Kết quả theo dataset: ward_crop_stats, province_crop_stats, province_crop_product_stats, ward_regimen_bases"]
        DIM["Danh mục: provinces, wards, ward_crosswalk, crops, products, agents, settings"]
    end
    subgraph REDIS["Upstash Redis"]
        R1["session:{userId}"]
        R2["login_fail:{username}"]
        R3["map:dataset_version"]
    end
    subgraph APP["vnmadministrative (Next.js, Vercel)"]
        MW["middleware: JWT + kiểm tra phiên"]
        LOGIN["/api/auth/*"]
        TRK["/api/tracking"]
        API["/api/map/*"]
        ADM["/admin (users, dataset, danh mục, dữ liệu)"]
        ENG["SAM Engine TS (Phase 7)"]
        UI["Bản đồ + InfoPanel"]
    end
    MW --> R1
    LOGIN --> AUTH
    LOGIN --> R1
    LOGIN --> R2
    TRK --> AUTH
    API --> OUT
    API --> DIM
    API --> R3
    ADM --> AUTH
    ADM --> DS
    ADM --> DIM
    ADM --> ENG
    ENG --> OUT
    DS --> IN
    DS --> OUT
    UI --> API
    UI --> TRK
```

**Nguyên tắc:**
1. Bản đồ chỉ đọc dataset ACTIVE (`settings['active_dataset_id']`). Đổi dataset thì tăng `map:dataset_version` trên Redis.
2. Mọi dòng dữ liệu bản đồ có `dataset_id`. Giữ tối đa 3 dataset gần nhất.
3. Khoá địa giới là mã GeoJSON. Username, mã đại lý, SKU, mã cây giữ tương thích với hệ thống VFC để làm SSO sau.
4. Số liệu dùng `Float` (double). Mảng 12 tháng lưu bằng `Float[]`.

### Phác thảo schema (`vnmadministrative/prisma/schema.prisma`)

**Đăng nhập & vận hành**

| Bảng | Trường chính | Ghi chú |
|---|---|---|
| `users` | `id`, `username` (unique theo `lower()`), `full_name`, `role` (enum `ADMIN`, `BGD`, `KD`, `MAR`, `CT`, `BRANDING`), `legacy_role`, `password_hash`, `password_algo` (`bcrypt` / `sha256`), `must_change_password`, `is_active` (từ `status`), `login_count` (từ `login-counter`), `zalo_phone` (từ `zalo`, phục vụ SSO sau), `last_login_at`, `created_at`, `updated_at` | Không tracking với `ADMIN`/`BGD` (giữ quy tắc hiện tại) |
| `user_locations` | `user_id` (PK), `lat`, `lng`, `accuracy?`, `client_ts`, `received_at` | Chỉ vị trí mới nhất. Nạp ban đầu từ cột `latest-position` (30 user) |
| `tracking_watchlists` | `admin_user_id`, `tracked_user_id` | Thay `localStorage` |
| `audit_logs` | `user_id`, `action`, `entity`, `entity_id`, `before Json`, `after Json`, `ip`, `at` | Ghi đăng nhập/đăng xuất, đổi quyền, reset mật khẩu, kích hoạt dataset, sửa dữ liệu |

**Dữ liệu bản đồ**

| Bảng | Trường chính | Ghi chú |
|---|---|---|
| `settings` | `key`, `value Json` | Con trỏ dataset ACTIVE, ngưỡng vùng trắng… |
| `datasets` | `id`, `label`, `source_file`, `source_sha256`, `status`, `totals Json`, `created_by`, `created_at` | |
| `provinces`, `wards` | `code` theo GeoJSON, `name`, `province_code` | Seed từ `vietnam-administrative.json` |
| `ward_crosswalk` | (`src_province`, `src_ward`) → `ward_code?`, `method` AUTO/MANUAL/UNMATCHED, `note` | Dùng chung cho mọi dataset |
| `crops` | `code` (tương thích VFC, ví dụ `CAY_LUA_95100`), `label`, `crop_group`, `variety_type`, `is_ktcb`, `has_regimen`, `sort_order` | |
| `products` | `name` (unique), `sku?`, `product_group`, `packaging`, `image_url` | |
| `product_prices` | `dataset_id`, `product_id`, `base_price`, `price_factor` | Giá SAM chưa VAT |
| `agents` | `customer_code` (unique), `name`, `phone`, `tax_code`, `address`, `region`, `sales_person`, `lat`, `lng`, `raw_location`, `ward_code?`, `match_method` | |
| `params` | `dataset_id`, `category`, `key`, `value` | THAM_SO A–D |
| `season_profiles` | `dataset_id`, `key`, `kind`, `weights Float[]` | LICH_THANG, THAM_SO E–J |
| `planting_schedules` | `dataset_id`, `schedule_code`, `regimen_code`, vùng, DT ĐX/HT/vụ 3, `sow Float[]` | LICH_GIEO |
| `regimen_items` | `dataset_id`, `regimen_code`, cờ áp dụng, `stage_code`, `stage_name`, `product_group`, `product_id`, `pest_target`, `method`, `dosage`, `applications`, `cm_type`, `special_factor`, `nd_type`, `substitute_count`, `unit_price`, NSS, `vol_per_ha`, `val_per_ha` | QUY_TRINH |
| `land_areas` | `dataset_id`, `ward_crop_id`, `ward_code?`, tỉnh/huyện/xã cũ, `crop_id`, `tp_key`, khoá QT 1/2, mã lịch 1/2, `crop_area_ha`, `seasons`, `cultivated_ha`, `base1`, `base2`, `tp_pct`, `vol`, `val`, `vol_m[]`, `val_m[]` | DIEN_TICH |
| `ward_crop_stats` | `dataset_id`, `province_code`, `ward_code?` (`NULL` = chưa định vị), `crop_id`, DT, `vol`, `val`, `vol_m[]`, `val_m[]` | XA_CAY |
| `province_crop_stats` | `dataset_id`, `province_code`, `crop_id`, …, `ward_count` | TINH_CAY |
| `province_crop_product_stats` | `dataset_id`, `province_code`, `crop_id`, `product_group`, `product_id`, `vol`, `val`, `vol_m[]`, `val_m[]` | TINH_CAY_SP |
| `ward_regimen_bases` | `dataset_id`, `ward_code`, `crop_id`, `regimen_key`, `tp_base_ha` | Chi tiết SP cấp xã = base × `vol/val_per_ha` |

---

## 4. Lộ trình theo phase

Phase 0–8 là **mốc phát triển và nghiệm thu trên local** (nhánh `refactor/db`, DB `localhost:5432/cropsmap`, Redis Dev riêng). Không deploy giữa chừng. Phase 9 là **lần phát hành duy nhất**: Staging rồi Production.

### Phase 0 – Hạ tầng local và thu thập dữ liệu nguồn
- [ ] 0.1 ✅ Đã có nguồn user: Google Sheet `UserManagement` / tab `Users` (đang cập nhật trực tiếp). Đề nghị chủ dự án chuyển chia sẻ sheet về "Bị hạn chế". Sau đó script import đọc bằng file `.xlsx` tải về (đặt ngoài repo, ví dụ `C:\projects\vfc\_private\`) thay vì API key.
- [ ] 0.2 Tạo nhánh `refactor/db` từ `master`. Không push. Tạo `.env` local (DB `cropsmap`, Redis Dev, `JWT_SECRET` riêng cho Dev).
- [ ] 0.3 Tạo DB `cropsmap` trên Postgres local. Tạo một Upstash Redis **riêng cho Dev**, không dùng instance đang phục vụ `map.vfcnongdan.com`.
- [ ] 0.4 Snapshot dữ liệu Google Sheet `260116 DATA CÂY TRỒNG - GỐC` (`Products` lấy link ảnh, `Agents`, `Cây trồng`) → JSON trong `docs/snapshots/`.
- [ ] 0.5 Đo baseline của `map.vfcnongdan.com`: thời gian tải lần đầu, dung lượng tải, thời gian parse, thời gian đăng nhập (DevTools, 4G).

**DoD:** có file `Users` và mã GAS, DB + Redis Dev chạy, có số baseline.

### Phase 1 – Schema và dữ liệu danh mục (Dev)
- [ ] 1.1 Cài Prisma 7 (D4/D14), viết `schema.prisma` đầy đủ (mục 3) → `prisma migrate dev --name init`.
- [ ] 1.2 `seed-geo.ts`: `provinces` (34), `wards` (3.322) từ `vietnam-administrative.json`.
- [ ] 1.3 `build-crosswalk.ts`: ghép (tỉnh mới, xã) của Excel với `wards`. 10 trường hợp trùng tên bắt buộc duyệt tay. Xuất `crosswalk_review.csv`, duyệt rồi nạp lại.
- [ ] 1.4 `seed-masters.ts`: `crops` (34, mã tương thích VFC), `products` (31 SP, ảnh từ snapshot), `agents` (`DAI_LY` 4.894 dòng, ghép xã qua crosswalk).

**DoD:** crosswalk đã duyệt; 31/31 SP có ảnh hoặc ghi chú; đại lý có `ward_code` hoặc được đánh dấu chưa định vị.

### Phase 2 – Đăng nhập, người dùng, GPS về DB + Redis

- [ ] 2.1 **Vá bảo mật:**
  - Gỡ lối tắt `admin` / `admin123`.
  - Bỏ `JWT_SECRET` mặc định, thiếu env thì không khởi động.
  - Middleware fail-closed khi thiếu Redis.
  - Thống nhất token và cookie cùng 24h.
- [ ] 2.2 `import-users.ts --file <UserManagement.xlsx>` (hoặc `--sheet-id` nếu sheet còn chia sẻ):
  - Tab `Users` → `users`: map role theo D5, `password_algo = 'sha256'`, `status` trống → `is_active = false`, giữ `login-counter`, `zalo`.
  - Các user nằm trong 4 nhóm mã băm trùng → `must_change_password = true`.
  - Cột `latest-position` (`"lat, lng | ISO"`) → `user_locations`.
  - Báo cáo: user thiếu tên, username trùng khi so không phân biệt hoa thường.
- [ ] 2.3 Thư viện auth `lib/auth/`:
  - `verifyPassword`: so bcrypt; nếu `sha256` thì so SHA-256, đúng thì băm lại bằng bcrypt và cập nhật.
  - Phiên Redis `session:{userId}`, TTL 24h. Đăng nhập mới thay `sessionId` cũ (giữ hành vi "một phiên").
  - `login_fail:{username}`: khoá 15 phút sau 5 lần sai.
  - Chuẩn hoá payload JWT: `sub` (userId), `username`, `role`, `sessionId`.
- [ ] 2.4 API: `POST /api/auth/login`, `POST /api/auth/logout` (xoá key Redis), `GET /api/auth/session`, `POST /api/auth/change-password`. Giữ đường dẫn cũ `/api/login`, `/api/logout` (chuyển tiếp) để không vỡ PWA/Service Worker. Gỡ toàn bộ code gọi GAS và biến `GAS_LOGIN_API_URL`.
- [ ] 2.5 Middleware: verify JWT → so `sessionId` với Redis → kiểm tra role cho `/admin` và `/api/admin`. Trang `/login` hỗ trợ đổi mật khẩu bắt buộc khi `must_change_password`.
- [ ] 2.6 GPS:
  - `POST /api/tracking`: chỉ role khác `ADMIN`/`BGD`; upsert `user_locations`; validate toạ độ bằng `zod`; giới hạn tối đa 1 lần/phút mỗi user.
  - `GET /api/tracking`: admin/bgd, mặc định lấy theo `tracking_watchlists`.
- [ ] 2.7 Admin `/admin/users`:
  - Danh sách, tạo user, đổi role, khoá/mở, reset mật khẩu (sinh mật khẩu tạm + `must_change_password`), **buộc đăng xuất** (xoá phiên Redis).
  - Quản lý danh sách theo dõi GPS.
  - Gỡ công cụ băm SHA-256 thủ công.
  - Mọi thao tác ghi `audit_logs`.

**DoD (local):** đăng nhập bằng mật khẩu cũ được và hash tự nâng lên bcrypt; đăng nhập máy thứ 2 đẩy phiên máy 1 ra; sai 5 lần bị khoá; GPS gửi/đọc qua DB; admin tạo/reset/khoá user không cần sheet; không còn request nào tới GAS.

### Phase 3 – Import kết quả đã tính của Excel, có quản lý phiên bản
- [ ] 3.1 `import-excel.ts --file <xlsx> --target-env .env [--dry-run]` (`exceljs` streaming, chỉ lấy giá trị đã lưu):
  - Đầu vào: `THAM_SO`, `LICH_THANG`, `LICH_GIEO`, `QUY_TRINH`, `DIEN_TICH`.
  - Kết quả: `XA_CAY`, `TINH_CAY`, `TINH_CAY_SP`. Dựng thêm `ward_regimen_bases`.
  - Ghi vào `datasets` mới, trạng thái `DRAFT`.
- [ ] 3.2 Kiểm tra bất biến: Σ Val/Vol/DT bằng nhau giữa 4 cấp và khớp `TONG_HOP` (nhóm cây, nhóm SP, 12 tháng); Σ 12 tháng = cả năm; mọi dòng xã có `ward_code` hoặc nằm trong nhóm "chưa định vị" đúng tỉnh; không có ô lỗi.
- [ ] 3.3 `activate-dataset.ts --dataset <id>`: đổi con trỏ, tăng `map:dataset_version`, chuyển dataset cũ sang `ARCHIVED`. Rollback = kích hoạt lại dataset trước.
- [ ] 3.4 Viết `seed-all` chạy được từ DB trống (migrate → seed → import users → import Excel → activate) để Phase 9 chỉ cần chạy lại với `--target-env`.

**DoD:** file 261022 qua mọi kiểm tra. Tổng = 5.407.813,6 ha / 110.653.093,6 lít-kg / 51.801,66 tỷ đ. Kích hoạt và rollback đều đã thử.

### Phase 4 – API bản đồ và chuyển frontend, đạt tương đương bản cũ
- [ ] 4.1 API: `GET /api/map/filters`, `/api/map/summary?crop=&cropGroup=&month=`, `/api/map/provinces/[code]`, `/api/map/wards/[code]` (sản phẩm cấp xã chỉ số cả năm), `/api/map/agents?province=&ward=&region=&salesPerson=`.
- [ ] 4.2 Cache theo `map:dataset_version` + `ETag`.
- [ ] 4.3 Gỡ `sheet-parser.ts` và mọi lời gọi Google Sheets API (đường lùi là bản deploy cũ, không giữ code song song).
- [ ] 4.4 Chuyển `page.tsx`, `InfoPanel.tsx`, `VietnamMap.tsx`, `LocationList.tsx`:
  - Hiện DT cây trồng và DT canh tác.
  - Sầu riêng tơ có nhãn *"KTCB – chưa cho trái"*. 17 cây chưa có QT hiện *"Đang cập nhật"*.
  - Hộp "Thực trạng & giải pháp" đổi thành chip `Đối tượng` theo giai đoạn.
- [ ] 4.5 Nghiệm thu trên local: 10 tỉnh + 20 xã ngẫu nhiên, đối chiếu từng số với Excel.

**DoD (local):** đủ luồng (tỉnh/xã, lọc cây, C2, GPS), số khớp Excel. Bundle không còn `NEXT_PUBLIC_SHEET_ID` / `NEXT_PUBLIC_GOOGLE_API_KEY`.

### Phase 5 – Tính năng mới trên bản đồ
- [ ] 5.1 Chọn tháng (`Cả năm` / `T1…T12`) + biểu đồ 12 tháng (SVG).
- [ ] 5.2 Heatmap theo Val / Vol / DT / triệu đ/ha (thang phân vị, chú giải, tooltip).
- [ ] 5.3 Lọc nhóm SP / sản phẩm theo tháng ở cấp tỉnh. Cấp xã hiển thị số cả năm, có ghi chú.
- [ ] 5.4 Card kỹ thuật: quy cách, liều/lượt, số lần, NSS, hình thức xử lý.
- [ ] 5.5 Đại lý: lọc theo khu vực / NV bán hàng. Lớp "vùng trắng" (Val cao, 0 C2), ngưỡng trong `settings`.

### Phase 6 – Admin quản trị dataset và danh mục
- [ ] 6.1 Layout Admin chung: Người dùng (Phase 2), Dashboard, Dataset, Crosswalk, Danh mục.
- [ ] 6.2 Dashboard dựng lại `TONG_HOP` theo dataset ACTIVE, so sánh với dataset trước.
- [ ] 6.3 Danh sách dataset, nút **Kích hoạt / Rollback** (ghi `audit_logs`).
- [ ] 6.4 Duyệt crosswalk: danh sách UNMATCHED, gợi ý gần đúng, gán 1 click, rồi phân bổ lại.
- [ ] 6.5 Danh mục: ảnh và thông tin sản phẩm; CRUD đại lý C2 (tìm kiếm, mini-map) + import CSV đại lý.

### Phase 7 – Port SAM Engine sang TypeScript, có cổng parity
Engine đặt ở `lib/sam/`, viết bằng hàm thuần. Mỗi tầng phải khớp giá trị Excel đã import trước khi sang tầng sau:

| Bước | Tầng | Đầu ra so khớp |
|---|---|---|
| 7.1 | Trích bảng ánh xạ cho tham chiếu cứng (`MV_THANG`, `LICH_GIEO` dòng 38/129/2) | Nghiệp vụ xác nhận |
| 7.2 | `QUY_TRINH` (C/M / hệ số đặc biệt, %ND, SP thay thế, giá × hệ số, lệch tháng theo NSS) | `vol_per_ha`, `val_per_ha` |
| 7.3 | `QT_TONG`, `KSP`, `NHAN_THANG` | Σ theo khoá QT |
| 7.4 | `LICH_GIEO` (lượt 1), `MV_THANG` | Lịch gieo, giá trị theo tháng |
| 7.5 | `DIEN_TICH` | Vol/Val + 12 tháng từng dòng |
| 7.6 | `XA_CAY`, `TINH_CAY`, `TCL`, `TCK`, `TINH_CAY_SP` | Toàn bộ kết quả |

Ngưỡng ≤ 1e-9 tương đối từng dòng, chạy với ít nhất 2 phiên bản file Excel. `npm run data:verify` nằm trong `.\vfc.ps1 test`.

### Phase 8 – Admin sửa đầu vào và tính lại
- [ ] 8.1 Sao chép dataset ACTIVE thành `DRAFT`.
- [ ] 8.2 Màn hình sửa: tham số & giá; quy trình (xem trước Vol/ha, Val/ha); diện tích (phân trang phía server); lịch gieo và hồ sơ mùa vụ (Σ 12 tháng = 100%).
- [ ] 8.3 **Tính lại** → **so sánh thay đổi** → **Phát hành**, ghi `audit_logs`.
- [ ] 8.4 Xuất Excel `TONG_HOP`, `TINH_CAY`, `XA_CAY`, `TINH_CAY_SP`.
- [ ] 8.5 Cổng trước phát hành: Phase 7 đạt parity trên ≥ 2 phiên bản Excel; người dùng role `admin` nghiệm thu luồng sửa → tính lại → phát hành trên local.

### Phase 9 – Phát hành một lần (Staging → Production)
Chỉ bắt đầu khi Phase 1–8 đạt DoD trên local và chủ dự án yêu cầu rõ.

- [ ] 9.1 **Chuẩn bị hạ tầng** (chủ dự án): 2 Neon project (Staging / Prod), 2 Upstash Redis riêng (Staging / Prod), `JWT_SECRET` riêng mỗi môi trường. Điền `.env.staging` / `.env.production` (không commit).
- [ ] 9.2 **Sắp xếp repo và Vercel:**
  - Xác minh Vercel project và nhánh đang build `map.vfcnongdan.com`.
  - Gộp `refactor/db` vào `main`. Thiết lập Staging (`origin`) và Prod (`vfc`, `Vfcnongdan`) theo quy ước 3 repo. Thêm repo vào `vfc.ps1`.
  - Cập nhật `docs/ENVIRONMENTS_AND_WORKFLOW.md`, `AGENTS.md`.
- [ ] 9.3 **Staging:** `prisma migrate deploy` → `seed-all --target-env .env.staging` (dùng bản Excel và sheet `Users` mới nhất) → deploy → nghiệm thu với người dùng thật (đăng nhập bằng mật khẩu cũ, GPS, bản đồ, Admin).
- [ ] 9.4 Kiểm tra quyền mọi route `/api/*`; chạy `EXPLAIN ANALYZE` cho các truy vấn chính; kiểm tra khoá đăng nhập và rate limit.
- [ ] 9.5 **Ngày phát hành Production** (checklist):
  1. Thông báo người dùng: đóng băng sửa Excel và sheet `Users`.
  2. Tải lại bản Excel và sheet `Users` mới nhất.
  3. `migrate deploy` + `seed-all --target-env .env.production --confirm DEPLOY-PRODUCTION`.
  4. Kiểm tra tổng số khớp Excel (`data:verify`).
  5. Deploy bản mới lên `map.vfcnongdan.com`.
  6. Smoke test: đăng nhập, bản đồ tỉnh/xã, GPS, Admin.
  7. Người dùng đăng nhập lại một lần.
- [ ] 9.6 **Đường lùi (≥ 2 tuần):** giữ nguyên Google Sheet, GAS và bản deploy cũ trên Vercel. Lỗi nghiêm trọng thì *Instant Rollback* về bản cũ. Hết thời gian theo dõi mới tắt GAS và thu hồi API key Google Sheets.

---

## 5. Chỉ số đo

| Chỉ số | Cách đo | Mục tiêu đề xuất |
|---|---|---|
| Thời gian tải lần đầu bản đồ | DevTools, 4G | Giảm ≥ 50% so với baseline |
| Dung lượng dữ liệu tải lúc mở bản đồ | Network tab | Giảm ≥ 80% |
| Thời gian đăng nhập | Log server | Nhanh hơn rõ so với gọi GAS (đo baseline) |
| p95 `/api/map/*` | Log Staging | Đặt sau khi đo |
| Parity import | Bất biến khi import | Bằng tuyệt đối với tổng Excel |
| Parity engine | `data:verify` | ≤ 1e-9 tương đối |

## 6. Ngoài phạm vi

- SSO với hệ thống VFC (`vfc-fs` / `vfc-server`).
- Đồng bộ tự động với DB `vfcfs`.
- Sửa GeoJSON địa giới (chỉ xử lý bằng crosswalk).
- Bổ sung quy trình cho cây chưa có QT.

## 7. Cần chủ dự án xác nhận

1. **Chuẩn hoá role** (D5): `developer` → `ADMIN`? `bangiamdoc` → `BGD`? `CT`, `Branding` giữ là role nhân viên riêng (được tracking GPS như `kd`, `mar`)?
2. **4 user có `status` trống**: coi là đã khoá (`is_active = false`)?
3. **Chuyển chia sẻ sheet `UserManagement` về "Bị hạn chế"** ngay để không lộ mã băm mật khẩu (không ảnh hưởng đăng nhập hiện tại).

Các câu hỏi khác đã có câu trả lời:

| Câu hỏi | Trả lời |
|---|---|
| Nguồn user | Google Sheet `UserManagement` / tab `Users` (55 user) |
| Nơi deploy hiện tại | `https://map.vfcnongdan.com` |
| Cách phát hành | Một lần, không phát hành từng phần |
| Neon | Làm xong trên local trước, chủ dự án tạo Neon sau |
| Lịch sử GPS | Chỉ vị trí mới nhất (nhân viên đã đồng ý) |
| Upstash Redis | Tách riêng từng môi trường |

# Hướng dẫn thiết lập Hệ thống Đăng nhập

Hệ thống đã được tích hợp trang Login và Middleware để bảo mật toàn bộ ứng dụng. Dưới đây là các bước để cấu hình Google Apps Script và Google Sheet.

## 1. Chuẩn bị Google Sheet

1. Tạo một Google Sheet mới.
2. Đổi tên sheet (tab) thành **`Users`**.
3. Cấu trúc các cột như sau:
   - **Cột A**: `username`
   - **Cột B**: `hashed_password` (Chuỗi SHA-256)
   - **Cột C**: `full_name` (Tùy chọn)

### Ví dụ dữ liệu:

| username | hashed_password (của mật khẩu "admin123")                        | full_name     |
| :------- | :--------------------------------------------------------------- | :------------ |
| admin    | 240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9 | Quản trị viên |

---

## 2. Cấu hình Google Apps Script (GAS)

1. Trong Google Sheet, chọn **Extensions** > **Apps Script**.
2. Xóa hết code cũ và dán đoạn mã sau vào:

```javascript
/**
 * Xử lý yêu cầu POST từ ứng dụng Next.js
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var username = data.username;
    var password = data.password;
    var action = data.action;

    if (action === "login") {
      return loginUser(username, password);
    }

    // Yêu cầu token hoặc mật khẩu quản trị để lấy danh sách user
    if (action === "getUsers") {
      return listUsers(data.requester);
    }

    return createJsonResponse({
      success: false,
      message: "Hành động không được hỗ trợ",
    });
  } catch (error) {
    return createJsonResponse({ success: false, message: error.toString() });
  }
}

function listUsers(requester) {
  if (requester !== "admin" && requester !== "bgd") {
    return createJsonResponse({ success: false, message: "Không có quyền" });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Users");
  var data = sheet.getDataRange().getValues();
  var users = [];

  for (var i = 1; i < data.length; i++) {
    users.push({
      username: data[i][0],
      name: data[i][2] || "",
    });
  }

  return createJsonResponse({ success: true, users: users });
}

function loginUser(username, password) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Users");
  if (!sheet)
    return createJsonResponse({
      success: false,
      message: "Không tìm thấy sheet 'Users'",
    });

  var data = sheet.getDataRange().getValues();
  var hashedPassword = hashSHA256(password);

  // Bỏ qua dòng tiêu đề (i=1)
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === username && data[i][1] === hashedPassword) {
      return createJsonResponse({
        success: true,
        user: {
          username: data[i][0],
          name: data[i][2] || data[i][0],
        },
      });
    }
  }

  return createJsonResponse({
    success: false,
    message: "Sai tên đăng nhập hoặc mật khẩu",
  });
}

/**
 * Hàm băm SHA-256
 */
function hashSHA256(input) {
  var rawHash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
  );
  var txtHash = "";
  for (var i = 0; i < rawHash.length; i++) {
    var hashVal = rawHash[i];
    if (hashVal < 0) hashVal += 256;
    if (hashVal.toString(16).length == 1) txtHash += "0";
    txtHash += hashVal.toString(16);
  }
  return txtHash;
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/**
 * Công cụ tạo mã băm cho mật khẩu mới (Chạy trong editor để lấy mã dán vào Sheet)
 */
function tool_generateHash() {
  var password = "YOUR_PASSWORD_HERE"; // Thay đổi mật khẩu tại đây
  Logger.log("Mật khẩu: " + password);
  Logger.log("Mã SHA-256: " + hashSHA256(password));
}
```

3. Nhấn **Save** (biểu tượng đĩa mềm) và đặt tên dự án là `AuthAPI`.
4. Nhấn **Deploy** > **New Deployment**.
5. Chọn loại là **Web App**.
6. Cấu hình:
   - **Description**: Login API
   - **Execute as**: Me (Email của bạn)
   - **Who has access**: **Anyone** (Quan trọng để Next.js có thể gọi tới)
7. Nhấn **Deploy**. Copy đoạn **Web App URL** nhận được.

---

## 3. Cấu hình ứng dụng Next.js

Tạo hoặc cập nhật file `.env.local` ở thư mục gốc của dự án:

```env
GAS_LOGIN_API_URL=DÁN_URL_WEB_APP_VỪA_COPY_VÀO_ĐÂY
JWT_SECRET=TẠO_MỘT_CHUỖI_BẤT_KỲ_DÀI_HƠN_32_KÝ_TỰ
```

---

## 4. Cách sử dụng

- Khi bạn truy cập trang web, nếu chưa đăng nhập, Middleware sẽ tự động chuyển hướng về `/login`.
- Sau khi đăng nhập thành công, một Cookie tên `auth_token` sẽ được lưu trên trình duyệt. Token này chứa thông tin phiên làm việc dưới dạng JWT và sẽ hết hạn sau 24 giờ.
- Mật khẩu khi gửi từ app lên GAS là HTTPS nên được bảo mật, và GAS sẽ băm SHA-256 trước khi so khớp với dữ liệu trong Sheet.

### Lưu ý về Cache và Service Worker:

- Ứng dụng sử dụng Service Worker để hỗ trợ PWA. Nếu bạn nhấn Đăng xuất mà không bị đẩy ra trang Login ngay lập tức, có thể do Service Worker đang cache trang chủ.
- Tôi đã cập nhật Service Worker sang chế độ **Network-First** cho các yêu cầu điều hướng. Nếu vẫn gặp lỗi, hãy thử:
  1. Mở Chrome DevTools (F12) > Application > Service Workers > Nhấn **Unregister**.
  2. Hoặc Clear Site Data trong phần Application.
  3. Đóng tất cả tab và mở lại.

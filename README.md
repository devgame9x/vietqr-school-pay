# VietQR School Pay - Quản Lý & Tạo Mã Thanh Toán VietQR Hàng Loạt Cho Phụ Huynh

Hệ thống web application hoàn chỉnh phục vụ quản lý các khoản thu học phí, quỹ lớp, tiền tham quan... và tự động sinh mã thanh toán VietQR chuẩn Napas247 cho phụ huynh học sinh.

---

## 🌟 TÍNH NĂNG NỔI BẬT

### 1. Dành cho Quản trị viên (Admin / Giáo viên)
- **Import Excel thông minh**: Tải lên danh sách học sinh từ file Excel `.xlsx`, `.xls` với công cụ kiểm tra lỗi theo từng dòng (phát hiện trùng mã học sinh, sai số tiền, thiếu cột...).
- **Tải file Excel mẫu**: Tải nhanh file mẫu với 4 cột chuẩn: `Tên học sinh`, `Mã học sinh`, `Mã thu tiền`, `Tổng số tiền thu`.
- **Tự động sinh nội dung chuyển khoản chuẩn**: Cú pháp `[MãHS]-[MãThu]` (Ví dụ: `HS001-QUYLOP`, `HS002-QUYLOP`).
- **Tạo mã VietQR Quick Link cá nhân hóa**: Tạo link và ảnh VietQR Quick Link chứa đúng số tiền và nội dung chuyển khoản riêng biệt cho từng học sinh.
- **Tạo mã hàng loạt (Public Payment Link)**: Sinh 1 đường link duy nhất (ví dụ: `https://domain.com/pay/8H3K92`) kèm mã QR của link để gửi vào nhóm Zalo phụ huynh.
- **Xuất Excel kết quả**: Xuất file Excel đã bổ sung các cột `Nội dung CK`, `VietQR Quick Link`, `Payment URL`.
- **Quản lý linh hoạt**: Tạm khóa/mở lại đợt thu, đổi mã link công khai, tìm kiếm và lọc dữ liệu học sinh đa chiều.

### 2. Dành cho Phụ huynh học sinh
- **Không cần đăng nhập**: Mở đường link do nhà trường gửi trên điện thoại hoặc máy tính.
- **Bảo mật tuyệt đối**: Phụ huynh chỉ cần nhập **Mã học sinh** (Ví dụ: `HS001`). Hệ thống chỉ hiển thị đúng khoản thu của học sinh đó, **không làm lộ danh sách các học sinh khác**.
- **Quét mã chuyển khoản tức thì**: Quét mã VietQR trên App ngân hàng bất kỳ để tự động điền đúng Số tiền, Tài khoản nhận và Nội dung chuyển khoản.
- **Nút sao chép 1 chạm**: Dễ dàng copy nhanh STK, số tiền và cú pháp chuyển khoản khi muốn chuyển tiền thủ công.

---

## 🛠 CÔNG NGHỆ SỬ DỤNG
- **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide Icons, Motion.
- **Backend API**: Node.js & Express.js.
- **Xử lý Excel**: SheetJS (`xlsx`) đọc và ghi file Excel thực tế.
- **Tiêu chuẩn QR**: VietQR Quick Link (Napas247) liên kết hơn 25+ ngân hàng tại Việt Nam (MBBank, Vietcombank, VietinBank, Techcombank, BIDV, ACB, VPBank, TPBank...).
- **Cơ sở dữ liệu**: Persistent JSON / Local Relational Database.

---

## 🚀 HƯỚNG DẪN CHẠY LOCAL (Phát triển)

### 1. Yêu cầu môi trường
- Node.js version 18 trở lên
- npm hoặc pnpm / yarn

### 2. Cài đặt và khởi chạy
```bash
# 1. Cài đặt dependencies
npm install

# 2. Chạy ứng dụng ở môi trường phát triển (Port 3000)
npm run dev
```

Mở trình duyệt truy cập:
- Giao diện Quản trị: `http://localhost:3000`
- Giao diện Phụ huynh (Demo): `http://localhost:3000/pay/8H3K92`

### 3. Chạy dev bằng Docker (kèm MySQL)

```bash
# Khởi động MySQL + app (tsx watch, tự restart khi sửa code) + Adminer
docker compose -f docker-compose.dev.yml up -d

# Xem log app
docker compose -f docker-compose.dev.yml logs -f app

# Chạy migration khi có file migration mới
docker compose -f docker-compose.dev.yml exec app npm run migrate

# Dọn dẹp hẳn (kèm xóa data MySQL dev)
docker compose -f docker-compose.dev.yml down -v
```

- App: `http://localhost:3000` (HMR cho frontend, tự restart cho backend).
- Adminer (UI quản lý DB): `http://localhost:8080` (server: `mysql`, user/password như trong `.env`).
- Data MySQL dev nằm trong volume `mysql_data_dev`, tách riêng khỏi volume của bản production.

---

## 🌐 HƯỚNG DẪN DEPLOY LÊN PRODUCTION

### Cách 1: Deploy lên Vercel / Render / Railway / Cloud Run
1. Build ứng dụng:
```bash
npm run build
```
2. Khởi chạy server production:
```bash
npm start
```

### Biến môi trường (`.env`)
```env
PORT=3000
NODE_ENV=production
```

---

## 📂 BỘ DỮ LIỆU DEMO KIỂM THỬ SẴN CÓ
Hệ thống đã nạp sẵn 2 đợt thu mẫu:
1. **Quỹ lớp Tháng 9 - Lớp 10A1** (`QUYLOP09`)
   - Link phụ huynh: `/pay/8H3K92`
   - Mã học sinh thử nghiệm: `HS001`, `HS002`, `HS003`, `HS004`, `HS005`, `HS006`.
2. **Tiền tham quan Bảo tàng Lịch sử** (`THAMQUAN09`)
   - Link phụ huynh: `/pay/4X7M29`
   - Mã học sinh thử nghiệm: `HS001`, `HS002`, `HS003`, `HS007`.

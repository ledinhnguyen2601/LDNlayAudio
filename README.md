# LDNlay v2.0 — Bảng Phát Âm Thanh Sự Kiện Chuyên Nghiệp

**LDNlay** là ứng dụng web phát âm thanh sân khấu / sự kiện theo dạng **Pad Grid**, viết hoàn toàn bằng HTML5, CSS3, JavaScript thuần và Web Audio API — **không dùng thư viện ngoài / CDN** và hoạt động **100% offline**.

---

## Tính năng nổi bật của LDNlay v2.0

1. **PWA Offline 100% (`manifest.json`, `sw.js`):**
   - Cài đặt trực tiếp như ứng dụng gốc trên **iPhone, iPad, Android** hoặc **Windows/macOS**.
   - Service Worker dùng chiến lược **Cache-First** lưu toàn bộ giao diện cục bộ — bật chế độ máy bay vẫn chạy mượt mà.
2. **Tự động lưu nhạc bằng IndexedDB (`LDNlayDB`):**
   - Toàn bộ file âm thanh (`.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`) và cấu hình từng ô Pad được lưu trữ nhị phân trong trình duyệt.
   - Bấm `F5` hoặc tắt mở lại trình duyệt vẫn giữ nguyên danh sách bài, tên hiển thị, Gain, Cue In/Out.
3. **Quản lý Kịch bản sự kiện (`.json`):**
   - Nút `💾 KỊCH BẢN` trên thanh Header cho phép **Xuất kịch bản (.json)** và **Nhập kịch bản mới (.json)** để chuyển đổi nhanh giữa các chương trình khác nhau.
4. **Khóa Show (`🔒 KHÓA SHOW`):**
   - Khi bật, hệ thống ẩn nút sửa/xóa trên từng Pad, chặn kéo thả đè file, chặn mở bảng cài đặt và chặn nhập kịch bản đè (kèm thông báo *"Đang bật Khóa Show!"*), giúp kỹ thuật viên không bao giờ bấm nhầm khi đang chạy sự kiện.
5. **Tùy chỉnh chuyên sâu từng Pad (Gain & Cue In/Out):**
   - **PC:** Chuột phải vào ô Pad.
   - **Điện thoại / iPad:** Nhấn giữ ô Pad **500ms**.
   - Điều chỉnh **Âm lượng riêng (Gain `0%–150%`)**, đặt điểm cắt **Cue In / Cue Out (giây)** kèm nút *"Lấy vị trí đang phát"*, bật/tắt `Loop` và chuyển chế độ `MAIN / SFX`.
6. **Âm thanh Web Audio API 48kHz & Giao diện Responsive:**
   - **Crossfade 1.5s** mượt mà khi chuyển bài `MAIN`; chế độ `SFX ĐÈ` phát chồng lên nhạc nền không ngắt nhạc.
   - Đồng hồ đếm ngược, thanh phổ âm thanh Stereo **L-CHANNEL / R-CHANNEL**, phím tắt `1–7`, `Q–U`, `Space` (tạm dừng/tiếp tục), `Esc` (Panic Fade-Out 1.5s).
   - **Responsive:** 7 cột trên PC (`100vh`), 4 cột trên Tablet, 2 cột trên Điện thoại.

---

## Hệ thống 5 màu viền thông minh

| Thứ tự ưu tiên | Trạng thái | Màu viền | Điều kiện |
| :--- | :--- | :--- | :--- |
| 1 | **Cảnh báo sắp hết bài** | Đỏ nháy | Bài `MAIN` đang phát, không `Loop`, độ dài hiệu dụng `> 15s`, còn `≤ 10s` |
| 2 | **Đang phát** | Xanh lá | Ô đang phát (`MAIN` hoặc `SFX`) |
| 3 | **Bài kế tiếp** | Vàng | `AUTO-NEXT` đang bật và là bài `MAIN` kế tiếp sẽ phát |
| 4 | **Đã nạp sẵn sàng** | Xanh dương | Ô đã có file nhạc nhưng chưa phát |
| 5 | **Ô trống** | Trắng mờ | Ô chưa có file nhạc |

---

## Hướng dẫn Deploy lên Vercel

1. Đẩy mã nguồn lên GitHub (nhánh `main`).
2. Đăng nhập [Vercel](https://vercel.com) → chọn **Add New... → Project**.
3. Chọn repository `LDNlayAudio` → giữ nguyên cấu hình mặc định (Static Site, không cần build command) → bấm **Deploy**.
4. Sau vài giây, bạn sẽ có đường dẫn HTTPS (ví dụ `https://ldnlay-audio.vercel.app`) để cài PWA trên mọi thiết bị.

---

## Hướng dẫn cài đặt PWA Offline trên Điện thoại / iPad

### Trên iPhone / iPad (Safari):
1. Mở đường dẫn Vercel của **LDNlay** bằng **Safari**.
2. Chạm biểu tượng **Chia sẻ (Share)** ở thanh công cụ → chọn **Thêm vào Màn hình chính (Add to Home Screen)**.
3. Mở ứng dụng **LDNlay** từ màn hình chính một lần khi có mạng để Service Worker lưu toàn bộ tài nguyên offline. Từ lần sau có thể bật **Chế độ máy bay** và sử dụng 100% offline.

### Trên Android (Chrome):
1. Mở đường dẫn Vercel của **LDNlay** bằng **Google Chrome**.
2. Chạm menu **⋮** → chọn **Cài đặt ứng dụng (Install app)** hoặc **Thêm vào màn hình chính**.
3. Mở ứng dụng từ màn hình chính để hoàn tất bộ nhớ đệm offline.

---

## Hướng dẫn đóng gói `.exe` cho Laptop Windows

Bạn có thể đóng gói **LDNlay** thành ứng dụng `.exe` chạy độc lập trên Windows bằng một trong hai cách sau:

### Cách 1: Dùng Microsoft Edge / Chrome (Nhanh nhất, không cần cài thêm)
1. Mở `index.html` qua server cục bộ (hoặc đường dẫn Vercel) trên Edge/Chrome.
2. Chọn **Menu (`...`) → Ứng dụng (Apps) → Cài đặt trang web này dưới dạng ứng dụng (Install this site as an app)**.
3. Edge/Chrome sẽ tạo shortcut độc lập trên Desktop / Start Menu chạy ở chế độ cửa sổ riêng, hoạt động offline hoàn toàn.

### Cách 2: Đóng gói `.exe` độc lập bằng Electron
1. Cài đặt Node.js và tạo file `main.js` tối giản tải `index.html` bằng `BrowserWindow`.
2. Cài `electron` và `electron-builder` rồi chạy `npx electron-builder --win` để xuất file cài đặt `LDNlay-Setup.exe`.

---

## Kiểm thử tự động

Chạy lệnh sau bằng Node.js để kiểm tra toàn bộ logic cốt lõi (5 màu viền, chọn bài kế tiếp, Gain `0.0–1.5`, Cue In/Out, Khóa Show, định dạng thời gian & đuôi file):

```bash
node tests/test-logic.js
```

# LDNlay — Bảng Phát Âm Thanh Sự Kiện Trực Tiếp

**LDNlay** là ứng dụng bảng phát âm thanh (soundboard) nhẹ, không độ trễ, thiết kế cho kỹ sư âm thanh điều khiển sự kiện trực tiếp trên sân khấu.

---

## Tính năng chính

- **100% Ngoại tuyến (Offline)** — Không cần internet, không phụ thuộc bên ngoài. Chỉ cần mở `index.html` trong trình duyệt.
- **Lọc nghiêm ngặt chỉ âm thanh** — Chỉ chấp nhận file `.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`. Từ chối file video/MP4 để tránh treo codec và tràn RAM.
- **Phát tức thì (Zero Latency)** — Nhấn pad là phát ngay, không độ trễ.
- **Chuyển bài mượt mà (Crossfade 1.5 giây)** — Khi chuyển từ bài nền này sang bài nền khác, bài cũ tự động mờ dần trong 1.5 giây.
- **Chế độ hiệu ứng đè (SFX Overlay)** — Phát hiệu ứng (vỗ tay, nhạc hiệu) chồng lên trên nhạc nền mà không dừng nhạc nền.
- **Tiết kiệm RAM/CPU** — Tự động giải phóng Object URL và ngắt kết nối Web Audio nodes khi xóa/thay thế nhạc.

---

## Hướng dẫn 5 màu viền ô (Pad Border States)

Mỗi ô (pad) hiển thị **đúng 1 trạng thái viền** theo thứ tự ưu tiên từ cao đến thấp:

| Ưu tiên | Trạng thái | Màu viền | Điều kiện |
|---------|-----------|----------|-----------|
| 1 (cao nhất) | ⚠️ **SẮP HẾT** | 🔴 Đỏ nhấp nháy `#ef4444` | Đang phát ở chế độ MAIN, không lặp, bài dài > 15 giây, còn ≤ 10 giây. Bảng trạng thái phía trên cũng nhấp nháy đỏ đồng bộ. |
| 2 | 🎵 **ĐANG PHÁT** | 🟢 Xanh lá `#10b981` | Đang phát bình thường (không ở vùng cảnh báo). |
| 3 | ⏭️ **BÀI TIẾP THEO** | 🟡 Vàng `#eab308` | AUTO-NEXT đang bật, có bài MAIN đang phát, và ô này là bài MAIN tiếp theo trong hàng đợi. |
| 4 | ✅ **SẴN SÀNG** | 🔵 Xanh dương `#0ea5e9` | Ô đã nạp file âm thanh, đang chờ phát. |
| 5 (thấp nhất) | ⬜ **TRỐNG** | ⚪ Trắng nét đứt | Ô chưa có file âm thanh. |

> **Lưu ý:** Bài ngắn ≤ 15 giây (nhạc hiệu, stinger) sẽ **KHÔNG** kích hoạt cảnh báo đỏ nhấp nháy.

---

## Phím tắt bàn phím

| Phím | Chức năng |
|------|-----------|
| `1` – `7` | Kích hoạt ô 1–7 (hàng 1) |
| `Q` – `U` | Kích hoạt ô 8–14 (hàng 2) |
| `Space` (Cách) | Phát / Tạm dừng bài MAIN đang phát |
| `Escape` (Thoát) | 🚨 **Dừng khẩn cấp** — Mờ dần tất cả bài đang phát trong 1.5 giây và đặt lại trạng thái `SẴN SÀNG`. |

> **Ghi chú:** Phím tắt bị vô hiệu khi đang nhập liệu trong ô nhập văn bản.

---

## Hướng dẫn vận hành sự kiện trực tiếp

### 1. Chuẩn bị

1. Mở `index.html` trong trình duyệt (Chrome/Edge khuyến nghị).
2. Nạp nhạc vào các ô:
   - **Nhấn vào ô trống** → chọn 1 file âm thanh.
   - **Nhấn nút `▼` ở góc trên phải** → chọn nhiều file cùng lúc, tự động nạp vào các ô trống.
   - **Kéo thả** file âm thanh trực tiếp vào ô bất kỳ.
3. Cấu hình chế độ cho từng ô:
   - **Nhấn chuột phải** vào ô → chọn chế độ `Nhạc nền (MAIN)` hoặc `Hiệu ứng đè (SFX)`.
   - Bật/tắt lặp lại (Loop) theo nhu cầu.

### 2. Trong sự kiện

1. **Phát nhạc nền:** Nhấn vào ô MAIN hoặc dùng phím tắt (`1-7`, `Q-U`).
2. **Chuyển bài:** Nhấn ô MAIN khác → bài cũ mờ dần 1.5 giây, bài mới phát ngay.
3. **Phát lại từ đầu:** Nhấn vào ô đang phát → bài chạy lại từ giây 0 (hữu ích khi MC lỡ cue).
4. **Phát hiệu ứng:** Nhấn ô SFX → hiệu ứng phát chồng lên nhạc nền.
5. **AUTO-NEXT:** Bật nút `AUTO-NEXT: BẬT` ở thanh tiêu đề để tự động phát bài tiếp theo khi bài hiện tại kết thúc. Ô tiếp theo được đánh dấu viền vàng.
6. **Dừng khẩn cấp:** Nhấn `Escape` để mờ dần tất cả âm thanh trong 1.5 giây.

### 3. Theo dõi trạng thái

- **Bảng trạng thái phía trên:** Hiển thị tên bài, đếm ngược thời gian còn lại, phổ tần số stereo L/R.
- **Cảnh báo đỏ:** Khi bài MAIN (> 15 giây, không lặp) còn ≤ 10 giây, viền ô và bảng trạng thái nhấp nháy đỏ.
- **Thanh điều khiển phía dưới:** Dừng, Phát/Tạm dừng, Lặp toàn cục, Thanh tua, Âm lượng chính.

---

## Menu ngữ cảnh (Chuột phải)

Nhấn chuột phải vào bất kỳ ô nào để mở menu:

1. 📂 **Chọn file âm thanh...** — Nạp hoặc thay thế file âm thanh.
2. ✏️ **Đổi tên hiển thị** — Đổi tên hiển thị trên ô.
3. 🔁 **Bật/Tắt lặp lại (Loop)** — Bật hoặc tắt chế độ lặp lại.
4. ⚡ **Chế độ: Nhạc nền (MAIN) / Hiệu ứng đè (SFX)** — Chuyển đổi chế độ.
5. 🗑️ **Xóa nhạc khỏi ô** — Xóa file và giải phóng bộ nhớ.

---

## Chạy kiểm tra tự động

Chạy lệnh sau trong thư mục dự án để kiểm tra logic:

```bash
node tests/test-logic.js
```

Kết quả mong đợi: **52/52 bài kiểm tra vượt qua** ✓

Các bài kiểm tra bao gồm:
- Giải quyết ưu tiên viền ô (5 trạng thái + loại trừ bài ≤ 15 giây)
- Logic chọn bài tiếp theo (AUTO-NEXT, bỏ qua ô trống và ô SFX)
- Định dạng thời gian (MM:SS) và xác thực đuôi file âm thanh

---

## Cấu trúc thư mục

```
LDNlay/
├── SPEC.md            # Đặc tả kỹ thuật (nguồn sự thật duy nhất)
├── REPORT.md          # Báo cáo tiến độ
├── README.md          # Tài liệu hướng dẫn (file này)
├── index.html         # Giao diện chính
├── style.css          # Kiểu dáng Dark Studio
├── audio-engine.js    # Bộ máy âm thanh Web Audio API
├── app.js             # Logic ứng dụng và tương tác
└── tests/
    └── test-logic.js  # Kiểm tra logic tự động (Node.js)
```

---

## Yêu cầu hệ thống

- **Trình duyệt:** Chrome, Edge, Firefox, hoặc Safari phiên bản mới nhất.
- **Internet:** Không cần — hoạt động 100% ngoại tuyến.
- **Phụ thuộc:** Không — không npm, không framework, không CDN.

---

*Được xây dựng với ❤️ cho kỹ sư âm thanh sự kiện trực tiếp.*


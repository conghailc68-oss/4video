# VIDQUEUE v2 — Tích hợp API Thực

## Cấu trúc file

```
vidqueue/
├── index.html   — Giao diện chính
├── style.css    — Stylesheet
├── config.js    — ⚠️  ĐIỀN API KEYS VÀO ĐÂY (xem hướng dẫn bên dưới)
├── api.js       — Toàn bộ logic gọi API (Google Veo, Fal.ai, Runway)
├── app.js       — Logic hàng đợi, UI, quản lý job
├── .gitignore   — Bảo vệ config.js khỏi bị commit lên Git
└── README.md    — Tài liệu này
```

---

## Bước 1 — Mở file `config.js` và điền credentials

### Google Veo (Veo 3-Fast / Veo 3 / Veo 2)
1. Vào https://console.cloud.google.com
2. Tạo project → Bật **Vertex AI API**
3. Chạy lệnh: `gcloud auth print-access-token`  → dán vào `ACCESS_TOKEN`
4. Dán Project ID vào `PROJECT_ID`

> ⚠️ Access Token hết hạn sau **1 giờ**. Cần chạy lại lệnh trên để lấy token mới.

### Fal.ai (Kling 1.6)
1. Đăng ký tại https://fal.ai
2. Vào https://fal.ai/dashboard/keys → Tạo API Key
3. Dán vào `FAL.API_KEY`

### Runway ML (Gen-3 Alpha)
1. Đăng ký tại https://app.runwayml.com
2. Vào Settings → API Keys → Tạo key
3. Dán vào `RUNWAY.API_KEY`

---

## Bước 2 — Mở `index.html` bằng trình duyệt

Chỉ cần double-click vào `index.html` — không cần server, không cần cài đặt.

---

## Lưu ý quan trọng

- **CORS**: Một số API có thể chặn request trực tiếp từ trình duyệt (CORS policy).
  Nếu gặp lỗi CORS, cần dùng một backend nhỏ (Node.js/Python) làm proxy.
- **Bảo mật**: Không chia sẻ `config.js` — file này chứa API keys của bạn.
- **Production**: Trong môi trường thực tế, hãy chuyển API keys về phía server.

---

## API được hỗ trợ

| Model UI        | Provider       | Ghi chú                        |
|-----------------|----------------|--------------------------------|
| Veo 3-Fast      | Google Vertex  | Cần Google Cloud project       |
| Veo 3           | Google Vertex  | Cần Google Cloud project       |
| Veo 2           | Google Vertex  | Cần Google Cloud project       |
| Veo 2-Turbo     | Google Vertex  | Cần Google Cloud project       |
| Kling 1.6       | Fal.ai         | Nhanh, dễ đăng ký              |
| Gen-3 Alpha     | Runway ML      | Cần tài khoản Runway           |
| Sora            | —              | Chưa có API công khai          |

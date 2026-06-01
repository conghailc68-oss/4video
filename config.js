/**
 * ╔══════════════════════════════════════════════════════════╗
 * ║           VIDQUEUE — CẤU HÌNH API                        ║
 * ║  Điền thông tin của bạn vào đây trước khi sử dụng        ║
 * ╚══════════════════════════════════════════════════════════╝
 *
 * HƯỚNG DẪN LẤY CREDENTIALS:
 * ─────────────────────────────────────────────────────────
 * 1. Truy cập https://console.cloud.google.com
 * 2. Tạo hoặc chọn project, bật API "Vertex AI"
 * 3. Vào IAM → Service Accounts → Tạo service account
 * 4. Tải xuống file JSON credentials
 * 5. Dùng "access token" từ `gcloud auth print-access-token`
 *    hoặc tích hợp OAuth2 để tự động làm mới token
 *
 * LƯU Ý BẢO MẬT:
 * ─────────────────────────────────────────────────────────
 * - KHÔNG commit file này lên Git (đã thêm vào .gitignore)
 * - Trong môi trường production, dùng backend server để
 *   giữ bí mật credentials, không để lộ trong frontend
 */

const API_CONFIG = {

  /* ── Google Vertex AI (Veo 2 / Veo 3) ── */
  GOOGLE: {
    // Google Cloud Project ID của bạn
    PROJECT_ID: 'YOUR_PROJECT_ID',

    // Khu vực (region) — Veo hiện hỗ trợ: us-central1
    LOCATION: 'us-central1',

    // Access token (lấy từ: gcloud auth print-access-token)
    // Token hết hạn sau 1 giờ — xem hàm refreshGoogleToken() trong api.js
    ACCESS_TOKEN: 'YOUR_GOOGLE_ACCESS_TOKEN',
  },

  /* ── FAL.AI (Kling, các model khác) ── */
  FAL: {
    // API Key từ https://fal.ai/dashboard/keys
    API_KEY: 'YOUR_FAL_API_KEY',
  },

  /* ── Runway ML (Gen-3 Alpha) ── */
  RUNWAY: {
    // API Key từ https://app.runwayml.com/settings
    API_KEY: 'YOUR_RUNWAY_API_KEY',
  },

  /* ── Cài đặt chung ── */
  // Khoảng thời gian polling trạng thái (ms)
  POLL_INTERVAL_MS: 3000,

  // Số lần thử lại tối đa khi polling thất bại
  MAX_POLL_RETRIES: 60,   // 60 × 3s = tối đa 3 phút chờ mỗi job
};

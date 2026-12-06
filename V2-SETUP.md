# Yêu Đương Không Lắp Não 2.0 — STAGING ONLY

Không triển khai nhánh này lên Pages trước khi kiểm thử và chuyển dữ liệu. Không chứa secret.
1. Tạo project Supabase Free riêng, không nâng cấp/bật billing. Chạy schema.sql trong SQL Editor sau khi kiểm tra.
2. Google Cloud: tạo OAuth Web client, redirect URI https://<project-ref>.supabase.co/auth/v1/callback. Bật Google trong Supabase Auth; nhập client ID/secret trực tiếp trong dashboard. Site URL và redirect allowlist: https://mar2k1.github.io/yeu_duong_kh_lap_nao/ . Không chia sẻ secret.
3. Cloudflare Turnstile Free: hostname mar2k1.github.io, Managed widget. Site key dùng phía web; secret đặt trong Edge Function secret TURNSTILE_SECRET_KEY. YD_HOSTNAME=mar2k1.github.io, YD_ORIGIN=https://mar2k1.github.io. Triển khai function yd-reader với verify_jwt=false vì hàm tự kiểm tra user JWT bằng Auth getUser trước mọi action riêng tư.
4. Kiểm thử SQL, API, đăng nhập, captcha giả/hết hạn/lặp lại, user bị khóa, truy cập REST trực tiếp, signed URL, quota, hai tài khoản độc lập, dữ liệu và media. Không coi mã nguồn chưa chạy là bảo mật đã hoạt động.
5. Import dữ liệu hiện tại và media từ GitHub bằng công cụ cục bộ; tuyệt đối không đưa secret hoặc bản nháp lên GitHub. Giữ website cũ cho tới khi import, backup và test thành công. Truyện cũ đã công khai trong lịch sử GitHub không thể bảo đảm thu hồi.
6. Hạn chế: link ký 15 phút vẫn có thể chia sẻ trong thời hạn; rate limit theo user, không chặn mọi bot hoặc nhiều tài khoản; cần thêm chính sách lưu giữ nhật ký và dọn dữ liệu định kỳ. Không dùng Admin 1.x để xuất bản nội dung sau chuyển đổi.

Frontend staging: secure-config.js only holds public URL, publishable key, Turnstile site key. No private key. Catalog comes from API, no fallback to stories.json. Current branch inherits legacy public files: before cutover remove legacy JSON and private media from the deployed tree (historical copies remain). The current homepage "new chapters" area is empty until a separate safe metadata feed is added. Third-party SDK currently uses jsDelivr v2 major version; pin and audit before production. UI and OAuth/CAPTCHA have not been browser-tested against a live project.

Admin staging: admin-v2/maintenance.py supports local reader listing, application-level blocking/unblocking and a ZIP logical backup of published content, referenced internal media, reader metadata, favorites, progress and local drafts. No secrets in the repository. Not a complete admin replacement or a restorable Auth/database dump; integration, migration and live testing remain pending.

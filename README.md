# Yêu Đương Không Lắp Não

Website đọc truyện tĩnh, miễn phí trên GitHub Pages.

## Triển khai
Settings → Pages → Build and deployment → Deploy from a branch → main → / (root) → Save.

## Đăng truyện
Công cụ soạn truyện được tách khỏi nhánh main. Tải nhánh author-tools về máy, thay stories.json bằng bản mới nhất từ main, chạy máy chủ cục bộ (python -m http.server 8000) trong thư mục đã giải nén rồi mở http://localhost:8000/editor.html. Soạn truyện và chương, xuất stories.json rồi thay file tương ứng trên main. Không bật Pages cho nhánh author-tools. Các thay đổi chỉ xuất bản sau khi commit. Không đưa bản nháp riêng tư hay token vào repo công khai. Hai truyện ban đầu chỉ là dữ liệu mẫu.

Tiến độ đọc và yêu thích được lưu trên thiết bị. Không có backend, đăng nhập, bình luận hay đồng bộ giữa thiết bị.

## Bản quyền
Xem COPYRIGHT.md và copyright.html. Hạn chế sao chép chỉ trong vùng đọc, không ngăn được truy cập mã nguồn hoặc dữ liệu JSON công khai. Nhánh author-tools và lịch sử commit vẫn công khai; không lưu bản nháp riêng tư trên GitHub.

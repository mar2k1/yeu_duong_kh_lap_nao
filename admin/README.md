# Admin Dashboard — Yêu Đương Không Lắp Não

Bản quản trị cục bộ (Windows/macOS/Linux), miễn phí. Không đưa thư mục admin lên main hoặc GitHub Pages. Nhánh author-tools công khai chỉ chứa mã chương trình, không chứa bản nháp/token.

## Windows
1. Cài Python 3.10+ từ https://www.python.org/downloads/ và GitHub CLI từ https://cli.github.com/ (hoặc winget install --id GitHub.cli).
2. Tải ZIP nhánh author-tools, giải nén. Vào admin, chạy Start-Admin.cmd. Nếu chưa đăng nhập, GitHub CLI mở xác thực chính thức trong trình duyệt. Đăng nhập tài khoản mar2k1. Nếu nhầm tài khoản, dùng gh auth switch.
3. Admin tự mở trên 127.0.0.1. Đóng cửa sổ dòng lệnh để dừng. Không chạy trên máy dùng chung hoặc mở cổng ra Internet.
4. Chọn truyện hoặc tạo mới, thêm chương, ảnh bìa, thể loại. Chương mới mặc định riêng tư. Lưu bản nháp trước khi thoát. Tích các chương muốn xuất bản, nhấn Xuất bản và xác nhận. Chương đã công khai bị bỏ tích sẽ được gỡ nếu xác nhận.
5. Xem GitHub Actions để kiểm tra Pages. Không đồng nghĩa commit thành công với triển khai thành công.

macOS/Linux: gh auth login --web rồi python3 server.py trong thư mục admin.

## Bảo mật
- Token do GitHub CLI quản lý (ưu tiên kho thông tin xác thực hệ điều hành; CLI có thể dùng file cục bộ nếu không có kho hệ thống). Không gửi token vào trình duyệt, chat hoặc repository.
- Server chỉ lắng nghe loopback, cổng ngẫu nhiên, link khởi động dùng một lần, cookie HttpOnly/SameSite Strict, kiểm tra Origin và Host. Không có thư viện bên ngoài.
- Bản nháp là JSON cục bộ tại %LOCALAPPDATA%/YeuDuongAdmin/drafts.json (Windows) hoặc ~/.local/share/YeuDuongAdmin/drafts.json. Không mã hóa, không đồng bộ, hãy sao lưu riêng và bảo vệ tài khoản máy tính. Không commit file này.
- Xác minh đúng tài khoản và quyền ghi trước khi xuất bản, so sánh bản công khai trước khi sửa, commit ảnh + dữ liệu cùng lúc qua Git Data REST API, kiểm tra đầu nhánh và cập nhật không force. Không tự ghi đè khi có xung đột.
- Ảnh tải lên tối đa 2 MB; kho stories.json tối đa 8 MB. Chỉ định dạng PNG/JPEG/WebP, không SVG. Ảnh URL HTTPS không được tải để xem trước trong admin; ảnh tải lên cục bộ xem trước được. Không xóa ảnh cũ tự động để tránh hỏng truyện khác.
- Chương từng công khai vẫn có thể xuất hiện trong lịch sử GitHub. Gỡ khỏi website không xóa lịch sử. Bản nháp chưa từng xuất bản thì không gửi lên GitHub.
- Không cung cấp admin truy cập từ xa. Cần thử nghiệm xác thực và xuất bản thật trên máy chủ sở hữu tài khoản; không chia sẻ phiên đăng nhập.

## Admin 1.1
- Chọn một truyện công khai để thấy nút Xóa truyện khỏi website. Xác nhận hai lần; giữ bản nháp cục bộ, không xóa ảnh hoặc lịch sử GitHub. Nếu muốn bỏ bản nháp, dùng nút Xóa bản nháp cục bộ riêng.
- Cải thiện thông báo lỗi API (mã HTTP và thao tác, không xuất token). Không tự động thử ghi lại.
- Khi nâng cấp, giữ nguyên thư mục dữ liệu %LOCALAPPDATA%/YeuDuongAdmin. Lưu bản nháp trước khi đóng chương trình cũ. Tải và giải nén bản mới, rồi chạy Start-Admin.cmd.

## Admin 1.2 — định dạng và media
- Chọn font/cỡ mặc định của chương; bôi đen một đoạn và dùng nút đậm, nghiêng, gạch chân, gạch ngang, tiêu đề, căn lề, trích dẫn hoặc chọn font/cỡ cho đoạn. Ô soạn dùng ký hiệu định dạng, Xem trước hiển thị kết quả. Không hỗ trợ HTML tùy ý.
- Chèn ảnh PNG/JPEG/WebP ≤ 2 MB hoặc video MP4/WebM ≤ 20 MB ngay tại con trỏ. Tối đa 100 tệp/chương, 40 MB tệp chưa xuất bản/truyện. Nên dùng MP4 H.264/AAC để tương thích trình duyệt. Không hỗ trợ streaming hoặc video dài dung lượng lớn.
- Tệp nháp nằm trong drafts.json cục bộ, chỉ tệp được chèn trong chương đã tích xuất bản mới được commit vào media/ trên main. Không xóa tệp đã công khai khỏi lịch sử GitHub. Không đăng ảnh/video không có quyền sử dụng.
- Độc giả vẫn có thể tăng/giảm cỡ chữ. Chương cũ không có định dạng vẫn hiển thị văn bản thường.
- Cập nhật: lưu nháp trước, đóng admin cũ, giải nén ZIP mới vào thư mục mới và chạy Start-Admin.cmd. Không xóa thư mục dữ liệu cục bộ. Không sử dụng admin 1.1 để chỉnh sửa chương đã có định dạng/media vì bản cũ không giữ các trường mới.

## Admin 1.3 — giới thiệu truyện
Phần giới thiệu có công cụ định dạng, chèn ảnh/video, chú thích và xem trước tương tự chương. Tệp giới thiệu được xuất bản khi nhấn xuất bản truyện; giới hạn 40 MB áp dụng chung cho giới thiệu và các chương. Không dùng Admin cũ để sửa truyện đã có giới thiệu định dạng. Lưu nháp rồi cập nhật bản mới như trước.

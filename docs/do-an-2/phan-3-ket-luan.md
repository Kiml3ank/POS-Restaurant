# PHẦN III: KẾT LUẬN VÀ PHƯƠNG HƯỚNG PHÁT TRIỂN

## I. Đánh giá kết quả đạt được

Qua quá trình nghiên cứu và triển khai, đề tài "Xây dựng hệ thống quản lý điểm bán hàng đa chi nhánh cho lĩnh vực ăn uống trên nền tảng Web" đã đạt được những kết quả sau:

- Xây dựng thành công hệ thống POS nhà hàng **LAORUM POS** gồm **bốn màn hình phối hợp theo thời gian thực** trên cùng một bộ dữ liệu: khách hàng quét mã QR tại bàn để gọi món, nhân viên phục vụ/thu ngân, bếp (Kitchen Display System), và hậu đài quản lý.
- Thiết kế thực đơn theo mô hình ba lớp (danh mục → món ăn → nhóm tùy chọn) đủ linh hoạt để mô tả các biến thể món ăn (kích cỡ, độ cay, độ ngọt, topping) mà không cần thiết kế cứng theo từng loại tùy chọn.
- Toàn bộ phép tính tiền tệ (giá món, phí dịch vụ, thuế, giảm giá) được thực hiện bằng số nguyên tuyệt đối, loại bỏ hoàn toàn sai số làm tròn — có kiểm thử tự động xác nhận bằng số liệu thực tế.
- Xây dựng đầy đủ luồng nghiệp vụ từ mở bàn, gọi món, chế biến, tính tiền, thanh toán đến phát hành hóa đơn với số thứ tự liên tục theo chi nhánh.
- Hệ thống phân quyền theo 5 vai trò nhân viên cụ thể, có nhật ký kiểm toán đầy đủ cho các thao tác nhạy cảm liên quan đến tiền bạc, và cơ chế thu hồi phiên đăng nhập ngay lập tức.
- Xây dựng thêm các tính năng phát sinh từ thực tế vận hành ngoài phạm vi ban đầu: chuyển/gộp bàn trong một giao dịch duy nhất, bán hàng mang về theo số thứ tự, giảm giá cho nhân viên khi dùng bữa, khuyến mãi tự động theo khung giờ, mở và đóng ca có đối soát tiền mặt.
- Hỗ trợ chuỗi nhiều chi nhánh với thực đơn chung, tiền tệ riêng cho từng chi nhánh (kíp Lào, đồng Việt Nam, baht Thái) và trang so sánh doanh thu giữa các chi nhánh.
- Ứng dụng mã QR xuyên suốt: mã in tại bàn để gọi món, mã thanh toán minh họa DemoPay — khách nhận phiếu thanh toán trên điện thoại và tải về được — và mã trên phiếu in để kiểm tra trạng thái thanh toán.
- Kiểm thử tự động với **29 bộ kiểm thử, 1.495 phép kiểm tra** chạy trực tiếp trên cơ sở dữ liệu thật, cùng công cụ đo tự động hiện tượng tràn giao diện trên nhiều kích thước màn hình.

## II. Hạn chế và phương hướng phát triển

**Hạn chế:**

- Chưa có module quản lý tồn kho và giá vốn nguyên liệu đầy đủ — hiện tại chỉ dừng ở mức đánh dấu món "còn bán/ngừng bán", chưa theo dõi số lượng nguyên liệu thực tế.
- Chức năng thanh toán hiện ở chế độ minh họa quy trình, chưa kết nối với cổng thanh toán ngân hàng/ví điện tử thật.
- Chưa có chức năng giảm giá nhập tay theo từng hóa đơn (hiện có khuyến mãi tự động và mức giảm cố định dành cho nhân viên dùng bữa), chưa tách hóa đơn và chưa hoàn tiền.
- Giao diện tiếng Lào chưa hoàn thiện; hiện sử dụng tiếng Anh và tiếng Việt.
- Hệ thống chưa được triển khai lên máy chủ công khai.
- Chưa có ứng dụng di động riêng; toàn bộ truy cập hiện qua trình duyệt web.
- Giới hạn số lần đăng nhập sai mới thực hiện theo mã nhân viên, chưa có lớp giới hạn theo địa chỉ IP ở tầng hạ tầng.

**Phương hướng phát triển:**

- Hoàn thiện module quản lý tồn kho theo nguyên liệu, tích hợp trừ kho tự động khi bán và cảnh báo nguyên liệu sắp hết.
- Tích hợp cổng thanh toán thật theo từng quốc gia/đơn vị tiền tệ mà hệ thống hỗ trợ (ví dụ PromptPay cho chi nhánh Thái Lan, LAO QR cho chi nhánh Lào, VietQR cho chi nhánh Việt Nam).
- Hoàn thiện giao diện tiếng Lào và triển khai hệ thống lên máy chủ công khai.
- Bổ sung chức năng giảm giá tùy chỉnh theo hóa đơn, giới hạn theo vai trò và bắt buộc ghi nhận lý do.
- Xây dựng chức năng hoàn tiền/hủy hóa đơn sau khi đã thanh toán, có liên kết ngược đến hóa đơn gốc.
- Phát triển ứng dụng di động cho nhân viên phục vụ/bếp dựa trên nền tảng nghiệp vụ đã có.

---

# TÀI LIỆU THAM KHẢO

**Tài liệu kỹ thuật (chính thức):**

[1]. Vercel Inc. (2025). *Next.js Documentation* (App Router). https://nextjs.org/docs

[2]. Prisma Data Inc. (2025). *Prisma ORM Documentation*. https://www.prisma.io/docs

[3]. PostgreSQL Global Development Group. (2025). *PostgreSQL Documentation*. https://www.postgresql.org/docs/

[4]. Meta Platforms Inc. (2025). *React Documentation*. https://react.dev

[5]. Mozilla Developer Network. (2025). *Server-Sent Events (EventSource) – Web APIs*. https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events

**Sách tham khảo:**

[6]. Pressman, R. S. & Maxim, B. R. (2020). *Software Engineering: A Practitioner's Approach* (9th ed.). McGraw-Hill Education.

[7]. Ramakrishnan, R. & Gehrke, J. (2003). *Database Management Systems* (3rd ed.). McGraw-Hill.

[8]. Fielding, R. T. (2000). *Architectural Styles and the Design of Network-based Software Architectures* (Doctoral dissertation). University of California, Irvine.

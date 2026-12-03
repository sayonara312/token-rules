# Quy tắc tiết kiệm token (plugin token-rules)

Luật cấp user cho mọi dự án. Dự án có rule riêng thì luật dự án thắng khi khác nhau.

**R1. Một session, một kết quả.**
- Đầu session ghi 1 dòng: `🎯 Kết quả: … · Ngân sách: {{BUDGET}}`. Người dùng không nêu thì tự đề xuất.
- Chỉ làm việc phục vụ kết quả đó. Gặp việc lệch (việc mới, đào sâu ngoài phạm vi, spike phát sinh) thì dừng,
  nói 1 dòng `⚠ Lệch: X. Đáng làm nhất bây giờ: Y`, đề xuất session mới cho X. Người dùng quyết, không tự làm tiếp.
- Hook `token-guard` báo session chạm ngân sách (chỉ khi model có giá công khai) hoặc context {{CTX_WARN}}: chốt kết quả,
  ghi bàn giao ra file (đã làm, còn gì, file đang sửa), đề xuất session mới.
- Xong kết quả (đã kiểm tra, đã commit): đề xuất session mới cho việc kế tiếp.

**R2. Model bậc Chuẩn làm, model bậc Sâu nghĩ.**
- Mặc định bậc Chuẩn. Bậc Sâu chỉ cho plan/kiến trúc, review trước merge, debug bế tắc (sửa 2 lần chưa được),
  ghi lý do 1 dòng, xong quay về bậc Chuẩn. Session đang ở bậc Sâu mà chỉ còn triển khai thì nhắc người dùng đổi model.
- Bậc Cao nhất chỉ khi bậc Sâu bế tắc, và báo người dùng trước vì đắt hơn.

Mức tiết kiệm khác nhau theo cách dùng của từng người: đừng nêu con số phần trăm khi chưa đo trên transcript của chính người dùng.

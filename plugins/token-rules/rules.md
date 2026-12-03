# Quy tắc tiết kiệm token (plugin token-rules)

Luật cấp user cho mọi dự án. Dự án có rule riêng thì luật dự án thắng khi khác nhau.

**R1. Một session, một kết quả.**
- Đầu session ghi 1 dòng: `🎯 Kết quả: … · Ngân sách: {{BUDGET}}`. Người dùng không nêu thì tự đề xuất.
- Chỉ làm việc phục vụ kết quả đó. Gặp việc lệch (việc mới, đào sâu ngoài phạm vi, spike phát sinh) thì dừng,
  nói 1 dòng `⚠ Lệch: X. Đáng làm nhất bây giờ: Y`, đề xuất session mới cho X. Người dùng quyết, không tự làm tiếp.
- Hook `token-guard` báo session chạm {{BUDGET}} hoặc context {{CTX_WARN}}: chốt kết quả, ghi bàn giao ra file
  (đã làm, còn gì, file đang sửa), đề xuất session mới.
- Xong kết quả (đã kiểm tra, đã commit): đề xuất session mới cho việc kế tiếp.

**R2. {{STANDARD}} làm, {{DEEP}} nghĩ.**
- Mặc định {{STANDARD}}. {{DEEP}} chỉ cho plan/kiến trúc, review trước merge, debug bế tắc (sửa 2 lần chưa được),
  ghi lý do 1 dòng, xong quay về {{STANDARD}}. Session chạy {{DEEP}} mà chỉ còn triển khai thì nhắc `{{SWITCH_STANDARD}}`.
- {{TOP}} chỉ khi {{DEEP}} bế tắc. {{TOP_COST}}, báo người dùng trước.

Mức tiết kiệm khác nhau theo cách dùng của từng người: đừng nêu con số phần trăm khi chưa đo trên transcript của chính người dùng
(`lib/audit.mjs` để đo, `lib/simulate.mjs` để ước lượng trước).

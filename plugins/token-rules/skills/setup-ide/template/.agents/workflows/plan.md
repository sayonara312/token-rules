---
description: Lên kế hoạch và chia việc trước khi code (khuyến nghị: Claude Opus 5.5 hoặc Gemini 4 Argon)
---
0. **Chọn model trước — bắt buộc, không bỏ qua bước này.** Hỏi người dùng đúng câu:
   `Việc lên plan cần model mạnh. Chọn: (1) đổi picker sang Gemini 4 Argon / Claude Opus 5.5, hoặc (2) chuyển sang Claude Code?`
   rồi DỪNG, chờ trả lời.
   - (1): chờ người dùng báo đã đổi picker, rồi giao các bước dưới cho subagent `architect` (`invoke_subagent`,
     Model `inherit`). Xong việc ghi: `→ Đổi picker về Gemini 3.8 Flash`.
   - (2): viết handoff trong một khối code (mục tiêu, file liên quan, đã biết gì, việc cần làm, điều kiện xong)
     để người dùng dán vào Claude Code, rồi dừng — không làm các bước dưới.
1. Đọc yêu cầu của người dùng và các file liên quan (chỉ đọc phần cần thiết).
2. Đề xuất hướng làm, nêu rủi ro chính và lựa chọn kiến trúc.
3. Chia thành các task nhỏ. Mỗi task ghi: mục tiêu, phạm vi file, ràng buộc, điều kiện xong.
4. Đánh dấu task nào chạy song song được (không chung file, không phụ thuộc nhau).
5. Dừng lại, chờ người dùng duyệt plan.

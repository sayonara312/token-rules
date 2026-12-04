---
description: Review thay đổi trước khi merge (khuyến nghị: Claude Opus 5.5 hoặc Gemini 4 Argon)
---
0. **Chọn model trước — bắt buộc, không bỏ qua bước này.** Hỏi người dùng đúng câu:
   `Việc review cần model mạnh. Chọn: (1) đổi picker sang Gemini 4 Argon / Claude Opus 5.5, hoặc (2) chuyển sang Claude Code?`
   rồi DỪNG, chờ trả lời.
   - (1): chờ người dùng báo đã đổi picker, rồi giao các bước dưới cho subagent `reviewer` (`invoke_subagent`,
     Model `inherit`). Xong việc ghi: `→ Đổi picker về Gemini 3.8 Flash`.
   - (2): viết handoff trong một khối code (mục tiêu, file liên quan, đã biết gì, việc cần làm, điều kiện xong)
     để người dùng dán vào Claude Code, rồi dừng — không làm các bước dưới.
1. Xem diff của branch hiện tại so với branch gốc.
2. Tìm: bug và edge case, rủi ro bảo mật, lệch API contract hoặc kiến trúc, thiếu test.
3. Mỗi vấn đề ghi: file:line, mô tả, mức độ (cao/trung/thấp), gợi ý sửa.
4. Kết luận: MERGE được hoặc CẦN SỬA.

---
name: "model-selection-rule"
description: "Chọn model theo loại công việc (plan, code, review, debug, routing, agent) và quyết định compact, clear, tạo hay xoá session. Dùng được trong Claude Code, Codex, Cursor và Antigravity."
---

<!-- Sinh từ rules/source.md, đừng sửa tay. -->

# Quy tắc chọn model

Viết theo bậc; trả lời bằng tên model, tên lệnh của công cụ đang chạy. Tên model, giá: [references/models.md](references/models.md). Lệnh session, công cụ, hệ agent: [references/tools.md](references/tools.md).

## Hai quy tắc cốt lõi (ưu tiên khi khác nhau)

**R1. Một session, một kết quả.**
- Đầu session ghi 1 dòng: `🎯 Kết quả: … · Ngân sách: 10 USD`. Người dùng không nêu thì tự đề xuất.
- Chỉ làm việc phục vụ kết quả đó. Gặp việc lệch (việc mới, đào sâu ngoài phạm vi, spike phát sinh) thì dừng,
  nói 1 dòng `⚠ Lệch: X. Đáng làm nhất bây giờ: Y`, đề xuất session mới cho X. Người dùng quyết, không tự làm tiếp.
- Session chạm ngân sách hoặc context ~150K: chốt kết quả, ghi bàn giao ra file (đã làm, còn gì, file đang sửa), đề xuất session mới.
- Xong kết quả (đã kiểm tra, đã commit): đề xuất session mới cho việc kế tiếp.

**R2. Model bậc Chuẩn làm, model bậc Sâu nghĩ.**
- Mặc định model bậc Chuẩn. Model bậc Sâu chỉ cho plan/kiến trúc, review trước merge, debug bế tắc (sửa 2 lần chưa được), ghi lý do 1 dòng.
- Việc sâu giao subagent hoặc session riêng, không đổi model giữa session. Đang chạy model bậc Sâu mà chỉ còn triển khai thì nhắc mở session mới kèm bàn giao.
- Model bậc Cao nhất chỉ khi model bậc Sâu bế tắc (audit bảo mật dùng model bậc Sâu effort xhigh). Đắt hơn model bậc Sâu, báo người dùng trước.

Đừng nêu % tiết kiệm khi chưa đo trên dữ liệu của chính người dùng.

## Bốn bậc model
Nhẹ: lặp lại, khối lượng lớn. Chuẩn: hằng ngày. Sâu: suy luận nhiều bước. Cao nhất: Sâu làm chưa được.

## Chọn theo công việc
| Việc | Vai | Bậc, effort |
|---|---|---|
| Tìm code, đọc log, chạy test, phân loại | code-finder | Nhẹ; sai nhiều → Chuẩn |
| Plan, kiến trúc, BA, debug chưa rõ, task > 3 file | architect | Sâu |
| Code + test theo brief, bug đã rõ, tài liệu | implementer | Chuẩn, medium (khó: high); refactor lớn: Sâu |
| Review, trước merge, audit bảo mật | reviewer | Sâu, high; diff nhỏ: Chuẩn, medium; audit: xhigh |
| Hỏi đáp ngắn, sửa 1–2 dòng | tự làm | đang chạy |
| Bậc Sâu bế tắc | architect, reviewer | Cao nhất, báo trước |

Task lớn: code-finder → architect → **chờ người dùng duyệt** → implementer → reviewer. Agent chạy nhiều giờ: Sâu.

## Nâng / hạ bậc
- Nâng khi: sửa 2 lần vẫn cùng lỗi, sót ràng buộc, hoặc tự mâu thuẫn.
- Hạ khi: 5 task cùng loại đạt ngay, hoặc đã có plan và tiêu chí nghiệm thu.
- Không chắc: lỗi lộ ngay (có test) thì chọn thấp rồi nâng; lộ muộn (plan, review) thì chọn cao.

## Việc nhiều giai đoạn
Plan (Sâu) → triển khai (Chuẩn) → review (Sâu), mỗi pha subagent hoặc session mới, đọc file bàn giao. Plan chưa có tiêu chí nghiệm thu thì chưa bàn giao; plan sai thì quay lại pha plan.

## Khi làm
- Chia việc cho subagent thì đầu câu trả lời ghi `→ [vai · model · effort]: lý do` (không biết thì `?`); không chia việc thì bỏ.
- Brief: mục tiêu · phạm vi file (file:line) · ràng buộc · điều kiện xong. Subagent không thấy lịch sử.
- Chỉ song song việc độc lập (không chung file, đã chốt API contract), mỗi luồng một worktree, tối đa ~3.
- Task lớn: session tổng chỉ điều phối theo phase và lane; lane sau mở khi lane trước qua build/test.
- Lệnh build/test/lint đọc từ package.json, pyproject, *.csproj, Makefile…, không đoán.
- Output ngắn, đọc theo đoạn, không đọc lại; không cài skill/MCP ít dùng.
- Xong thì báo: đã đổi gì (file:line) · test, kết quả · còn dang dở.

## Khi hết quota
- Claude Code: mọi model chung hạn mức, hạ một bậc.
- Codex, Cursor, Antigravity: thử model cùng bậc trước, rồi mới hạ bậc.
- Hết cả công cụ: chuyển công cụ khác, để lại bàn giao ngắn.

## Cách trả lời khi được hỏi
- Nêu **Model** (và bậc; nhiều giai đoạn thì từng pha), **Lý do** 1 câu, **Khi nào đổi**, **Session** (giữ, mới, tóm tắt) kèm lệnh.
- Không rõ công cụ: trả theo bậc, kèm tên model của cả bốn.
- Hỏi compact, clear, xoá session: tra references/tools.md.
- Bảng quá 30 ngày thì tra lại nguồn.

<!-- Mẫu sinh từ plugin token-rules (rules/source.md và models.json). -->
# Quy tắc làm việc cho AI agent

> File gốc dùng chung cho mọi công cụ (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Phần quy tắc chung chỉ sửa ở đây; model cụ thể theo tài khoản đặt trong file riêng của từng công cụ.

## Phân tầng model

| Bậc | Claude Code | Codex | Cursor | Antigravity |
| --- | --- | --- | --- | --- |
| Nhẹ | Haiku | GPT Luna | Composer hoặc Haiku | Gemini Hydrogen |
| Chuẩn | Sonnet | GPT Sol | Grok hoặc Sonnet | Orchestrator hoặc Claude Sonnet |
| Sâu | Opus | GPT Astra | Opus | Gemini Carbon hoặc Claude Opus |
| Cao nhất | Fable | GPT Astra với mức suy luận Extra High hoặc Max | Fable | Gemini Neon với thinking High hoặc Extra |

> Tên họ model, kiểm tra ngày 28/11/2026: chọn bản mới nhất trong model picker. Model thật của từng subagent: Claude Code do plugin token-rules đặt; công cụ khác nằm trong file cấu hình riêng (`.codex/agents/`, `.cursor/agents/`…).

## Tự chọn model (định tuyến)

Với mỗi yêu cầu, tự phân loại rồi giao đúng vai. Không hỏi người dùng nên dùng model nào.

| Việc | Vai | Bậc, effort |
|---|---|---|
| Tìm code, đọc log, chạy test, phân loại | code-finder | Nhẹ; sai nhiều → Chuẩn |
| Plan, kiến trúc, BA, debug chưa rõ, task > 3 file | architect | Sâu |
| Code + test theo brief, bug đã rõ, tài liệu | implementer | Chuẩn, medium (khó: high); refactor lớn: Sâu |
| Review, trước merge, audit bảo mật | reviewer | Sâu, high; diff nhỏ: Chuẩn, medium; audit: xhigh |
| Hỏi đáp ngắn, sửa 1–2 dòng | tự làm | đang chạy |
| Bậc Sâu bế tắc | architect, reviewer | Cao nhất, báo trước |

Task lớn: code-finder → architect → **chờ người dùng duyệt** → implementer → reviewer. Agent chạy nhiều giờ: Sâu.

- Chia việc cho subagent thì đầu câu trả lời ghi `→ [vai · model · effort]: lý do` (không biết thì `?`); không chia việc thì bỏ.
- Brief: mục tiêu · phạm vi file (file:line) · ràng buộc · điều kiện xong. Subagent không thấy lịch sử.
- Không chắc: lỗi lộ ngay (có test) thì chọn thấp rồi nâng; lộ muộn (plan, review) thì chọn cao.

## Chạy song song

- Chỉ song song việc độc lập (không chung file, đã chốt API contract), mỗi luồng một worktree, tối đa ~3.

## Chia session & lane (task lớn)

- Task lớn: session tổng chỉ điều phối theo phase và lane; lane sau mở khi lane trước qua build/test.
- Phase trong cùng lane phải độc lập; session con nhận brief, xong báo về: file đã đổi, verifier, việc còn lại.

## Khi model hết quota

- Claude Code: mọi model chung hạn mức, hạ một bậc.
- Codex, Cursor, Antigravity: thử model cùng bậc trước, rồi mới hạ bậc.
- Hết cả công cụ: chuyển công cụ khác, để lại bàn giao ngắn.

## Báo cáo

- Xong thì báo: đã đổi gì (file:line) · test, kết quả · còn dang dở.

## Lệnh và tiết kiệm token

- Lệnh build/test/lint đọc từ package.json, pyproject, *.csproj, Makefile…, không đoán.
- Output ngắn, đọc theo đoạn, không đọc lại; không cài skill/MCP ít dùng.

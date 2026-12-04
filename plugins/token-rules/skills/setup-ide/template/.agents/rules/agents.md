---
trigger: always_on
---
<!-- Mẫu sinh từ plugin token-rules (rules/source.md và models.json). -->

# Quy tắc làm việc cho AI agent

> Rule riêng cho Antigravity. Các mục chung giống AGENTS.md (cùng một nguồn của plugin token-rules), không cần chép tay giữa hai file.

## Model theo bậc trong Antigravity

| Bậc | Dùng cho | Chọn trong Model Picker |
|---|---|---|
| Nhẹ | Tìm code, đọc log, chạy test, phân loại | Gemini Hydrogen |
| Chuẩn | Code + test theo brief, tài liệu | Orchestrator hoặc Claude Sonnet |
| Sâu | Plan, kiến trúc, debug khó, review trước merge | Gemini Carbon hoặc Claude Opus |
| Cao nhất | Chỉ khi bậc Sâu bế tắc, báo người dùng trước | Gemini Neon với thinking High hoặc Extra |

Kiểm tra ngày 28/11/2026: chọn bản mới nhất của họ đó trong model picker. Model chat mặc định: bậc Chuẩn.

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

## Khi model hết quota

- Claude Code: mọi model chung hạn mức, hạ một bậc.
- Codex, Cursor, Antigravity: thử model cùng bậc trước, rồi mới hạ bậc.
- Hết cả công cụ: chuyển công cụ khác, để lại bàn giao ngắn.
- Cần đổi model thì ghi `→ Nên đổi sang [model]: lý do` ở đầu câu trả lời rồi chờ người dùng đổi.

## Báo cáo

- Xong thì báo: đã đổi gì (file:line) · test, kết quả · còn dang dở.

## Lệnh và tiết kiệm token

- Lệnh build/test/lint đọc từ package.json, pyproject, *.csproj, Makefile…, không đoán.
- Output ngắn, đọc theo đoạn, không đọc lại; không cài skill/MCP ít dùng.

## Riêng cho Antigravity

- Subagent trong `.agents/agents/` của dự án hoặc cấp user `~/.gemini/config/agents/` (cài bằng prompt mục 3 của bộ mẫu): `code-finder` (model: flash), `architect` + `reviewer` (model: inherit).
  `architect` + `reviewer` dùng `model: inherit` (chạy theo model đang chọn ở picker): tầng `pro` thực tế ra
  `gemini-3.8-flash-tiered`, còn ghi đích danh tên model thì Antigravity bỏ qua cả subagent (đã thử 06/11/2026).
- Việc cần model bậc Sâu (plan kiến trúc nhiều file, review trước merge, audit, bug khó): trước khi làm, đưa người
  dùng chọn 1 trong 2 cách:
  1. **Đổi picker:** ghi `→ Nên đổi sang Gemini Carbon (hoặc Claude Opus) ở picker: lý do`, chờ đổi rồi giao
     `architect`/`reviewer`. Xong việc **luôn** nhắc: `→ Đổi picker về model bậc Chuẩn`.
  2. **Chuyển sang Claude Code** (có plugin token-rules thì `token-rules:architect`/`reviewer` chạy sẵn bậc Sâu): viết
     handoff ngắn trong một khối code để người dùng dán sang (mục tiêu, file/thư mục liên quan, đã tìm được gì, việc
     cần làm, điều kiện xong) rồi dừng.
- Chỉ ghi `→ [architect / reviewer / code-finder]` khi thật sự đã gọi `invoke_subagent`. Subagent không có trong
  danh sách hoặc gọi lỗi thì ghi `→ tự làm (không gọi được [tên])` để người dùng biết model nào đang làm.
  Không có `implementer` riêng: phần code do agent chính làm.
  Docs ghi custom subagent chạy ở App và CLI; bản IDE chưa chắc nhận. Không gọi được subagent thì khi cần bậc khác
  model đang dùng, ghi `→ Nên đổi sang [model]: lý do` và chờ người dùng đổi.
- Quy trình lặp lại dùng workflow: `/plan`, `/implement`, `/review` (trong `.agents/workflows/`).

# Quy tắc làm việc cho AI agent

> File gốc dùng chung cho mọi công cụ (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Phần quy tắc chung chỉ sửa ở đây; model cụ thể theo tài khoản đặt trong file riêng của từng công cụ.

## Phân tầng model

| Tầng | Dùng cho | Anthropic | OpenAI | Google |
|------|----------|-----------|--------|--------|
| Điều phối | Plan, kiến trúc, phân tích BA, debug khó, review, refactor lớn | Opus 5.5 | GPT-6.1 Sol (effort cao) | Gemini 4 Argon / 3.1 Pro |
| Triển khai | Mặc định: code + test theo brief, diff nhỏ, viết tài liệu, tóm tắt | Sonnet 5.5 | GPT-6.1 Sol (effort vừa) | Gemini 3.8 Flash |
| Phụ trợ | Việc lặp lại, khối lượng lớn: tìm code, đọc log, chạy test, phân loại, gắn tag | Haiku 5.5 | GPT-6 Luna | Gemini 3.8 Flash / Flash-Lite |

> Model thật của từng subagent nằm trong file cấu hình riêng của mỗi công cụ (`.claude/agents/`, `.codex/agents/`…).
> Bảng này chỉ để định hướng tầng. Khi báo `→ [subagent]`, ghi đúng model mà công cụ hiện tại đang dùng.
> Antigravity dùng bảng riêng theo gói tài khoản trong `.agents/rules/agents.md`.

## Tự chọn model (định tuyến)

Với **mỗi yêu cầu**, trước khi làm, tự phân loại rồi giao đúng subagent. Không hỏi người dùng nên dùng model nào.

| Nếu yêu cầu là… | Giao cho | Tầng model |
|---|---|---|
| Tìm file/hàm, "X nằm đâu", đọc log, chạy test, tóm tắt lỗi, phân loại, gắn tag, trích xuất hàng loạt | `code-finder` | Phụ trợ (rẻ) |
| Thiết kế, chọn hướng, chia task, phân tích BA, task > 3 file, debug khó / tìm root cause (chưa rõ nguyên nhân, đã sửa 2 lần chưa được) | `architect` | Điều phối (mạnh) |
| Code theo brief/plan đã rõ, thêm tính năng nhỏ, sửa bug đã biết nguyên nhân, viết test, viết tài liệu, tóm tắt (refactor lớn → mạnh) | `implementer` | Triển khai (vừa) |
| Review code / thiết kế, trước merge, audit bảo mật (diff nhỏ → vừa) | `reviewer` | Điều phối (mạnh) |
| Opus làm chưa được: bế tắc, audit bảo mật / kiến trúc lớn, bug đã qua `architect`/`reviewer` mà chưa ra | `architect`/`reviewer` chạy Fable 5.2 (đắt, báo người dùng trước) | Đặc biệt |
| Hỏi đáp ngắn, sửa 1–2 dòng, đổi tên, format | Tự làm luôn | Model chat chính |

Luồng chuẩn cho task lớn: `code-finder` → `architect` (plan + brief) → **chờ người dùng duyệt** → `implementer` → `reviewer`.

Quy tắc:
- Giao subagent thì đặt model theo bảng trên. Đầu mỗi câu trả lời ghi 1 dòng (ngắn gọn model đã chọn + lý do): `→ [tên subagent / tự làm · model · effort]: lý do ngắn`, để người dùng biết đã chọn tầng nào
  và đang chạy model gì. Model/effort lấy đúng giá trị công cụ cung cấp (giao subagent thì ghi của subagent);
  không biết chắc thì ghi `?`, không đoán.
- Không chắc thì chọn tầng **thấp hơn** (model rẻ hơn) trước; chỉ nâng khi kết quả chưa đạt.
- Brief giao `implementer` phải đủ 4 ý: mục tiêu · phạm vi file · ràng buộc · điều kiện xong (test nào pass).
- Subagent không thấy lịch sử chat — brief phải tự đủ thông tin.

## Chạy song song

- Chỉ tách song song khi task **độc lập**: không chung file, không cần kết quả của nhau.
- Mỗi luồng code chạy trên **git worktree / branch riêng**.
- FE ↔ BE: chốt API contract (type, endpoint, payload) **trước** khi tách.
- Tối đa ~3 luồng song song.

## Chia session & lane (task lớn)

- Session tổng (model mạnh) chỉ điều phối: chia task thành phase, gom phase thành lane theo phụ thuộc,
  chờ người dùng duyệt, rồi giao việc và tổng hợp báo cáo. Không tự code phần lớn.
- Phase trong cùng lane phải độc lập (không chung file) → chạy song song bằng subagent / session con,
  mỗi phase code một worktree. Lane sau chỉ mở khi lane trước qua gate (build/test của dự án).
- Session con nhận brief 4 ý; xong thì báo về session tổng: file đã đổi, verifier, việc còn lại.
- Chia theo mảng (FE / BE / design / deploy) chỉ khi đã chốt API contract.

## Khi model hết quota

- Mỗi công cụ ghi thứ tự dự phòng theo tầng trong file riêng của nó (rule / config). Model báo hết hạn mức
  hoặc bị chặn → ghi ở đầu câu trả lời `→ Nên đổi sang [model kế tiếp cùng tầng]: lý do` rồi chờ người dùng đổi.
- Hết cả công cụ → chuyển sang công cụ khác: mọi công cụ đọc chung file này và có cùng 4 vai.
  Trước khi chuyển, để lại handoff ngắn: đã làm gì, còn gì, file nào đang sửa.

## Báo cáo

Khi xong một task, báo cáo ngắn:
- Đã đổi gì (file:line)
- Test đã chạy + kết quả
- Việc còn dang dở / chưa kiểm chứng

## Tiết kiệm token

- Không đọc lại file vừa đọc.
- Đọc theo đoạn (offset/limit) khi file dài.
- Không cài thêm skill/MCP nếu không dùng hằng tuần.

# SetupIDE — bộ file mẫu chia model & session cho AI coding

Chia việc theo 3 tầng model để tiết kiệm token:

- **Điều phối** (model mạnh nhất): plan, kiến trúc, review.
- **Triển khai** (tầm trung): code + test theo brief.
- **Phụ trợ** (rẻ, nhanh): tìm code, đọc log, chạy test.

Hỗ trợ **Claude Code, OpenAI Codex, Cursor, GitHub Copilot, Windsurf, Gemini CLI, Google Antigravity**.
Model nào cũng dùng được — bảng gợi ý cho Anthropic / OpenAI / Google nằm trong [AGENTS.md](AGENTS.md).

## Tự chọn model hoạt động thế nào

AGENTS.md có **bảng định tuyến**: với mỗi yêu cầu, agent chính tự phân loại rồi giao cho subagent đúng tầng:

| Loại việc | Subagent | Tầng |
|---|---|---|
| Tìm code, đọc log, chạy test | `code-finder` | rẻ |
| Plan, kiến trúc, phân tích BA, debug khó / root cause | `architect` | mạnh |
| Code theo brief, viết tài liệu, tóm tắt | `implementer` | vừa (refactor lớn → mạnh) |
| Review trước merge | `reviewer` | mạnh (diff nhỏ → vừa) |
| Hỏi nhanh, sửa 1–2 dòng | tự làm | model chat chính |

Đầu mỗi câu trả lời, agent ghi `→ [subagent]: lý do` để bạn thấy nó chọn tầng nào.

- **Tự động thật** (subagent có model riêng): Claude Code, Codex, Cursor, Copilot, Gemini CLI.
  Model trên giao diện **không đổi** — đó là model chat chính; subagent chạy ngầm bằng model của nó.
- **Bán tự động**: Windsurf không gắn model theo agent → agent sẽ ghi `→ Nên đổi sang [tầng]` và bạn đổi ở dropdown.
- **Antigravity**: subagent chỉ nhận `inherit` / `flash` / `pro`, không chọn đích danh model. Log 06/11/2026: `pro` thực tế ra `gemini-3.8-flash-tiered`, nên `architect`/`reviewer` dùng `inherit` + chọn Argon/Opus ở picker. Subagent chạy được cả ở bản IDE. Ghi đích danh tên model (vd. `model: gemini-4-argon-medium`) thì Antigravity lặng lẽ bỏ qua cả subagent đó — đã thử 06/11/2026.
- **Chat chính nên đặt**: model tầm trung (Claude Code: `opusplan`; Cursor/Copilot: model tầm trung hoặc Auto).

## Cấu trúc

```
AGENTS.md                      ← QUY TẮC GỐC, dùng chung, model ghi theo tầng (không theo tài khoản).

CLAUDE.md                      ← Claude Code: import @AGENTS.md
.claude/settings.json          ←   model session chính: opusplan
.claude/agents/*.md            ←   code-finder (haiku) · architect (opus) · implementer (sonnet) · reviewer (opus)
.claude/hooks/subagent-model.mjs ← hook SubagentStop: hiện model + effort + token của subagent vừa chạy
.claude/hooks/main-model.mjs   ←   hook Stop: hiện model + effort + token của phiên chính sau mỗi lượt
.claude/hooks/model-context.mjs ←  hook UserPromptSubmit: đưa model + effort phiên chính vào context cho dòng `→ [...]`
.claude/settings.local.json    ←   đăng ký 3 hook trên (chỉ máy bạn; file này phải nằm trong .gitignore)

.codex/config.toml             ← Codex: model session chính, tối đa 3 subagent
.codex/agents/*.toml           ←   4 subagent, mỗi cái model + reasoning effort + sandbox riêng

.cursor/rules/agents.mdc       ← Cursor: alwaysApply, trỏ về AGENTS.md
.cursor/agents/*.md            ←   4 subagent: Composer 2.5 (rẻ/vừa) · Claude Opus 5.5 (mạnh)

.github/copilot-instructions.md← Copilot: trỏ về AGENTS.md
.github/agents/*.agent.md      ←   4 custom agent có trường model

.windsurf/rules/agents.md      ← Windsurf: rule always_on
.windsurf/workflows/*.md       ←   /plan · /implement · /review

.gemini/settings.json          ← Gemini CLI: đọc AGENTS.md làm context
.gemini/agents/*.md            ←   4 subagent có trường model

.agents/rules/agents.md        ← Antigravity: quy tắc chung + bảng model gói Pro của bạn
.agents/workflows/*.md         ←   /plan · /implement · /review
.agents/hooks/model-log.mjs    ←   hook PostInvocation ghi modelName thật ra log (cài ở cấp user, xem SETUP-PROMPTS mục 3)
.agents/hooks/strong-model-hint.* ← hook PreInvocation: câu có dấu hiệu plan/kiến trúc/review mà đang dùng Flash → nhắc /plan hoặc đổi Argon
```

## Cách dùng

> **Nhanh nhất:** mở dự án trong IDE, dán prompt mục 1 trong [SETUP-PROMPTS.md](SETUP-PROMPTS.md) vào chat — agent tự copy và chỉnh file.
> Prompt đó **chạy lại được mỗi lần** bộ mẫu hoặc lệnh build/test của dự án đổi: chỉ cập nhật phần khác, không nhân đôi.
> Setup xong → mở session/chat mới → chạy prompt kiểm tra ở mục 4.

Làm tay:

1. Copy `AGENTS.md` + thư mục của công cụ bạn dùng vào **gốc repo** dự án.
2. Đổi tên model cho đúng với tài khoản của bạn (xem bảng dưới).
3. Chạy thử: gọi một subagent và kiểm tra nó chạy đúng model.

Dùng nhiều công cụ cùng lúc thì copy hết — các file không đụng nhau.

## Hỗ trợ của từng công cụ

| Công cụ | Đọc AGENTS.md | Subagent gắn model | Chạy song song | Cần làm sau khi copy |
|---------|:---:|:---:|:---:|----------|
| Claude Code | qua `@AGENTS.md` | ✅ | ✅ session / worktree | Mở session mới, hỏi agent liệt kê subagent + model |
| Codex | ✅ tự đọc | ✅ file `.toml` | ✅ subagent | Kiểm tra tên model bằng `/model` |
| Cursor | ✅ | ✅ (có bug) | ✅ worktree | Kiểm tra ID model trong Settings > Models |
| Copilot | ✅ | ✅ | agent cloud | Sửa `model:` theo tên trong model picker |
| Windsurf | ✅ tự đọc | ❌ chọn ở dropdown | hạn chế | Đổi model thủ công theo tầng |
| Gemini CLI | qua settings | ✅ | ✅ subagent | Có thể cần bật subagent (xem lưu ý) |
| Antigravity | qua rules | ✅ `flash`; `inherit` + picker cho tầng mạnh | ✅ | Rule đã có `trigger: always_on`; kiểm tra trong Customizations |

## Lưu ý từng công cụ

**Claude Code**
- `model` nhận `haiku` / `sonnet` / `opus` / ID đầy đủ / `inherit`.
- `model:` trong frontmatter thắng `CLAUDE_CODE_SUBAGENT_MODEL` (từ v2.1.251, biến này chỉ là mặc định). Ép mọi subagent về một model: đặt thêm `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`.
- Subagent có trường `effort` (`low` … `max`); `CLAUDE_CODE_EFFORT_LEVEL` đè nó. Việc cực khó: gọi agent với model `fable`.
- Xem subagent chạy model/effort nào: hook `SubagentStop` (`.claude/hooks/subagent-model.mjs`) đọc transcript của subagent và hiện `↳ code-finder · claude-haiku-5-5 ×4 · effort low · 1194 token output` ngay trong chat. Cần `node` trong PATH. Muốn cả team thấy thì chuyển khối `hooks` sang `.claude/settings.json`.
- Phiên chính: hook `Stop` (`main-model.mjs`) hiện `↳ phiên chính · claude-opus-5-5 ×N · effort medium · … token output` sau mỗi lượt — dòng này qua `systemMessage` nên chỉ người dùng thấy (app desktop có thể gom vào mục "Claude Code notice"), model không đọc được. Vì vậy thêm hook `UserPromptSubmit` (`model-context.mjs`) đưa model + effort của lượt trước vào context, để dòng `→ [tự làm · model · effort]` ghi số thật thay vì `effort ?`. Giới hạn: lượt đầu session chưa có số; đổi effort giữa chừng thì lượt ngay sau vẫn hiện mức cũ.
- Không thích `opusplan` → đổi thành `"sonnet"` trong `.claude/settings.json`.
- `"model"` trong `.claude/settings.json` của dự án **đè** model cấp user (`~/.claude/settings.json`) — báo người dùng khi thêm.
- Subagent trong `.claude/agents/` chỉ được nạp lúc session khởi động: setup xong phải mở session mới.
- Wizard `/agents` đã bị gỡ. Kiểm tra bằng cách hỏi agent liệt kê subagent kèm model (prompt mục 4 trong SETUP-PROMPTS.md).

**Codex**
- Subagent tự được nhận từ `.codex/agents/`. Thiếu `model` thì dùng model của session cha.
- Một số key (`model_provider`, `profile`, `notify`) chỉ đặt được ở `~/.codex/config.toml`, không đặt trong project.
- Subagent tốn token hơn chạy một agent — chỉ dùng cho việc tách được.

**Cursor**
- Đã có bug được xác nhận: đôi khi bỏ qua `model` và dùng model của agent cha. Chạy thử để chắc.
- Composer 2.5 nằm trong pool dùng chung của gói (model của Cursor) — rẻ nhất cho tra cứu và code theo brief. Model ngoài (Claude, GPT) tính theo giá API.
- Luôn ghi `composer-2.5[fast=false]`: bản Fast đắt gấp ~6 lần. Cú pháp `id[key=value]` theo docs Cursor (cursor.com/docs/agent/subagents).
- ID `claude-opus-5-5` suy ra từ dạng `claude-opus-5-5-fast` trong docs; nếu sai, Cursor âm thầm dùng model khác → hỏi agent nó đang chạy model gì.
- Xem mức dùng ở trang Usage trong dashboard tài khoản.

**GitHub Copilot**
- Giá trị `model` là tên hiển thị (ví dụ `Claude Sonnet 5.5`) — gõ đúng như trong model picker.
- Chọn agent ở dropdown trên khung chat hoặc `@tên-agent`.

**Windsurf**
- Không gắn model theo agent. Đổi model ở dropdown dưới ô chat Cascade theo bảng phân tầng.
- Một số bản mới dùng `.devin/rules/` thay cho `.windsurf/rules/` — nếu rule không được nhận thì chuyển sang đó.
- Mỗi file rule / workflow tối đa 12.000 ký tự.

**Gemini CLI**
- Một số bản cần bật `"experimental": { "enableAgents": true }` trong `.gemini/settings.json`.
- Sau khi thêm agent: `/agents reload`.

**Antigravity**
- Antigravity có **custom subagent** (`.agents/agents/*.md` hoặc cấp user `~/.gemini/config/agents/`, `model: inherit | flash | pro`) và lifecycle hooks (`.agents/hooks.json`). Docs ghi subagent chạy ở App và CLI; bản IDE chưa chắc. Luật cấp user: `~/.gemini/AGENTS.md`. Xem mục 3 trong SETUP-PROMPTS.md.
- Transcript của Antigravity không ghi tên model; câu trả lời "flash = Gemini 3.8 Flash" chỉ là agent chép bảng trong rule. Model thật xem ở log của hook `model-log.mjs` (`~/.gemini/config/hooks/model-log.jsonl`, trường `model` lấy từ `modelName`).
- Bảng model gói Pro (Opus 5.5 / Gemini 4 Argon / 3.8 Flash / GPT-OSS) chỉ nằm trong `.agents/rules/agents.md`. Sửa quy tắc chung ở `AGENTS.md` thì chép mục "Dự án này" và các mục từ "Tự chọn model" trở xuống sang file này — prompt mục 1 trong SETUP-PROMPTS.md làm việc này khi chạy lại.
- Sau khi đặt rule Always On, mở conversation mới để kiểm tra (conversation đang mở có thể chưa nhận rule vừa đổi).
- Docs ghi `.agents/` (số nhiều); bản cũ có thể dùng `.agent/`.
- Theo thông báo Antigravity 2.0, Agent Manager trong IDE sẽ chuyển sang app riêng.

## ⚠️ Cần kiểm tra trước khi dùng

- **Tên model** (GPT-6.x, Gemini 3.x…) lấy theo thông tin tháng 11/2026 và đổi rất nhanh. Luôn đối chiếu với model picker.
- Một số trường cấu hình của Codex (`developer_instructions`, `sandbox_mode`), Gemini CLI (`kind`, `model`) và Copilot (`tools`) lấy từ tài liệu cộng đồng. Nếu công cụ báo lỗi, xem docs chính thức:
  - Codex: https://developers.openai.com/codex/subagents
  - Copilot: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/create-custom-agents
  - Gemini CLI: https://geminicli.com/docs/core/subagents
  - Cursor: https://cursor.com/docs/agent/subagents
  - Antigravity: https://www.antigravity.google/docs/ide/rules

## Tuỳ chỉnh

- Thêm agent: copy một file trong thư mục `agents/` của công cụ, đổi `name`, `description`, `model`, nội dung.
- `description` quyết định khi nào agent được gọi — viết rõ, không trùng ý giữa các agent.
- Sửa quy tắc chung → sửa `AGENTS.md` (và chép sang `.agents/rules/` cho Antigravity). Đổi model theo tài khoản → sửa file cấu hình riêng của công cụ, không sửa AGENTS.md.

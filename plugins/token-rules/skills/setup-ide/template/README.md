# SetupIDE — bộ file mẫu chia model & session cho AI coding

Chia việc theo bậc model để tiết kiệm token: **Sâu** (plan, kiến trúc, review), **Chuẩn** (code + test theo brief),
**Nhẹ** (tìm code, đọc log, chạy test), và **Cao nhất** chỉ khi bậc Sâu bế tắc.

**Claude Code không cần chép gì từ bộ mẫu**: plugin token-rules đã lo luật đầu session, 4 subagent `token-rules:<vai>`
và hook. Bộ mẫu dành cho **OpenAI Codex, Cursor, GitHub Copilot, Windsurf, Gemini CLI, Google Antigravity**.
Model của từng bậc nằm trong [AGENTS.md](AGENTS.md), sinh từ `models.json` của plugin.

## Tự chọn model hoạt động thế nào

AGENTS.md có **bảng định tuyến**: với mỗi yêu cầu, agent chính tự phân loại rồi giao cho subagent đúng bậc:

| Loại việc | Subagent | Bậc |
|---|---|---|
| Tìm code, đọc log, chạy test | `code-finder` | Nhẹ |
| Plan, kiến trúc, phân tích BA, debug chưa rõ nguyên nhân | `architect` | Sâu |
| Code theo brief, viết tài liệu | `implementer` | Chuẩn (refactor lớn → Sâu) |
| Review trước merge | `reviewer` | Sâu (diff nhỏ → Chuẩn) |
| Hỏi nhanh, sửa 1–2 dòng | tự làm | model chat chính |

- **Tự động thật** (subagent có model riêng): Claude Code, Codex, Cursor, Copilot, Gemini CLI.
  Model trên giao diện **không đổi** — đó là model chat chính; subagent chạy ngầm bằng model của nó.
- **Bán tự động**: Windsurf không gắn model theo agent → agent sẽ ghi `→ Nên đổi sang [bậc]` và bạn đổi ở dropdown.
- **Antigravity**: subagent chỉ nhận `inherit` / `flash` / `pro`, không chọn đích danh model. Log 06/11/2026: `pro` thực tế ra `gemini-3.8-flash-tiered`, nên `architect`/`reviewer` dùng `inherit` + chọn model bậc Sâu ở picker. Subagent chạy được cả ở bản IDE. Ghi đích danh tên model vào `model:` thì Antigravity lặng lẽ bỏ qua cả subagent đó — đã thử 06/11/2026.
- **Chat chính nên đặt**: model bậc Chuẩn (hoặc Auto nếu công cụ có).

## Cấu trúc

```
AGENTS.md                      ← QUY TẮC GỐC, dùng chung, model ghi theo bậc.

CLAUDE.md                      ← Claude Code: import @AGENTS.md (phần còn lại do plugin lo)

.codex/config.toml             ← Codex: model session chính, tối đa 3 subagent
.codex/agents/*.toml           ←   4 subagent, mỗi cái model + reasoning effort + sandbox riêng

.cursor/rules/agents.mdc       ← Cursor: alwaysApply, trỏ về AGENTS.md
.cursor/agents/*.md            ←   4 subagent có trường model

.github/copilot-instructions.md← Copilot: trỏ về AGENTS.md
.github/agents/*.agent.md      ←   4 custom agent có trường model

.windsurf/rules/agents.md      ← Windsurf: rule always_on
.windsurf/workflows/*.md       ←   /plan · /implement · /review

.gemini/settings.json          ← Gemini CLI: đọc AGENTS.md làm context
.gemini/agents/*.md            ←   4 subagent (implementer dùng model của session)

.agents/rules/agents.md        ← Antigravity: quy tắc chung + model theo bậc (file sinh)
.agents/workflows/*.md         ←   /plan · /implement · /review
.agents/hooks/model-log.mjs    ←   hook PostInvocation ghi modelName thật ra log (cài ở cấp user, xem SETUP-PROMPTS mục 3)
.agents/hooks/strong-model-hint.* ← hook PreInvocation: câu có dấu hiệu plan/kiến trúc/review mà model dưới bậc Sâu → nhắc đổi
```

## Cách dùng

> **Nhanh nhất:** mở dự án trong IDE, dán prompt mục 1 trong [SETUP-PROMPTS.md](SETUP-PROMPTS.md) vào chat — agent tự copy và chỉnh file.
> Prompt đó **chạy lại được mỗi lần** bộ mẫu hoặc lệnh build/test của dự án đổi: chỉ cập nhật phần khác, không nhân đôi.
> Setup xong → mở session/chat mới → chạy prompt kiểm tra ở mục 4.

Làm tay:

1. Copy `AGENTS.md` + thư mục của công cụ bạn dùng vào **gốc repo** dự án (Claude Code: chỉ cần plugin).
2. Đổi tên model cho đúng với tài khoản của bạn (xem bảng dưới).
3. Chạy thử: gọi một subagent và kiểm tra nó chạy đúng model.

Dùng nhiều công cụ cùng lúc thì copy hết — các file không đụng nhau.

## Hỗ trợ của từng công cụ

| Công cụ | Đọc AGENTS.md | Subagent gắn model | Chạy song song | Cần làm sau khi copy |
|---------|:---:|:---:|:---:|----------|
| Claude Code | qua `@AGENTS.md` | ✅ (plugin) | ✅ session / worktree | Cài plugin, mở session mới, chạy `/token-rules:doctor` |
| Codex | ✅ tự đọc | ✅ file `.toml` | ✅ subagent | Kiểm tra tên model bằng `/model` |
| Cursor | ✅ | ✅ (có bug) | ✅ worktree | Kiểm tra ID model trong Settings > Models |
| Copilot | ✅ | ✅ | agent cloud | Sửa `model:` theo tên trong model picker |
| Windsurf | ✅ tự đọc | ❌ chọn ở dropdown | hạn chế | Đổi model thủ công theo tầng |
| Gemini CLI | qua settings | ✅ | ✅ subagent | Có thể cần bật subagent (xem lưu ý) |
| Antigravity | qua rules | ✅ `flash`; `inherit` + picker cho bậc Sâu | ✅ | Rule đã có `trigger: always_on`; kiểm tra trong Customizations |

## Lưu ý từng công cụ

**Claude Code**
- Cấu hình do plugin token-rules lo: bật chia việc (`routing`), hiện model thật (`showModel`), nhắc tự làm (`nudge`) trong
  `/plugin configure token-rules@token-rules`, `~/.token-rules/config.json` hoặc `.claude/token-rules.json`.
- Thứ tự chọn model của subagent: tham số `model` khi gọi → `model:` trong frontmatter → `CLAUDE_CODE_SUBAGENT_MODEL`
  (chỉ là mặc định). Ép mọi subagent về một model: đặt thêm `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`.
- Effort: `CLAUDE_CODE_EFFORT_LEVEL` đè `effort:` của subagent.
- Subagent trong `.claude/agents/` của dự án đè subagent cùng tên của plugin.

**Codex**
- Subagent tự được nhận từ `.codex/agents/`. Thiếu `model` thì dùng model của session cha.
- Một số key (`model_provider`, `profile`, `notify`) chỉ đặt được ở `~/.codex/config.toml`, không đặt trong project.
- Subagent tốn token hơn chạy một agent — chỉ dùng cho việc tách được.

**Cursor**
- Đã có bug được xác nhận: đôi khi bỏ qua `model` và dùng model của agent cha. Chạy thử để chắc.
- Model của Cursor nằm trong pool dùng chung của gói; model ngoài (Claude, GPT) tính theo giá API.
- `code-finder` luôn ghi `[fast=false]`: bản Fast đắt hơn nhiều. Cú pháp `id[key=value]` theo docs Cursor (cursor.com/docs/agent/subagents).
- ID model Claude trong `.cursor/agents/` suy ra từ docs; nếu sai, Cursor âm thầm dùng model khác → hỏi agent nó đang chạy model gì.
- Xem mức dùng ở trang Usage trong dashboard tài khoản.

**GitHub Copilot**
- Giá trị `model` là tên hiển thị — gõ đúng như trong model picker.
- Chọn agent ở dropdown trên khung chat hoặc `@tên-agent`.

**Windsurf**
- Không gắn model theo agent. Đổi model ở dropdown dưới ô chat Cascade theo bảng phân tầng trong AGENTS.md.
- Một số bản mới dùng `.devin/rules/` thay cho `.windsurf/rules/` — nếu rule không được nhận thì chuyển sang đó.
- Mỗi file rule / workflow tối đa 12.000 ký tự.

**Gemini CLI**
- Một số bản cần bật `"experimental": { "enableAgents": true }` trong `.gemini/settings.json`.
- Sau khi thêm agent: `/agents reload`.

**Antigravity**
- Antigravity có **custom subagent** (`.agents/agents/*.md` hoặc cấp user `~/.gemini/config/agents/`, `model: inherit | flash | pro`) và lifecycle hooks (`.agents/hooks.json`). Docs ghi subagent chạy ở App và CLI; bản IDE chưa chắc. Luật cấp user: `~/.gemini/AGENTS.md`. Xem mục 3 trong SETUP-PROMPTS.md.
- Transcript của Antigravity không ghi tên model; câu trả lời "flash = Gemini 3.8 Flash" chỉ là agent chép bảng trong rule. Model thật xem ở log của hook `model-log.mjs` (`~/.gemini/config/hooks/model-log.jsonl`, trường `model` lấy từ `modelName`).
- `.agents/rules/agents.md` sinh cùng nguồn với `AGENTS.md`. Chỉ cần chép thêm mục "Dự án này" sang file này — prompt mục 1 trong SETUP-PROMPTS.md làm việc này.
- Sau khi đặt rule Always On, mở conversation mới để kiểm tra (conversation đang mở có thể chưa nhận rule vừa đổi).
- Docs ghi `.agents/` (số nhiều); bản cũ có thể dùng `.agent/`.
- Theo thông báo Antigravity 2.0, Agent Manager trong IDE sẽ chuyển sang app riêng.

## ⚠️ Cần kiểm tra trước khi dùng

- **Tên model** trong file riêng của từng công cụ lấy theo `models.json` của plugin và đổi rất nhanh. Luôn đối chiếu với model picker.
- Một số trường cấu hình của Codex (`developer_instructions`, `sandbox_mode`), Gemini CLI (`kind`, `model`) và Copilot (`tools`) lấy từ tài liệu cộng đồng. Nếu công cụ báo lỗi, xem docs chính thức:
  - Codex: https://developers.openai.com/codex/subagents
  - Copilot: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/create-custom-agents
  - Gemini CLI: https://geminicli.com/docs/core/subagents
  - Cursor: https://cursor.com/docs/agent/subagents
  - Antigravity: https://www.antigravity.google/docs/ide/rules

## Tuỳ chỉnh

- Thêm agent: copy một file trong thư mục `agents/` của công cụ, đổi `name`, `description`, `model`, nội dung.
- `description` quyết định khi nào agent được gọi — viết rõ, không trùng ý giữa các agent.
- Quy tắc riêng của dự án → sửa `AGENTS.md` của dự án (và chép sang `.agents/rules/` cho Antigravity). Đổi model theo tài khoản → sửa file cấu hình riêng của công cụ, không sửa AGENTS.md.

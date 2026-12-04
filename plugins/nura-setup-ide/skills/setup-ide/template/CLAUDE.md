@AGENTS.md

## Riêng cho Claude Code

- Subagent trong `.claude/agents/`: `code-finder` (haiku, effort low), `architect` (opus, high),
  `implementer` (sonnet, medium), `reviewer` (sonnet, high; bảo mật/kiến trúc → opus). Nạp lúc session khởi động. Kiểm tra: hỏi Claude
  liệt kê subagent kèm model (wizard `/agents` đã bị gỡ). Hook `SubagentStop` (`.claude/hooks/subagent-model.mjs`,
  đăng ký trong `.claude/settings.local.json`) hiện model + effort thật của mỗi subagent khi nó xong.
- Model/effort của phiên chính (cùng đăng ký trong `.claude/settings.local.json`):
  - Hook `UserPromptSubmit` (`.claude/hooks/model-context.mjs`) đưa model + effort của lượt trước vào context
    → dùng đúng giá trị đó cho dòng `→ [...]`. Lượt đầu của session chưa có → ghi `effort ?`.
  - Hook `Stop` (`.claude/hooks/main-model.mjs`) hiện `↳ phiên chính · model · effort · token` cho người dùng
    (chỉ hiện trên giao diện, model không đọc được dòng này).
- Model session chính: `opusplan` (Opus khi ở plan mode, Sonnet khi code) — xem `.claude/settings.json`.
- Việc cực khó (audit bảo mật / kiến trúc lớn, bug đã qua architect/reviewer mà chưa ra): giao
  `architect`/`reviewer` với tham số model `fable` khi gọi. Fable đắt ~2,5 lần Opus — báo người dùng trước.
- Thứ tự chọn model của subagent: tham số `model` khi gọi → `model:` trong frontmatter →
  `CLAUDE_CODE_SUBAGENT_MODEL` (chỉ là mặc định). Ép mọi subagent về một model: đặt thêm
  `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`. Effort: `CLAUDE_CODE_EFFORT_LEVEL` đè `effort:` của subagent.
- Khi hết quota: mọi model Claude dùng chung hạn mức của gói, Opus tốn nhanh nhất. Xem `/usage`; sắp chạm
  hạn mức thì hạ một tầng: chat chính `/model sonnet` (thay `opusplan`); subagent sửa `model:` của
  architect/reviewer sang `sonnet`. Hết hẳn thì chuyển công cụ khác (Cursor/Codex/Antigravity cùng đọc AGENTS.md).
- Chạy song song: trên CLI dùng `claude --worktree` mỗi terminal; trên app desktop thì yêu cầu session tổng
  tạo session con (mỗi session code một worktree riêng) — xem "Chia session & lane" trong AGENTS.md.

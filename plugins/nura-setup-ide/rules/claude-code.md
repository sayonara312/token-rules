## Phạm vi của luật này

- Đây là luật **cấp user** do plugin `nura-setup-ide` nạp vào mỗi session. Dự án có AGENTS.md / CLAUDE.md /
  rule / subagent riêng thì luật dự án thắng.
- Dự án chưa có mục "Dự án này" thì trước khi chạy test / báo xong, tự đọc package.json / pyproject /
  *.csproj / Makefile… để lấy đúng lệnh build/test/lint, không đoán.

## Riêng cho Claude Code

- 4 vai là subagent của plugin, gọi bằng tên đầy đủ: `nura-setup-ide:code-finder` (haiku, effort low),
  `nura-setup-ide:architect` (opus, high), `nura-setup-ide:implementer` (sonnet, medium),
  `nura-setup-ide:reviewer` (opus, high; diff nhỏ → sonnet, medium; audit/bảo mật → xhigh). Trong luật, "code-finder" / "architect"… là các agent này.
  Dự án có `.claude/agents/<tên>.md` cùng vai thì dùng bản của dự án.
- Hook của plugin (không đăng ký lại trong settings.json, sẽ chạy 2 lần):
  - `SubagentStop` hiện `↳ <agent> · model · effort · token` khi subagent xong.
  - `UserPromptSubmit` đưa model + effort của lượt trước vào context → dùng đúng giá trị đó cho dòng `→ [...]`.
    Lượt đầu của session chưa có → ghi `effort ?`.
  - `Stop` hiện `↳ phiên chính · model · effort · token` cho người dùng (model không đọc được dòng này).
  - `SessionStart` nạp luật này (kèm khối luật theo app desktop/cli/cloud) và hiện dòng trạng thái plugin (app, profile).
  - `PostToolUse` đếm file phiên chính tự sửa / lần tự tìm trong lượt; model đắt (opus/fable) vượt ngưỡng mà chưa giao
    subagent thì nhắc 1 lần: code → `implementer`, tìm/đọc → `code-finder`. Chỉ nhắc, không chặn.
- Nhắc theo loại việc: `UserPromptSubmit` có thể thêm dòng "Gợi ý tầng" (việc rẻ/vừa mà phiên chính đang là Opus; việc mạnh
  mà phiên chính là Sonnet/Haiku) → làm theo gợi ý, giao đúng agent. Từ khoá và danh sách model đắt: `config/routing.json`.
- Model + effort theo loại việc: khi giao subagent, truyền `model` và `effort` theo loại việc (bảng trong khối "Model + effort
  theo loại việc"; việc vặt → implementer haiku/low, review → reviewer opus/high, diff nhỏ → sonnet/medium, refactor lớn → implementer opus, audit/bảo mật → xhigh); không chắc thì
  để mặc định của agent. Hook không đổi được effort của phiên chính.
- Dự án có thể đặt `.claude/nura-setup-ide.json`: `{"profile":"small|default|critical", "tiers":{…}, "nudge":{…}, "requireReview":bool, "effortDefaults":{"implementer":"low",…}}`
  (đè model theo tầng của máy). Profile `critical` → mọi thay đổi code phải qua `nura-setup-ide:reviewer` trước khi báo xong.
- Plugin có vẻ không chạy (không thấy dòng `↳`/context model) → `/nura-setup-ide:doctor`.
- Bế tắc (Opus làm chưa được): giao architect/reviewer với tham số model `fable`. Fable đắt ~2,5 lần Opus — báo người dùng trước.
- Thứ tự chọn model của subagent: tham số `model` khi gọi → `model:` trong frontmatter →
  `CLAUDE_CODE_SUBAGENT_MODEL`. Effort: `CLAUDE_CODE_EFFORT_LEVEL` đè `effort:` của subagent.
- Khi hết quota: mọi model Claude dùng chung hạn mức, Opus tốn nhanh nhất. Xem `/usage`; sắp chạm hạn mức
  thì hạ một tầng: chat chính `/model sonnet`; đổi model tầng mạnh của plugin sang `sonnet` bằng
  `/plugin configure nura-setup-ide@token-rules`. Hết hẳn thì chuyển công cụ khác.
- Chạy song song: CLI dùng `claude --worktree` mỗi terminal; app desktop thì session tổng tạo session con
  (mỗi session code một worktree riêng) — xem "Chia session & lane".

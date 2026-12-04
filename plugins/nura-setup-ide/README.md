# nura-setup-ide

Chia việc theo tầng model (rẻ / vừa / mạnh) và cho thấy model + effort thật đã chạy. Cài plugin là đủ cho Claude Code:

| Thành phần | Làm gì |
|---|---|
| Hook `SessionStart` | Nạp luật chia model (AGENTS.md + phần Claude Code) vào mỗi session; hiện dòng trạng thái `nura-setup-ide <ver> · node · luật: … · rẻ/vừa/mạnh` |
| 4 subagent | `nura-setup-ide:code-finder` (haiku) · `:architect` (opus) · `:implementer` (sonnet, effort medium) · `:reviewer` (opus, effort high; diff nhỏ/docs → sonnet medium; audit/bảo mật → opus xhigh) |
| Hook `UserPromptSubmit` | Đưa model + effort thật của lượt trước vào context cho dòng `→ [... · model · effort]` |
| Hook `PostToolUse` | Đếm file phiên chính tự sửa / lần tự tìm trong lượt; model đắt (opus/fable) vượt ngưỡng mà chưa giao subagent thì nhắc 1 lần (chỉ nhắc, không chặn). `UserPromptSubmit` thêm "Gợi ý tầng" theo từ khoá của việc (`config/routing.json`) |
| Profile dự án | `.claude/nura-setup-ide.json` `{"profile":"small/default/critical", "tiers":{…}, "nudge":{…}, "requireReview":bool}` đè model theo tầng và ngưỡng nhắc; `critical` bắt buộc qua reviewer |
| Model + effort theo loại việc | `config/routing.json` `taskRouting`: mỗi agent có mặc định (tầng, effort) và rule từ khoá (vd. đổi tên/typo → implementer haiku + low; race condition → sonnet + high; review nhanh → reviewer sonnet + medium; audit/bảo mật → xhigh). `SessionStart` nạp bảng này, `UserPromptSubmit` gợi ý model + effort. Dự án đè mặc định bằng `"effortDefaults":{"implementer":"low"}`; profile `small`/`critical` có sẵn |
| Khối luật theo app | `SessionStart` nhận ra app (desktop / cli / cloud) và nạp luật riêng: desktop không có opusplan, cli có opusplan, cloud không tự nâng lên Opus |
| Hook `Stop` / `SubagentStop` | Hiện `↳ phiên chính · …` / `↳ <agent> · …` với model, effort, token |
| `userConfig` | Chọn model cho từng tầng (`/plugin configure nura-setup-ide@token-rules`) |
| `/nura-setup-ide:doctor` | Tự kiểm tra: node, plugin bật, hook có chạy, đăng ký trùng, nguồn luật |
| `/nura-setup-ide:setup-ide` | Thêm mục "Dự án này" vào AGENTS.md, dọn bản chép tay cũ, cài cho Codex/Cursor/Antigravity… |

Dự án hoặc `~/.claude/CLAUDE.md` có bản luật riêng (mục `## Tự chọn model`) thì plugin không nạp AGENTS.md của nó.

## Cài trên máy mới

Cần `node` 18+ trong PATH.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install nura-setup-ide@token-rules
```

Máy đã cài bản cũ từ `sayonara-setup` thì gỡ trước: `claude plugin uninstall nura-setup-ide@sayonara-setup`.

Hoặc trong session: `/plugin marketplace add sayonara312/token-rules` rồi `/plugin install nura-setup-ide@token-rules`
(cách này hỏi luôn model theo tầng). Sau đó mở session mới, gửi 1 câu, chạy `/nura-setup-ide:doctor`.

Máy đã từng chép tay bộ cấu hình cũ (`~/.claude/agents/`, hook trong settings.json, luật trong `~/.claude/CLAUDE.md`):
chạy `/nura-setup-ide:setup-ide user` để dọn.

## Cập nhật

1. Sửa file trong `plugins/nura-setup-ide/` (luật trong `skills/setup-ide/template/AGENTS.md` và `rules/claude-code.md`,
   agent trong `agents/`, hook trong `hooks/`).
2. Tăng `version` trong `plugins/nura-setup-ide/.claude-plugin/plugin.json`.
3. `claude plugin validate ./plugins/nura-setup-ide`, commit, push.
4. Trên từng máy: `claude plugin marketplace update token-rules` rồi `claude plugin update nura-setup-ide@token-rules`.

# Bảo mật và quyền riêng tư

[English](SECURITY.md) · **Tiếng Việt**

token-rules chạy trên máy bạn, dưới dạng hook, skill và script trong công cụ AI lập trình. Trang này liệt kê những gì
nó đọc, ghi và gửi đi, để bạn kiểm trước khi cài. Mô tả plugin `token-rules` bản 2.1.0, đối chiếu với mã ngày
2026-12-04. Bản tiếng Anh là bản gốc.

## Tóm tắt

- **Không dùng mạng.** Plugin không gửi yêu cầu mạng nào: không có `fetch`, `http`/`https`, socket hay tiến trình con
  trong `lib/`, `hooks/`, `scripts/`. Không telemetry, không phân tích, không kiểm tra cập nhật.
- **Chỉ đọc log trên máy để đếm token và chi phí.** Transcript và database hội thoại được mở ở chế độ chỉ đọc.
- **Hook chỉ ghi file trạng thái nhỏ** (trong thư mục tạm hoặc thư mục dữ liệu của plugin). Báo cáo và file cấu hình
  chỉ được ghi khi bạn yêu cầu.
- **Cái gì đến nhà cung cấp AI:** luật và lời nhắc ngắn mà hook thêm vào context là một phần của hội thoại, nên công cụ
  AI của bạn gửi chúng đến nhà cung cấp model như mọi chữ khác trong prompt. Bản thân plugin không gửi gì.

## Đọc gì

| Cái gì | Ở đâu | Để làm gì |
|---|---|---|
| Transcript Claude Code | `~/.claude/projects/**/*.jsonl` và `*.meta.json` cạnh transcript subagent (`audit`, `simulate` nhận `--root`; hook dùng đường dẫn công cụ đưa cho) | chi phí, context, model của session để nhắc; báo cáo `audit`, `simulate` |
| Cài đặt Claude Code | `~/.claude/settings.json`, `~/.claude/plugins/installed_plugins.json`, `<dự án>/.claude/settings*.json` (đổi thư mục bằng `$CLAUDE_CONFIG_DIR`) | phát hiện hook trùng, plugin bản cũ, plugin có đang bật không |
| File luật của bạn | `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` / `AGENTS.override.md`, `~/.gemini/GEMINI.md` / `AGENTS.md` / `config/rules/`, `AGENTS.md` / `CLAUDE.md` / `.claude/CLAUDE.md` của dự án | không nạp lại luật bạn đã có |
| Phần nạp sẵn (chỉ `audit`) | `CLAUDE.md` / `CLAUDE.local.md` / `AGENTS.md` ở thư mục đó và các thư mục cha, `~/.claude/CLAUDE.md`, `rules/`, file được `@import` (có thể nằm bất kỳ đâu trên đĩa), mục lục `MEMORY.md`, `skills/`, `commands/`, `agents/` của user, dự án và plugin đang bật; tên MCP server từ `~/.claude.json` (`$CLAUDE_CONFIG_DIR/.claude.json` nếu đặt), `.mcp.json` và manifest plugin; file `.git` của worktree để tìm thư mục memory | chỉ đo kích thước: báo cáo hiện số lượng, token ước tính và tối đa năm đường dẫn, không hiện nội dung file hay cấu hình server |
| Thư mục subagent (chỉ `doctor`) | `~/.claude/agents/`, `<dự án>/.claude/agents/` | báo subagent trùng hoặc ghi đè |
| Log session Codex | `~/.codex/sessions/`, `~/.codex/archived_sessions/` (hoặc `$CODEX_HOME`) | số token của Codex |
| Hội thoại Antigravity | `~/.gemini/antigravity*/conversations/*.db` (hoặc `$GEMINI_HOME`), mở với `readOnly: true` | số token của Antigravity |
| Cấu hình token-rules | `~/.token-rules/config.json`, `~/.token-rules/models.json`, `<dự án>/.claude/token-rules.json` (hoặc tên cũ `nura-setup-ide.json`) | cài đặt và model bạn tự khai |

Biến môi trường được dùng, theo tên: `HOME`, `USERPROFILE`, `CLAUDE_CONFIG_DIR`, `CLAUDE_PLUGIN_DATA`,
`CLAUDE_PLUGIN_ROOT` (lệnh hook), `CLAUDECODE`, `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_REMOTE`, `CODEX_HOME`,
`GEMINI_HOME`, `PLUGIN_ROOT`, `TOKEN_GUARD_STATE_DIR`, `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`,
`TOKEN_RULES_CTX_HARD`, `TOKEN_RULES_LANG`, `TOKEN_RULES_MODELS`, các công tắc `TOKEN_RULES_RULES`,
`TOKEN_RULES_GUARD`, `TOKEN_RULES_ROUTING`, `TOKEN_RULES_SHOW_MODEL`, `TOKEN_RULES_NUDGE`, và tuỳ chọn plugin
`CLAUDE_PLUGIN_OPTION_` + `RULES`, `GUARD`, `ROUTING`, `SHOW_MODEL`, `NUDGE`, `LANGUAGE`, `MODEL_CHEAP`, `MODEL_MID`,
`MODEL_STRONG`. Không biến nào khác được dùng, in ra hay lưu lại.

## Ghi gì

| Cái gì | Ở đâu | Khi nào |
|---|---|---|
| Trạng thái guard (chi phí, vị trí đọc, thời điểm và cỡ của lượt gọi cuối; với `routing`, model/effort đã đưa lần trước) | `$TOKEN_GUARD_STATE_DIR`, mặc định `<temp>/token-guard/` | mỗi lần hook chạy khi `guard` hoặc `routing` bật |
| Trạng thái lượt để nhắc giao việc | `$CLAUDE_PLUGIN_DATA/turns/`, mặc định `<temp>/token-rules/turns/`; file cũ hơn 7 ngày bị xoá | khi `nudge` bật |
| Báo cáo audit | đường dẫn bạn đưa cho `audit.mjs --out` / `--json` | chỉ khi bạn yêu cầu file |
| Cấu hình | `~/.token-rules/config.json` | chỉ khi bạn chạy `migrate` |
| File thiết lập (mục trong `AGENTS.md`, mẫu agent và luật; ở chế độ `user` còn có bản sao lưu và sửa đổi trong thư mục nhà) | thư mục dự án hoặc thư mục nhà | chỉ khi bạn chạy skill `setup-ide`; skill yêu cầu agent cho bạn xem thay đổi và chờ duyệt |

`doctor` chỉ đọc. File trạng thái chứa số, id session, tên model và đường dẫn file trên máy, không chứa nội dung hội
thoại. `scripts/build.mjs` ghi lại các file sinh trong thư mục plugin; đây là công cụ phát triển, không hook nào chạy nó.

## Báo lỗi bảo mật

Báo riêng, đừng mở issue công khai, qua
[GitHub private vulnerability reporting](https://github.com/sayonara312/token-rules/security/advisories/new).

Ghi kèm phiên bản plugin, hệ điều hành, công cụ đang dùng và các bước tái hiện.

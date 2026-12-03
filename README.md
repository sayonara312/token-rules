# token-rules

Bớt hao token khi làm việc với AI agent bằng hai quy tắc. *(Token-saving rules and hooks for Claude Code; docs in Vietnamese.)*

- **R1. Một session, một kết quả.** Session càng dài, mỗi lượt càng đắt vì phải gửi lại toàn bộ hội thoại.
- **R2. Model rẻ để làm, model mạnh chỉ để nghĩ.**

| Plugin | Làm gì |
|---|---|
| `token-rules` | Hook `SessionStart` nạp R1/R2. Hook `UserPromptSubmit` (`token-guard`) nhắc khi session chạm ngân sách, context lớn hoặc đang chạy Opus; chỉ nhắc, không chặn. Kèm checker `audit.mjs` và mô phỏng `simulate.mjs` |
| `model-selection-rule` | Skill chọn model theo loại việc và quyết định compact / clear / session mới |

## Cài cho Claude Code

Cần Node 20.11 trở lên trong PATH.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
claude plugin install model-selection-rule@token-rules
```

Mở session mới để hook có hiệu lực. Nếu `~/.claude/CLAUDE.md` đã có sẵn R1/R2, hoặc `settings.json` đã đăng ký
`~/.claude/hooks/token-guard.mjs`, plugin tự bỏ phần trùng.

## Cài cho Codex, Cursor, Antigravity

Các công cụ này chỉ dùng được skill (không có hook). Chép `SKILL.md` vào thư mục skill của công cụ:

| Công cụ | Thư mục |
|---|---|
| Codex | `~/.codex/skills/model-selection-rule/` |
| Cursor | `~/.cursor/skills/model-selection-rule/` |
| Antigravity | `~/.agents/skills/model-selection-rule/` |

```bash
git clone https://github.com/sayonara312/token-rules
for d in ~/.codex ~/.cursor ~/.agents; do
  mkdir -p $d/skills/model-selection-rule
  cp token-rules/plugins/model-selection-rule/skills/model-selection-rule/SKILL.md $d/skills/model-selection-rule/
done
```

PowerShell:

```powershell
git clone https://github.com/sayonara312/token-rules
foreach ($d in '.codex', '.cursor', '.agents') {
  $to = Join-Path $HOME "$d/skills/model-selection-rule"
  New-Item -ItemType Directory -Force $to | Out-Null
  Copy-Item token-rules/plugins/model-selection-rule/skills/model-selection-rule/SKILL.md $to
}
```

## Đổi mốc nhắc

| Biến môi trường | Mặc định | Ý nghĩa |
|---|---|---|
| `TOKEN_RULES_BUDGET` | `10` | Ngân sách mỗi session (USD quy đổi giá API); nhắc mỗi khi thêm một lần ngân sách |
| `TOKEN_RULES_CTX_WARN` | `150K` | Context bắt đầu nhắc |
| `TOKEN_RULES_CTX_HARD` | `250K` | Context nhắc lần hai |

Đặt trong `~/.claude/settings.json`:

```json
{ "env": { "TOKEN_RULES_BUDGET": "20", "TOKEN_RULES_CTX_WARN": "200K" } }
```

## Tự đo trước khi tin

Hai quy tắc tiết kiệm được bao nhiêu tuỳ cách dùng của từng người, nên hãy đo trên dữ liệu của chính mình.
Cả hai script đọc transcript Claude Code trong `~/.claude/projects` và chỉ in ra máy bạn, không gửi đi đâu.

```bash
git clone https://github.com/sayonara312/token-rules && cd token-rules
node plugins/token-rules/lib/audit.mjs --days 14      # tiền đang đi đâu
node plugins/token-rules/lib/simulate.mjs             # ước lượng nếu áp R1 + R2
```

1. Chạy trước khi cài để có mốc so sánh.
2. Cài, dùng khoảng hai tuần.
3. Chạy lại với `--since <ngày cài>` và so tiền mỗi session, số session vượt trần.

`simulate.mjs` là mô phỏng (giả định số lượt gọi và output giữ nguyên), không phải đo thật.
Tiền là quy đổi theo giá API, không phải tiền gói thuê bao. Bảng giá nằm ở `PRICES` trong `lib/audit.mjs`;
model chưa có trong bảng thì không được tính.

## Phát triển

```bash
node --test "plugins/token-rules/tests/*.test.mjs"
```

## License

MIT

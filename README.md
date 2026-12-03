# token-rules

Bớt hao token khi làm việc với AI agent (Claude Code, Codex, Cursor, Antigravity) bằng hai quy tắc.
*(Token-saving rules for AI coding agents; docs in Vietnamese.)*

- **R1. Một session, một kết quả.** Session càng dài, mỗi lượt càng đắt vì phải gửi lại toàn bộ hội thoại.
- **R2. Model rẻ để làm, model mạnh chỉ để nghĩ.**

## Công cụ nào dùng được gì

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, chọn model, quản lý session | có | có | có | có |
| Hook tự nạp luật đầu session | có | có (¹) | thử nghiệm (²) | có (¹) |
| Hook tự nhắc khi session đắt | có | có (¹) | không | app và CLI (³) |
| Đo token từ log trên máy | có | có | không | app và CLI |
| Quy ra tiền | có | model có giá công khai | không | không |

1. Đã thấy cả hai hook (đầu session, trước prompt) chạy trong session CLI thật trên Windows: Codex CLI 0.167 alpha
   (với model giả chạy trên máy, bỏ qua bước trust bằng cờ chỉ dùng để thử) và Antigravity CLI 1.5.15. Chưa thử:
   app Codex, app Antigravity, duyệt hook qua `/hooks`, và lời nhắc R2.
2. Viết theo tài liệu, chưa chạy thử trong Cursor.
3. Chỉ nhắc theo context và model. Bản IDE không ghi token nên không nhắc được.

## Cài skill (mọi công cụ)

Dùng CLI [`skills`](https://github.com/vercel-labs/skills) (cần Node):

```bash
npx skills add sayonara312/token-rules -g
```

CLI sẽ hỏi cài cho công cụ nào. Cập nhật về sau: `npx skills update -g`.

Hoặc chép tay `plugins/model-selection-rule/skills/model-selection-rule/SKILL.md` vào thư mục skill của công cụ:

| Công cụ | Thư mục |
|---|---|
| Claude Code | `~/.claude/skills/model-selection-rule/` |
| Codex | `~/.codex/skills/model-selection-rule/` |
| Cursor | `~/.cursor/skills/model-selection-rule/` |
| Antigravity | `~/.agents/skills/model-selection-rule/` |

Ví dụ chép cho cả bốn (bỏ bớt thư mục của công cụ không dùng):

```bash
git clone https://github.com/sayonara312/token-rules
for d in ~/.claude ~/.codex ~/.cursor ~/.agents; do
  mkdir -p $d/skills/model-selection-rule
  cp token-rules/plugins/model-selection-rule/skills/model-selection-rule/SKILL.md $d/skills/model-selection-rule/
done
```

PowerShell:

```powershell
git clone https://github.com/sayonara312/token-rules
foreach ($d in '.claude', '.codex', '.cursor', '.agents') {
  $to = Join-Path $HOME "$d/skills/model-selection-rule"
  New-Item -ItemType Directory -Force $to | Out-Null
  Copy-Item token-rules/plugins/model-selection-rule/skills/model-selection-rule/SKILL.md $to
}
```

## Hook cho Claude Code

Mọi hook cần Node 20.11 trở lên trong PATH.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

Plugin `token-rules` nạp R1/R2 đầu mỗi session và nhắc khi session chạm ngân sách, context lớn hoặc đang chạy model đắt.
Chỉ nhắc, không chặn. Mở session mới để hook có hiệu lực. Nếu `~/.claude/CLAUDE.md` đã có sẵn R1/R2, hoặc
`settings.json` đã đăng ký `~/.claude/hooks/token-guard.mjs`, plugin tự bỏ phần trùng.

Muốn cài skill bằng plugin thay cho CLI `skills`: `claude plugin install model-selection-rule@token-rules` (chọn một trong hai cách).

## Hook cho Codex

```bash
codex plugin marketplace add sayonara312/token-rules
codex plugin add token-rules@token-rules
```

Codex bỏ qua hook chưa được duyệt: mở `/hooks` (hoặc Settings > Hooks trong app) và trust hai hook của plugin.
Nếu `~/.codex/AGENTS.md` đã có R1/R2 thì plugin không nạp lại.

## Hook cho Antigravity

```bash
git clone https://github.com/sayonara312/token-rules
agy plugin install ./token-rules/plugins/token-rules
```

`agy plugin validate` sẽ cảnh báo `hooks/hooks.json` không được đọc: file đó dành cho Claude Code và Codex,
Antigravity dùng `hooks.json` ở gốc plugin. Nếu `~/.gemini/GEMINI.md`, `~/.gemini/AGENTS.md` hoặc
`~/.gemini/config/rules/` đã có R1/R2 thì plugin không nạp lại.

## Cursor

Chỉ nạp luật đầu session; Cursor không cho hook chèn lời nhắc trước mỗi prompt, và log trên máy không ghi token.
Chép `plugins/token-rules` vào `~/.cursor/plugins/local/token-rules` (chưa chạy thử). Tài liệu Cursor có ghi nhận lỗi
mất context của `sessionStart` ở tin đầu, nên cách chắc hơn là dán nội dung
[`rules-generic.md`](plugins/token-rules/rules-generic.md) vào `AGENTS.md` hoặc User Rules (thay hai chỗ `{{…}}`).
Nếu đã cài plugin cho Claude Code, Cursor có thể tự nhập hook đó: đừng cài thêm lần nữa.

## Đổi mốc nhắc

| Biến môi trường | Mặc định | Ý nghĩa |
|---|---|---|
| `TOKEN_RULES_BUDGET` | `10` | Ngân sách mỗi session (USD quy đổi giá API); nhắc mỗi khi thêm một lần ngân sách |
| `TOKEN_RULES_CTX_WARN` | `150K` | Context bắt đầu nhắc |
| `TOKEN_RULES_CTX_HARD` | `250K` | Context nhắc lần hai |

Đặt thành biến môi trường của công cụ; với Claude Code là trong `~/.claude/settings.json`:

```json
{ "env": { "TOKEN_RULES_BUDGET": "20", "TOKEN_RULES_CTX_WARN": "200K" } }
```

## Tự đo trước khi tin

Hai quy tắc tiết kiệm được bao nhiêu tuỳ cách dùng của từng người, nên hãy đo trên dữ liệu của chính mình.
Các script chỉ đọc log trên máy và chỉ in ra máy bạn, không gửi đi đâu.

```bash
git clone https://github.com/sayonara312/token-rules && cd token-rules
node plugins/token-rules/lib/audit.mjs --days 14                  # Claude Code: tiền đang đi đâu
node plugins/token-rules/lib/simulate.mjs                         # Claude Code: ước lượng nếu áp R1 + R2
node plugins/token-rules/lib/usage.mjs --tool codex --days 14     # token theo model, đối chiếu với bộ đếm của Codex
node plugins/token-rules/lib/usage.mjs --tool antigravity         # token theo model (không có tiền)
```

Đọc log Codex đã nén (`.zst`) cần Node 22.15 trở lên. Định dạng log của Codex và Antigravity không được cam kết
ổn định: dòng không nhận ra bị bỏ qua. Số của Antigravity chưa có nguồn độc lập để đối chiếu.

1. Chạy trước khi cài để có mốc so sánh.
2. Cài, dùng khoảng hai tuần.
3. Chạy lại với `--since <ngày cài>` và so tiền mỗi session, số session vượt trần.

`simulate.mjs` là mô phỏng (giả định số lượt gọi và output giữ nguyên), không phải đo thật.
Tiền là quy đổi theo giá API, không phải tiền gói thuê bao. Bảng giá nằm ở `PRICES` trong `lib/audit.mjs` và `CODEX_PRICES` trong `lib/codex.mjs`;
model chưa có trong bảng thì không được tính.

## Phát triển

```bash
node --test "plugins/token-rules/tests/*.test.mjs"
```

## License

MIT

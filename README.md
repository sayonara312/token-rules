# token-rules

Bớt hao token khi làm việc với AI agent (Claude Code, Codex, Cursor, Antigravity) bằng hai quy tắc.
*(Token-saving rules for AI coding agents; docs in Vietnamese.)*

- **R1. Một session, một kết quả.** Session càng dài, mỗi lượt càng đắt vì phải gửi lại toàn bộ hội thoại.
- **R2. Model rẻ để làm, model mạnh chỉ để nghĩ.**

## Công cụ nào dùng được gì

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, chọn model, quản lý session | có | có | có | có |
| Hook tự nạp luật đầu session | có | có (¹) | thử nghiệm (²) | app, CLI, IDE (³) |
| Hook tự nhắc khi session đắt | có | có (¹) | không | app, CLI (³) |
| Đo token từ log trên máy | có | có | không | app, CLI, IDE (⁴) |
| Quy ra tiền | có | model có giá công khai | không | model có giá công khai (⁵) |

1. Đã thấy cả hai hook (đầu session, trước prompt) chạy trong session thật trên Windows: Codex CLI 0.167 alpha
   (với model giả chạy trên máy, bỏ qua bước trust bằng cờ chỉ dùng để thử). Chưa thử: app Codex, duyệt hook qua
   `/hooks`, và lời nhắc R2 của Codex.
2. Viết theo tài liệu, chưa chạy thử trong Cursor.
3. Đã thấy trong session thật trên Windows. CLI 1.5.23: nạp luật, nhắc R1 (context và tiền) và R2, không nạp khi
   `~/.gemini/GEMINI.md` đã có luật, không nạp lại khi mở tiếp hội thoại. App: nạp luật, nhắc R1 và R2. IDE: nạp luật;
   hook trước mỗi lượt gọi chạy và đọc được context, tiền. Lời nhắc trong IDE không ghi "có" vì hội thoại thử ở đó không
   chạm mốc nào. Việc không nạp trùng luật mới thấy ở CLI.
4. Đọc database hội thoại `~/.gemini/<app>/conversations/<id>.db`. IDE bản mới chạy agent qua `agy` và lưu chung chỗ
   với app (`antigravity`); hội thoại của bản IDE trước đó nằm ở `antigravity-ide`, transcript không ghi token nhưng
   database có. Cần Node 22.13 trở lên. Hội thoại đời cũ (file `.pb` mã hoá, log `overview.txt`) không ghi token ở chỗ đọc được.
5. Giá API công khai của Google và Anthropic. Không tính tiền: lượt mang tên gộp của chế độ ghép planner với executor, lượt mà database
   không ghi tên hiển thị của model, và lượt chỉ còn trong transcript. Không bảng giá nào nêu các tên đó.

## Plugin: cài cái nào cũng được

Repo là một marketplace; mỗi plugin cài riêng, không cái nào bắt buộc cái nào.

| Plugin | Làm gì | Công cụ |
|---|---|---|
| `token-rules` | hook nạp R1/R2 và nhắc khi session đắt | Claude Code, Codex, Antigravity, Cursor (bảng trên) |
| `model-selection-rule` | skill R1/R2, chọn model, quản lý session | cả bốn |
| `be-delusional` | gõ `/be-delusional <yêu cầu>`: viết lại yêu cầu với mục tiêu lớn hơn một bậc, kèm ràng buộc và cách kiểm chứng, rồi dừng chờ duyệt. Của Dan McAteer ([DannyMac180/skills](https://github.com/DannyMac180/skills/tree/main/be-delusional), MIT), chép nguyên văn | Claude Code; công cụ khác chép thư mục skill |
| `nura-setup-ide` | chia việc theo tầng model, 4 subagent, hiện model và effort thật ([README](plugins/nura-setup-ide/README.md)) | Claude Code; mẫu cấu hình cho Codex, Cursor, Antigravity |

Claude Code:

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install <tên plugin>@token-rules
```

Cài `be-delusional` bằng plugin thì lệnh có tiền tố: `/be-delusional:be-delusional`. Công cụ khác: chép
`plugins/be-delusional/skills/be-delusional/` (giữ cả `LICENSE`) vào thư mục skill ở mục dưới.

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

Cài một lần dùng cho cả app, CLI và IDE; thoát hẳn app và IDE rồi mở lại để hook được nạp.

Database ghi sau mỗi lượt, nên hook thấy đến lượt gọi liền trước. Lời nhắc được chèn vào context của model (model nói
lại cho bạn). Tiền gồm cả hội thoại con (subagent). Khi không đọc được database, hook chỉ nhắc theo context từ transcript.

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

## Model mới

Họ model, bậc, tên hiển thị, lệnh đổi model, giá và ngày tra giá nằm hết trong
[`models.json`](plugins/token-rules/models.json). Model được nhận theo **tên họ** nằm trong tên model.

| Trường hợp | Chuyện gì xảy ra | Cần làm |
|---|---|---|
| Bản mới của họ đã có | Đúng bậc, nhắc R2 đúng. Chưa có tiền cho tới khi có giá (không mượn giá bản cũ) | Không cần gì cho bậc; thêm giá nếu muốn tính tiền |
| Họ mới | Chỉ nhắc context cho tới khi được khai | Thêm 1 dòng |
| Model lạ | Chỉ nhắc context, không đoán bậc, không đoán giá; checker liệt kê "model chưa biết" | — |

Tự khai, không chờ bản phát hành: file `~/.token-rules/models.json`, hoặc biến `TOKEN_RULES_MODELS`
(JSON viết thẳng hoặc đường dẫn file; biến thắng file). Công cụ: `claude`, `codex`, `cursor`, `antigravity`.
Bậc: `light`, `standard`, `deep`, `top`.

```json
{ "claude": { "families": { "newfamily": "deep" },
              "prices": { "claude-newfamily-1": [4, 20, 0.2] },
              "longPrompt": { "claude-newfamily-1": { "over": 100000, "prices": [8, 30, 0.4] } } } }
```

Giá là USD / 1M token, thứ tự cột ghi ở `priceColumns`. Họ tự khai được xét trước họ có sẵn, và được nêu tên
trong luật và câu nhắc cho bậc của nó.
`longPrompt` (`claude` và `antigravity`, không bắt buộc): lượt gọi có prompt dài hơn `over` token, tính cả đọc và ghi cache,
được tính toàn bộ theo giá này. Khai lại giá của model có sẵn thì bậc dài có sẵn của nó bị bỏ, cần thì khai lại. Khai sai thì phần sai bị bỏ qua; checker in lý do.

Giá của Antigravity khớp theo tên hiển thị, bỏ phần trong ngoặc (mức suy luận); model của Anthropic lấy giá ở mục
`claude`. `priceChanges` trong `models.json` là giá đã công bố sẽ đổi từ một ngày: lượt gọi từ ngày đó tính giá mới.

Giới hạn:

- Giá khớp đúng tên model: mỗi bản mới (kể cả tên có thêm ngày) cần thêm một dòng giá.
- Công cụ đổi cách đặt tên đến mức tên họ không còn đứng riêng (viết dính liền, viết hoa, đổi sang mã nội bộ)
  thì model thành "chưa biết" cho tới khi được khai.
- Model tham chiếu để tính phần chênh của R2 (`claude.reference`) không tự chuyển sang bản mới.
- Cách tính tiền (hệ số ghi cache, phụ thu context dài của Codex) nằm trong code: công cụ đổi cách tính thì phải sửa code.
- Mô tả plugin và bảng trong skill `model-selection-rule` là chữ tĩnh, không đọc phần tự khai.

## Tự đo trước khi tin

Hai quy tắc tiết kiệm được bao nhiêu tuỳ cách dùng của từng người, nên hãy đo trên dữ liệu của chính mình.
Các script chỉ đọc log trên máy và chỉ in ra máy bạn, không gửi đi đâu.

```bash
git clone https://github.com/sayonara312/token-rules && cd token-rules
node plugins/token-rules/lib/audit.mjs --days 14                  # Claude Code: tiền đang đi đâu
node plugins/token-rules/lib/simulate.mjs                         # Claude Code: ước lượng nếu áp R1 + R2
node plugins/token-rules/lib/usage.mjs --tool codex --days 14     # token theo model, đối chiếu với bộ đếm của Codex
node plugins/token-rules/lib/usage.mjs --tool antigravity         # token và tiền theo model, đối chiếu database với transcript
```

Đọc log Codex đã nén (`.zst`) cần Node 22.15 trở lên. Định dạng log của Codex và Antigravity không được cam kết
ổn định: dòng không nhận ra bị bỏ qua.

Với Antigravity, mỗi dòng transcript có token được so với database (ghi riêng, không dựng từ transcript, nhưng do cùng
chương trình ghi: đây không phải hoá đơn phía máy chủ). Checker báo số lượt khớp cả ba số, lượt của step đã bị ghi lại
(database chỉ giữ bản sau; vẫn được cộng), lượt chưa giải thích được, độ lệch, và số hội thoại không so được vì chỉ có
một nguồn hoặc không có nguồn nào. Nó cũng liệt kê mọi dạng dòng gặp phải, đọc hay bỏ qua và vì sao; `transcript_full.jsonl`
và `chunks/` lặp lại transcript nên không đọc.

1. Chạy trước khi cài để có mốc so sánh.
2. Cài, dùng khoảng hai tuần.
3. Chạy lại với `--since <ngày cài>` và so tiền mỗi session, số session vượt trần.

`simulate.mjs` là mô phỏng (giả định số lượt gọi và output giữ nguyên), không phải đo thật.
Tiền là quy đổi theo giá API, không phải tiền gói thuê bao. Bảng giá nằm trong `models.json`;
model chưa có trong bảng thì không được tính tiền (hook vẫn nhắc context).

## Phát triển

```bash
node --test "plugins/token-rules/tests/*.test.mjs"
```

## License

MIT

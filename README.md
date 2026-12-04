# token-rules

Bớt hao token khi làm việc với AI agent (Claude Code, Codex, Cursor, Antigravity) bằng hai quy tắc.
*(Token-saving rules for AI coding agents; docs in Vietnamese.)*

- **R1. Một session, một kết quả.** Session càng dài, mỗi lượt càng đắt vì phải gửi lại toàn bộ hội thoại.
- **R2. Model rẻ để làm, model mạnh chỉ để nghĩ.**

## Công cụ nào dùng được gì

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, chọn model, quản lý session | có | có | có | có |
| Hook tự nạp luật đầu session | có (⁰) | có (¹) | thử nghiệm (²) | app, CLI, IDE (³) |
| Hook tự nhắc khi session đắt | có (⁰) | có (¹) | không | app, CLI (³) |
| Chia việc cho 4 subagent, hiện model và effort thật, nhắc tự làm (mặc định tắt) | chưa thử trong session thật (⁰) | không | không | không |
| Đo token từ log trên máy | có | có | không | app, CLI, IDE (⁴) |
| Quy ra tiền | có | model có giá công khai | không | model có giá công khai (⁵) |

0. Bản 2.0.0 gộp ba plugin cũ thành một và viết lại hook đầu session. Mới kiểm bằng test (chạy hook thật trong tiến
   trình con) và `claude plugin validate`, **chưa chạy lại trong session thật** ở công cụ nào: chú thích 1 và 3 dưới đây
   là những gì đã thấy ở bản 1.x. Hook chia việc, hiện model và nhắc tự làm chuyển từ `nura-setup-ide` sang cũng chưa
   chạy thật ở vị trí mới.
1. (Bản 1.x) Đã thấy cả hai hook (đầu session, trước prompt) chạy trong session thật trên Windows: Codex CLI 0.167 alpha
   (với model giả chạy trên máy, bỏ qua bước trust bằng cờ chỉ dùng để thử). Chưa thử: app Codex, duyệt hook qua
   `/hooks`, và lời nhắc R2 của Codex.
2. Viết theo tài liệu, chưa chạy thử trong Cursor.
3. (Bản 1.x) Đã thấy trong session thật trên Windows. CLI 1.5.23: nạp luật, nhắc R1 (context và tiền) và R2, không nạp khi
   `~/.gemini/GEMINI.md` đã có luật, không nạp lại khi mở tiếp hội thoại. App: nạp luật, nhắc R1 và R2. IDE: nạp luật;
   hook trước mỗi lượt gọi chạy và đọc được context, tiền. Lời nhắc trong IDE không ghi "có" vì hội thoại thử ở đó không
   chạm mốc nào. Việc không nạp trùng luật mới thấy ở CLI.
4. Đọc database hội thoại `~/.gemini/<app>/conversations/<id>.db`. IDE bản mới chạy agent qua `agy` và lưu chung chỗ
   với app (`antigravity`); hội thoại của bản IDE trước đó nằm ở `antigravity-ide`, transcript không ghi token nhưng
   database có. Cần Node 22.13 trở lên. Hội thoại đời cũ (file `.pb` mã hoá, log `overview.txt`) không ghi token ở chỗ đọc được.
5. Giá API công khai của Google và Anthropic. Không tính tiền: lượt mang tên gộp của chế độ ghép planner với executor, lượt mà database
   không ghi tên hiển thị của model, và lượt chỉ còn trong transcript. Không bảng giá nào nêu các tên đó.

## Plugin

Repo là một marketplace với một plugin chính và một skill tuỳ chọn.

| Plugin | Làm gì | Công cụ |
|---|---|---|
| `token-rules` | nạp R1/R2, nhắc khi session đắt, skill `model-selection-rule`; tuỳ chọn bật chia việc cho subagent và hiện model thật ([chi tiết](plugins/token-rules/README.md)) | Claude Code, Codex, Antigravity, Cursor (bảng trên) |
| `be-delusional` | gõ `/be-delusional <yêu cầu>`: viết lại yêu cầu với mục tiêu lớn hơn một bậc, kèm ràng buộc và cách kiểm chứng, rồi dừng chờ duyệt. Của Dan McAteer ([DannyMac180/skills](https://github.com/DannyMac180/skills/tree/main/be-delusional), MIT), chép nguyên văn | Claude Code; công cụ khác chép thư mục skill |

`model-selection-rule` và `nura-setup-ide` đã gộp vào `token-rules`: hai tên đó còn trong marketplace chỉ để máy đã cài
chuyển sang (xem [Chuyển từ bản cũ](#chuyển-từ-bản-cũ)), đừng cài mới.

Claude Code:

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

Cài `be-delusional` bằng plugin thì lệnh có tiền tố: `/be-delusional:be-delusional`. Công cụ khác: chép
`plugins/be-delusional/skills/be-delusional/` (giữ cả `LICENSE`) vào thư mục skill ở mục dưới.

## Chuyển từ bản cũ

Cập nhật danh sách trước: `claude plugin marketplace update token-rules`. Gỡ theo đúng tên đang cài (`claude plugin list`).

| Đang cài | Làm |
|---|---|
| `token-rules@token-rules` bản 1.x | `claude plugin update token-rules@token-rules` |
| `nura-setup-ide@token-rules` | `claude plugin install token-rules@token-rules`, `claude plugin uninstall nura-setup-ide@token-rules`, rồi bật lại chia việc (dưới) |
| `model-selection-rule@token-rules` | `claude plugin install token-rules@token-rules`, `claude plugin uninstall model-selection-rule@token-rules` |
| `token-rules@sayonara-setup` | `claude plugin uninstall token-rules@sayonara-setup`, rồi hai lệnh cài ở trên |
| `nura-setup-ide@sayonara-setup` | `claude plugin uninstall nura-setup-ide@sayonara-setup`, hai lệnh cài ở trên, rồi bật lại chia việc (dưới) |
| `model-selection-rule@sayonara-setup` | `claude plugin uninstall model-selection-rule@sayonara-setup`, rồi hai lệnh cài ở trên |

**Bật lại chia việc** (người từng dùng `nura-setup-ide`, vì `token-rules` mặc định tắt): trong session mới gõ
`/token-rules:setup-ide user`, hoặc chạy từ bản clone:

```bash
node plugins/token-rules/scripts/migrate.mjs --from nura
```

Lệnh ghi `routing`, `showModel`, `nudge` = `true` vào `~/.token-rules/config.json`, không đè khoá bạn đã đặt. Model theo bậc
từng chọn ở plugin cũ phải đặt lại bằng `/plugin configure token-rules@token-rules`. Subagent đổi tên thành
`token-rules:<vai>`. File `.claude/nura-setup-ide.json` của dự án vẫn được đọc khi chưa có
`.claude/token-rules.json`, nhưng chỉ lấy `profile`, `tiers`, ngưỡng `nudge`, `requireReview`, `effortDefaults`: không bật, tắt khoá nào.

Khi bản cũ còn chạy ở thư mục đang mở (đang bật; cài cấp user hoặc đúng dự án), `token-rules` tự tắt phần trùng và báo
lệnh gỡ. Kiểm tra bằng `/token-rules:doctor`.

Codex: cập nhật plugin rồi mở `/hooks` kiểm tra và trust lại hook (chưa thử; xem [Hook cho Codex](#hook-cho-codex)). Antigravity: `git pull` trong bản clone rồi chạy lại
`agy plugin install ./token-rules/plugins/token-rules` (chưa thử với 2.0.0).

## Cài skill (mọi công cụ)

Đã cài plugin `token-rules` thì skill đi kèm, bỏ qua mục này. Muốn chỉ cài skill, dùng CLI
[`skills`](https://github.com/vercel-labs/skills) (cần Node) và chọn `model-selection-rule`:

```bash
npx skills add sayonara312/token-rules -g
```

CLI sẽ hỏi cài cho công cụ nào. Cập nhật về sau: `npx skills update -g`. Chưa thử lại lệnh này sau khi skill đổi chỗ trong
repo; danh sách nó hiện có thể gồm cả `setup-ide` và `doctor`, hai skill chỉ chạy được khi cài plugin.

Hoặc chép tay cả thư mục `plugins/token-rules/skills/model-selection-rule/` (`SKILL.md` và `references/`) vào thư mục skill
của công cụ:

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
  mkdir -p $d/skills
  cp -r token-rules/plugins/token-rules/skills/model-selection-rule $d/skills/
done
```

PowerShell:

```powershell
git clone https://github.com/sayonara312/token-rules
foreach ($d in '.claude', '.codex', '.cursor', '.agents') {
  $to = Join-Path $HOME "$d/skills"
  New-Item -ItemType Directory -Force $to | Out-Null
  Copy-Item -Recurse -Force token-rules/plugins/token-rules/skills/model-selection-rule $to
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

## Hook cho Codex

```bash
codex plugin marketplace add sayonara312/token-rules
codex plugin add token-rules@token-rules
```

Codex bỏ qua hook chưa được duyệt: mở `/hooks` (hoặc Settings > Hooks trong app) và trust các hook của plugin.
Codex dùng chung file hook với Claude Code; hook chỉ dành cho Claude Code (chia việc, hiện model) trả `{}` trong Codex
(kiểm bằng test, chưa thử trong Codex thật).
Nếu `~/.codex/AGENTS.md` đã có R1/R2 thì plugin không nạp lại.

Sau khi cập nhật, mở `/hooks` kiểm tra lại và trust (chưa thử). So với 1.x, file hook có thêm `SubagentStop`, `Stop`,
`PostToolUse` và hook `model-context` ở `UserPromptSubmit`; theo tài liệu Codex, hook mới hoặc đã đổi bị bỏ qua cho tới khi
được duyệt. Các hook thêm đó không làm gì trong Codex, không trust chúng cũng được.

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
Chép `plugins/token-rules` vào `~/.cursor/plugins/local/token-rules` (chưa chạy thử). Theo tài liệu Cursor, thư mục
`agents/` của plugin cũng được tự nhận; 4 subagent đó viết cho Claude Code, chưa thử trong Cursor. Tài liệu Cursor có ghi
nhận lỗi mất context của `sessionStart` ở tin đầu, nên cách chắc hơn là dán mục "Hai quy tắc cốt lõi" của
[`SKILL.md`](plugins/token-rules/skills/model-selection-rule/SKILL.md) vào `AGENTS.md` hoặc User Rules.
Nếu đã cài plugin cho Claude Code, Cursor có thể tự nhập hook đó: đừng cài thêm lần nữa.

## Cấu hình

Lớp sau đè lớp trước: mặc định → `~/.token-rules/config.json` → biến môi trường → userConfig của plugin
(`/plugin configure token-rules@token-rules`, `auto` = không đặt) → `<dự án>/.claude/token-rules.json`.
Giá trị không hiểu được thì bỏ qua. File dự án tắt `rules`, `guard` hoặc nâng `budget`, `ctxWarn`, `ctxHard` thì đầu session có
một dòng báo cho bạn (Claude Code, Codex; không đưa vào context).

| Khoá | Mặc định | Ý nghĩa | Biến môi trường | userConfig |
|---|---|---|---|---|
| `rules` | bật | nạp R1/R2 đầu session | `TOKEN_RULES_RULES` | `rules` |
| `guard` | bật | nhắc khi session đắt | `TOKEN_RULES_GUARD` | `guard` |
| `routing` | tắt | khối "Giao việc", gợi ý bậc và effort theo prompt (chỉ Claude Code) | `TOKEN_RULES_ROUTING` | `routing` |
| `showModel` | tắt | dòng `↳` model, effort thật sau mỗi lượt và mỗi subagent (chỉ Claude Code) | `TOKEN_RULES_SHOW_MODEL` | `show_model` |
| `nudge` | tắt | nhắc khi model đắt tự sửa, tự tìm quá nhiều (chỉ Claude Code); nhận cả `{"maxSelfEdits": 3, "maxSelfSearches": 8}`: ở `config.json` cấp máy là bật và đặt ngưỡng, ở file dự án chỉ đặt ngưỡng | `TOKEN_RULES_NUDGE` | `nudge` |
| `budget` | `10` | ngân sách mỗi session (USD quy đổi giá API); nhắc mỗi khi thêm một lần ngân sách | `TOKEN_RULES_BUDGET` | |
| `ctxWarn` | `150K` | context bắt đầu nhắc | `TOKEN_RULES_CTX_WARN` | |
| `ctxHard` | `250K` | context nhắc lần hai | `TOKEN_RULES_CTX_HARD` | |
| `profile` | `default` | `small` · `default` · `critical` (bậc, ngưỡng nhắc, effort; `critical` bắt buộc reviewer) | | |
| `tiers` | theo `models.json` | model của từng bậc: `{"light": …, "standard": …, "deep": …, "top": …}`, giá trị là tên model hoặc tên bậc. Khoá cũ `cheap` / `mid` / `strong` vẫn hiểu | | `model_cheap`, `model_mid`, `model_strong` |
| `requireReview` | theo profile | đổi code phải qua reviewer | | |
| `effortDefaults` | theo profile | `{"implementer": "low"}`: effort mặc định của từng vai | | |

`profile`, `tiers`, `requireReview`, `effortDefaults` chỉ có tác dụng với phần chia việc và đặt trong file JSON. Antigravity
không đưa thư mục dự án cho hook nên không đọc file của dự án.

```json
{ "budget": 20, "ctxWarn": "200K", "routing": true }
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
- Mô tả plugin và bảng trong skill `model-selection-rule` là chữ tĩnh (sinh từ `models.json` khi phát hành), không đọc
  phần tự khai.
- Khi bật chia việc, họ Claude tự khai đứng đầu một bậc cũng là tên model được gợi ý cho subagent của bậc đó.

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
node plugins/token-rules/scripts/build.mjs        # sau khi sửa rules/source.md, models.json hoặc config/routing.json
node --test "plugins/token-rules/tests/*.test.mjs"
claude plugin validate .
claude plugin validate ./plugins/token-rules
```

Phát hành: tăng `version` trong các `plugin.json` của `plugins/token-rules`, commit, push; trên máy dùng:
`claude plugin marketplace update token-rules` rồi `claude plugin update token-rules@token-rules`.

## License

MIT

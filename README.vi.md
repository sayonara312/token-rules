# token-rules by Nura

[English](README.md) · **Tiếng Việt**

Hai quy tắc, kèm hook, skill và script, để đỡ hao token khi làm việc với AI agent (Claude Code, Codex, Cursor,
Antigravity). Mỗi công cụ được hỗ trợ tới đâu và đã thử những gì: xem [Công cụ nào dùng được gì](#công-cụ-nào-dùng-được-gì).

- **R1. Một session, một kết quả.** Session càng dài, mỗi lượt càng đắt vì phải gửi lại toàn bộ hội thoại.
- **R2. Model rẻ để làm, model mạnh chỉ để nghĩ.**

## Chuyển từ 2.0

Tiếng Anh nay là ngôn ngữ mặc định. Người dùng tiếng Việt đặt `"language": "vi"` trong `~/.token-rules/config.json`,
hoặc biến `TOKEN_RULES_LANG=vi`. `migrate --from nura` ghi sẵn khoá này; không bước nâng cấp nào khác làm việc đó, nên
người dùng token-rules 2.0.x sẽ nhận tiếng Anh nếu không tự đặt.

## Nguyên tắc

token-rules by Nura tự đặt vài quy tắc cho mình. Tính năng nào cũng phải theo.

1. **Một session, một kết quả (R1).** Session dài thì lượt nào cũng gửi lại cả hội thoại, nên plugin nhắc bạn làm xong
   một kết quả rồi mở session mới kèm bàn giao.
2. **Model bậc Chuẩn để làm, model bậc Sâu để nghĩ (R2).**
3. **Nhắc, không chặn.** Hook thêm một lời nhắc ngắn. Hook không từ chối lệnh gọi công cụ, không viết lại lệnh, không
   duyệt gì thay bạn.
4. **Chạy trên máy bạn.** Không gọi mạng, không telemetry. Xem [SECURITY.vi.md](SECURITY.vi.md).
5. **Tự đo trước khi tin.** Không hứa phần trăm tiết kiệm. Có script đo trên session của chính bạn
   ([Tự đo trước khi tin](#tự-đo-trước-khi-tin)).
6. **Luật ngắn.** Chữ nạp vào mỗi session tốn token ở mỗi session, nên giữ cho nhỏ. Với thiết lập mặc định, phần chữ
   token-rules nạp khoảng 1.700 ký tự tiếng Anh (mô tả 534, chữ đầu session 1.168), đo ngày 2026-12-04.
7. **Một bộ luật cho mọi công cụ.** Cùng một file nguồn R1/R2 dùng cho Claude Code, Codex, Cursor và Antigravity. Mỗi
   công cụ hỗ trợ tới đâu thì khác nhau ([bảng](#công-cụ-nào-dùng-được-gì)).

## token-rules khác ở đâu

Tính đến 2026-12-04, chúng tôi chưa thấy hai điểm này ở nơi khác. Đây là những gì đã tìm thấy, không phải chứng minh rằng
không có.

- **Sáu phần trong một plugin:** nạp luật đầu session, nhắc ngân sách và context trong session, subagent theo bậc, hiện
  model và effort thật, báo cáo chi phí từ log trên máy, và cài đặt cho công cụ khác. Dự án gần nhất tìm thấy,
  [ECC](https://github.com/affaan-m/ECC), có năm phần còn lại: hook đầu session
  ([hooks.json](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/hooks/hooks.json#L137)), cảnh báo chi phí và context
  ([token-optimization.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L37)), đặt model cho subagent
  ([dòng 36](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L36)), báo cáo chi phí trên máy ([cost-report.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/commands/cost-report.md))
  và cài đặt cho công cụ khác ([hướng dẫn Antigravity](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/ANTIGRAVITY-GUIDE.md)). Thanh trạng thái tuỳ chọn của
  ECC hiện model phiên chính ([statusline.json](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/examples/statusline.json#L9)), nhưng ECC không có hook khi subagent
  dừng nên không hiện model subagent thật sự chạy. Kiểm ở commit `4adeee6` ngày 2026-12-04.
- **Claude Code, Codex và Antigravity, công cụ nào cũng có lời nhắc trong session và báo cáo chi phí.**

Mức đã thử: trên 2.x, chưa session thật nào ở công cụ nào kiểm việc nạp luật đầu session, lời nhắc, subagent hay hiện
model. Subagent và hiện model dành cho Claude Code. Các script chi phí đã đọc log trên máy ngày 2026-12-04 (chú thích ⁶
dưới bảng).

Vài lựa chọn thiết kế so với dự án khác. Link kiểm ngày 2026-12-04.

| token-rules | Dự án khác |
|---|---|
| Không truy cập mạng, không telemetry | app desktop, menu bar và tray của codeburn bật telemetry mặc định (CLI của nó không gửi gì) ([README](https://github.com/getagentseal/codeburn/blob/88054de3c1aefd6b46c6e83cb4f50becee3db5c1/README.md#L508)); CLI của caveman mặc định gửi thống kê sử dụng ([README](https://github.com/JuliusBrussee/caveman/blob/41d4d9afb04a62a4ced3285326998b44895493b1/README.md#L364)) |
| Nhắc, không chặn | claude-code-budget từ chối subagent không ghi model, trừ các vai trong danh sách cho phép ([require_model.py](https://github.com/Vgccorner/claude-code-budget/blob/71c98709bd82963000a3ba18bf848508e507216d/hooks/require_model.py#L40)); token-saver-kit chặn đọc file lớn ([block-big-reads.sh](https://github.com/brianweerasinghe/token-saver-kit/blob/5e3fa539c4f331ad74eaae0b84193312d6b8b561/claude-code/hooks/block-big-reads.sh#L23)); model-citizen từ chối lệnh sleep chạy foreground quá 300 giây ([steer-polling.py](https://github.com/JakeSelby/model-citizen/blob/53831eb6c83e93bd0ab4db274bf82cb3e07d5294/policy/hooks/steer-polling.py#L43)) |
| Không duyệt lệnh thay bạn | token-saver-kit viết lại lệnh test và tự duyệt ([filter-test-output.sh](https://github.com/brianweerasinghe/token-saver-kit/blob/5e3fa539c4f331ad74eaae0b84193312d6b8b561/claude-code/hooks/filter-test-output.sh#L18)) |
| Không nêu phần trăm tiết kiệm khi chưa đo | SuperClaude ghi "30-50%", gắn với các MCP server tuỳ chọn ([README](https://github.com/SuperClaude-Org/SuperClaude_Framework/blob/ad307ed7640ea8a70a973a97343a766afe711154/README.md#L170)); ECC ghi "~60%" và "~80%" ([token-optimization.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L34), [dòng 36](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L36)). [caveman](https://github.com/JuliusBrussee/caveman) công bố benchmark của họ |

Chặn, tự duyệt và telemetry là những lựa chọn thiết kế chính đáng của các dự án đó. token-rules chọn khác.

## Tính năng có sẵn và lựa chọn khác

**Hãy dùng tính năng có sẵn trước.** Theo tài liệu của từng công cụ, ngày 2026-12-04:

- **Claude Code:** `/usage` (`/cost` là tên khác), `/context`, `/compact` và tự compact, trường `model` cho từng subagent
  ([costs](https://code.claude.com/docs/en/costs), [commands](https://code.claude.com/docs/en/commands),
  [sub-agents](https://code.claude.com/docs/en/sub-agents)).
- **Codex:** `/status`, `/usage`, `/compact`, model của subagent đặt trong file agent TOML
  ([commands](https://learn.chatgpt.com/docs/developer-commands?surface=cli),
  [subagents](https://learn.chatgpt.com/codex/agent-configuration/subagents)).
- **Cursor:** trường `model` cho từng subagent trong `.cursor/agents/`
  ([subagents](https://cursor.com/docs/subagents), hôm nay link này chuyển sang tên miền tài liệu khác).
- **Antigravity:** `/usage` (hạn mức model), `/context`, `/compact`, `model` trong `.agents/agents/`
  ([CLI reference](https://antigravity.google/docs/cli/reference), [subagents](https://antigravity.google/docs/subagents/)).

**Lựa chọn miễn phí đáng xem** (đều MIT):

- [ECC](https://github.com/affaan-m/ECC): bộ sưu tập lớn gồm agent, skill, hook và luật.
- [model-citizen](https://github.com/JakeSelby/model-citizen): hook chính sách cho Claude Code và Codex, hướng agent và có thể chặn; không chạy thẳng trên Windows.
- [codeburn](https://github.com/getagentseal/codeburn): theo dõi chi phí; hook guard phải tự bật, cảnh báo và có thể dừng khi chạm mức.
- [claude-for-poor-folks](https://github.com/thanhpt1110/claude-for-poor-folks): mặc định không nạp chữ nào; hook ngân sách tính cả chi phí subagent, cảnh báo mà không chặn.

Chọn cái hợp cách bạn làm việc. Muốn luật có chặn thì xem model-citizen hoặc
[token-saver-kit](https://github.com/brianweerasinghe/token-saver-kit). Muốn dấu chân nhỏ nhất thì claude-for-poor-folks
mặc định nạp ít hơn.

## Công cụ nào dùng được gì

"có" nghĩa là đã kiểm trên 2.x trên máy thật, ngày ghi ở chú thích. "chưa thử" nghĩa là tính năng được viết cho công cụ đó
nhưng chưa kiểm theo cách đó. "không" nghĩa là không có tính năng này.

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, chọn model, quản lý session | chưa thử (⁰) | chưa thử (⁰) | chưa thử (⁰) | chưa thử (⁰) |
| Hook tự nạp luật đầu session | có (⁷) | chưa thử (¹) | chưa thử, thử nghiệm (²) | chưa thử (³) |
| Hook tự nhắc khi session đắt | có (⁷) | chưa thử (¹) | không | chưa thử (³) |
| Chia việc cho 4 subagent, hiện model và effort thật, nhắc tự làm (mặc định tắt) | chưa thử (⁰) | không | không | không |
| Đo token từ log trên máy | chưa thử (⁶) | có (⁶) | không | có (⁴ ⁶) |
| Quy ra tiền | chưa thử (⁶) | có, model có giá công khai (⁶) | không | có, model có giá công khai (⁵ ⁶) |

0. Chưa session thật nào trên 2.x kiểm các mục này. Bản 2.0.0 gộp ba plugin cũ thành một và viết lại hook đầu session.
   Hook được kiểm bằng test (chạy hook thật trong tiến trình con). Chú thích 1 và 3 là những gì đã thấy ở bản 1.x.
1. Thấy ở bản 1.x, chưa kiểm trên 2.x: cả hai hook (đầu session, trước prompt) trong session thật trên Windows, Codex CLI
   0.167 alpha (với model giả chạy trên máy, bỏ qua bước trust bằng cờ chỉ dùng để thử). Chưa thử: app Codex, duyệt hook
   qua `/hooks`, và lời nhắc R2 của Codex.
2. Viết theo tài liệu, chưa chạy thử trong Cursor.
3. Thấy ở bản 1.x, chưa kiểm trên 2.x, trong session thật trên Windows. CLI 1.5.23: nạp luật, nhắc R1 (context và tiền) và
   R2, không nạp khi `~/.gemini/GEMINI.md` đã có luật, không nạp lại khi mở tiếp hội thoại. App: nạp luật, nhắc R1 và R2.
   IDE: nạp luật; hook trước mỗi lượt gọi chạy và đọc được context, tiền. Lời nhắc trong IDE chưa được xác nhận vì hội
   thoại thử ở đó không chạm mốc nào. Việc không nạp trùng luật đã thấy ở CLI, chưa thấy ở app và IDE.
4. Đọc database hội thoại `~/.gemini/<app>/conversations/<id>.db`. IDE bản mới chạy agent qua `agy` và lưu chung chỗ
   với app (`antigravity`); hội thoại của bản IDE trước đó nằm ở `antigravity-ide`, transcript không ghi token nhưng
   database có. Cần Node 22.13 trở lên. Hội thoại đời cũ (file `.pb` mã hoá, log `overview.txt`) không ghi token ở chỗ đọc được.
5. Giá API công khai của Google và Anthropic. Không tính tiền: lượt mang tên gộp của chế độ ghép planner với executor, lượt mà database
   không ghi tên hiển thị của model, và lượt chỉ còn trong transcript. Không bảng giá nào nêu các tên đó.
6. Chạy ngày 2026-12-04, Windows 11, Node v22.21.1, trên một máy. `usage.mjs --tool codex --days 14` và
   `usage.mjs --tool antigravity` đọc dữ liệu trên máy và in số token, số tiền theo model (lần chạy Antigravity không tách
   app, CLI và IDE). Với Claude Code, `audit.mjs --days 7` đọc log trên máy và in chi phí, số session, số lượt gọi nhưng
   không in tổng token, nên các ô đó vẫn ghi "chưa thử".
7. Chạy ngày 2026-12-04, Windows 11, Claude Code CLI 2.1.334, token-rules 2.1.0, chạy `claude -p` không giao diện
   với thư mục cấu hình tạm và model thật. Đầu session: hook nạp luật, bằng tiếng Việt khi đặt
   `"language": "vi"`, kể cả sau khi cập nhật từ 2.0.1. Lời nhắc: nghỉ 7 phút với context 73K (cache 5 phút) thì có một
   dòng cache nguội cho người dùng, không vào context và không nhắc lại ở prompt sau. Lời nhắc context (R1) hiện cùng ngày
   trong một session thật của Claude desktop app chạy 2.0.1. Chưa kiểm: lời nhắc tiền trên 2.1.0, session CLI tương tác
   và cache 1 giờ.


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

Lệnh ghi `routing`, `showModel`, `nudge` = `true` và `language` = `vi` vào `~/.token-rules/config.json`, không đè khoá bạn đã đặt. Model theo bậc
từng chọn ở plugin cũ phải đặt lại bằng `/plugin configure token-rules@token-rules`. Subagent đổi tên thành
`token-rules:<vai>`. File `.claude/nura-setup-ide.json` của dự án vẫn được đọc khi chưa có
`.claude/token-rules.json`, nhưng chỉ lấy `profile`, `tiers`, ngưỡng `nudge`, `requireReview`, `effortDefaults`: không bật, tắt khoá nào.

Khi bản cũ còn chạy ở thư mục đang mở (đang bật; cài cấp user hoặc đúng dự án), `token-rules` tự tắt phần trùng và báo
lệnh gỡ. Kiểm tra bằng `/token-rules:doctor`.

`doctor` và `setup-ide` được gọi bằng lệnh (`/token-rules:doctor`, `/token-rules:setup-ide`). Trong Claude Code, hai skill
này không còn tự chạy từ một câu nói thường.

Codex: cập nhật plugin rồi mở `/hooks` kiểm tra và trust lại hook (chưa thử; xem [Hook cho Codex](#hook-cho-codex)). Antigravity: `git pull` trong bản clone rồi chạy lại
`agy plugin install ./token-rules/plugins/token-rules` (chưa thử trên 2.x).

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

Cài một lần dùng cho cả app, CLI và IDE (đã thấy ở bản 1.x, chưa thử trên 2.x); thoát hẳn app và IDE rồi mở lại để hook được nạp.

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
| `language` | `en` | ngôn ngữ của luật nạp đầu session và các lời nhắc: `en`, `vi` | `TOKEN_RULES_LANG` | `language` |
| `rules` | bật | nạp R1/R2 đầu session | `TOKEN_RULES_RULES` | `rules` |
| `guard` | bật | nhắc khi session đắt; trên Claude Code còn một dòng cho bạn khi prompt đến sau lúc cache đã hết hạn mà context từ 50K (dòng hiện sau khi bạn đã gửi) | `TOKEN_RULES_GUARD` | `guard` |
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

**Ngôn ngữ.** Muốn dùng tiếng Việt: đặt `{"language": "vi"}` trong `~/.token-rules/config.json`, biến `TOKEN_RULES_LANG=vi`, hoặc
userConfig `language`. `TOKEN_RULES_LANG` thắng các nơi khác; `language` không đọc từ file của dự án. Skill, subagent và bộ mẫu
chỉ có tiếng Anh; chúng trả lời bằng ngôn ngữ bạn viết.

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

Cuối báo cáo `audit` là phần chữ nạp trước prompt đầu tiên, của thư mục bạn đang chạy (hoặc `--cwd DIR`): file memory và
các `@import`, mục lục memory, mô tả skill và agent, chữ hook SessionStart (đọc từ transcript), số MCP server đã khai, đều là ước tính; phần không đo được ghi
`chưa đo`.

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
node plugins/token-rules/scripts/build.mjs        # sau khi sửa rules/source.en.md, models.json hoặc config/routing.json
node --test "plugins/token-rules/tests/*.test.mjs"
claude plugin validate .
claude plugin validate ./plugins/token-rules
```

Phát hành: tăng `version` trong các `plugin.json` của `plugins/token-rules`, commit, push; trên máy dùng:
`claude plugin marketplace update token-rules` rồi `claude plugin update token-rules@token-rules`.

## Bảo mật

Plugin đọc, ghi và gửi những gì: [SECURITY.vi.md](SECURITY.vi.md).

## License

MIT

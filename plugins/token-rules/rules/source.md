# Nguồn luật của plugin token-rules

File luật sửa tay duy nhất. Sửa xong chạy `node plugins/token-rules/scripts/build.mjs` để sinh lại SKILL.md,
`references/`, mẫu AGENTS.md và rule Antigravity; test so từng byte. Chữ ngoài các khối không được dùng.

- Khối mở bằng `<!-- @tên -->`, đóng bằng `<!-- @end -->`.
- `{{>tên}}` chèn khối khác. `{{TÊN}}` do chương trình điền. `{{công-cụ.bậc}}` là tên model của bậc đó
  (`light`, `standard`, `deep`, `top`) lấy từ models.json; thêm `.id` để lấy tên họ viết thường. `^` viết hoa chữ đầu.
- Không viết tên model trong file này.
- SKILL.md tối đa 5120 byte, và không được có ký hiệu đô-la liền chữ số (Claude Code thay nó bằng tham số của skill): ghi "8 USD".

---

## Dùng chung: R1 và R2

<!-- @r1 -->
**R1. Một session, một kết quả.**
- Đầu session ghi 1 dòng: `🎯 Kết quả: … · Ngân sách: {{BUDGET}}`. Người dùng không nêu thì tự đề xuất.
- Chỉ làm việc phục vụ kết quả đó. Gặp việc lệch (việc mới, đào sâu ngoài phạm vi, spike phát sinh) thì dừng,
  nói 1 dòng `⚠ Lệch: X. Đáng làm nhất bây giờ: Y`, đề xuất session mới cho X. Người dùng quyết, không tự làm tiếp.
- {{TRIGGER}}: chốt kết quả, ghi bàn giao ra file (đã làm, còn gì, file đang sửa), đề xuất session mới.
- Xong kết quả (đã kiểm tra, đã commit): đề xuất session mới cho việc kế tiếp.
<!-- @end -->

<!-- @trigger.claude -->
Hook `token-guard` báo session chạm {{BUDGET}} hoặc context {{CTX_WARN}}
<!-- @end -->

<!-- @trigger.generic -->
Hook `token-guard` báo session chạm ngân sách (chỉ khi model có giá công khai) hoặc context {{CTX_WARN}}
<!-- @end -->

<!-- @trigger.noguard -->
Session chạm {{BUDGET}} hoặc context {{CTX_WARN}} (tự ước lượng)
<!-- @end -->

<!-- @trigger.skill -->
Session chạm ngân sách hoặc context ~{{CTX_WARN}}
<!-- @end -->

<!-- @r2 -->
**R2. {{^STANDARD}} làm, {{DEEP}} nghĩ.**
- Mặc định {{STANDARD}}. {{^DEEP}} chỉ cho plan/kiến trúc, review trước merge, debug bế tắc (sửa 2 lần chưa được), ghi lý do 1 dòng.
- Việc sâu giao subagent hoặc session riêng, không đổi model giữa session. Đang chạy {{DEEP}} mà chỉ còn triển khai thì nhắc mở session mới kèm bàn giao.
- {{^TOP}} chỉ khi {{DEEP}} bế tắc (audit bảo mật dùng {{DEEP}} effort {{AUDIT_EFFORT}}). {{TOP_COST}}, báo người dùng trước.
<!-- @end -->

## Nạp đầu session (hook SessionStart)

<!-- @session.rules -->
# Quy tắc tiết kiệm token (plugin token-rules)

Luật cấp user cho mọi dự án. Dự án có rule riêng thì luật dự án thắng khi khác nhau.

{{>r1}}

{{>r2}}
<!-- @end -->

<!-- @session.routing -->
## Giao việc (token-rules)
Đầu câu trả lời ghi `→ [vai · model · effort]: lý do`.
- code-finder: tìm code, đọc log, chạy test
- architect: plan, debug chưa rõ, task > 3 file
- implementer: code + test theo brief, tài liệu
- reviewer: review trước merge, audit
{{>session.agents}} Việc 1–2 dòng: tự làm.
Brief: mục tiêu · phạm vi file (file:line) · ràng buộc · điều kiện xong; subagent không thấy lịch sử.
<!-- @end -->

<!-- @session.agents -->
Gọi `token-rules:<vai>` (dự án có agent cùng tên thì dùng nó).
<!-- @end -->

<!-- @session.override -->
Khi giao, truyền khác mặc định: {{LIST}}.
<!-- @end -->

<!-- @app.desktop -->
Desktop: session con để code đặt `{{claude.standard.id}}`, chỉ đọc đặt `{{claude.light.id}}`.
<!-- @end -->

<!-- @app.cloud -->
Session cloud: giữ đúng bậc session tổng đã giao; không tự nâng lên {{claude.deep}}.
<!-- @end -->

<!-- @session.critical -->
Dự án dùng profile critical: đổi code phải qua `token-rules:reviewer` trước khi báo xong.
<!-- @end -->

## Dùng chung: SKILL và mẫu AGENTS.md

<!-- @tasks -->
| Việc | Vai | Bậc, effort |
|---|---|---|
| Tìm code, đọc log, chạy test, phân loại | code-finder | Nhẹ; sai nhiều → Chuẩn |
| Plan, kiến trúc, BA, debug chưa rõ, task > 3 file | architect | Sâu |
| Code + test theo brief, bug đã rõ, tài liệu | implementer | Chuẩn, medium (khó: high); refactor lớn: Sâu |
| Review, trước merge, audit bảo mật | reviewer | Sâu, high; diff nhỏ: Chuẩn, medium; audit: xhigh |
| Hỏi đáp ngắn, sửa 1–2 dòng | tự làm | đang chạy |
| Bậc Sâu bế tắc | architect, reviewer | Cao nhất, báo trước |

Task lớn: code-finder → architect → **chờ người dùng duyệt** → implementer → reviewer. Agent chạy nhiều giờ: Sâu.
<!-- @end -->

<!-- @brief -->
- Chia việc cho subagent thì đầu câu trả lời ghi `→ [vai · model · effort]: lý do` (không biết thì `?`); không chia việc thì bỏ.
- Brief: mục tiêu · phạm vi file (file:line) · ràng buộc · điều kiện xong. Subagent không thấy lịch sử.
<!-- @end -->

<!-- @unsure -->
- Không chắc: lỗi lộ ngay (có test) thì chọn thấp rồi nâng; lộ muộn (plan, review) thì chọn cao.
<!-- @end -->

<!-- @parallel -->
- Chỉ song song việc độc lập (không chung file, đã chốt API contract), mỗi luồng một worktree, tối đa ~3.
<!-- @end -->

<!-- @lanes -->
- Task lớn: session tổng chỉ điều phối theo phase và lane; lane sau mở khi lane trước qua build/test.
<!-- @end -->

<!-- @commands -->
- Lệnh build/test/lint đọc từ package.json, pyproject, *.csproj, Makefile…, không đoán.
<!-- @end -->

<!-- @thrift -->
- Output ngắn, đọc theo đoạn, không đọc lại; không cài skill/MCP ít dùng.
<!-- @end -->

<!-- @report -->
- Xong thì báo: đã đổi gì (file:line) · test, kết quả · còn dang dở.
<!-- @end -->

<!-- @quota -->
- Claude Code: mọi model chung hạn mức, hạ một bậc.
- Codex, Cursor, Antigravity: thử model cùng bậc trước, rồi mới hạ bậc.
- Hết cả công cụ: chuyển công cụ khác, để lại bàn giao ngắn.
<!-- @end -->

## SKILL.md

<!-- @skill -->
---
name: "model-selection-rule"
description: "Chọn model theo loại công việc (plan, code, review, debug, routing, agent) và quyết định compact, clear, tạo hay xoá session. Dùng được trong Claude Code, Codex, Cursor và Antigravity."
---

<!-- Sinh từ rules/source.md, đừng sửa tay. -->

# Quy tắc chọn model

Viết theo bậc; trả lời bằng tên model, tên lệnh của công cụ đang chạy. Tên model, giá: [references/models.md](references/models.md). Lệnh session, công cụ, hệ agent: [references/tools.md](references/tools.md).

## Hai quy tắc cốt lõi (ưu tiên khi khác nhau)

{{>r1}}

{{>r2}}

Đừng nêu % tiết kiệm khi chưa đo trên dữ liệu của chính người dùng.

## Bốn bậc model
Nhẹ: lặp lại, khối lượng lớn. Chuẩn: hằng ngày. Sâu: suy luận nhiều bước. Cao nhất: Sâu làm chưa được.

## Chọn theo công việc
{{>tasks}}

## Nâng / hạ bậc
- Nâng khi: sửa 2 lần vẫn cùng lỗi, sót ràng buộc, hoặc tự mâu thuẫn.
- Hạ khi: 5 task cùng loại đạt ngay, hoặc đã có plan và tiêu chí nghiệm thu.
{{>unsure}}

## Việc nhiều giai đoạn
Plan (Sâu) → triển khai (Chuẩn) → review (Sâu), mỗi pha subagent hoặc session mới, đọc file bàn giao. Plan chưa có tiêu chí nghiệm thu thì chưa bàn giao; plan sai thì quay lại pha plan.

## Khi làm
{{>brief}}
{{>parallel}}
{{>lanes}}
{{>commands}}
{{>thrift}}
{{>report}}

## Khi hết quota
{{>quota}}

## Cách trả lời khi được hỏi
- Nêu **Model** (và bậc; nhiều giai đoạn thì từng pha), **Lý do** 1 câu, **Khi nào đổi**, **Session** (giữ, mới, tóm tắt) kèm lệnh.
- Không rõ công cụ: trả theo bậc, kèm tên model của cả bốn.
- Hỏi compact, clear, xoá session: tra references/tools.md.
- Bảng quá 30 ngày thì tra lại nguồn.
<!-- @end -->

## references/models.md

<!-- @ref.models -->
<!-- Sinh từ rules/source.md, models.json và config/routing.json bằng scripts/build.mjs, đừng sửa tay. -->

# Model và giá

## Model của từng bậc theo công cụ
Kiểm tra ngày {{TIERS_DATE}}. Bảng ghi theo họ model, không ghi số phiên bản: chọn bản mới nhất của họ đó có trong model picker.

{{TIER_TABLE}}

Khi bảng không còn khớp:
- **Có bản mới của cùng họ:** dùng bản mới, không cần sửa skill.
- **Họ trong bảng không còn, hoặc có họ mới:** chọn tạm model cùng bậc, nói rõ là đã thay, đề nghị cập nhật skill. Xếp họ mới vào bậc nào là việc cần người duyệt.
- **Bảng quá 30 ngày, hoặc người hỏi nhắc model không có trong bảng:** tra được web thì đọc lại nguồn ở cuối file; nêu ngày kiểm tra và chỗ lệch. Không tra được thì nói rõ là chưa kiểm tra lại.
- **Không xác định được ngày hôm nay:** nêu ngày kiểm tra của bảng.

## Model + effort theo loại việc (Claude Code)
Mặc định của từng subagent và từ khoá đổi mặc định (`config/routing.json`; profile và cấu hình máy, dự án đè được).

{{ROUTING_TABLE}}

## Cách tính tiền theo công cụ
- **Claude Code:** theo gói thuê bao, hoặc theo token khi dùng API key.
- **Codex:** đăng nhập bằng ChatGPT thì tính bằng credit. {{codex.standard}} tốn ít credit mỗi token hơn {{codex.deep}}, {{codex.light}} rẻ nhất. Mức suy luận cao hơn tốn token hơn.
- **Cursor:** model của Cursor và Auto (gói cá nhân) trừ vào hạn mức tuần; model bên thứ ba tính theo giá API. Mỗi subagent tốn token riêng.
- **Antigravity:** hạn mức theo gói, theo tuần và theo 5 giờ, riêng cho model Gemini và cho model Claude/GPT. Xem bằng `/usage`.

### Giá model Claude (USD / 1M token)
Kiểm tra ngày {{PRICES_DATE}}. Giá gắn với đúng phiên bản trong bảng. Quá 30 ngày hoặc đã có phiên bản mới thì tra lại trang giá trước khi nêu con số.

{{PRICE_TABLE}}

- {{claude.top}}, {{claude.deep}}, {{claude.standard}}: không phụ thu long-context.
- Batch API giảm 50% cả input lẫn output.
- Prompt caching: ghi cache 5 phút = 1.25x input, 1 giờ = 2x input.

### Hai bẫy giá
Áp dụng khi trả theo token cho model Claude.
{{LONG_TRAPS}}
- **Cache hit của {{claude.top}} và {{claude.deep}}:** {{TOP_CACHE}} và {{DEEP_CACHE}}. Agent có context lớn được cache thì hai model chủ yếu chênh ở output ({{TOP_OUTPUT}} so với {{DEEP_OUTPUT}}): so theo lượng output, không theo giá input.

## Nguồn
- Claude: https://platform.claude.com/docs/en/about-claude/pricing
- Codex: https://developers.openai.com/codex/models
- Cursor: https://cursor.com/docs/models-and-pricing
- Antigravity: https://antigravity.google/docs/models
<!-- @end -->

<!-- @long.trap -->
- **Vách {{OVER}} của {{NAME}}:** prompt vượt {{OVER}} token (gồm cả đọc và ghi cache) thì cả request tính giá gấp {{RATIO}}. Router dùng {{NAME}} phải giữ tổng prompt dưới {{OVER}}.
<!-- @end -->

<!-- @cell.codex.top -->
GPT {{codex.deep}} với mức suy luận Extra High hoặc Max
<!-- @end -->

<!-- @suffix.antigravity.top -->
 với thinking High hoặc Extra
<!-- @end -->

## references/tools.md

<!-- @ref.tools -->
<!-- Sinh từ rules/source.md bằng scripts/build.mjs, đừng sửa tay. -->

# Công cụ và session

## Ghi chú theo công cụ
- **Claude Code:** đổi model bằng `/model`.
- **Codex:** đổi model bằng `/model`, mức suy luận bằng `/model --reasoning=<mức>` (Low, Medium, High, Extra High). Max cho model thêm thời gian suy luận. Ultra chia việc cho subagent song song, không phải bậc suy luận cao hơn.
- **Cursor:** {{cursor.light}} và {{cursor.standard}} là model của Cursor, trừ vào hạn mức tuần. Model Claude là bên thứ ba: có từ gói Premium, ẩn mặc định. Auto dùng cho việc bậc Nhẹ và Chuẩn; việc bậc Sâu thì chọn model cụ thể.
- **Antigravity:** {{antigravity.standard}} ghép một model lập kế hoạch (mặc định Gemini {{antigravity.top}}; chọn được {{antigravity.deep}} hoặc Claude {{claude.deep}}) với một model thực thi (mặc định Gemini {{antigravity.light}}; chọn được Claude {{claude.standard}}). Đổi model bằng `/model`, mức suy luận bằng `/effort`. Gói Free và Plus chỉ có {{antigravity.light}} trong các model ở bảng.

## Chuyển pha
- **Claude Code:** lập plan ở plan mode, ghi plan ra file, mở session mới để triển khai.
- **Codex:** `/plan`, rồi chọn "Yes, clear context and implement". `/review` dùng model của session, trừ khi đặt `review_model`.
- **Cursor:** Plan Mode (Shift+Tab), bấm "Save to workspace" để lưu plan làm file bàn giao.
- **Antigravity:** `/plan` tạo Implementation Plan để duyệt. {{antigravity.standard}} tự chuyển giữa model lập kế hoạch và thực thi, nên plan → code không cần tách session.

## Hệ thống agent nhiều tầng
1. Bậc Nhẹ phân loại intent, chọn tool.
2. Bậc Chuẩn xử lý task thông thường.
3. Bậc Sâu xử lý suy luận, code phức tạp, review.
4. Bậc Cao nhất chỉ cho trường hợp khó nhất.

Agent có nhiều tool (ví dụ nhiều MCP server):
- Định nghĩa mọi tool nằm trong prompt ở mọi lượt. Dùng tool search hoặc code mode để prompt của router gọn. Router là {{claude.light}} thì giữ prompt dưới vách giá (xem models.md).
- Viết code điều phối nhiều tool là việc triển khai: bậc Chuẩn.
- Code mode cần sandbox cách ly và khó duyệt từng thao tác ghi. Agent chỉ có vài tool thì không cần.

## Quản lý session và context
Mỗi lượt gửi lại toàn bộ hội thoại: session càng dài, lượt càng tốn và model càng dễ xao nhãng.

| Tình huống | Thao tác | Ghi chú |
|---|---|---|
| Cùng một việc, context còn dùng được | Tiếp tục | Dựng lại context thì tốn thời gian và token |
| Model vừa đi sai hướng | Quay lui trước lần thử hỏng, prompt lại kèm điều vừa học | Không sửa chồng lên lần hỏng |
| Giữa việc nhưng đầy log, khám phá đã cũ | Tóm tắt (compact) | Có mất mát; làm ở điểm nghỉ tự nhiên |
| Việc mới, không liên quan | Chat mới | Ghi ra file plan, quyết định, việc còn lại trước |
| Chuyển pha và đổi model | Chat mới, đọc file bàn giao | Không đổi model giữa session, trừ {{antigravity.standard}} |
| Bước sinh nhiều output trung gian, chỉ cần kết luận | Giao subagent | Có context và model riêng |
| Dữ liệu lớn, chỉ cần con số | Viết script, chỉ in kết quả | Dữ liệu thô không đi qua context |
| Chạy song song, hoặc thử hướng khác | Session song song hoặc fork | — |
| Đã xong, kết quả nằm trong commit hay tài liệu | Xoá session | Xoá ngay nếu lỡ dán secret; giữ nếu là nơi duy nhất ghi một quyết định |

| Thao tác | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Quay lui | `/rewind` hoặc Esc hai lần | Esc hai lần khi ô nhập trống | `/rewind` | `/rewind` (`/undo`) |
| Tóm tắt | `/compact <chỉ dẫn>` | `/compact` | `/summarize` (`/compress`) | `/compact` |
| Chat mới | `/clear` | `/new` hoặc `/clear` | `/clear` (`/new`) | `/clear` (`/new`) |
| Rẽ nhánh | `/fork` | `/fork` | `/fork` | `/fork` (`/branch`) |
| Mở lại session cũ | `/resume` | `/resume` | `/resume` | `/resume` (`/switch`) |
| Định nghĩa subagent | `.claude/agents/` | `.codex/agents/` | `.cursor/agents/` | `.agents/agents/` |

- Lệnh trong bảng là của bản CLI; bản IDE hoặc app có thể thiếu, khi đó dùng thao tác tương ứng trên giao diện.
- Chỉ Claude Code nhận chỉ dẫn giữ gì ngay trong lệnh tóm tắt. Công cụ khác: yêu cầu agent ghi quyết định và việc còn lại ra file trước.
- Subagent: Claude Code và Cursor đặt `model` trong file định nghĩa; Codex đặt `model` và `model_reasoning_effort` trong TOML. Codex và Cursor bỏ trống thì dùng model của session cha.
- Xoá session: Codex có `/delete` (vĩnh viễn) và `/archive`; công cụ khác xoá trên giao diện nếu có.
- Claude Code: mỗi model có cache riêng, đổi model giữa session thì lượt kế đọc lại hội thoại không có cache; `/rewind` giữ được cache. Cache hết hạn sau quãng nghỉ (5 phút hoặc 1 giờ): chỉ cần vài kết luận từ session cũ thì mở session mới kèm ghi chú bàn giao sẽ rẻ hơn.

## Riêng plugin token-rules
Claude Code có checker: `node lib/audit.mjs --days 14`, `node lib/simulate.mjs` (chạy trong thư mục plugin). Mốc: `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`, `TOKEN_RULES_CTX_HARD`.

## Nguồn
- Claude Code: https://code.claude.com/docs/en/prompt-caching và https://claude.com/blog/using-claude-code-session-management-and-1m-context
- Codex: https://developers.openai.com/codex/cli/slash-commands
- Cursor: https://cursor.com/docs/cli/reference/slash-commands.md
- Antigravity: https://www.antigravity.google/docs/cli/reference
<!-- @end -->

## Mẫu AGENTS.md cho dự án

<!-- @template -->
<!-- Mẫu sinh từ plugin token-rules (rules/source.md và models.json). -->
# Quy tắc làm việc cho AI agent

> File gốc dùng chung cho mọi công cụ (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Phần quy tắc chung chỉ sửa ở đây; model cụ thể theo tài khoản đặt trong file riêng của từng công cụ.

## Phân tầng model

{{TIER_TABLE}}

> Tên họ model, kiểm tra ngày {{TIERS_DATE}}: chọn bản mới nhất trong model picker. Model thật của từng subagent: Claude Code do plugin token-rules đặt; công cụ khác nằm trong file cấu hình riêng (`.codex/agents/`, `.cursor/agents/`…).

## Tự chọn model (định tuyến)

Với mỗi yêu cầu, tự phân loại rồi giao đúng vai. Không hỏi người dùng nên dùng model nào.

{{>tasks}}

{{>brief}}
{{>unsure}}

## Chạy song song

{{>parallel}}

## Chia session & lane (task lớn)

{{>lanes}}
- Phase trong cùng lane phải độc lập; session con nhận brief, xong báo về: file đã đổi, verifier, việc còn lại.

## Khi model hết quota

{{>quota}}

## Báo cáo

{{>report}}

## Lệnh và tiết kiệm token

{{>commands}}
{{>thrift}}
<!-- @end -->

## Rule Antigravity (mẫu .agents/rules/agents.md)

<!-- @template.antigravity -->
---
trigger: always_on
---
<!-- Mẫu sinh từ plugin token-rules (rules/source.md và models.json). -->

# Quy tắc làm việc cho AI agent

> Rule riêng cho Antigravity. Các mục chung giống AGENTS.md (cùng một nguồn của plugin token-rules), không cần chép tay giữa hai file.

## Model theo bậc trong Antigravity

| Bậc | Dùng cho | Chọn trong Model Picker |
|---|---|---|
| Nhẹ | Tìm code, đọc log, chạy test, phân loại | {{AG_LIGHT}} |
| Chuẩn | Code + test theo brief, tài liệu | {{AG_STANDARD}} |
| Sâu | Plan, kiến trúc, debug khó, review trước merge | {{AG_DEEP}} |
| Cao nhất | Chỉ khi bậc Sâu bế tắc, báo người dùng trước | {{AG_TOP}} |

Kiểm tra ngày {{TIERS_DATE}}: chọn bản mới nhất của họ đó trong model picker. Model chat mặc định: bậc Chuẩn.

## Tự chọn model (định tuyến)

Với mỗi yêu cầu, tự phân loại rồi giao đúng vai. Không hỏi người dùng nên dùng model nào.

{{>tasks}}

{{>brief}}
{{>unsure}}

## Chạy song song

{{>parallel}}

## Chia session & lane (task lớn)

{{>lanes}}

## Khi model hết quota

{{>quota}}
- Cần đổi model thì ghi `→ Nên đổi sang [model]: lý do` ở đầu câu trả lời rồi chờ người dùng đổi.

## Báo cáo

{{>report}}

## Lệnh và tiết kiệm token

{{>commands}}
{{>thrift}}

## Riêng cho Antigravity

- Subagent trong `.agents/agents/` của dự án hoặc cấp user `~/.gemini/config/agents/` (cài bằng prompt mục 3 của bộ mẫu): `code-finder` (model: flash), `architect` + `reviewer` (model: inherit).
  `architect` + `reviewer` dùng `model: inherit` (chạy theo model đang chọn ở picker): tầng `pro` thực tế ra
  `gemini-3.8-flash-tiered`, còn ghi đích danh tên model thì Antigravity bỏ qua cả subagent (đã thử 06/11/2026).
- Việc cần model bậc Sâu (plan kiến trúc nhiều file, review trước merge, audit, bug khó): trước khi làm, đưa người
  dùng chọn 1 trong 2 cách:
  1. **Đổi picker:** ghi `→ Nên đổi sang Gemini {{antigravity.deep}} (hoặc Claude {{claude.deep}}) ở picker: lý do`, chờ đổi rồi giao
     `architect`/`reviewer`. Xong việc **luôn** nhắc: `→ Đổi picker về model bậc Chuẩn`.
  2. **Chuyển sang Claude Code** (có plugin token-rules thì `token-rules:architect`/`reviewer` chạy sẵn bậc Sâu): viết
     handoff ngắn trong một khối code để người dùng dán sang (mục tiêu, file/thư mục liên quan, đã tìm được gì, việc
     cần làm, điều kiện xong) rồi dừng.
- Chỉ ghi `→ [architect / reviewer / code-finder]` khi thật sự đã gọi `invoke_subagent`. Subagent không có trong
  danh sách hoặc gọi lỗi thì ghi `→ tự làm (không gọi được [tên])` để người dùng biết model nào đang làm.
  Không có `implementer` riêng: phần code do agent chính làm.
  Docs ghi custom subagent chạy ở App và CLI; bản IDE chưa chắc nhận. Không gọi được subagent thì khi cần bậc khác
  model đang dùng, ghi `→ Nên đổi sang [model]: lý do` và chờ người dùng đổi.
- Quy trình lặp lại dùng workflow: `/plan`, `/implement`, `/review` (trong `.agents/workflows/`).
<!-- @end -->

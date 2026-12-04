---
name: "model-selection-rule"
description: "Chọn model theo loại công việc (plan, code, review, debug, routing, agent) và quyết định compact, clear, tạo hay xoá session. Dùng được trong Claude Code, Codex, Cursor và Antigravity."
---

# Quy tắc chọn model

Dùng skill này khi cần chọn model cho một task, một subagent, hoặc khi thiết kế hệ thống agent nhiều tầng. Cũng dùng khi cần quyết định tiếp tục, compact, clear, tạo hay xoá session.

Quy tắc viết theo bậc model, không theo nhà cung cấp, nên dùng được trong Claude Code, Codex, Cursor và Antigravity. Trước khi trả lời, xác định công cụ đang chạy và dùng tên model, tên lệnh của công cụ đó.

<!-- Không viết ký hiệu đô-la liền với chữ số trong file này: trong Claude Code, khi skill được gọi kèm tham số, chuỗi đó bị thay bằng từ trong tham số. Ghi "8 USD" thay vì ký hiệu. -->

## Hai quy tắc cốt lõi (ưu tiên hơn các mục dưới khi khác nhau)

Áp dụng cho mọi công cụ. "Chuẩn", "Sâu", "Cao nhất" là bậc model; tên model của từng công cụ xem bảng "Model của từng bậc theo công cụ", tên lệnh xem mục "Quản lý session và context".

**R1. Một session, một kết quả.**
- Đầu session ghi 1 dòng: `🎯 Kết quả: … · Ngân sách: …`. Người dùng không nêu thì tự đề xuất. Ngân sách tính theo đơn vị công cụ cho xem được (tiền, credit, % hạn mức); mặc định 10 USD quy đổi.
- Chỉ làm việc phục vụ kết quả đó. Gặp việc lệch (việc mới, đào sâu ngoài phạm vi, spike phát sinh) thì dừng,
  nói 1 dòng `⚠ Lệch: X. Đáng làm nhất bây giờ: Y`, đề xuất session mới cho X. Người dùng quyết, không tự làm tiếp.
- Session chạm ngân sách hoặc context khoảng 150K (có hook thì hook nhắc, không có thì tự ước lượng): chốt kết quả,
  ghi bàn giao ra file (đã làm, còn gì, file đang sửa), đề xuất session mới.
- Xong kết quả (đã kiểm tra, đã commit): đề xuất session mới cho việc kế tiếp.

**R2. Model bậc Chuẩn làm, model bậc Sâu nghĩ.**
- Mặc định bậc Chuẩn. Bậc Sâu chỉ cho plan/kiến trúc, review trước merge, debug bế tắc (sửa 2 lần chưa được),
  ghi lý do 1 dòng, xong quay về bậc Chuẩn. Session đang ở bậc Sâu mà chỉ còn triển khai thì nhắc người dùng đổi model
  (lệnh đổi model hoặc model picker của công cụ đang chạy).
- Bậc Cao nhất chỉ khi bậc Sâu bế tắc, và báo người dùng trước vì đắt hơn.

Mốc 10 USD và 150K là điểm xuất phát, không phải số đúng cho mọi người: xem mức dùng thật bằng công cụ đang chạy rồi chỉnh, và đo lại sau khoảng hai tuần.
Đừng nêu con số phần trăm tiết kiệm khi chưa đo trên dữ liệu của chính người dùng.

Riêng Claude Code, plugin `token-rules` có hook nhắc và checker: `node lib/audit.mjs --days 14`, `node lib/simulate.mjs` (chạy trong thư mục plugin),
đổi mốc bằng `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`, `TOKEN_RULES_CTX_HARD`. Công cụ khác chưa có hai phần này.

## Bốn bậc model
| Bậc | Dùng cho |
|---|---|
| Nhẹ | Việc lặp lại, khối lượng lớn, biết rõ kết quả đúng trông thế nào |
| Chuẩn | Mặc định cho việc hằng ngày |
| Sâu | Việc cần suy luận nhiều bước, nhiều ràng buộc |
| Cao nhất | Việc bậc Sâu làm chưa được (có tín hiệu nâng ở mục "Tín hiệu nâng / hạ bậc") |

## Model của từng bậc theo công cụ
Kiểm tra ngày 28/11/2026. Bảng ghi theo họ model, không ghi số phiên bản: chọn bản mới nhất của họ đó có trong model picker của công cụ đang chạy.

| Bậc | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Nhẹ | Haiku | GPT Luna | Composer hoặc Haiku | Gemini Hydrogen |
| Chuẩn | Sonnet | GPT Sol | Grok hoặc Sonnet | Orchestrator hoặc Claude Sonnet |
| Sâu | Opus | GPT Astra | Opus | Gemini Carbon hoặc Claude Opus |
| Cao nhất | Fable | GPT Astra với mức suy luận Extra High hoặc Max | Fable | Gemini Neon với thinking High hoặc Extra |

Phiên bản thấy lúc kiểm tra, chỉ để đối chiếu: Haiku 5.5, Sonnet 5.5, Opus 5.5, Fable 5.2; GPT-6 Luna, GPT-6.2 Sol, GPT-6.2 Astra; Composer 2.5, Grok 4.7; Gemini 4 Hydrogen, Carbon, Neon.

Khi bảng không còn khớp:
- **Có bản mới của cùng họ** (số phiên bản lớn hơn): dùng bản mới, không cần sửa skill.
- **Họ model trong bảng không còn, hoặc công cụ có họ model mới:** chọn tạm model cùng bậc theo mô tả ở mục "Bốn bậc model", nói rõ là đã thay, và đề nghị người dùng cập nhật skill. Xếp một họ mới vào bậc nào là việc cần người duyệt.
- **Bảng đã quá 30 ngày kể từ ngày kiểm tra, hoặc người hỏi nhắc tới model không có trong bảng:** nếu công cụ tra được web thì đọc lại nguồn ở cuối file trước khi trả lời. Trong câu trả lời, thêm một dòng nêu ngày kiểm tra của bảng và những chỗ đã lệch. Không tra được web thì vẫn trả lời theo bảng và nói rõ là chưa kiểm tra lại.
- **Không xác định được ngày hôm nay:** nêu ngày kiểm tra của bảng trong câu trả lời.

Ghi chú theo công cụ:

- **Claude Code:** đổi model bằng `/model`.
- **Codex:** đổi model bằng `/model`, đổi mức suy luận bằng `/model --reasoning=<mức>` (Low, Medium, High, Extra High). Max cho model thêm thời gian suy luận trên một việc. Ultra chia việc cho subagent chạy song song, không phải bậc suy luận cao hơn; chỉ dùng khi việc chia được thành các phần độc lập.
- **Cursor:** Composer và Grok là model của Cursor, trừ vào hạn mức tuần của gói. Model Claude là model bên thứ ba: có từ gói Premium, ẩn mặc định, tính theo giá API. Auto tự chọn model; dùng cho việc bậc Nhẹ và Chuẩn, còn việc bậc Sâu thì chọn model cụ thể. Tài liệu Cursor không khuyến nghị model theo loại việc, nên Composer và Grok được xếp bậc theo giá.
- **Antigravity:** Orchestrator ghép một model lập kế hoạch (mặc định Gemini Neon; chọn được Carbon hoặc Claude Opus) với một model thực thi (mặc định Gemini Hydrogen; chọn được Claude Sonnet) trong cùng hội thoại. Đổi model bằng `/model`, đổi mức suy luận bằng `/effort`. Gói Free và Plus chỉ có Hydrogen trong các model ở bảng. Tài liệu không xếp hạng Neon so với Carbon; thứ tự trong bảng dựa trên việc Neon đứng đầu model picker và có mức thinking Extra.

## Bảng chọn theo công việc
| Công việc | Bậc chính | Khi nào nâng/hạ |
|---|---|---|
| Lên kế hoạch, thiết kế kiến trúc, phân tích BA | Sâu | Bài toán rất khó hoặc mơ hồ → Cao nhất |
| Triển khai code hằng ngày | Chuẩn | Task dài, refactor lớn → Sâu |
| Review code, review thiết kế | Sâu | Diff nhỏ, review nhanh → Chuẩn |
| Debug khó, tìm root cause | Sâu | Bế tắc → Cao nhất |
| Viết tài liệu, tóm tắt, email | Chuẩn | — |
| Phân loại, trích xuất, routing intent, gắn tag | Nhẹ | Kết quả sai nhiều → Chuẩn |
| Agent tự chạy lâu nhiều giờ | Sâu | Nhánh suy luận sâu nhất → Cao nhất |

## Tín hiệu nâng / hạ bậc
Chỉ đổi bậc khi có tín hiệu quan sát được. Các từ "bế tắc", "sai nhiều", "chưa đạt" trong skill này nghĩa là có ít nhất một tín hiệu nâng dưới đây.

**Nâng một bậc khi:**
- Sửa 2 lần liên tiếp mà vẫn gặp cùng một lỗi.
- Kết quả bỏ sót ràng buộc hoặc yêu cầu đã nêu rõ trong đề bài.
- Kết quả tự mâu thuẫn.

**Hạ một bậc khi:**
- 5 task cùng loại liên tiếp đạt ngay lần đầu, không cần sửa.
- Việc đã có plan chi tiết và tiêu chí nghiệm thu, chỉ còn thực thi.

## Việc nhiều giai đoạn
Đơn vị chọn model là giai đoạn, không phải cả task. Việc có nhiều pha (ví dụ làm một feature mới) thì trả về chuỗi model kèm điểm bàn giao:

| Giai đoạn | Bậc | Bàn giao sang pha sau |
|---|---|---|
| Lên kế hoạch | Sâu | Plan viết thành file: phạm vi, các bước, file bị ảnh hưởng, tiêu chí nghiệm thu |
| Triển khai | Chuẩn | Code và kết quả test theo tiêu chí nghiệm thu |
| Review | Sâu | Danh sách lỗi đối chiếu với plan; lỗi cần sửa trả về pha triển khai |

- Plan chưa có tiêu chí nghiệm thu thì chưa bàn giao cho pha triển khai.
- Pha triển khai phát hiện plan sai: quay lại pha lên kế hoạch, không để model triển khai tự sửa plan.
- Mỗi pha đổi model thì chạy ở session mới hoặc subagent, đọc file bàn giao của pha trước (xem "Quản lý session và context").

Cách chuyển pha theo công cụ:
- **Claude Code:** lập plan ở plan mode, ghi plan ra file, rồi mở session mới cho pha triển khai.
- **Codex:** `/plan`, sau đó chọn "Yes, clear context and implement" để mở chat mới kèm plan. `/review` dùng model của session, trừ khi đặt `review_model`.
- **Cursor:** Plan Mode (Shift+Tab) tạo plan dạng markdown; bấm "Save to workspace" để lưu plan vào repo làm file bàn giao.
- **Antigravity:** `/plan` tạo Implementation Plan để duyệt. Orchestrator tự chuyển giữa model lập kế hoạch và model thực thi trong một hội thoại, nên plan → code không cần tách session.

## Hệ thống agent nhiều tầng
1. Bậc Nhẹ phân loại intent / chọn tool.
2. Bậc Chuẩn xử lý task thông thường.
3. Bậc Sâu xử lý phần cần suy luận, code phức tạp, review.
4. Bậc Cao nhất chỉ cho trường hợp khó nhất.

Khi agent có nhiều tool (ví dụ nối nhiều MCP server):
- Định nghĩa của mọi tool nằm trong prompt ở mọi lượt. Dùng tool search (chỉ nạp định nghĩa tool khi cần) hoặc code mode (model viết code gọi tool trong sandbox, chỉ kết quả cuối quay về context) để prompt của router gọn. Router là Haiku thì phải giữ prompt dưới vách 100K (xem "Hai bẫy giá").
- Bước viết code điều phối nhiều tool là việc triển khai code: dùng bậc Chuẩn. Bậc Nhẹ chỉ giữ vai trò phân loại intent và chọn tool đơn lẻ.
- Code mode cần sandbox cách ly và khó duyệt từng thao tác ghi dữ liệu. Agent chỉ có vài tool, mỗi lượt gọi một tool, thì không cần.

## Lưu ý chi phí
Cách tính theo công cụ:
- **Claude Code:** theo gói thuê bao, hoặc theo token khi dùng API key.
- **Codex:** đăng nhập bằng ChatGPT thì tính bằng credit của gói. Sol tốn ít credit mỗi token hơn Astra, Luna rẻ nhất. Mức suy luận cao hơn thì tốn token hơn.
- **Cursor:** model của Cursor và Auto (trên gói cá nhân) trừ vào hạn mức tuần; model bên thứ ba tính theo giá API niêm yết. Mỗi subagent tốn token riêng: 5 subagent chạy song song tốn khoảng 5 lần một agent.
- **Antigravity:** hạn mức theo gói, tính theo tuần và theo 5 giờ, riêng cho model Gemini và riêng cho model Claude/GPT. Xem bằng `/usage`.

### Giá model Claude (USD / 1M token)
Kiểm tra ngày 23/11/2026. Giá gắn với đúng phiên bản ghi trong bảng. Đã quá 30 ngày, hoặc đã có phiên bản mới, thì tra lại trang giá trước khi nêu con số.

| Model | Input | Output | Cache hit |
|---|---|---|---|
| Fable 5.2 | 8 USD | 40 USD | 0.20 USD |
| Opus 5.5 | 4 USD | 20 USD | 0.20 USD |
| Sonnet 5.5 | 2 USD | 10 USD | 0.10 USD |
| Haiku 5.5 (prompt ≤100K) | 0.10 USD | 0.50 USD | 0.01 USD |
| Haiku 5.5 (prompt >100K) | 0.50 USD | 2.50 USD | 0.05 USD |

- Fable/Opus/Sonnet: không phụ thu long-context (1M context cùng giá).
- Batch API giảm 50% cả input lẫn output.
- Prompt caching: ghi cache 5 phút = 1.25x input, 1 giờ = 2x input. Dùng cho system prompt và context lặp lại.

### Hai bẫy giá
Áp dụng khi trả theo token cho model Claude.
- **Vách 100K của Haiku:** prompt vượt 100K token thì cả request tính giá gấp 5. Độ dài prompt tính trên toàn bộ input, kể cả token đọc và ghi cache. Router dùng Haiku phải giữ tổng prompt (system prompt + danh sách tool + lịch sử) dưới 100K.
- **Cache hit của Fable bằng Opus (0.20 USD):** với agent có context lớn được cache, hai model gần như chỉ còn chênh ở output (40 USD so với 20 USD). Khi cân nhắc Fable cho agent kiểu này, so theo lượng output, không so theo giá input.

## Quản lý session và context
Mỗi lượt gửi lại toàn bộ hội thoại. Session càng dài thì mỗi lượt càng tốn, và model càng dễ bị nội dung cũ làm xao nhãng (context rot). Chọn thao tác theo tình huống, rồi tra tên lệnh ở bảng thứ hai:

| Tình huống | Thao tác | Ghi chú |
|---|---|---|
| Vẫn cùng một việc, context còn dùng được | Tiếp tục session | Dựng lại context đã có thì tốn thời gian và token |
| Model vừa đi sai hướng | Quay lui về trước lần thử hỏng, rồi prompt lại kèm điều vừa học được | Không sửa chồng lên lần thử hỏng |
| Còn giữa việc nhưng session đầy log debug hoặc phần khám phá đã cũ | Tóm tắt (compact) | Tóm tắt có mất mát. Làm ở điểm nghỉ tự nhiên (xong một pha), không chờ công cụ tự tóm tắt giữa việc |
| Bắt đầu việc mới, không liên quan việc cũ | Chat mới | Trước đó ghi ra file những gì cần mang theo: plan, quyết định, việc còn lại |
| Chuyển pha và đổi model (plan → code → review) | Chat mới, đọc file bàn giao của pha trước | Không đổi model giữa session, trừ Orchestrator của Antigravity |
| Một bước sinh nhiều output trung gian, chỉ cần kết luận | Giao cho subagent | Subagent có context riêng và đặt được model riêng |
| Cần xử lý dữ liệu lớn (log, kết quả query, nhiều file) mà chỉ cần con số hoặc kết luận | Cho model viết script xử lý, chỉ in ra kết quả cuối | Dữ liệu thô không đi qua context. Cùng nguyên tắc với code mode |
| Cần chạy song song, hoặc muốn thử hướng khác mà vẫn giữ session cũ | Mở thêm session song song, hoặc rẽ nhánh (fork) | — |
| Session đã xong, kết quả đã nằm trong commit, file hoặc tài liệu | Xoá session | Xoá ngay nếu lỡ dán secret hoặc dữ liệu khách hàng. Không xoá khi session là nơi duy nhất còn ghi một quyết định |

| Thao tác | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Quay lui | `/rewind` hoặc Esc hai lần | Esc hai lần khi ô nhập trống: sửa tin nhắn trước và rẽ nhánh từ đó | `/rewind` | `/rewind` (`/undo`) |
| Tóm tắt | `/compact <chỉ dẫn>` | `/compact` | `/summarize` (`/compress`) | `/compact` |
| Chat mới | `/clear` | `/new` hoặc `/clear` | `/clear` (`/new`) | `/clear` (`/new`) |
| Rẽ nhánh | `/fork` | `/fork` | `/fork` | `/fork` (`/branch`) |
| Mở lại session cũ | `/resume` | `/resume` | `/resume` | `/resume` (`/switch`) |
| Định nghĩa subagent | `.claude/agents/` | `.codex/agents/` | `.cursor/agents/` | `.agents/agents/` |

- Lệnh trong bảng là lệnh của bản CLI. Bản IDE hoặc app có thể thiếu một số lệnh; khi đó dùng thao tác tương ứng trên giao diện.
- Chỉ Claude Code nhận chỉ dẫn giữ gì, bỏ gì ngay trong lệnh tóm tắt, ví dụ `/compact giữ quyết định thiết kế và danh sách việc còn lại, bỏ phần debug test`. Ở công cụ khác, trước khi tóm tắt hãy yêu cầu agent ghi các quyết định và việc còn lại ra file.
- Model của subagent: Claude Code và Cursor đặt trường `model` trong file định nghĩa; Codex đặt `model` và `model_reasoning_effort` trong file TOML. Ở Codex và Cursor, bỏ trống thì subagent dùng model của session cha.
- Xoá session: Codex có `/delete` (xoá vĩnh viễn) và `/archive` (cất đi, giữ transcript). Chưa thấy lệnh xoá trong tài liệu đã kiểm tra của ba công cụ còn lại; xoá từ danh sách hội thoại trên giao diện nếu có.
- Chọn model ngay đầu session; cần model khác cho một bước thì dùng subagent hoặc chat mới.
- Riêng Claude Code: mỗi model có cache riêng, nên đổi model giữa session thì lượt kế tiếp đọc lại toàn bộ hội thoại mà không có cache hit; quay lui bằng `/rewind` thì giữ được cache. Cache hết hạn sau một quãng nghỉ (5 phút hoặc 1 giờ tuỳ cách thanh toán): quay lại một session dài sau khi nghỉ lâu thì lượt đầu, và cả `/compact`, phải xử lý lại toàn bộ lịch sử. Nếu chỉ cần vài kết luận từ session đó, mở session mới kèm ghi chú bàn giao sẽ rẻ hơn.

## Cách áp dụng
- Khi nhận task: xác định công cụ đang chạy → xác định loại công việc → tra bảng lấy bậc → kiểm tra bảng model còn hạn không (mục "Model của từng bậc theo công cụ") → đổi bậc sang model của công cụ đó → trả lời theo mẫu:
  - **Model:** <họ model trong công cụ đang dùng, kèm số phiên bản nếu biết chắc đó là bản mới nhất> và bậc của nó (việc nhiều giai đoạn: chuỗi model theo từng pha)
  - **Lý do:** 1 câu, gắn với loại công việc trong bảng
  - **Khi nào đổi:** tín hiệu nâng/hạ cụ thể cho task này
  - **Session:** làm ở session hiện tại, chat mới, hay cần tóm tắt trước; dùng đúng tên lệnh của công cụ đang chạy
- Không xác định được công cụ đang chạy và người hỏi không nêu: trả lời theo bậc, kèm tên model của cả bốn công cụ.
- Không chắc nên chọn bậc nào thì xét lỗi lộ ra nhanh hay chậm:
  - Lỗi lộ ra ngay (code có test, phân loại có nhãn, kết quả nhìn là biết đúng sai): chọn bậc thấp hơn trước, nâng khi có tín hiệu.
  - Lỗi lộ ra muộn (plan, kiến trúc, phân tích BA, review): chọn bậc cao ngay từ đầu, vì sai ở đây kéo theo sai ở mọi bước sau.
- Khi được hỏi nên compact, clear, tạo hay xoá session: xác định tình huống → tra bảng "Quản lý session và context" → trả lời thao tác, tên lệnh của công cụ đang chạy, lý do 1 câu, và việc cần làm trước (ví dụ ghi plan ra file).
- Model, giá và lệnh thay đổi nhanh. Khi cần con số hoặc tên chính xác, kiểm tra lại nguồn:
  - Claude: https://platform.claude.com/docs/en/about-claude/pricing, https://code.claude.com/docs/en/prompt-caching và https://claude.com/blog/using-claude-code-session-management-and-1m-context
  - Codex: https://developers.openai.com/codex/models và https://developers.openai.com/codex/cli/slash-commands
  - Cursor: https://cursor.com/docs/models-and-pricing và https://cursor.com/docs/cli/reference/slash-commands.md
  - Antigravity: https://antigravity.google/docs/models và https://www.antigravity.google/docs/cli/reference

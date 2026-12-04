<!-- Sinh từ rules/source.md, models.json và config/routing.json bằng scripts/build.mjs, đừng sửa tay. -->

# Model và giá

## Model của từng bậc theo công cụ
Kiểm tra ngày 28/11/2026. Bảng ghi theo họ model, không ghi số phiên bản: chọn bản mới nhất của họ đó có trong model picker.

| Bậc | Claude Code | Codex | Cursor | Antigravity |
| --- | --- | --- | --- | --- |
| Nhẹ | Haiku | GPT Luna | Composer hoặc Haiku | Gemini Hydrogen |
| Chuẩn | Sonnet | GPT Sol | Grok hoặc Sonnet | Orchestrator hoặc Claude Sonnet |
| Sâu | Opus | GPT Astra | Opus | Gemini Carbon hoặc Claude Opus |
| Cao nhất | Fable | GPT Astra với mức suy luận Extra High hoặc Max | Fable | Gemini Neon với thinking High hoặc Extra |

Khi bảng không còn khớp:
- **Có bản mới của cùng họ:** dùng bản mới, không cần sửa skill.
- **Họ trong bảng không còn, hoặc có họ mới:** chọn tạm model cùng bậc, nói rõ là đã thay, đề nghị cập nhật skill. Xếp họ mới vào bậc nào là việc cần người duyệt.
- **Bảng quá 30 ngày, hoặc người hỏi nhắc model không có trong bảng:** tra được web thì đọc lại nguồn ở cuối file; nêu ngày kiểm tra và chỗ lệch. Không tra được thì nói rõ là chưa kiểm tra lại.
- **Không xác định được ngày hôm nay:** nêu ngày kiểm tra của bảng.

## Model + effort theo loại việc (Claude Code)
Mặc định của từng subagent và từ khoá đổi mặc định (`config/routing.json`; profile và cấu hình máy, dự án đè được).

| Vai | Mặc định | Đổi theo từ khoá |
| --- | --- | --- |
| code-finder | haiku/low | sonnet/medium: log dài, nhiều file, đối chiếu, so sánh nhiều chỗ |
| implementer | sonnet/medium | haiku/low: đổi tên, rename, format, typo, sửa chính tả, thêm comment, sửa 1 dòng, sửa vài dòng, bump version, cập nhật README · sonnet/high: bug chưa rõ nguyên nhân, race condition, concurrency, đồng bộ, bảo mật, security, migration, nhiều file, hiệu năng, performance, thuật toán · opus/high: refactor lớn |
| architect | opus/high | opus/xhigh: kiến trúc lớn, audit, bảo mật, security, đã sửa 2 lần, debug khó, thiết kế hệ thống · opus/high: phân tích BA, root cause, tìm root cause |
| reviewer | opus/high | sonnet/medium: diff nhỏ, sửa nhỏ, review nhanh, docs, tài liệu · opus/xhigh: bảo mật, security, audit, trước release, thanh toán, payment, kiến trúc, architecture |

## Cách tính tiền theo công cụ
- **Claude Code:** theo gói thuê bao, hoặc theo token khi dùng API key.
- **Codex:** đăng nhập bằng ChatGPT thì tính bằng credit. Sol tốn ít credit mỗi token hơn Astra, Luna rẻ nhất. Mức suy luận cao hơn tốn token hơn.
- **Cursor:** model của Cursor và Auto (gói cá nhân) trừ vào hạn mức tuần; model bên thứ ba tính theo giá API. Mỗi subagent tốn token riêng.
- **Antigravity:** hạn mức theo gói, theo tuần và theo 5 giờ, riêng cho model Gemini và cho model Claude/GPT. Xem bằng `/usage`.

### Giá model Claude (USD / 1M token)
Kiểm tra ngày 03/12/2026. Giá gắn với đúng phiên bản trong bảng. Quá 30 ngày hoặc đã có phiên bản mới thì tra lại trang giá trước khi nêu con số.

| Model | Input | Output | Cache hit |
| --- | --- | --- | --- |
| Fable 5.2 | 8 USD | 40 USD | 0.20 USD |
| Opus 5.5 | 4 USD | 20 USD | 0.20 USD |
| Sonnet 5.5 | 2 USD | 10 USD | 0.10 USD |
| Haiku 5.5 (prompt ≤100K) | 0.10 USD | 0.50 USD | 0.01 USD |
| Haiku 5.5 (prompt >100K) | 0.50 USD | 2.50 USD | 0.05 USD |

- Fable, Opus, Sonnet: không phụ thu long-context.
- Batch API giảm 50% cả input lẫn output.
- Prompt caching: ghi cache 5 phút = 1.25x input, 1 giờ = 2x input.

### Hai bẫy giá
Áp dụng khi trả theo token cho model Claude.
- **Vách 100K của Haiku:** prompt vượt 100K token (gồm cả đọc và ghi cache) thì cả request tính giá gấp 5. Router dùng Haiku phải giữ tổng prompt dưới 100K.
- **Cache hit của Fable và Opus:** 0.20 USD và 0.20 USD. Agent có context lớn được cache thì hai model chủ yếu chênh ở output (40 USD so với 20 USD): so theo lượng output, không theo giá input.

## Nguồn
- Claude: https://platform.claude.com/docs/en/about-claude/pricing
- Codex: https://developers.openai.com/codex/models
- Cursor: https://cursor.com/docs/models-and-pricing
- Antigravity: https://antigravity.google/docs/models

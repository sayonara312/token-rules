<!-- Sinh từ rules/source.md bằng scripts/build.mjs, đừng sửa tay. -->

# Công cụ và session

## Ghi chú theo công cụ
- **Claude Code:** đổi model bằng `/model`.
- **Codex:** đổi model bằng `/model`, mức suy luận bằng `/model --reasoning=<mức>` (Low, Medium, High, Extra High). Max cho model thêm thời gian suy luận. Ultra chia việc cho subagent song song, không phải bậc suy luận cao hơn.
- **Cursor:** Composer và Grok là model của Cursor, trừ vào hạn mức tuần. Model Claude là bên thứ ba: có từ gói Premium, ẩn mặc định. Auto dùng cho việc bậc Nhẹ và Chuẩn; việc bậc Sâu thì chọn model cụ thể.
- **Antigravity:** Orchestrator ghép một model lập kế hoạch (mặc định Gemini Neon; chọn được Carbon hoặc Claude Opus) với một model thực thi (mặc định Gemini Hydrogen; chọn được Claude Sonnet). Đổi model bằng `/model`, mức suy luận bằng `/effort`. Gói Free và Plus chỉ có Hydrogen trong các model ở bảng.

## Chuyển pha
- **Claude Code:** lập plan ở plan mode, ghi plan ra file, mở session mới để triển khai.
- **Codex:** `/plan`, rồi chọn "Yes, clear context and implement". `/review` dùng model của session, trừ khi đặt `review_model`.
- **Cursor:** Plan Mode (Shift+Tab), bấm "Save to workspace" để lưu plan làm file bàn giao.
- **Antigravity:** `/plan` tạo Implementation Plan để duyệt. Orchestrator tự chuyển giữa model lập kế hoạch và thực thi, nên plan → code không cần tách session.

## Hệ thống agent nhiều tầng
1. Bậc Nhẹ phân loại intent, chọn tool.
2. Bậc Chuẩn xử lý task thông thường.
3. Bậc Sâu xử lý suy luận, code phức tạp, review.
4. Bậc Cao nhất chỉ cho trường hợp khó nhất.

Agent có nhiều tool (ví dụ nhiều MCP server):
- Định nghĩa mọi tool nằm trong prompt ở mọi lượt. Dùng tool search hoặc code mode để prompt của router gọn. Router là Haiku thì giữ prompt dưới vách giá (xem models.md).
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
| Chuyển pha và đổi model | Chat mới, đọc file bàn giao | Không đổi model giữa session, trừ Orchestrator |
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

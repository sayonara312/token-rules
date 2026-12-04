---
trigger: always_on
---

# Quy tắc làm việc cho AI agent

> Rule riêng cho Antigravity. Phần quy tắc chung chép từ AGENTS.md — khi sửa AGENTS.md, chép lại các mục từ "Tự chọn model" trở xuống. Bảng model gói Pro chỉ sửa ở file này.

## Phân tầng model — gói Pro trong Antigravity

| Tầng | Dùng cho | Chọn trong Model Picker | Chiến lược |
|------|----------|-------------------------|------------|
| **Điều phối** | Plan, kiến trúc, debug khó, review trước merge | **Claude Opus 5.5** (Medium) — mặc định<br>**Gemini 4 Argon** (Medium) — dự phòng | Ưu tiên Claude Opus 5.5. Chỉ dùng Gemini 4 Argon khi bug rất khó hoặc duyệt kiến trúc lớn (quota tuần thấp). |
| **Triển khai** | Viết code + test theo brief đã chốt | **Gemini 3.8 Flash** (Medium) — mặc định<br>**Claude Sonnet 5.5** (Medium) | Gemini 3.8 Flash cho code & test hằng ngày. Logic/thuật toán khó → Claude Sonnet 5.5. |
| **Phụ trợ** | Tìm code, đọc log, chạy test, phân loại lỗi | **Gemini 3.8 Flash** hoặc **GPT-OSS 120B** (Medium) | Tra cứu nhanh, không dùng model cao cấp. |

**Model chat mặc định:** Gemini 3.8 Flash.

Quy tắc quota (không ghi phần trăm vì quota reset hằng tuần):
- Không bật Gemini 4 Argon thường trực.
- Khi model sắp chạm hạn mức (Antigravity báo), chuyển sang lựa chọn còn lại cùng tầng.
- Xem quota hiện tại trong phần cài đặt tài khoản của Antigravity trước các phiên làm việc dài.

## Tự chọn model (định tuyến)

Với **mỗi yêu cầu**, trước khi làm, tự phân loại rồi giao đúng subagent. Không hỏi người dùng nên dùng model nào.

| Nếu yêu cầu là… | Giao cho | Tầng model |
|---|---|---|
| Tìm file/hàm, "X nằm đâu", đọc log, chạy test, tóm tắt lỗi | `code-finder` | Phụ trợ (Gemini 3.8 Flash / GPT-OSS 120B) |
| Thiết kế, chọn hướng, chia task, phân tích BA, task > 3 file, debug khó / tìm root cause (lỗi chưa rõ nguyên nhân, đã sửa 2 lần chưa được) | `architect` | Điều phối (Claude Opus 5.5 / Gemini 4 Argon) |
| Code theo brief/plan đã rõ, thêm tính năng nhỏ, sửa bug đã biết nguyên nhân, viết test, viết tài liệu, tóm tắt | `implementer` | Triển khai (Gemini 3.8 Flash / Claude Sonnet 5.5) |
| Refactor lớn | `implementer` chạy model mạnh (sau khi `architect` chốt plan) | Điều phối (Claude Opus 5.5 / Gemini 4 Argon) |
| Phân loại, routing, gắn tag, trích trường — lặp lại, khối lượng lớn | `code-finder` | Phụ trợ (Gemini 3.8 Flash / GPT-OSS 120B) |
| Review code / thiết kế, kiểm tra trước merge, audit bảo mật (diff nhỏ → model vừa, effort medium) | `reviewer` | Điều phối (Claude Opus 5.5 / Gemini 4 Argon) |
| Bế tắc: Opus làm chưa được (audit bảo mật / kiến trúc lớn, bug đã qua `architect`/`reviewer` mà chưa ra) | `architect`/`reviewer` | Đặc biệt (Gemini 4 Argon — báo người dùng trước) |
| Hỏi đáp ngắn, sửa 1–2 dòng, đổi tên, format | Tự làm luôn | Model chat chính (Gemini 3.8 Flash) |

Luồng chuẩn cho task lớn: `code-finder` → `architect` (plan + brief) → **chờ người dùng duyệt** → `implementer` → `reviewer`.

Quy tắc:
- Giao subagent thì đặt model theo bảng trên. Đầu mỗi câu trả lời ghi 1 dòng (nói ngắn gọn model đã chọn và lý do): `→ [tên subagent / tự làm · model · effort]: lý do ngắn`, để người dùng biết đã chọn tầng nào
  và đang chạy model gì. Model/effort lấy đúng giá trị công cụ cung cấp (giao subagent thì ghi của subagent);
  không biết chắc thì ghi `?`, không đoán.
- Không chắc thì chọn tầng **thấp hơn** trước; làm không được mới nâng lên.
- Brief giao `implementer` phải đủ 4 ý: mục tiêu · phạm vi file · ràng buộc · điều kiện xong (test nào pass).
- Subagent không thấy lịch sử chat — brief phải tự đủ thông tin.

## Chạy song song

- Chỉ tách song song khi task **độc lập**: không chung file, không cần kết quả của nhau.
- Mỗi luồng code chạy trên **git worktree / branch riêng**.
- FE ↔ BE: chốt API contract (type, endpoint, payload) **trước** khi tách.
- Tối đa ~3 luồng song song.

## Chia session & lane (task lớn)

- Session tổng (model mạnh) chỉ điều phối: chia task thành phase, gom phase thành lane theo phụ thuộc,
  chờ người dùng duyệt, rồi giao việc và tổng hợp báo cáo. Không tự code phần lớn.
- Phase trong cùng lane phải độc lập (không chung file) → chạy song song bằng subagent / session con,
  mỗi phase code một worktree. Lane sau chỉ mở khi lane trước qua gate (build/test của dự án).
- Session con nhận brief 4 ý; xong thì báo về session tổng: file đã đổi, verifier, việc còn lại.
- Chia theo mảng (FE / BE / design / deploy) chỉ khi đã chốt API contract.

## Khi model hết quota

- Theo cột "Chọn trong Model Picker" ở bảng trên: hết model mặc định thì chuyển sang model còn lại cùng tầng.
  Ghi ở đầu câu trả lời `→ Nên đổi sang [model]: lý do` rồi chờ người dùng đổi.
- Hết cả Antigravity → chuyển sang công cụ khác (đọc chung AGENTS.md). Để lại handoff ngắn: đã làm gì, còn gì.

## Báo cáo

Khi xong một task, báo cáo ngắn:
- Đã đổi gì (file:line)
- Test đã chạy + kết quả
- Việc còn dang dở / chưa kiểm chứng

## Tiết kiệm token

- Không đọc lại file vừa đọc.
- Đọc theo đoạn (offset/limit) khi file dài.
- Không cài thêm skill/MCP nếu không dùng hằng tuần.

## Riêng cho Antigravity

- Subagent trong `.agents/agents/` của dự án hoặc cấp user `~/.gemini/config/agents/` (cài bằng prompt mục 3): `code-finder` (model: flash), `architect` + `reviewer` (model: inherit).
  `architect` + `reviewer` dùng `model: inherit` (chạy theo model đang chọn ở picker): tầng `pro` thực tế ra
  `gemini-3.8-flash-tiered`, còn ghi đích danh tên model thì Antigravity bỏ qua cả subagent (đã thử 06/11/2026).
- Việc cần model mạnh (plan kiến trúc nhiều file, review trước merge, audit, bug khó): trước khi làm, đưa người
  dùng chọn 1 trong 2 cách:
  1. **Đổi picker:** ghi `→ Nên đổi sang Gemini 4 Argon (hoặc Claude Opus 5.5) ở picker: lý do`, chờ đổi rồi giao
     `architect`/`reviewer`. Xong việc **luôn** nhắc: `→ Đổi picker về Gemini 3.8 Flash` để không đốt quota Argon.
  2. **Chuyển sang Claude Code** (ở đó `architect`/`reviewer` tự chạy Opus, không phải đổi gì): viết handoff ngắn
     trong một khối code để người dùng dán sang — mục tiêu, file/thư mục liên quan, đã tìm được gì, việc cần làm,
     điều kiện xong — rồi dừng.
- Chỉ ghi `→ [architect / reviewer / code-finder]` khi thật sự đã gọi `invoke_subagent`. Subagent không có trong
  danh sách hoặc gọi lỗi thì ghi `→ tự làm (không gọi được [tên])` để người dùng biết model nào đang làm.
  Không có `implementer` riêng: phần code do agent chính làm (Gemini 3.8 Flash theo bảng trên).
  Docs ghi custom subagent chạy ở App và CLI; bản IDE chưa chắc nhận. Không gọi được subagent thì làm như cũ:
  khi bảng định tuyến chọn tầng khác model đang dùng, ghi `→ Nên đổi sang [model]: lý do` và chờ người dùng đổi.
- Quy trình lặp lại dùng workflow: `/plan`, `/implement`, `/review` (trong `.agents/workflows/`).

# token-rules (plugin)

[English](README.md) · **Tiếng Việt**

Cài đặt, bảng cấu hình và cách chuyển từ bản cũ: [README gốc](../../README.vi.md). File này tả phần **chia việc** (gộp từ
`nura-setup-ide`), chỉ dành cho Claude Code và mặc định tắt. Phần này ở vị trí mới chưa được chạy trong session thật.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

## Chia việc cho subagent

Bật bằng `routing`, `showModel`, `nudge` (xem [Cấu hình](../../README.vi.md#cấu-hình)). Cần `node` 20.11 trở lên trong PATH.

| Thành phần | Khoá | Làm gì |
|---|---|---|
| Hook `SessionStart` | `routing` | Nạp khối "Giao việc" (4 vai, cách viết brief) và dòng theo app (desktop, cloud); hiện dòng trạng thái `token-rules <ver> · node · luật: … · rẻ/vừa/mạnh` |
| 4 subagent | luôn có | `token-rules:code-finder` (bậc Nhẹ) · `:architect` (Sâu) · `:implementer` (Chuẩn, effort medium) · `:reviewer` (Sâu, effort high) |
| Hook `UserPromptSubmit` | `routing` | Đưa model, effort thật của lượt trước vào context cho dòng `→ [... · model · effort]` khi chúng đổi, khi có gợi ý, sau compact, hoặc mỗi 10 prompt; thêm "Gợi ý tầng" / "Gợi ý effort" theo từ khoá của việc |
| Hook `PostToolUse` | `nudge` | Đếm file phiên chính tự sửa và lần tự tìm trong lượt; model bậc Sâu trở lên vượt ngưỡng mà chưa giao subagent thì nhắc một lần. Chỉ nhắc, không chặn |
| Hook `Stop` / `SubagentStop` | `showModel` | Hiện `↳ phiên chính · …` / `↳ <agent> · …` với model, effort, token |

- Model và effort theo loại việc nằm ở [`config/routing.json`](config/routing.json): mỗi vai có mặc định (bậc, effort) và rule
  theo từ khoá (đổi tên, typo thì xuống bậc Nhẹ; race condition thì effort high; audit, bảo mật thì xhigh). Bảng đọc được ở
  [`references/models.md`](skills/model-selection-rule/references/models.md). Tên model của mỗi bậc lấy từ [`models.json`](models.json).
- Tắt các khoá không gỡ được 4 subagent: Claude Code luôn nạp `agents/` của plugin đang bật (chưa kiểm chứng cách khác).
- Dự án hoặc `~/.claude/CLAUDE.md` đã có mục `## Tự chọn model` hay `## Giao việc` thì plugin không nạp bảng vai; đã có
  `R1. Một session, một kết quả` ở file cấp user thì không nạp R1/R2.
- `settings.json` cấp user đã đăng ký `hooks/subagent-model.mjs` thì hook `SubagentStop` của plugin im.

## Skill đi kèm

| Skill | Làm gì |
|---|---|
| `/token-rules:model-selection-rule` | R1/R2, chọn model theo loại việc, quản lý session |
| `/token-rules:setup-ide` | Thêm mục "Dự án này" vào AGENTS.md, dọn bản cũ cấp user, cài [bộ mẫu](skills/setup-ide/template/README.md) cho công cụ khác |
| `/token-rules:doctor` | Kiểm tra chỉ đọc: node, plugin bật, khoá đang bật, hook có chạy, bản cũ trùng, nguồn luật |

`doctor` và `setup-ide` được gọi bằng lệnh; trong Claude Code, chúng không còn tự chạy từ một câu nói thường.

## Sửa luật

Sửa [`rules/source.en.md`](rules/source.en.md) (bản gốc) và [`rules/source.vi.md`](rules/source.vi.md) (bản tiếng Việt), rồi chạy `node scripts/build.mjs` trong thư mục plugin: SKILL.md, `references/`,
mẫu AGENTS.md và rule Antigravity được sinh lại, test so từng byte.

---
name: setup-ide
description: Cài hoặc cập nhật bộ cấu hình chia model + subagent (SetupIDE) — dọn bản chép tay cũ ở cấp user, thêm mục "Dự án này" vào AGENTS.md của dự án, và cài cho công cụ khác (Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Dùng khi người dùng nói "setup ide", "cài SetupIDE", "cài luật chia model cho dự án này", "cập nhật cấu hình từ bộ mẫu", hoặc gọi /setup-ide. Chạy lại được, không nhân đôi nội dung.
argument-hint: "[project|user|check] [công cụ...]"
---

# setup-ide

Bộ mẫu đi kèm plugin, ở `${CLAUDE_PLUGIN_ROOT}/skills/setup-ide/template` (gọi tắt `$SRC`). Tài liệu chi tiết:
`$SRC/README.md`, `$SRC/SETUP-PROMPTS.md`; trong đó `<BỘ_MẪU>` hiểu là `$SRC`.

## Với Claude Code, plugin đã lo hết

Cài plugin là đủ, không cần chép gì:
- **Bật tính năng**: chia việc (`routing`), hiện model thật (`showModel`) và nhắc tự làm (`nudge`) mặc định tắt; bật trong
  `/plugin configure token-rules@token-rules`, `~/.token-rules/config.json` hoặc `.claude/token-rules.json` của dự án.
- **Luật**: hook `SessionStart` nạp R1/R2, khi bật `routing` thêm khối "Giao việc". Dự án hoặc `~/.claude/CLAUDE.md` đã có
  mục chia việc riêng ("## Tự chọn model" hoặc "## Giao việc") thì plugin không nạp bảng vai của nó.
- **Subagent**: `token-rules:code-finder` / `:architect` / `:implementer` / `:reviewer`.
- **Hook** hiện model + effort: SubagentStop, UserPromptSubmit, Stop; PostToolUse nhắc giao subagent khi model đắt tự làm quá nhiều.
- **Model theo tầng**: `userConfig` (`/plugin configure token-rules@token-rules`).
- Kiểm tra: `/token-rules:doctor`.

Vì vậy skill này **không** chép `.claude/agents/`, `.claude/hooks/`, `.claude/settings.local.json` hay luật chung vào
`CLAUDE.md` cho Claude Code — làm vậy sẽ thành 2 bản (hook hiện 2 lần, sửa luật trong plugin không có tác dụng).

## Chọn chế độ

Lấy từ đối số; không có thì đoán theo câu của người dùng, vẫn không rõ thì hỏi một câu.

| Chế độ | Khi nào | Làm theo |
|---|---|---|
| `project` (mặc định) | Thêm thông tin dự án / cài cho công cụ khác trong repo đang mở | Mục **A** |
| `user` | Dọn bản cũ cấp user; cài cấp user cho công cụ khác | Mục **B** |
| `check` | Kiểm tra sau khi cài | Mục **C** |

Công cụ khác (Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity) chỉ cài khi người dùng nêu tên: lấy phần của
công cụ đó theo `$SRC/SETUP-PROMPTS.md` mục 1 bước 2 (project) hoặc mục 3 bước 3 (user).

## Quy tắc chung (mọi chế độ ghi file)

1. Đọc `$SRC/README.md`, `$SRC/AGENTS.md` và file đích hiện có trước khi so.
2. Mỗi file mẫu so với file đích:
   - Chưa có → tạo mới.
   - Đã có phần lấy từ bộ mẫu (mục "Phân tầng model", "Tự chọn model", "Riêng cho <công cụ>", "Dự án này", hoặc
     file subagent cùng tên) → cập nhật đúng phần đó, không thêm bản thứ hai.
   - Đã có nhưng là nội dung riêng của dự án/người dùng → không ghi đè, không chèn vào giữa: nối vào cuối.
   - JSON/TOML → gộp theo key, giữ mọi key cũ; key nào đổi hành vi đang có (vd. `model`) thì nêu rõ và hỏi.
3. Không xoá: thứ cần bỏ thì chuyển vào `~/.claude/backup-setup-ide-<ngày>/` (cấp user) hoặc `<file>.bak` (dự án).
4. Cho người dùng xem diff/tóm tắt của tất cả thay đổi và **chờ duyệt** rồi mới ghi.
5. Không commit, không sửa code của dự án. Dự án có quy định riêng về file instruction thì theo dự án.
6. Sửa `~/.claude/settings.json` hoặc `~/.claude/CLAUDE.md` có thể bị auto mode chặn (Self-Modification):
   không lách; báo người dùng và đưa đoạn text để họ dán hoặc cho phép.
7. Agent không đọc được ngoài thư mục dự án → tạm chép `$SRC` vào `_setup-ide/` ở gốc dự án, cài xong thì xoá.

## A. Dự án (`project`)

- `AGENTS.md` ở gốc dự án: thêm/cập nhật mục **"Dự án này"** — ngôn ngữ/framework, lệnh build/test/lint đọc từ
  package.json / pyproject / *.csproj / Makefile… (không đoán). Chỗ AGENTS.md cũ ghi khác source thì báo, không tự
  sửa phần cũ.
  - Dự án chỉ dùng Claude Code: AGENTS.md chỉ cần mục "Dự án này" (R1/R2 đã có từ plugin, bảng vai thì bật `routing`).
    Thêm `CLAUDE.md` với dòng `@AGENTS.md` nếu chưa có.
  - Dự án dùng thêm công cụ khác (Codex, Cursor… đọc AGENTS.md): chép đủ `$SRC/AGENTS.md` + mục "Dự án này". Khi đó
    plugin thấy mục "Tự chọn model" của dự án và không nạp bảng vai của nó nữa; R1/R2 vẫn nạp.
- `.claude/token-rules.json`: hỏi người dùng chọn profile cho dự án (`small` = dự án nhỏ, tầng mạnh dùng model bậc Chuẩn · `default` ·
  `critical` = mọi thay đổi qua reviewer, tầng vừa/mạnh dùng model bậc Sâu), rồi tạo file `{"profile": "<đã chọn>"}` (chưa có thì tạo,
  đã có thì chỉ cập nhật key `profile`). Chờ duyệt như các file khác. Muốn đè riêng model/ngưỡng thì thêm `tiers`, `nudge`, `requireReview`; bật tính năng cho cả dự án thì thêm `routing`,
  `showModel` (`nudge` trong file dự án: `true` là bật, dạng object chỉ đặt ngưỡng). Dự án còn `.claude/nura-setup-ide.json`
  (tên cũ, chỉ được đọc khi chưa có file mới, không bật tắt khoá nào) → đề xuất chép
  nội dung sang `token-rules.json` và đổi file cũ thành `.bak`.
- Phần của công cụ khác theo SETUP-PROMPTS mục 1 bước 2.
- Dự án đã có `.claude/agents/{code-finder,architect,implementer,reviewer}.md` hoặc hook trong
  `.claude/settings*.json` từ bản cũ → đề xuất chuyển ra `.bak` (subagent dự án sẽ đè agent của plugin).

## B. Cấp user (`user`)

Dọn bản cũ của Claude Code (chạy `/token-rules:doctor` trước để biết còn gì):
- Người dùng từng cài `nura-setup-ide` (hỏi nếu không chắc): sau khi được duyệt, chạy
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/migrate.mjs" --from nura` — bật `routing`, `showModel`, `nudge` trong
  `~/.token-rules/config.json`, không đè khoá đã đặt; nhắc đặt lại model ở `/plugin configure token-rules@token-rules`.
- Plugin cũ còn cài: đưa lệnh `claude plugin uninstall <tên>@<marketplace>` cho người dùng.
- `~/.claude/agents/{code-finder,architect,implementer,reviewer}.md` → chuyển vào backup.
- Hook `subagent-model.mjs` / `main-model.mjs` / `model-context.mjs` trong `~/.claude/settings.json` → gỡ khỏi khối
  `hooks` (giữ hook khác); thư mục `~/.claude/hooks/` chỉ chứa 3 script đó → chuyển vào backup.
- `~/.claude/CLAUDE.md` có bản luật chung (mục "Phân tầng model", "Tự chọn model"…) → chuyển bản cũ vào backup và
  chỉ giữ lại phần riêng của người dùng (nếu có) cùng một dòng: "Luật chia model do plugin token-rules nạp."
  Muốn có bảng vai thay cho phần vừa bỏ thì bật `routing` (mặc định tắt).
  Hỏi trước: người dùng có thể muốn giữ bản riêng để đè luật của plugin.
- Không đổi `model` trong settings.json nếu người dùng không yêu cầu.

Công cụ khác: làm theo `$SRC/SETUP-PROMPTS.md` mục 3 cho các công cụ đã chọn (Codex, Cursor, Antigravity).

## C. Kiểm tra (`check`)

1. Chạy `/token-rules:doctor` (hoặc `node "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.mjs" --cwd "<cwd>"`). Doctor cho biết
   khoá nào đang bật; chỉ kiểm tra hành vi của khoá đang bật, khoá đang tắt thì không có dòng đó là đúng.
2. Session dùng để cài/cập nhật plugin chưa nạp hook mới: nhắc mở session mới, gửi 1 câu, chạy doctor lại.
3. Ở session mới:
   - Luôn: liệt kê được R1/R2 (khoá `rules`) và các subagent `token-rules:<vai>`; giao `token-rules:code-finder`
     "tìm file cấu hình build của dự án", dòng cuối ghi model ID, đúng khi là model bậc Nhẹ.
   - Bật `routing`: có khối "Giao việc" (dự án có luật chia việc riêng thì chỉ còn dòng gọi `token-rules:<vai>`), câu trả
     lời chia việc mở đầu bằng `→ [... · model · effort]`.
   - Bật `showModel`: `↳ token-rules:code-finder · …` và `↳ phiên chính · …` mỗi dòng đúng 1 lần.
4. Không bật hộ khoá nào: người dùng muốn thì chỉ cách bật.

## Báo cáo

- File đã tạo / cập nhật / chuyển vào backup (đường dẫn).
- Kết quả doctor sau khi làm.
- Việc người dùng cần làm tay: mở session mới, dán User Rules (Cursor), cho phép sửa settings nếu bị chặn…

# Prompt để AI trong IDE tự setup

Mở **dự án cần setup** trong IDE, rồi dán prompt vào khung chat của agent (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity).
Agent sẽ đọc bộ mẫu ở `D:\Work\SetupIDe\SetupIDE` và cài vào dự án.

> Nếu agent không đọc được ổ D (bị giới hạn trong thư mục dự án): copy cả thư mục `D:\Work\SetupIDe\SetupIDE` vào gốc dự án với tên `_setup-ide/`, rồi thay `D:\Work\SetupIDe\SetupIDE` trong prompt bằng `_setup-ide`. Setup xong thì xoá `_setup-ide/`.

---

## 1. Prompt chạy mỗi lần (dùng cho mọi IDE)

Dùng prompt này **cả lần đầu lẫn những lần sau**: setup dự án mới, bộ mẫu `D:\Work\SetupIDe\SetupIDE` vừa được sửa,
hoặc lệnh build/test của dự án đã đổi. Chạy lại không nhân đôi nội dung, chỉ cập nhật phần đã khác.

```text
Setup hoặc cập nhật cấu hình chia model và subagent cho dự án này từ bộ mẫu D:\Work\SetupIDe\SetupIDE.
Prompt này chạy lại được: chưa có thì cài, có rồi thì chỉ cập nhật phần bộ mẫu hoặc dự án đã đổi.

1. Đọc D:\Work\SetupIDe\SetupIDE\README.md và D:\Work\SetupIDe\SetupIDE\AGENTS.md. Đọc luôn AGENTS.md, CLAUDE.md và rule sẵn có
   của dự án. Dự án có quy định riêng về file instruction (file được bảo vệ, quy trình đổi luật,
   phải xem diff...) thì theo dự án.
2. Xác định bạn đang chạy trong công cụ nào, rồi chỉ lấy phần của công cụ đó:
   - Luôn lấy: AGENTS.md
   - Claude Code: CLAUDE.md, .claude/settings.json, .claude/agents/, .claude/hooks/ (subagent-model.mjs,
     main-model.mjs, model-context.mjs), .claude/settings.local.json (đăng ký 3 hook hiện model/effort;
     kiểm tra file này có trong .gitignore, chưa có thì báo tôi)
   - Codex: .codex/config.toml, .codex/agents/
   - Cursor: .cursor/rules/agents.mdc, .cursor/agents/
   - GitHub Copilot: .github/copilot-instructions.md, .github/agents/
   - Windsurf: .windsurf/rules/, .windsurf/workflows/
   - Gemini CLI: .gemini/settings.json, .gemini/agents/
   - Antigravity: .agents/rules/, .agents/workflows/
3. So từng file mẫu với file trong dự án:
   - Chưa có → tạo mới.
   - Đã có phần lấy từ bộ mẫu (lần chạy trước; nhận ra qua các mục "Dự án này", "Phân tầng model",
     "Tự chọn model", "Riêng cho <công cụ>", hoặc file subagent cùng tên) → cập nhật đúng phần đó
     theo bộ mẫu hiện tại, không thêm bản thứ hai.
   - Đã có nhưng là nội dung của dự án → KHÔNG ghi đè, KHÔNG chèn vào giữa: nối nội dung mới vào cuối file.
   - File cấu hình JSON/TOML → gộp theo key, giữ mọi key cũ. Key nào sẽ đổi hành vi đang có
     (vd. model session chính đè model cấp user) thì nêu rõ.
   Cho tôi xem diff của tất cả file trước khi lưu và chờ tôi duyệt.
4. AGENTS.md có mục "Dự án này": ngôn ngữ/framework, lệnh build, test, lint, lấy từ
   package.json / pyproject / *.csproj / Makefile... Mục đã có thì cập nhật theo file cấu hình hiện tại.
   Chỗ nào AGENTS.md cũ ghi khác với source (phiên bản runtime, danh sách package...) thì báo, không tự sửa phần cũ.
   Antigravity: chép mục "Dự án này" và các mục từ "Tự chọn model" trở xuống sang .agents/rules/agents.md,
   giữ nguyên bảng model gói Pro trong file đó.
5. Model: kiểm tra tên model trong các file subagent có tồn tại trong công cụ này không. Tên nào không có
   thì đổi sang model gần nhất cùng tầng (mạnh / vừa / rẻ). Chỉ sửa model trong file cấu hình riêng của
   công cụ, KHÔNG ghi tên model theo tài khoản vào AGENTS.md.
   Cursor: kiểm tra ID model trong .cursor/agents/ (code-finder, implementer = composer-2.5[fast=false];
   architect, reviewer = claude-opus-5-5); ID nào không có trong Settings > Models thì đổi cùng tầng.
6. Báo cáo:
   - File đã tạo / cập nhật / nối thêm.
   - Model của từng subagent (code-finder, architect, implementer, reviewer) và model chat chính; model nào đã đổi.
   - Việc tôi cần làm tay. Luôn gồm: mở session/chat MỚI để công cụ nạp subagent và rule vừa đổi
     (session đang mở không thấy chúng), rồi chạy prompt kiểm tra ở mục 4 của SETUP-PROMPTS.md.
     Thêm theo công cụ: bật rule Always On, đổi model ở dropdown, /agents reload (Gemini CLI)...

Không commit. Không sửa code của dự án.
```

---

## 2. Prompt ngắn theo từng công cụ

Dùng khi bạn biết chắc mình đang ở công cụ nào.

**Claude Code**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, CLAUDE.md, .claude/settings.json, .claude/agents/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Báo model của code-finder (haiku), architect (opus), implementer (sonnet), reviewer (opus)
và nhắc tôi mở session mới để nạp subagent (Claude Code không còn lệnh /agents).
```

**Codex**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .codex/config.toml, .codex/agents/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Đối chiếu tên model trong .codex/ với danh sách /model, tên nào không có thì đổi và báo tôi.
```

**Cursor**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .cursor/rules/agents.mdc, .cursor/agents/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Kiểm tra ID model trong .cursor/agents/ có trong Settings > Models không (Composer 2.5 cho code-finder/implementer,
Claude Opus 5.5 cho architect/reviewer); ID nào không có thì đổi cùng tầng. Liệt kê ID đã chọn.
```

**GitHub Copilot**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .github/copilot-instructions.md, .github/agents/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Sửa trường model trong .github/agents/*.agent.md cho khớp tên trong model picker của tôi.
```

**Windsurf**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .windsurf/rules/, .windsurf/workflows/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Xác nhận /plan, /implement, /review đã hiện trong danh sách workflow.
```

**Gemini CLI**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .gemini/settings.json, .gemini/agents/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md.
Nếu subagent chưa bật thì thêm "experimental": {"enableAgents": true} vào .gemini/settings.json.
Xong chạy /agents reload và liệt kê agent đang có.
```

**Antigravity**
```text
Copy từ D:\Work\SetupIDe\SetupIDE vào dự án này: AGENTS.md, .agents/rules/, .agents/workflows/.
File trùng thì gộp, không ghi đè. Thêm lệnh build/test/lint của dự án vào AGENTS.md
và chép mục đó sang .agents/rules/agents.md. Giữ nguyên bảng model gói Pro trong file này.
Rule agents.md đã có trigger: always_on — nhắc tôi mở conversation mới để kiểm tra.
```

---

## 3. Setup một lần cho mọi dự án (cấp user)

Cài một lần trên máy, áp dụng cho **mọi dự án** — không cần copy vào từng repo. Dự án nào có luật/subagent
riêng thì luật của dự án thắng. Chạy lại được khi bộ mẫu đổi.

```text
Cài cấu hình chia model và subagent ở CẤP USER (áp dụng mọi dự án) từ bộ mẫu D:\Work\SetupIDe\SetupIDE,
cho các công cụ: [Claude Code, Codex, Cursor, Antigravity — xoá cái không dùng].

1. Đọc D:\Work\SetupIDe\SetupIDE\README.md, D:\Work\SetupIDe\SetupIDE\AGENTS.md và phần của từng công cụ trong bộ mẫu.
2. Luật chung = AGENTS.md của bộ mẫu + mục "Phạm vi của file này":
   - Đây là luật cấp user; dự án có AGENTS.md / rule / subagent riêng thì luật dự án thắng,
     subagent cùng tên ở cấp dự án đè bản cấp user.
   - Dự án chưa có mục "Dự án này" thì trước khi chạy test / báo xong, tự đọc package.json / pyproject /
     *.csproj / Makefile… để lấy đúng lệnh build/test/lint, không đoán.
3. Ghi vào đúng chỗ của từng công cụ:
   - Claude Code: ~/.claude/CLAUDE.md (luật chung + mục "Riêng cho Claude Code" của CLAUDE.md mẫu, sửa đường
     dẫn sang ~/.claude/), ~/.claude/agents/*.md, ~/.claude/hooks/ (subagent-model.mjs, main-model.mjs,
     model-context.mjs); trong ~/.claude/settings.json NỐI THÊM 3 hook gọi các script đó bằng đường dẫn tuyệt đối:
     SubagentStop → subagent-model.mjs, Stop → main-model.mjs, UserPromptSubmit → model-context.mjs (giữ mọi hook đã có).
     Hỏi tôi có đổi "model" sang "opusplan" không.
   - Codex: ~/.codex/AGENTS.md (luật chung + mục "Riêng cho Codex"), ~/.codex/agents/*.toml;
     ~/.codex/config.toml chỉ thêm [agents] max_threads = 3 nếu chưa có, không đổi model/effort của tôi.
   - Cursor: ~/.cursor/agents/*.md. Cursor không có file luật cấp user → soạn nội dung để tôi dán vào
     Settings > Rules > User Rules.
   - Antigravity: ~/.gemini/AGENTS.md (luật chung dạng .agents/rules/agents.md của bộ mẫu, bỏ frontmatter, giữ
     bảng model gói Pro); subagent trong ~/.gemini/config/agents/: code-finder (model: flash), architect +
     reviewer (model: inherit — tầng pro thực tế ra Flash; rule nhắc chọn Argon/Opus ở picker), tools chỉ dùng tên có trong docs (view_file, grep_search, run_command) — sai tên
     tool có thể làm subagent treo. Không tạo implementer nếu không chắc tên tool ghi file.
     Workflow /plan, /review (bước 0 hỏi đổi picker hay chuyển Claude Code): copy .agents/workflows/plan.md, review.md
     → ~/.gemini/config/global_workflows/ (file trùng tên thì hỏi tôi).
     Hook nhắc dùng model mạnh: copy .agents/hooks/strong-model-hint.mjs + strong-model-hint.json → ~/.gemini/config/hooks/,
     đăng ký PreInvocation "strong-model-hint" trong hooks.json (từ khóa sửa trong file .json, không sửa code).
     Hook ghi model thật: copy .agents/hooks/model-log.mjs → ~/.gemini/config/hooks/, đăng ký PostInvocation trong
     ~/.gemini/config/hooks.json (gộp nếu đã có) bằng đường dẫn tuyệt đối; log ở ~/.gemini/config/hooks/model-log.jsonl.
     Định dạng: sự kiện không có matcher thì handler nằm thẳng trong mảng, KHÔNG bọc "hooks": [...]:
     {"model-log": {"PostInvocation": [{"type": "command", "command": "node <đường dẫn>/model-log.mjs", "timeout": 10}]}}
     Antigravity KHÔNG chạy lệnh qua shell: không bọc đường dẫn trong ngoặc kép (dấu " bị giữ nguyên); đường dẫn
     có khoảng trắng thì dùng file .cmd bọc ngoài. Lỗi định dạng / lỗi chạy chỉ hiện trong %APPDATA%\Antigravity\logs\language_server.log ("Failed to parse hooks file").
4. File đã có: không ghi đè. File JSON/TOML gộp theo key, giữ mọi key và hook cũ. Backup file sẽ sửa trước khi ghi.
   Cho tôi xem diff của tất cả file và chờ tôi duyệt.
5. Dự án đã đăng ký cùng hook ở cấp dự án (vd. .claude/settings.local.json) → báo để gỡ, tránh hiện 2 lần.
6. Báo cáo: file đã tạo / sửa, model + effort của từng subagent theo công cụ, việc tôi cần làm tay
   (dán User Rules của Cursor, mở session/chat mới, chạy prompt kiểm tra ở mục 4).
```

> Copilot, Windsurf không có thư mục subagent cấp user tương đương — dùng prompt mục 1 cho từng dự án.

---

## 4. Kiểm tra sau khi setup

Chạy trong một **session/chat mới** mở sau khi setup xong. Subagent và rule chỉ được nạp lúc session
khởi động, nên session đã dùng để setup sẽ không gọi được subagent mới.

```text
Liệt kê quy tắc bạn đang áp dụng từ AGENTS.md và các subagent bạn có, kèm model của từng cái.
Sau đó giao cho code-finder: "tìm file cấu hình build của dự án", dòng cuối ghi model ID nó đang chạy.
Nếu không gọi được code-finder thì nói rõ lý do, không thay bằng agent khác.
```

Đúng thì sẽ thấy dòng `→ [code-finder]: ...` ở đầu câu trả lời và model của code-finder thuộc tầng rẻ.
Claude Code có hook: khi subagent xong sẽ hiện thêm `↳ code-finder · claude-haiku-5-5 ×N · effort low · … token output` —
đó là model thật đọc từ transcript, chắc hơn lời agent tự khai.
Cuối mỗi lượt còn có `↳ phiên chính · … · effort …` (hook Stop); từ lượt thứ hai, dòng `→ [tự làm · model · effort]`
phải ghi effort thật (hook UserPromptSubmit), lượt đầu ghi `effort ?` là đúng.
Nếu agent không nhắc tới AGENTS.md, báo không có code-finder, hoặc subagent chạy sai model → xem mục
**Lưu ý từng công cụ** trong [README.md](README.md).

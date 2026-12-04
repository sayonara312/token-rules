---
name: doctor
description: Kiểm tra plugin token-rules có chạy đúng không — node, plugin đã bật, khoá nào đang bật, hook có chạy trong transcript, bản cũ (nura-setup-ide, model-selection-rule, sayonara-setup) hay hook/subagent bị trùng, luật lấy từ đâu, model theo tầng. Dùng khi không thấy dòng ↳ hoặc dòng →, luật không được nạp, sau khi cài/cập nhật/chuyển plugin, hoặc người dùng gọi /token-rules:doctor.
---

# doctor

Chạy script kiểm tra (chỉ đọc, không sửa gì), truyền thư mục dự án hiện tại:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.mjs" --cwd "<thư mục làm việc hiện tại, đường dẫn tuyệt đối>"
```

Rồi báo người dùng:
- Dán nguyên bảng kết quả (mỗi dòng `OK` / `WARN` / `FAIL`) trong một khối code.
- Với từng dòng `WARN` / `FAIL`: nói ngắn hậu quả và cách sửa (dòng `→` của script).
- Không tự sửa file cấu hình (`settings.json`, `CLAUDE.md`, `~/.claude/agents/`) hay gỡ plugin: đề xuất và chờ người
  dùng duyệt. Việc dọn bản cũ thì gợi ý `/token-rules:setup-ide user`.

Đọc kết quả:
- Dòng "tính năng" cho biết khoá nào đang bật. `routing`, `showModel`, `nudge` mặc định tắt: không có dòng `→` hay `↳`
  khi khoá tắt là đúng. Bật bằng `/plugin configure token-rules@token-rules`, `~/.token-rules/config.json` hoặc
  `.claude/token-rules.json` của dự án.
- Dòng "hook chạy" đọc transcript mới nhất của thư mục này. Session vừa mở chưa gửi tin nào thì chưa có bản ghi
  `UserPromptSubmit` / `Stop`: chạy lại doctor sau 1 lượt trả lời.

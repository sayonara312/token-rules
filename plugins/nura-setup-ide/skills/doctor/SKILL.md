---
name: doctor
description: Kiểm tra plugin nura-setup-ide có chạy đúng không — node, plugin đã bật, hook có chạy trong transcript, hook/subagent bị đăng ký trùng, luật lấy từ đâu, model theo tầng. Dùng khi không thấy dòng ↳ hoặc dòng → không có model/effort, sau khi cài/cập nhật plugin, hoặc người dùng gọi /nura-setup-ide:doctor.
---

# doctor

Chạy script kiểm tra (chỉ đọc, không sửa gì), truyền thư mục dự án hiện tại:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.mjs" --cwd "<thư mục làm việc hiện tại, đường dẫn tuyệt đối>"
```

Rồi báo người dùng:
- Dán nguyên bảng kết quả (mỗi dòng `OK` / `WARN` / `FAIL`) trong một khối code.
- Với từng dòng `WARN` / `FAIL`: nói ngắn hậu quả và cách sửa (dòng `→` của script).
- Không tự sửa file cấu hình (`settings.json`, `CLAUDE.md`, `~/.claude/agents/`): đề xuất và chờ người dùng duyệt.
  Việc sửa được thì gợi ý chạy `/nura-setup-ide:setup-ide user` (nó biết dọn bản cũ).

Lưu ý khi đọc kết quả "hook chạy": script đọc transcript mới nhất của thư mục này. Session vừa mở chưa gửi tin nào
thì chưa có bản ghi `UserPromptSubmit` / `Stop` — chạy lại doctor sau 1 lượt trả lời.

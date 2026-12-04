---
trigger: always_on
---
Tuân theo toàn bộ quy tắc trong AGENTS.md ở thư mục gốc (Windsurf cũng tự đọc AGENTS.md ở gốc).

Riêng cho Windsurf:
- Windsurf không gắn model theo agent. Khi bảng định tuyến trong AGENTS.md chọn tầng khác với model đang dùng,
  ghi ở đầu câu trả lời: `→ Nên đổi sang [tầng]: lý do`, rồi chờ người dùng đổi ở dropdown dưới ô chat Cascade.
- Quy trình lặp lại dùng workflow: /plan, /implement, /review (trong .windsurf/workflows/).

@AGENTS.md

## Riêng cho Claude Code

- Luật đầu session, subagent và hook do plugin token-rules lo: không chép `.claude/agents/`, hook hay model session vào dự án.
- Chạy song song: CLI dùng `claude --worktree` mỗi terminal; app desktop thì yêu cầu session tổng tạo session con, mỗi session code một worktree.
- Xem hạn mức còn lại bằng `/usage`.

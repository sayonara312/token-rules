#!/usr/bin/env node
// Bản chuyển đổi: nura-setup-ide đã gộp vào token-rules. Chỉ báo người dùng, không đưa gì vào context của model.
process.stdin.resume();
process.stdout.write(JSON.stringify({
  systemMessage: 'nura-setup-ide đã gộp vào plugin token-rules, bản này không còn làm gì. Chuyển: '
    + '`claude plugin install token-rules@token-rules` (đã cài thì `claude plugin update token-rules@token-rules`), '
    + 'rồi `claude plugin uninstall nura-setup-ide@token-rules`, mở session mới và gõ `/token-rules:setup-ide user` '
    + 'để bật lại chia việc, hiện model và nhắc tự làm.',
}));

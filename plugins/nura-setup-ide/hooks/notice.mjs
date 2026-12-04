#!/usr/bin/env node
// Conversion stub: nura-setup-ide was merged into token-rules. Only informs the user; adds nothing to the model's context.
// nura-setup-ide only ever spoke Vietnamese, so its users get the notice in Vietnamese unless TOKEN_RULES_LANG=en.
// The stub ships without token-rules' i18n layer (separate plugin directory), so the two texts live here.
const CMDS = {
  install: '`claude plugin install token-rules@token-rules`',
  update: '`claude plugin update token-rules@token-rules`',
  uninstall: '`claude plugin uninstall nura-setup-ide@token-rules`',
  setup: '`/token-rules:setup-ide user`',
};
const TEXT = {
  vi: `nura-setup-ide đã gộp vào plugin token-rules; bản này không còn làm gì. Để chuyển: ${CMDS.install} `
    + `(đã cài thì ${CMDS.update}), rồi ${CMDS.uninstall}, mở session mới và gõ ${CMDS.setup} `
    + 'để bật lại giao việc, hiện model và lời nhắc tự làm. token-rules 2.1 mặc định tiếng Anh; '
    + 'giữ tiếng Việt: đặt "language": "vi" trong ~/.token-rules/config.json.',
  en: `nura-setup-ide was merged into the token-rules plugin; this version does nothing any more. To switch: ${CMDS.install} `
    + `(if installed, ${CMDS.update}), then ${CMDS.uninstall}, open a new session and type ${CMDS.setup} `
    + 'to turn delegation, model display and the self-work reminder back on.',
};
const lang = String(process.env.TOKEN_RULES_LANG || '').toLowerCase().startsWith('en') ? 'en' : 'vi';
process.stdin.resume();
process.stdout.write(JSON.stringify({ systemMessage: TEXT[lang] }));

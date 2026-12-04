#!/usr/bin/env node
// Antigravity: `node hooks/antigravity.mjs session-start` (SessionStart) và `... guard` (PreInvocation).
// PreInvocation chạy trước mỗi lượt gọi model; trạng thái theo conversation bảo đảm mỗi bậc chỉ nhắc một lần.
import { loadSettings } from '../lib/config.mjs';
import { loadState, evaluate } from '../lib/guard.mjs';
import { track } from '../lib/antigravity-session.mjs';
import { R2, rulesText } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let out = {};
try {
  let text = null;
  const starting = process.argv[2] === 'session-start'; // không cần đọc input
  const input = starting ? {} : JSON.parse(raw.replace(/^\uFEFF/, ''));
  // Antigravity chạy hook trong thư mục plugin và không đưa cwd: không có lớp cấu hình theo dự án.
  const settings = loadSettings(input.cwd, process.env, 'antigravity');
  if (starting) text = settings.rules ? rulesText('antigravity', process.env, settings.thresholds, { guard: settings.guard }) : null;
  else if (settings.guard && input.conversationId && input.transcriptPath) {
    const { st, save } = loadState(input.conversationId);
    track(st, input.conversationId, input.transcriptPath);
    if (input.modelName) st.model = input.modelName;
    text = evaluate(st, settings.thresholds, { r2: R2.antigravity })?.note ?? null;
    save();
  }
  if (text) out = { injectSteps: [{ systemMessage: { systemMessage: text } }] };
} catch { /* hook không làm hỏng lượt gọi */ }
process.stdout.write(JSON.stringify(out));

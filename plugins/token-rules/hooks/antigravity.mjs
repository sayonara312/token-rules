#!/usr/bin/env node
// Antigravity: `node hooks/antigravity.mjs session-start` (SessionStart) và `... guard` (PreInvocation).
// PreInvocation chạy trước mỗi lượt gọi model; trạng thái theo conversation bảo đảm mỗi bậc chỉ nhắc một lần.
import { thresholds } from '../lib/config.mjs';
import { loadState, readNew, evaluate } from '../lib/guard.mjs';
import { antigravityLine } from '../lib/readers.mjs';
import { R2, rulesText } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let out = {};
try {
  let text = null;
  const starting = process.argv[2] === 'session-start'; // không cần đọc input
  const input = starting ? {} : JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (starting) text = rulesText('antigravity');
  else if (input.conversationId && input.transcriptPath) {
    const { st, save } = loadState(input.conversationId);
    readNew(input.transcriptPath, st, antigravityLine, true);
    if (input.modelName) st.model = input.modelName;
    text = evaluate(st, thresholds(), { r2: R2.antigravity })?.note ?? null;
    save();
  }
  if (text) out = { injectSteps: [{ systemMessage: { systemMessage: text } }] };
} catch { /* hook không làm hỏng lượt gọi */ }
process.stdout.write(JSON.stringify(out));

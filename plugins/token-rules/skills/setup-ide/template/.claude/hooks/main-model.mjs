// Stop hook: show which model and effort the main session actually used in the turn that just ended.
// Reads the session transcript (transcript_path): every assistant entry carries message.model and effort.
// Only counts entries after the last real user message (tool results don't start a new turn).
// Display only: never blocks; on any problem it says so and exits 0.
import { readFileSync } from 'node:fs';

function isRealUserMessage(entry) {
  if (entry.type !== 'user' || entry.isMeta) return false;
  const c = entry.message?.content;
  if (typeof c === 'string') return true;
  return Array.isArray(c) && c.some((b) => b.type !== 'tool_result');
}

function main(raw) {
  const input = JSON.parse(raw);
  if (input.stop_hook_active) return null;
  const file = input.transcript_path;
  if (!file) return 'main-model hook: không có transcript_path';

  let models = new Map();
  let efforts = new Set();
  let outputTokens = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (isRealUserMessage(entry)) { models = new Map(); efforts = new Set(); outputTokens = 0; continue; }
    if (entry.type !== 'assistant') continue;
    const m = entry.message?.model;
    if (m && m !== '<synthetic>') models.set(m, (models.get(m) || 0) + 1);
    const e = entry.perTurnEffort || entry.effort;
    if (e) efforts.add(e);
    outputTokens += entry.message?.usage?.output_tokens || 0;
  }
  const modelText = [...models].map(([m, n]) => `${m} ×${n}`).join(', ') || 'chưa thấy model';
  const effortText = [...efforts].join('/') || '?';
  return `↳ phiên chính · ${modelText} · effort ${effortText} · ${outputTokens} token output`;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let text;
  try { text = main(raw); } catch (err) { text = `main-model hook: ${err.message}`; }
  process.stdout.write(text ? JSON.stringify({ systemMessage: text }) : '{}');
});

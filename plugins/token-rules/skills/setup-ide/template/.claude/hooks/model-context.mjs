// UserPromptSubmit hook: tell the main model which model and effort this session is running,
// so the "→ [...]" line can state them. Reads the last assistant entry in the session transcript
// (message.model + perTurnEffort/effort). First turn of a session has none yet → says so.
// Never blocks the prompt; on any problem it adds nothing and exits 0.
import { readFileSync } from 'node:fs';

function main(raw) {
  const file = JSON.parse(raw).transcript_path;
  if (!file) return null;
  let model = null;
  let effort = null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.includes('"type":"assistant"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type !== 'assistant' || entry.isSidechain) continue;
    const m = entry.message?.model;
    if (m && m !== '<synthetic>') model = m;
    effort = entry.perTurnEffort || entry.effort || effort;
  }
  if (!model) return 'Model/effort phiên chính: chưa có lượt trước để đọc → ghi "effort ?" ở lượt này.';
  return `Model/effort phiên chính (đọc từ lượt trả lời gần nhất trong transcript): ${model} · effort ${effort ?? '?'}. Dùng đúng giá trị này trong dòng "→ [...]".`;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let text = null;
  try { text = main(raw); } catch { text = null; }
  process.stdout.write(text
    ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text } })
    : '{}');
});

// Antigravity PostInvocation hook: append which model actually answered each invocation.
// Antigravity's transcripts don't record the model, but the hook input carries `modelName`,
// so this log is the evidence for what a tier (flash / pro) really ran on.
// Log only: never blocks, prints an empty JSON object, swallows nothing silently (errors go to the log).
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const logFile = join(dirname(fileURLToPath(import.meta.url)), 'model-log.jsonl');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let line;
  try {
    const i = JSON.parse(raw);
    line = {
      time: new Date().toISOString(),
      event: i.hookEventName ?? i.hook_event_name ?? 'PostInvocation',
      model: i.modelName ?? null,
      conversation: i.conversationId ?? null,
      invocation: i.invocationNum ?? null,
      workspace: Array.isArray(i.workspacePaths) ? i.workspacePaths[0] : null,
    };
  } catch (err) {
    line = { time: new Date().toISOString(), error: `model-log hook: ${err.message}` };
  }
  try {
    mkdirSync(dirname(logFile), { recursive: true });
    appendFileSync(logFile, JSON.stringify(line) + '\n');
  } finally {
    process.stdout.write('{}');
  }
});

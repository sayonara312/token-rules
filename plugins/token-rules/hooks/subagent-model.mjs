// SubagentStop hook: show which model and effort a subagent actually ran with.
// Reads the subagent's own transcript (agent_transcript_path) — what really answered,
// not what the config says — and prints one line to the user via systemMessage.
// Display only: it never blocks the subagent; on any problem it says so and exits 0.
// Prints {} unless "showModel" is on, outside Claude Code, or when settings.json already registers a copy of this hook.
import { readFileSync } from 'node:fs';
import { settingsRegisters } from '../lib/config.mjs';
import { t } from '../lib/i18n.mjs';
import { claudeFeature } from '../lib/tools.mjs';

const USER_HOOK = /hooks[\\/]+subagent-model\.mjs/;

function main(raw) {
  const input = JSON.parse(raw);
  if (!claudeFeature(input, 'showModel') || settingsRegisters(USER_HOOK)) return null;
  const file = input.agent_transcript_path;
  const name = input.agent_type || 'subagent';
  if (!file) return t('subagentModel.noTranscript', { name });

  const models = new Map();
  let effort = null;
  let outputTokens = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; } // a partial last line while the file is still being written
    const msg = entry.message;
    if (msg?.model) models.set(msg.model, (models.get(msg.model) || 0) + 1);
    if (msg?.usage?.output_tokens) outputTokens += msg.usage.output_tokens;
    if (!effort) effort = line.match(/"effort":"([a-z]+)"/)?.[1] ?? null;
  }
  const modelText = [...models].map(([m, n]) => `${m} ×${n}`).join(', ') || t('hook.noModel');
  return t('subagentModel.line', { name, models: modelText, effort: effort ?? '?', tokens: outputTokens });
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let text;
  try { text = main(raw); } catch (err) { text = `subagent-model hook: ${err.message}`; }
  process.stdout.write(text ? JSON.stringify({ systemMessage: text }) : '{}');
});

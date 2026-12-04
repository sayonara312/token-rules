// Antigravity PreInvocation hook: remind the user to switch to a strong model when a request looks like
// planning / architecture / review work but the selected model is below the deep tier.
// Rules alone didn't work (a light model skipped the conditional rule), so this is code, not a prompt.
// It only shows a message — it never changes the model or stops the turn.
// Keywords, the "strong model" pattern and the message live in strong-model-hint.json next to this file.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const configFile = join(dirname(fileURLToPath(import.meta.url)), 'strong-model-hint.json');

function hint(input, config) {
  if (input.invocationNum !== undefined && input.invocationNum !== 0) return null; // once per turn
  const model = String(input.modelName ?? '');
  const text = String(input.lastUserInput ?? '').toLowerCase();
  if (!text) return null;
  if (new RegExp(config.strongModelPattern, 'i').test(model)) return null;
  if ((config.skipIfInputContains ?? []).some((s) => text.includes(s.toLowerCase()))) return null;
  // ASCII keywords match whole words only ("plan" must not fire on "explain"); Vietnamese phrases match as substrings.
  const matches = (k) => {
    const kw = k.toLowerCase();
    if (/^[a-z ]+$/.test(kw)) return new RegExp(`(^|[^a-z])${kw}([^a-z]|$)`).test(text);
    return text.includes(kw);
  };
  const hit = config.keywords.find(matches);
  return hit ? config.message.replace('{model}', model || 'unknown') : null;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let out = {};
  try {
    const message = hint(JSON.parse(raw), JSON.parse(readFileSync(configFile, 'utf8')));
    if (message) out = { injectSteps: [{ errorMessage: { userMessage: message } }] };
  } catch (err) {
    out = { injectSteps: [{ errorMessage: { userMessage: `strong-model-hint hook error: ${err.message}` } }] };
  }
  process.stdout.write(JSON.stringify(out));
});

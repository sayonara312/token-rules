#!/usr/bin/env node
// Antigravity: `node hooks/antigravity.mjs session-start` (SessionStart) and `... guard` (PreInvocation).
// PreInvocation runs before every model call; per-conversation state makes sure each level is reminded only once.
import { loadSettings } from '../lib/config.mjs';
import { loadState, evaluate } from '../lib/guard.mjs';
import { track } from '../lib/antigravity-session.mjs';
import { R2, rulesText } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let out = {};
try {
  let text = null;
  const starting = process.argv[2] === 'session-start'; // no input needed
  const input = starting ? {} : JSON.parse(raw.replace(/^\uFEFF/, ''));
  // Antigravity runs the hook in the plugin directory and gives no cwd: there is no per-project config layer.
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
} catch { /* the hook never breaks a call */ }
process.stdout.write(JSON.stringify(out));

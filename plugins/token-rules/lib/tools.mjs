// What differs between tools: detection, the R2 reminder text, and where users may already have copied the rules.
// The rules text lives in rules/source.md; model names are filled in from models.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { thresholds, loadSettings } from './config.mjs';
import { t, tAll } from './i18n.mjs';
import { familyOf, r2Pattern, tierName } from './models.mjs';
import { render, ruleVars, nameFor } from './rules.mjs';

// `test` decides whether to remind, `message(model)` returns the reminder for the model actually running.
const r2 = (tool, message) => ({ test: r2Pattern(tool), message: (model) => message(familyOf(tool, model)) });

export const R2 = {
  claude: r2('claude', (now) => ({
    note: t('tools.r2.claudeNote', { name: now.name, standard: nameFor('claude', 'standard') }),
    user: t('tools.r2.user', { name: now.name, standard: nameFor('claude', 'standard') }),
  })),
  codex: r2('codex', (now) => ({
    note: t('tools.r2.codexNote', { tier: tierName(now.tier), name: now.name, standard: nameFor('codex', 'standard') }),
    user: t('tools.r2.user', { name: now.name, standard: nameFor('codex', 'standard') }),
  })),
  antigravity: r2('antigravity', () => ({
    note: t('tools.r2.antigravityNote'),
    user: t('tools.r2.antigravityUser'),
  })),
};

// Codex shares hooks/hooks.json with Claude Code, so it has to be detected at run time. The transcript file name
// decides; PLUGIN_ROOT is too generic a variable name, so it is only used when Codex gives no transcript.
export const isCodex = (input, env = process.env) =>
  input.transcript_path
    ? /(^|[\\/])rollout-[^\\/]*\.jsonl$/.test(input.transcript_path)
    : Boolean(env.PLUGIN_ROOT) && !env.CLAUDECODE;

export const isCursor = (input) => input.cursor_version != null;

export const toolOf = (input, env = process.env) => (isCursor(input) ? 'cursor' : isCodex(input, env) ? 'codex' : 'claude');

// Hook for Claude Code only: silent in Codex (shares hooks/hooks.json), in Cursor, or when the key is off.
export const claudeFeature = (input, key, env = process.env) =>
  toolOf(input, env) === 'claude' && loadSettings(input.cwd, env)[key];

// Marker of an existing copy of the rules; matched in every language, since the copy may have been written in any of them.
const RULE_MARKS = () => tAll('tools.ruleMark');

function ruleFiles(tool, env) {
  const home = os.homedir();
  if (tool === 'claude') return [path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'CLAUDE.md')];
  if (tool === 'codex') {
    const dir = env.CODEX_HOME || path.join(home, '.codex');
    return ['AGENTS.override.md', 'AGENTS.md'].map((f) => path.join(dir, f));
  }
  if (tool === 'antigravity') {
    const dir = env.GEMINI_HOME || path.join(home, '.gemini');
    let extra = [];
    try { extra = fs.readdirSync(path.join(dir, 'config', 'rules')).map((f) => path.join(dir, 'config', 'rules', f)); } catch { /* none */ }
    return [path.join(dir, 'GEMINI.md'), path.join(dir, 'AGENTS.md'), ...extra];
  }
  return [];
}

// The rules text to load, or null when the user already has their own copy.
export function rulesText(tool, env = process.env, T = thresholds(env), { guard = true } = {}) {
  const has = (f) => { try { const text = fs.readFileSync(f, 'utf8'); return RULE_MARKS().some((mark) => text.includes(mark)); } catch { return false; } };
  if (ruleFiles(tool, env).some(has)) return null;
  return render('session.rules', ruleVars({ tool, thresholds: T, guard }));
}

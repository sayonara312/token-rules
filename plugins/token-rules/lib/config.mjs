// Warning thresholds and feature switches.
// Override order: defaults → ~/.token-rules/config.json → environment variables → plugin userConfig →
// <project>/.claude/token-rules.json (when missing, the old .claude/nura-setup-ide.json is read instead: only profile,
// tiers, reminder thresholds, requireReview and effortDefaults keep their old meaning; it never switches a
// feature on or off or changes a threshold here).
// Values that cannot be understood ("auto", stray text, negative thresholds) are ignored and the lower layer wins.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n.mjs';

export const DEFAULTS = { budget: 10, ctxWarn: 150e3, ctxHard: 250e3 };
// One language per locales/<code>.json (en, vi, zh-CN…): adding a language adds files only.
export const LANGUAGES = fs.readdirSync(new URL('../locales/', import.meta.url))
  .map((f) => /^([a-z]{2,3}(?:-[A-Za-z]{2,4})?)\.json$/.exec(f)?.[1]).filter(Boolean).sort();
export const FEATURES = { rules: true, guard: true, routing: false, showModel: false, nudge: false };
export const PROJECT_FILES = ['token-rules.json', 'nura-setup-ide.json'];

// Name of each key in environment variables (TOKEN_RULES_<NAME>) and in userConfig (CLAUDE_PLUGIN_OPTION_<NAME>).
const SUFFIX = { rules: 'RULES', guard: 'GUARD', routing: 'ROUTING', showModel: 'SHOW_MODEL', nudge: 'NUDGE' };

const isObject = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

// Accepts 150000, "150000", "150K", "1.5M", "$10".
function num(v, fallback) {
  const m = /^\s*\$?\s*(\d+(?:\.\d+)?)\s*([km])?\s*$/i.exec(v ?? '');
  if (!m) return fallback;
  const n = Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] ?? 1);
  return n > 0 ? n : fallback;
}

function bool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (['1', 'true', 'on', 'yes'].includes(s)) return true;
  return ['0', 'false', 'off', 'no'].includes(s) ? false : null;
}

const marks = (data, from) => ({
  budget: num(data.budget, from.budget),
  ctxWarn: num(data.ctxWarn, from.ctxWarn),
  ctxHard: num(data.ctxHard, from.ctxHard),
});

const envLayer = (env) => ({
  ...Object.fromEntries(Object.entries(SUFFIX).map(([key, s]) => [key, env[`TOKEN_RULES_${s}`]])),
  budget: env.TOKEN_RULES_BUDGET, ctxWarn: env.TOKEN_RULES_CTX_WARN, ctxHard: env.TOKEN_RULES_CTX_HARD,
});
const optionLayer = (env) => Object.fromEntries(Object.entries(SUFFIX).map(([key, s]) => [key, env[`CLAUDE_PLUGIN_OPTION_${s}`]]));

export const thresholds = (env = process.env) => marks(envLayer(env), DEFAULTS);

export const k = (x) => `${Math.round(x / 1e3)}K`;

// Home directory taken from the given env (like os.homedir() with process.env), so an empty env never reads the real machine.
const homeOf = (env) => (process.platform === 'win32' ? env.USERPROFILE : env.HOME);
export const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(homeOf(env) || os.homedir(), '.claude');

// null when there is no file; { file, data, error? } when there is.
function readLayer(file) {
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    if (!isObject(data)) throw new Error(t('config.notJsonObject'));
    return { file, data };
  } catch (e) {
    return { file, data: {}, error: t('config.badJson', { file, message: e.message }) };
  }
}

export const language = (v) => {
  const s = String(v ?? '').trim().toLowerCase();
  return LANGUAGES.find((code) => code.toLowerCase() === s) ?? null;
};

// The "language" config key: plugin option (CLAUDE_PLUGIN_OPTION_LANGUAGE) over ~/.token-rules/config.json; null when unset or invalid.
export function languageSetting(env = process.env) {
  return language(env.CLAUDE_PLUGIN_OPTION_LANGUAGE) ?? language(userLayer(env)?.data.language);
}

export function userFile(env = process.env) {
  const home = homeOf(env);
  return home ? path.join(home, '.token-rules', 'config.json') : null;
}

export function userLayer(env = process.env) {
  const file = userFile(env);
  return file ? readLayer(file) : null;
}

export function projectLayer(cwd) {
  if (!cwd) return null;
  for (const name of PROJECT_FILES) {
    const layer = readLayer(path.join(cwd, '.claude', name));
    if (layer) return layer;
  }
  return null;
}

// Whether the user-level settings.json already registers a hook matching `re` (an old hand-copied version).
export function settingsRegisters(re, env = process.env) {
  try { return re.test(fs.readFileSync(path.join(claudeDir(env), 'settings.json'), 'utf8')); } catch { return false; }
}

const OWN_ROOT = path.join(import.meta.dirname, '..');
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// Plugins installed in Claude Code: {"name@marketplace": [...]}; empty when unreadable.
export function installedPlugins(env = process.env) {
  try {
    return JSON.parse(fs.readFileSync(path.join(claudeDir(env), 'plugins', 'installed_plugins.json'), 'utf8')).plugins ?? {};
  } catch { return {}; }
}

// enabledPlugins in Claude Code's override order: user → project settings.json → settings.local.json.
// The plugin is enabled unless some layer sets it to false.
function enabledFor(key, cwd, env) {
  const files = [path.join(claudeDir(env), 'settings.json'),
    ...(cwd ? ['settings.json', 'settings.local.json'].map((name) => path.join(cwd, '.claude', name)) : [])];
  const values = files.map((f) => readLayer(f)?.data.enabledPlugins?.[key]).filter((v) => v != null);
  return values.at(-1) !== false;
}

// A user-scope install runs everywhere; a project-scope install only runs at its own projectPath.
const runsIn = (install, cwd) => install.scope === 'user' || !install.projectPath || Boolean(cwd && same(install.projectPath, cwd));

// Installed plugins that actually run for cwd: [{ key, installPath }].
export function activePlugins(env = process.env, cwd) {
  return Object.entries(installedPlugins(env)).flatMap(([key, value]) => {
    const install = [value].flat().find((i) => i?.installPath && runsIn(i, cwd));
    return install && enabledFor(key, cwd, env) ? [{ key, installPath: install.installPath }] : [];
  });
}

/**
 * Old versions still installed in Claude Code, even when disabled: [{ kind, key, active }]; active = really runs for cwd.
 * nura: nura-setup-ide that still has real hooks (the conversion stub does not). sayonara: the old token-rules.
 */
export function legacyInstalls(env = process.env, cwd) {
  return Object.entries(installedPlugins(env)).flatMap(([key, value]) => {
    let installs = [value].flat().filter((i) => i?.installPath);
    let kind = null;
    if (key.startsWith('nura-setup-ide@')) {
      kind = 'nura';
      installs = installs.filter((i) => fs.existsSync(path.join(i.installPath, 'hooks', 'model-context.mjs')));
    } else if (key === 'token-rules@sayonara-setup' && !installs.some((i) => same(i.installPath, OWN_ROOT))) {
      kind = 'sayonara'; // when this very copy is running, it does not switch itself off
    }
    if (!kind || !installs.length) return [];
    return [{ kind, key, active: installs.some((i) => runsIn(i, cwd)) && enabledFor(key, cwd, env) }];
  });
}

// Name of the old version running for cwd, or null.
export function legacyPlugins(env = process.env, cwd) {
  const active = legacyInstalls(env, cwd).filter((p) => p.active);
  const first = (kind) => active.find((p) => p.kind === kind)?.key ?? null;
  return { nura: first('nura'), sayonara: first('sayonara') };
}

// Where the project file loosens the lower layers: rules/guard turned off, reminder thresholds raised.
function loosened(before, after) {
  const show = { budget: (v) => `$${v}`, ctxWarn: k, ctxHard: k };
  return [
    ...['rules', 'guard'].filter((key) => before[key] && !after[key]).map((key) => t('config.turnedOff', { key })),
    ...Object.entries(show).filter(([key]) => after.limits[key] > before.limits[key])
      .map(([key, f]) => `${key} ${f(before.limits[key])} → ${f(after.limits[key])}`),
  ];
}

/**
 * Effective configuration: feature switches, reminder thresholds, file errors, notices for the user and where the
 * project file loosens things. Old versions still installed only affect Claude Code: the duplicated parts are turned off
 * so nothing is reminded twice.
 */
export function loadSettings(cwd, env = process.env, tool = 'claude') {
  const user = userLayer(env);
  const project = projectLayer(cwd);
  const out = { ...FEATURES };
  let limits = { ...DEFAULTS };
  const apply = (data) => {
    if (!data) return;
    for (const key of Object.keys(FEATURES)) {
      const v = bool(data[key]);
      if (v != null) out[key] = v;
    }
    limits = marks(data, limits);
  };
  apply(user?.data);
  // At machine level, nudge as {maxSelfEdits, maxSelfSearches} means on; in the project file it only sets thresholds (lib/routing.mjs).
  if (isObject(user?.data.nudge)) out.nudge = true;
  apply(envLayer(env));
  apply(optionLayer(env));
  const before = { ...out, limits };
  if (project && path.basename(project.file) === PROJECT_FILES[0]) apply(project.data);
  const projectChanges = loosened(before, { ...out, limits });
  const errors = [user?.error, project?.error].filter(Boolean);
  const notes = [];
  if (tool === 'claude') {
    const { nura, sayonara } = legacyPlugins(env, cwd);
    if (nura && (out.routing || out.showModel || out.nudge)) {
      out.routing = out.showModel = out.nudge = false;
      notes.push(t('config.legacyRouting', { name: nura }));
    }
    if (sayonara) {
      out.rules = out.guard = false;
      notes.push(t('config.legacyRules', { name: sayonara }));
    }
  }
  const errorFiles = [user, project].filter((layer) => layer?.error).map((layer) => layer.file);
  return { ...out, thresholds: limits, errors, errorFiles, notes, projectChanges, language: languageSetting(env) ?? 'en' };
}

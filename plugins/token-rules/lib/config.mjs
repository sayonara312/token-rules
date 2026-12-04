// Mốc nhắc và bật/tắt tính năng.
// Thứ tự đè: mặc định → ~/.token-rules/config.json → biến môi trường → userConfig của plugin →
// <dự án>/.claude/token-rules.json (chưa có thì đọc file cũ .claude/nura-setup-ide.json).
// Giá trị không hiểu được ("auto", chữ lạ, mốc âm) thì bỏ qua, giữ giá trị của lớp dưới.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULTS = { budget: 10, ctxWarn: 150e3, ctxHard: 250e3 };
export const FEATURES = { rules: true, guard: true, routing: false, showModel: false, nudge: false };
export const PROJECT_FILES = ['token-rules.json', 'nura-setup-ide.json'];

// Tên của mỗi khoá trong biến môi trường (TOKEN_RULES_<TÊN>) và trong userConfig (CLAUDE_PLUGIN_OPTION_<TÊN>).
const SUFFIX = { rules: 'RULES', guard: 'GUARD', routing: 'ROUTING', showModel: 'SHOW_MODEL', nudge: 'NUDGE' };

const isObject = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

// Nhận 150000, "150000", "150K", "1.5M", "$10".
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

// Thư mục nhà theo đúng env được đưa vào (giống os.homedir() với process.env), để env rỗng không đọc máy thật.
const homeOf = (env) => (process.platform === 'win32' ? env.USERPROFILE : env.HOME);
export const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(homeOf(env) || os.homedir(), '.claude');

// null khi không có file; { file, data, error? } khi có.
function readLayer(file) {
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    if (!isObject(data)) throw new Error('không phải object JSON');
    return { file, data };
  } catch (e) {
    return { file, data: {}, error: `${file} hỏng JSON: ${e.message}` };
  }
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

// settings.json cấp user đã đăng ký một hook khớp `re` chưa (bản chép tay cũ).
export function settingsRegisters(re, env = process.env) {
  try { return re.test(fs.readFileSync(path.join(claudeDir(env), 'settings.json'), 'utf8')); } catch { return false; }
}

const OWN_ROOT = path.join(import.meta.dirname, '..');
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// Plugin đã cài trong Claude Code: {"tên@marketplace": [...]}; không đọc được thì rỗng.
export function installedPlugins(env = process.env) {
  try {
    return JSON.parse(fs.readFileSync(path.join(claudeDir(env), 'plugins', 'installed_plugins.json'), 'utf8')).plugins ?? {};
  } catch { return {}; }
}

// Bản cũ còn cài trong Claude Code, đọc installed_plugins.json.
// nura: tên đầy đủ của nura-setup-ide còn hook thật (bản stub chuyển đổi không có). sayonara: token-rules cũ.
export function legacyPlugins(env = process.env) {
  const plugins = installedPlugins(env);
  const paths = (key) => [plugins[key]].flat().map((i) => i?.installPath).filter(Boolean);
  const nura = Object.keys(plugins).find((key) => key.startsWith('nura-setup-ide@')
    && paths(key).some((p) => fs.existsSync(path.join(p, 'hooks', 'model-context.mjs')))) ?? null;
  const old = 'token-rules@sayonara-setup';
  // Đang chạy chính bản đó thì không tự tắt mình.
  const sayonara = Object.hasOwn(plugins, old) && !paths(old).some((p) => same(p, OWN_ROOT)) ? old : null;
  return { nura, sayonara };
}

/**
 * Cấu hình hiệu lực: các khoá bật/tắt, mốc nhắc, lỗi file và lời báo cho người dùng.
 * Bản cũ còn cài chỉ ảnh hưởng Claude Code: tắt phần trùng để không nhắc hai lần.
 */
export function loadSettings(cwd, env = process.env, tool = 'claude') {
  const user = userLayer(env);
  const project = projectLayer(cwd);
  const out = { ...FEATURES };
  let limits = { ...DEFAULTS };
  for (const data of [user?.data, envLayer(env), optionLayer(env), project?.data]) {
    if (!data) continue;
    for (const key of Object.keys(FEATURES)) {
      // nudge còn nhận {maxSelfEdits, maxSelfSearches}: có object nghĩa là bật.
      const v = bool(data[key]) ?? (key === 'nudge' && isObject(data[key]) ? true : null);
      if (v != null) out[key] = v;
    }
    limits = marks(data, limits);
  }
  const errors = [user?.error, project?.error].filter(Boolean);
  const notes = [];
  if (tool === 'claude') {
    const { nura, sayonara } = legacyPlugins(env);
    if (nura && (out.routing || out.showModel || out.nudge)) {
      out.routing = out.showModel = out.nudge = false;
      notes.push(`⚠ token-rules: ${nura} còn cài nên tắt routing/showModel/nudge. Gỡ bằng \`claude plugin uninstall ${nura}\`.`);
    }
    if (sayonara) {
      out.rules = out.guard = false;
      notes.push(`⚠ token-rules: ${sayonara} còn cài nên tắt rules/guard. Gỡ bằng \`claude plugin uninstall ${sayonara}\`.`);
    }
  }
  return { ...out, thresholds: limits, errors, notes };
}

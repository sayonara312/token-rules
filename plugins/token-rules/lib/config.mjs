// Mốc nhắc và bật/tắt tính năng.
// Thứ tự đè: mặc định → ~/.token-rules/config.json → biến môi trường → userConfig của plugin →
// <dự án>/.claude/token-rules.json (chưa có thì đọc file cũ .claude/nura-setup-ide.json: chỉ profile, tiers,
// ngưỡng nhắc, requireReview, effortDefaults như nghĩa cũ; không bật, tắt hay đổi mốc nào ở đây).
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

// enabledPlugins theo thứ tự đè của Claude Code: user → settings.json của dự án → settings.local.json.
// Không nơi nào đặt false thì plugin đang bật.
function enabledFor(key, cwd, env) {
  const files = [path.join(claudeDir(env), 'settings.json'),
    ...(cwd ? ['settings.json', 'settings.local.json'].map((name) => path.join(cwd, '.claude', name)) : [])];
  const values = files.map((f) => readLayer(f)?.data.enabledPlugins?.[key]).filter((v) => v != null);
  return values.at(-1) !== false;
}

// Bản cài cấp user chạy mọi nơi; bản cài cho dự án chỉ chạy ở đúng projectPath.
const runsIn = (install, cwd) => install.scope === 'user' || !install.projectPath || Boolean(cwd && same(install.projectPath, cwd));

/**
 * Bản cũ còn cài trong Claude Code, kể cả đang tắt: [{ kind, key, active }]; active = thật sự chạy cho cwd.
 * nura: nura-setup-ide còn hook thật (bản stub chuyển đổi không có). sayonara: token-rules cũ.
 */
export function legacyInstalls(env = process.env, cwd) {
  return Object.entries(installedPlugins(env)).flatMap(([key, value]) => {
    let installs = [value].flat().filter((i) => i?.installPath);
    let kind = null;
    if (key.startsWith('nura-setup-ide@')) {
      kind = 'nura';
      installs = installs.filter((i) => fs.existsSync(path.join(i.installPath, 'hooks', 'model-context.mjs')));
    } else if (key === 'token-rules@sayonara-setup' && !installs.some((i) => same(i.installPath, OWN_ROOT))) {
      kind = 'sayonara'; // đang chạy chính bản đó thì không tự tắt mình
    }
    if (!kind || !installs.length) return [];
    return [{ kind, key, active: installs.some((i) => runsIn(i, cwd)) && enabledFor(key, cwd, env) }];
  });
}

// Tên bản cũ đang chạy cho cwd, hoặc null.
export function legacyPlugins(env = process.env, cwd) {
  const active = legacyInstalls(env, cwd).filter((p) => p.active);
  const first = (kind) => active.find((p) => p.kind === kind)?.key ?? null;
  return { nura: first('nura'), sayonara: first('sayonara') };
}

// Những chỗ file dự án nới lỏng so với các lớp dưới: tắt rules/guard, nâng mốc nhắc.
function loosened(before, after) {
  const show = { budget: (v) => `$${v}`, ctxWarn: k, ctxHard: k };
  return [
    ...['rules', 'guard'].filter((key) => before[key] && !after[key]).map((key) => `tắt ${key}`),
    ...Object.entries(show).filter(([key]) => after.limits[key] > before.limits[key])
      .map(([key, f]) => `${key} ${f(before.limits[key])} → ${f(after.limits[key])}`),
  ];
}

/**
 * Cấu hình hiệu lực: các khoá bật/tắt, mốc nhắc, lỗi file, lời báo cho người dùng và chỗ file dự án nới lỏng.
 * Bản cũ còn cài chỉ ảnh hưởng Claude Code: tắt phần trùng để không nhắc hai lần.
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
  // Ở cấp máy, nudge dạng {maxSelfEdits, maxSelfSearches} nghĩa là bật; ở file dự án chỉ đặt ngưỡng (lib/routing.mjs).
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
      notes.push(`⚠ token-rules: ${nura} còn cài nên tắt routing/showModel/nudge. Gỡ bằng \`claude plugin uninstall ${nura}\`.`);
    }
    if (sayonara) {
      out.rules = out.guard = false;
      notes.push(`⚠ token-rules: ${sayonara} còn cài nên tắt rules/guard. Gỡ bằng \`claude plugin uninstall ${sayonara}\`.`);
    }
  }
  return { ...out, thresholds: limits, errors, notes, projectChanges };
}

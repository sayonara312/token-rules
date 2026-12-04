// Shared helpers for the routing hooks: effective routing config (preset -> ~/.token-rules/config.json ->
// userConfig -> project file),
// app detection, transcript model lookup, prompt classification and per-turn state location.
// Pure Node, no dependencies. Hooks only ever REMIND; nothing here blocks a tool.
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { userLayer, projectLayer } from './config.mjs';
import { MODELS, familyOf, defaultFamily } from './models.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
// Bậc theo models.json, thấp → cao. routing.json chỉ ghi bậc, tên model tra lúc chạy.
const TIERS = Object.keys(MODELS.tierNames);
// Tên cũ của ba bậc đầu, còn trong userConfig (model_*) và "tiers" của file cấu hình đã viết.
const OLD_TIER = { light: 'cheap', standard: 'mid', deep: 'strong' };
const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']; // ascending
const EFFORT_AGENTS = ['code-finder', 'implementer', 'architect', 'reviewer'];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

let routingCache = null;
export function loadRouting() {
  if (!routingCache) routingCache = readJson(join(ROOT, 'config', 'routing.json'));
  return routingCache;
}

// Tên bậc → họ model đứng đầu bậc đó trong models.json; giá trị khác là model người dùng chọn, giữ nguyên.
export const modelFor = (value) => (TIERS.includes(value) ? defaultFamily('claude', value)?.key ?? value : value);
const models = (tiers) => Object.fromEntries(Object.entries(tiers).map(([slot, value]) => [slot, modelFor(value)]));

// Preset = default profile with the named profile layered on top.
function preset(routing, name) {
  const base = routing.profiles.default;
  const p = routing.profiles[name] || {};
  return {
    tiers: models({ ...base.tiers, ...(p.tiers || {}) }),
    nudge: { ...base.nudge, ...(p.nudge || {}) },
    requireReview: p.requireReview ?? base.requireReview ?? false,
    effortDefaults: { ...(base.effortDefaults || {}), ...(p.effortDefaults || {}) },
  };
}

// Copy only valid {agent: level} pairs from `from` into `into`; returns true when something was applied.
function applyEfforts(into, from) {
  let applied = false;
  if (!from || typeof from !== 'object' || Array.isArray(from)) return applied;
  for (const a of EFFORT_AGENTS) {
    if (EFFORT_LEVELS.includes(from[a])) { into[a] = from[a]; applied = true; }
  }
  return applied;
}

export function loadConfig(cwd, env = process.env) {
  const routing = loadRouting();
  const cfg = preset(routing, 'default');
  const sources = Object.fromEntries(['profile', ...TIERS, 'effort'].map((key) => [key, 'mặc định']));
  const effortDefaults = {};
  for (const a of EFFORT_AGENTS) effortDefaults[a] = routing.taskRouting?.[a]?.default?.effort;
  applyEfforts(effortDefaults, cfg.effortDefaults);
  let profile = 'default';
  let warning;

  // One layer of config.json / project file: profile preset first, then the explicit keys on top.
  const apply = (data, source) => {
    if (data.profile !== undefined) {
      if (routing.profiles[data.profile]) {
        const p = preset(routing, data.profile);
        profile = data.profile;
        sources.profile = source;
        Object.assign(cfg.tiers, p.tiers);
        Object.assign(cfg.nudge, p.nudge);
        cfg.requireReview = p.requireReview;
        for (const t of TIERS) sources[t] = source;
        if (applyEfforts(effortDefaults, p.effortDefaults)) sources.effort = source;
      } else {
        warning = `profile "${data.profile}" không có trong routing.json (small|default|critical) → bỏ qua`;
      }
    }
    if (data.tiers && typeof data.tiers === 'object') {
      for (const t of TIERS) {
        // Khoá theo tên bậc thắng khoá tên cũ.
        const v = [data.tiers[t], data.tiers[OLD_TIER[t]]].find((x) => typeof x === 'string' && x.trim());
        if (v) { cfg.tiers[t] = modelFor(v.trim()); sources[t] = source; }
      }
    }
    if (data.nudge && typeof data.nudge === 'object') {
      for (const k of ['maxSelfEdits', 'maxSelfSearches']) {
        if (Number.isFinite(data.nudge[k])) cfg.nudge[k] = data.nudge[k];
      }
    }
    if (typeof data.requireReview === 'boolean') cfg.requireReview = data.requireReview;
    if (applyEfforts(effortDefaults, data.effortDefaults)) sources.effort = source;
  };

  const user = userLayer(env);
  if (user) apply(user.data, 'máy');

  // userConfig of this machine (plugin option env vars); "auto" = not set
  for (const [t, old] of Object.entries(OLD_TIER)) {
    const v = (env[`CLAUDE_PLUGIN_OPTION_MODEL_${old.toUpperCase()}`] || '').trim();
    if (v && v !== 'auto') { cfg.tiers[t] = modelFor(v); sources[t] = 'máy'; }
  }

  const project = projectLayer(cwd);
  if (project) apply(project.data, 'dự án');

  const out = { profile, tiers: cfg.tiers, nudge: cfg.nudge, requireReview: cfg.requireReview, effortDefaults, sources };
  const error = project?.error || user?.error;
  if (error) out.error = error;
  if (warning) out.warning = warning;
  return out;
}

const familyIn = (id) => familyOf('claude', String(id || '').toLowerCase());

export const modelFamily = (id) => familyIn(id)?.key ?? id;
export const tierOfModel = (id) => familyIn(id)?.tier ?? null;
// Model phiên chính đủ đắt để nhắc giao việc.
export const isExpensive = (model, routing = loadRouting()) => routing.expensiveMainTiers.includes(tierOfModel(model));

export function detectApp(env = process.env) {
  if (env.CLAUDE_CODE_REMOTE === 'true') return 'cloud';
  const e = env.CLAUDE_CODE_ENTRYPOINT;
  if (e === 'claude-desktop') return 'desktop';
  if (e === 'cli') return 'cli';
  return e || 'unknown';
}

// Model of the last non-sidechain assistant entry (skips "<synthetic>"); null when unreadable or absent.
export function lastMainModel(transcriptPath) {
  try {
    if (!transcriptPath) return null;
    let model = null;
    for (const line of readFileSync(transcriptPath, 'utf8').split('\n')) {
      if (!line.includes('"assistant"')) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.type !== 'assistant' || e.isSidechain) continue;
      const m = e.message?.model;
      if (m && m !== '<synthetic>') model = m;
    }
    return model;
  } catch { return null; }
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `t` must already be NFC + lower-case. Whole word, so "log" does not hit "logic".
function matchWord(t, kw) {
  // Trong template literal phải viết \\p: một dấu \ bị nuốt, lớp ký tự thành "p{L}" và ranh giới từ hỏng.
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(String(kw).normalize('NFC').toLowerCase())}(?![\\p{L}\\p{N}])`, 'u');
  return re.test(t);
}

const norm = (text) => String(text || '').normalize('NFC').toLowerCase();

// First keyword of `keywords.exclude` found in the text (research / web phrases), else null.
export function excludedBy(text, keywords) {
  const t = norm(text);
  return (t && (keywords?.exclude || []).find((kw) => matchWord(t, kw))) || null;
}

// Tier of the prompt + the keyword that decided it -> { tier, keyword } | null. Whole word, case-insensitive.
// deep wins outright; light is ignored when an exclude phrase matches; standard and light both matching is
// ambiguous -> null (no hint).
export function classifyDetail(text, keywords) {
  const t = norm(text);
  if (!t || !keywords) return null;
  const first = (tier) => (keywords[tier] || []).find((kw) => matchWord(t, kw));
  const deep = first('deep');
  if (deep) return { tier: 'deep', keyword: deep };
  const standard = first('standard');
  const light = excludedBy(text, keywords) ? undefined : first('light');
  if (standard && light) return null;
  if (standard) return { tier: 'standard', keyword: standard };
  if (light) return { tier: 'light', keyword: light };
  return null;
}

export function classifyPrompt(text, keywords) {
  return classifyDetail(text, keywords)?.tier ?? null;
}

const rank = (arr, v) => arr.indexOf(v);

// Route one subagent call by task text -> { tier, model, effort, reason }.
// Start from the agent's default {tier, effort} (effort default overridable by profile/project effortDefaults);
// every rule whose keyword list matches (whole word, case-insensitive) is a candidate and the heaviest one wins
// (higher effort first, then higher tier; ties keep the first). A rule may carry its own `model`,
// otherwise model = cfg.tiers[tier] so profile/userConfig/project still decide the real model.
export function routeFor(agent, text, cfg, routing = loadRouting()) {
  const spec = routing.taskRouting?.[agent];
  if (!spec) return null;
  const tiers = cfg?.tiers || preset(routing, 'default').tiers;
  const defEffort = [cfg?.effortDefaults?.[agent], spec.default?.effort].find((l) => EFFORT_LEVELS.includes(l));
  const defTier = TIERS.includes(spec.default?.tier) ? spec.default.tier : 'standard';
  let best = { tier: defTier, effort: defEffort, model: null, reason: 'mặc định' };
  const t = String(text || '').normalize('NFC').toLowerCase();
  if (t) {
    let bestScore = -1;
    for (const rule of spec.rules || []) {
      const kw = (rule.when || []).find((k) => matchWord(t, k));
      if (!kw) continue;
      const tier = TIERS.includes(rule.tier) ? rule.tier : defTier;
      const effort = EFFORT_LEVELS.includes(rule.effort) ? rule.effort : defEffort;
      const score = rank(EFFORT_LEVELS, effort) * 10 + rank(TIERS, tier);
      if (score > bestScore) { bestScore = score; best = { tier, effort, model: rule.model || null, reason: `khớp: "${kw}"` }; }
    }
  }
  // minTier: this agent is never routed below it (reviewer never goes to the light tier).
  const tier = TIERS.includes(spec.minTier) && rank(TIERS, best.tier) < rank(TIERS, spec.minTier) ? spec.minTier : best.tier;
  return { tier, model: (tier === best.tier && best.model) || tiers[tier], effort: best.effort, reason: best.reason };
}

export function effortFor(agent, text, cfg, routing = loadRouting()) {
  return routeFor(agent, text, cfg, routing)?.effort;
}

export function stateDir(env = process.env) {
  const dir = env.CLAUDE_PLUGIN_DATA ? join(env.CLAUDE_PLUGIN_DATA, 'turns') : join(tmpdir(), 'token-rules', 'turns');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function turnStatePath(sessionId, env = process.env) {
  return join(stateDir(env), `${String(sessionId || 'unknown').replace(/[^\w-]/g, '_')}.json`);
}

export function readTurnState(sessionId, env = process.env) {
  try { return readJson(turnStatePath(sessionId, env)); } catch { return null; }
}

// Which self-work thresholds the main session has crossed in this turn.
export function overThreshold(state, cfg) {
  return {
    edit: (state?.edits?.length || 0) >= cfg.nudge.maxSelfEdits,
    search: (state?.searches || 0) >= cfg.nudge.maxSelfSearches,
  };
}

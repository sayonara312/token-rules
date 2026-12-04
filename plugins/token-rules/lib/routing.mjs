// Shared helpers for the routing hooks: effective routing config (preset -> ~/.token-rules/config.json ->
// userConfig -> project file),
// app detection, transcript model lookup, prompt classification and per-turn state location.
// Pure Node, no dependencies. Hooks only ever REMIND; nothing here blocks a tool.
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { userLayer, projectLayer, LANGUAGES } from './config.mjs';
import { lang, t as tr } from './i18n.mjs';
import { MODELS, familyOf, defaultFamily } from './models.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
// Tiers from models.json, low → high. routing.json only names tiers; model names are looked up at run time.
const TIERS = MODELS.tiers;
// Old names of the first three tiers, still found in userConfig (model_*) and in the "tiers" of existing config files.
const OLD_TIER = { light: 'cheap', standard: 'mid', deep: 'strong' };
const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']; // ascending
const EFFORT_AGENTS = ['code-finder', 'implementer', 'architect', 'reviewer'];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

// config/routing.json holds the English keyword lists; locales/routing.<lang>.json holds the other languages':
// { taskKeywords: { <tier|exclude>: [...] }, rules: { "<agent>.<rule id>": [...] } }.
// Keywords follow the language of the PROMPT, not the UI language, so all languages are merged (deduplicated);
// the current language's list goes first so its keywords win when reporting a match.
const union = (lists) => [...new Set(lists.flat())];

function withKeywords(routing, extras) {
  const out = structuredClone(routing);
  for (const tier of Object.keys(out.taskKeywords)) {
    out.taskKeywords[tier] = union([out.taskKeywords[tier], ...extras.map((x) => x.taskKeywords?.[tier] ?? [])]);
  }
  for (const [agent, spec] of Object.entries(out.taskRouting)) {
    for (const rule of spec.rules ?? []) rule.when = union([rule.when ?? [], ...extras.map((x) => x.rules?.[`${agent}.${rule.id}`] ?? [])]);
  }
  return out;
}

// Overlay files of the other languages; an unreadable one is skipped, never fatal.
function overlays() {
  return LANGUAGES.filter((code) => code !== 'en').map((code) => {
    try { return { code, data: readJson(join(ROOT, 'locales', `routing.${code}.json`)) }; } catch { return null; }
  }).filter(Boolean);
}

// One language's own lists, unmerged (for generated docs, which must not mix languages).
export function loadRoutingFor(code) {
  const base = readJson(join(ROOT, 'config', 'routing.json'));
  const extra = overlays().find((x) => x.code === code)?.data;
  if (!extra) return base;
  const out = structuredClone(base);
  Object.assign(out.taskKeywords, extra.taskKeywords);
  for (const [agent, spec] of Object.entries(out.taskRouting)) {
    for (const rule of spec.rules ?? []) rule.when = extra.rules?.[`${agent}.${rule.id}`] ?? rule.when;
  }
  return out;
}

let routingCache = null;
export function loadRouting() {
  if (!routingCache) {
    const base = readJson(join(ROOT, 'config', 'routing.json'));
    const all = overlays();
    const first = all.filter((x) => x.code === lang());
    // Current non-English language first (its originals keep their order), then English, then the rest.
    routingCache = all.length ? withKeywordsOrdered(base, first, all.filter((x) => x.code !== lang())) : base;
  }
  return routingCache;
}

function withKeywordsOrdered(base, first, rest) {
  if (!first.length) return withKeywords(base, rest.map((x) => x.data));
  // Put the current language's lists ahead of the English ones.
  const out = withKeywords(base, [...first, ...rest].map((x) => x.data));
  const lead = first[0].data;
  for (const tier of Object.keys(out.taskKeywords)) out.taskKeywords[tier] = union([lead.taskKeywords?.[tier] ?? [], out.taskKeywords[tier]]);
  for (const [agent, spec] of Object.entries(out.taskRouting)) {
    for (const rule of spec.rules ?? []) rule.when = union([lead.rules?.[`${agent}.${rule.id}`] ?? [], rule.when]);
  }
  return out;
}

// Tier name → the first model family of that tier in models.json; any other value is a model the user chose, kept as is.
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
  const sources = Object.fromEntries(['profile', ...TIERS, 'effort'].map((key) => [key, tr('routing.sourceDefault')]));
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
        warning = tr('routing.badProfile', { profile: data.profile });
      }
    }
    if (data.tiers && typeof data.tiers === 'object') {
      for (const t of TIERS) {
        // A key named after the tier wins over the old-name key.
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
  if (user) apply(user.data, tr('routing.sourceMachine'));

  // userConfig of this machine (plugin option env vars); "auto" = not set
  for (const [tier, old] of Object.entries(OLD_TIER)) {
    const v = (env[`CLAUDE_PLUGIN_OPTION_MODEL_${old.toUpperCase()}`] || '').trim();
    if (v && v !== 'auto') { cfg.tiers[tier] = modelFor(v); sources[tier] = tr('routing.sourceMachine'); }
  }

  const project = projectLayer(cwd);
  if (project) apply(project.data, tr('routing.sourceProject'));

  const out = { profile, tiers: cfg.tiers, nudge: cfg.nudge, requireReview: cfg.requireReview, effortDefaults, sources };
  const error = project?.error || user?.error;
  if (error) out.error = error;
  if (warning) out.warning = warning;
  return out;
}

const familyIn = (id) => familyOf('claude', String(id || '').toLowerCase());

export const modelFamily = (id) => familyIn(id)?.key ?? id;
export const tierOfModel = (id) => familyIn(id)?.tier ?? null;
// The main-session model is expensive enough to warrant a delegation reminder.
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
  // In a template literal this must be written as double backslash + p: a single backslash is swallowed, the class becomes "p{L}" and the word boundary breaks.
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
  let best = { tier: defTier, effort: defEffort, model: null, reason: tr('routing.reasonDefault') };
  const t = String(text || '').normalize('NFC').toLowerCase();
  if (t) {
    let bestScore = -1;
    for (const rule of spec.rules || []) {
      const kw = (rule.when || []).find((k) => matchWord(t, k));
      if (!kw) continue;
      const tier = TIERS.includes(rule.tier) ? rule.tier : defTier;
      const effort = EFFORT_LEVELS.includes(rule.effort) ? rule.effort : defEffort;
      const score = rank(EFFORT_LEVELS, effort) * 10 + rank(TIERS, tier);
      if (score > bestScore) { bestScore = score; best = { tier, effort, model: rule.model || null, reason: tr('routing.reasonMatch', { keyword: kw }) }; }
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

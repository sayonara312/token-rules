// Shared helpers for the nura-setup-ide hooks: effective routing config (preset -> userConfig -> project file),
// app detection, transcript model lookup, prompt classification and per-turn state location.
// Pure Node, no dependencies. Hooks only ever REMIND; nothing here blocks a tool.
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const TIERS = ['cheap', 'mid', 'strong'];
const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']; // ascending
const EFFORT_AGENTS = ['code-finder', 'implementer', 'architect', 'reviewer'];
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

let routingCache = null;
export function loadRouting() {
  if (!routingCache) routingCache = readJson(join(ROOT, 'config', 'routing.json'));
  return routingCache;
}

// Preset = default profile with the named profile layered on top.
function preset(routing, name) {
  const base = routing.profiles.default;
  const p = routing.profiles[name] || {};
  return {
    tiers: { ...base.tiers, ...(p.tiers || {}) },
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
  const sources = { profile: 'mặc định', cheap: 'mặc định', mid: 'mặc định', strong: 'mặc định', effort: 'mặc định' };
  const effortDefaults = {};
  for (const a of EFFORT_AGENTS) effortDefaults[a] = routing.taskRouting?.[a]?.default?.effort;
  applyEfforts(effortDefaults, cfg.effortDefaults);
  let profile = 'default';
  let error;
  let warning;

  // userConfig of this machine (plugin option env vars)
  for (const t of TIERS) {
    const v = (env[`CLAUDE_PLUGIN_OPTION_MODEL_${t.toUpperCase()}`] || '').trim();
    if (v) { cfg.tiers[t] = v; sources[t] = 'máy'; }
  }

  // project file <cwd>/.claude/nura-setup-ide.json
  const file = cwd ? join(cwd, '.claude', 'nura-setup-ide.json') : null;
  if (file && existsSync(file)) {
    let proj = null;
    try {
      proj = readJson(file);
      if (!proj || typeof proj !== 'object' || Array.isArray(proj)) throw new Error('không phải object JSON');
    } catch (err) {
      error = `${file} hỏng JSON: ${err.message}`;
    }
    if (proj) {
      if (proj.profile !== undefined) {
        if (routing.profiles[proj.profile]) {
          const p = preset(routing, proj.profile);
          profile = proj.profile;
          sources.profile = 'dự án';
          Object.assign(cfg.tiers, p.tiers);
          Object.assign(cfg.nudge, p.nudge);
          cfg.requireReview = p.requireReview;
          for (const t of TIERS) sources[t] = 'dự án';
          if (applyEfforts(effortDefaults, p.effortDefaults)) sources.effort = 'dự án';
        } else {
          warning = `profile "${proj.profile}" không có trong routing.json (small|default|critical) → bỏ qua`;
        }
      }
      if (proj.tiers && typeof proj.tiers === 'object') {
        for (const t of TIERS) {
          if (typeof proj.tiers[t] === 'string' && proj.tiers[t].trim()) { cfg.tiers[t] = proj.tiers[t].trim(); sources[t] = 'dự án'; }
        }
      }
      if (proj.nudge && typeof proj.nudge === 'object') {
        for (const k of ['maxSelfEdits', 'maxSelfSearches']) {
          if (Number.isFinite(proj.nudge[k])) cfg.nudge[k] = proj.nudge[k];
        }
      }
      if (typeof proj.requireReview === 'boolean') cfg.requireReview = proj.requireReview;
      if (applyEfforts(effortDefaults, proj.effortDefaults)) sources.effort = 'dự án';
    }
  }

  const out = { profile, tiers: cfg.tiers, nudge: cfg.nudge, requireReview: cfg.requireReview, effortDefaults, sources };
  if (error) out.error = error;
  if (warning) out.warning = warning;
  return out;
}

export function modelFamily(id) {
  const s = String(id || '').toLowerCase();
  return FAMILIES.find((f) => s.includes(f)) || id;
}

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
  const re = new RegExp(`(?<![\p{L}\p{N}])${escapeRe(String(kw).normalize('NFC').toLowerCase())}(?![\p{L}\p{N}])`, 'u');
  return re.test(t);
}

const norm = (text) => String(text || '').normalize('NFC').toLowerCase();

// First keyword of `keywords.exclude` found in the text (research / web phrases), else null.
export function excludedBy(text, keywords) {
  const t = norm(text);
  return (t && (keywords?.exclude || []).find((kw) => matchWord(t, kw))) || null;
}

// Tier of the prompt + the keyword that decided it -> { tier, keyword } | null. Whole word, case-insensitive.
// strong wins outright; cheap is ignored when an exclude phrase matches; mid and cheap both matching is
// ambiguous -> null (no hint).
export function classifyDetail(text, keywords) {
  const t = norm(text);
  if (!t || !keywords) return null;
  const first = (tier) => (keywords[tier] || []).find((kw) => matchWord(t, kw));
  const strong = first('strong');
  if (strong) return { tier: 'strong', keyword: strong };
  const mid = first('mid');
  const cheap = excludedBy(text, keywords) ? undefined : first('cheap');
  if (mid && cheap) return null;
  if (mid) return { tier: 'mid', keyword: mid };
  if (cheap) return { tier: 'cheap', keyword: cheap };
  return null;
}

export function classifyPrompt(text, keywords) {
  return classifyDetail(text, keywords)?.tier ?? null;
}

const rank = (arr, v) => arr.indexOf(v);

// Route one subagent call by task text -> { tier, model, effort, reason }.
// Start from the agent's default {tier, effort} (effort default overridable by profile/project effortDefaults);
// every rule whose keyword list matches (whole word, case-insensitive) is a candidate and the heaviest one wins
// (higher effort first, then higher tier; ties keep the first). A rule may carry a concrete `model`
// (e.g. "fable"), otherwise model = cfg.tiers[tier] so profile/userConfig/project still decide the real model.
export function routeFor(agent, text, cfg, routing = loadRouting()) {
  const spec = routing.taskRouting?.[agent];
  if (!spec) return null;
  const tiers = cfg?.tiers || routing.profiles.default.tiers;
  const defEffort = [cfg?.effortDefaults?.[agent], spec.default?.effort].find((l) => EFFORT_LEVELS.includes(l));
  const defTier = TIERS.includes(spec.default?.tier) ? spec.default.tier : 'mid';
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
  // minTier: this agent is never routed below it (reviewer never goes to the cheap tier).
  const tier = TIERS.includes(spec.minTier) && rank(TIERS, best.tier) < rank(TIERS, spec.minTier) ? spec.minTier : best.tier;
  return { tier, model: (tier === best.tier && best.model) || tiers[tier], effort: best.effort, reason: best.reason };
}

export function effortFor(agent, text, cfg, routing = loadRouting()) {
  return routeFor(agent, text, cfg, routing)?.effort;
}

export function stateDir(env = process.env) {
  const dir = env.CLAUDE_PLUGIN_DATA ? join(env.CLAUDE_PLUGIN_DATA, 'turns') : join(tmpdir(), 'nura-setup-ide', 'turns');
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

#!/usr/bin/env node
// token-audit: checks 8 token-spending invariants on Claude Code transcripts (~/.claude/projects).
// Run: node audit.mjs [--root DIR] [--cwd DIR] [--since YYYY-MM-DD] [--out report.md] [--json out.json]
// Money is converted at API prices (USD), not what a subscription plan costs.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { t as tr } from './i18n.mjs';
import { MODELS, MODEL_WARNINGS, familyOf, defaultFamily, priceOf, isUnknown } from './models.mjs';
import { surface, projectFolder } from './surface.mjs';

// [input, output, cacheRead] USD / 1M tokens, from models.json.
export const PRICES = MODELS.claude.prices;
export const LIMITS = {
  ctx: 200e3,        // I1 maximum context per call
  prefix: 20e3,      // I2 preloaded part per call
  toolResult: 8e3,   // I3 largest tool result allowed to stay in the main session
  idleMs: 5 * 60e3,  // I5 a pause longer than this means the cache expired
  rewrite: 50e3,     // I5 amount of cache rewritten that counts as "rewriting everything"
  fullReads: 2,      // I7 number of full reads of the same file in one session
  session: 20,       // I8 $ cap per session (including subagents)
};
export const INVARIANTS = {
  I1: `context > ${LIMITS.ctx / 1e3}K`,
  I2: tr('audit.i2', { n: LIMITS.prefix / 1e3 }),
  I3: tr('audit.i3', { n: LIMITS.toolResult / 1e3 }),
  I4: tr('audit.i4', { name: defaultFamily('claude', 'deep')?.name ?? tr('audit.deepTier') }),
  I5: tr('audit.i5', { n: LIMITS.rewrite / 1e3 }),
  I6: tr('audit.i6'),
  I7: tr('audit.i7', { n: LIMITS.fullReads }),
  I8: `session > $${LIMITS.session}`,
};
export const DEEP_OK = new Set(['architect', 'reviewer']);

// Estimates the tokens of tool_result content. An image is ~1.6K; a base64 PDF/document is estimated from its size
// (~2K tokens per 100KB), because the length of a base64 string does not reflect real tokens.
const blockTokens = (b) => {
  if (b?.type === 'image') return 1600;
  if (b?.type === 'document') {
    const data = b.source?.data;
    return typeof data === 'string' ? (data.length * 0.75) / 50 : 2000;
  }
  return String(b?.text ?? JSON.stringify(b)).length / 3.2;
};
export const tokensOf = (c) =>
  typeof c === 'string' ? c.length / 3.2 : Array.isArray(c) ? c.reduce((a, b) => a + blockTokens(b), 0) : 0;

export const ctxOf = (u) => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);

export function callCost(model, u, priceModel = model) {
  // Prompt length (to pick the price tier) includes both cache-read and cache-write tokens.
  const p = priceOf('claude', priceModel, ctxOf(u));
  if (!p) return null;
  const [pi, po, pr] = p;
  const cc = u.cache_creation || {};
  const w1 = cc.ephemeral_1h_input_tokens ?? 0;
  const w5 = cc.ephemeral_5m_input_tokens ?? Math.max(0, (u.cache_creation_input_tokens || 0) - w1);
  const write = (w5 * pi * 1.25 + w1 * pi * 2) / 1e6;
  const read = (u.cache_read_input_tokens || 0) * pr / 1e6;
  const other = ((u.input_tokens || 0) * pi + (u.output_tokens || 0) * po) / 1e6;
  return { cost: write + read + other, write, pr, ctx: ctxOf(u) };
}

function newViolations() {
  return Object.fromEntries(Object.keys(INVARIANTS).map((k) => [k, { n: 0, usd: 0, worst: null }]));
}
function add(v, id, usd, where, countIt = true) {
  const r = v[id];
  if (countIt) r.n++;
  r.usd += usd;
  if (!r.worst || usd > r.worst.usd) r.worst = { usd, where };
}

async function* jsonl(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    try { yield JSON.parse(line); } catch { /* corrupt line */ }
  }
}

function agentTypeOf(file) {
  try {
    const m = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
    return m.agentType || m.subagent_type || m.type || '?';
  } catch { return '?'; }
}

// Scans one transcript file (main or subagent); accumulates into the session state `s`.
async function scanFile(file, role, s, opts) {
  const { since, seen } = opts;
  const agentType = role === 'sub' ? agentTypeOf(file) : 'main';
  const tag = `${s.project}/${s.id.slice(0, 8)}${role === 'sub' ? `/${agentType}` : ''}`;
  const toolUse = {};
  let liveI3 = 0, liveI7 = 0, lastT = null;
  const ctxs = []; // [ctx, pr] per call, to compute I2 once the preloaded part is known
  const fullReads = {};
  let called = false; // true after the first model call: later attachments are not part of the preload
  for await (const j of jsonl(file)) {
    if (j.type === 'system' && j.subtype === 'compact_boundary') { liveI3 = 0; liveI7 = 0; continue; }
    // Text hooks added at session start, as the transcript records it (every plugin together).
    const added = j.attachment;
    if (role === 'main' && !called && added?.type === 'hook_additional_context' && added.hookEvent === 'SessionStart') {
      s.hookChars = (s.hookChars ?? 0) + [added.content].flat().join('').length;
    }
    const m = j.message;
    if (!m) continue;
    if (m.usage) called = true;
    if (j.type === 'assistant' && Array.isArray(m.content)) {
      for (const b of m.content) if (b.type === 'tool_use') toolUse[b.id] = b;
    }
    if (j.type === 'user' && Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b.type !== 'tool_result') continue;
        const t = tokensOf(b.content);
        const u = toolUse[b.tool_use_id];
        if (role === 'main' && t > LIMITS.toolResult) {
          liveI3 += t;
          s.v.I3.n++;
          const where = `${tag} ${u?.name ?? '?'} ${Math.round(t / 1e3)}K`;
          if (!s.v.I3.worst || t > (s.v.I3.worstTok ?? 0)) { s.v.I3.worstTok = t; s.v.I3.worst = { usd: 0, where }; }
        }
        if (u?.name === 'Read' && !u.input?.limit && !u.input?.offset && !u.input?.pages) {
          const p = String(u.input?.file_path ?? '');
          fullReads[p] = (fullReads[p] || 0) + 1;
          if (fullReads[p] > LIMITS.fullReads) {
            liveI7 += t;
            s.v.I7.n++;
            if (!s.v.I7.worst || t > (s.v.I7.worstTok ?? 0)) { s.v.I7.worstTok = t; s.v.I7.worst = { usd: 0, where: `${tag} ${path.basename(p)} x${fullReads[p]}` }; }
          }
        }
      }
    }
    if (!m.usage || !j.timestamp) continue;
    const t = new Date(j.timestamp);
    if (t < since) { lastT = t; continue; }
    const key = `${m.id ?? ''}|${j.requestId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = callCost(m.model, m.usage);
    if (!c) { if (m.model && m.model !== '<synthetic>') opts.unpriced[m.model] = (opts.unpriced[m.model] || 0) + 1; continue; }
    s.cost += c.cost;
    s.calls++;
    if (!s.first || t < s.first) s.first = t;
    if (!s.last || t > s.last) s.last = t;
    const where = `${tag} @${j.timestamp.slice(0, 16)}`;
    // I1: the part above the cap that is re-read on this call
    if (c.ctx > LIMITS.ctx) add(s.v, 'I1', (c.ctx - LIMITS.ctx) * c.pr / 1e6, where);
    ctxs.push([c.ctx, c.pr]);
    // I3/I7: a violating tool result is re-read on every later call
    if (liveI3) { s.v.I3.usd += liveI3 * c.pr / 1e6; }
    if (liveI7) { s.v.I7.usd += liveI7 * c.pr / 1e6; }
    // I4: deep-tier model outside architect/reviewer → the difference against the reference model's price
    if (familyOf('claude', m.model)?.tier === 'deep' && !DEEP_OK.has(agentType)) {
      const alt = callCost(m.model, m.usage, MODELS.claude.reference);
      if (alt) add(s.v, 'I4', Math.max(0, c.cost - alt.cost), where);
    }
    // I5: a large cache rewrite after a pause
    const wTok = m.usage.cache_creation_input_tokens || 0;
    if (lastT && t - lastT > LIMITS.idleMs && wTok > LIMITS.rewrite) add(s.v, 'I5', c.write, `${where} ${tr('audit.idle', { n: Math.round((t - lastT) / 60e3) })}`);
    lastT = t;
  }
  // I2: preloaded part = the smallest context in the file (the first call may already hold history on resume).
  // Each call is charged the preloaded part above the cap, never more than that call's real context.
  if (ctxs.length) {
    const prefix = Math.min(...ctxs.map(([x]) => x));
    if (role === 'main') s.prefix = prefix;
    if (prefix > LIMITS.prefix) {
      const usd = ctxs.reduce((a, [, pr]) => a + (prefix - LIMITS.prefix) * pr / 1e6, 0);
      add(s.v, 'I2', usd, `${tag} ${tr('audit.preload', { n: Math.round(prefix / 1e3) })}`);
    }
  }
}

function listSessions(root) {
  const out = [];
  for (const proj of fs.readdirSync(root, { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const pdir = path.join(root, proj.name);
    for (const e of fs.readdirSync(pdir, { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
      const id = e.name.slice(0, -6);
      const subDir = path.join(pdir, id, 'subagents');
      const subs = fs.existsSync(subDir) ? fs.readdirSync(subDir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(subDir, f)) : [];
      out.push({ project: proj.name, id, main: path.join(pdir, e.name), subs });
    }
  }
  return out;
}

export async function audit({ root, since = new Date(0) }) {
  const opts = { since, seen: new Set(), unpriced: {} };
  const sessions = [];
  for (const ses of listSessions(root)) {
    if (fs.statSync(ses.main).mtime < since && ses.subs.every((f) => fs.statSync(f).mtime < since)) continue;
    const s = { project: ses.project, id: ses.id, cost: 0, calls: 0, first: null, last: null, v: newViolations() };
    await scanFile(ses.main, 'main', s, opts);
    for (const f of ses.subs) await scanFile(f, 'sub', s, opts);
    if (s.cost > LIMITS.session) add(s.v, 'I8', s.cost - LIMITS.session, `${s.project}/${s.id.slice(0, 8)} $${s.cost.toFixed(0)}`);
    if (s.calls) sessions.push(s);
  }
  const total = sessions.reduce((a, s) => a + s.cost, 0);
  const inv = newViolations();
  for (const s of sessions) for (const k of Object.keys(inv)) {
    inv[k].n += s.v[k].n;
    inv[k].usd += s.v[k].usd;
    const w = s.v[k].worst;
    const score = k === 'I3' || k === 'I7' ? s.v[k].usd : w?.usd ?? 0;
    if (w && (!inv[k].worst || score > inv[k].worstScore)) { inv[k].worst = w; inv[k].worstScore = score; }
  }
  return { total, sessions, inv, unpriced: opts.unpriced };
}

const median = (values) => {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

// Where the preloaded part comes from, next to what the transcripts really show.
function preloaded(s, sessions) {
  const unmeasured = tr('audit.unmeasured');
  const L = ['', tr('audit.surfaceTitle', { dir: s.cwd }), '', tr('audit.surfaceNote'), '', tr('audit.surfaceHead'), '|---|---|---|'];
  for (const r of s.rows) {
    L.push(`| ${tr(`audit.surface.${r.kind}`, { name: r.name })} | ${r.count || '—'} | ${r.tokens ?? unmeasured} |`);
  }
  const folder = projectFolder(s.cwd).toLowerCase();
  const mine = (list) => {
    const here = list.filter((x) => x.project.toLowerCase() === folder);
    return { here: here.length > 0, used: here.length ? here : list };
  };
  const hooked = mine(sessions.filter((x) => x.hookChars != null)).used;
  const hookTokens = hooked.length ? Math.round(median(hooked.map((x) => x.hookChars)) / 3.2) : null;
  L.push(`| ${tr('audit.surface.hooks')} | ${hooked.length || '—'} | ${hookTokens ?? unmeasured} |`);
  L.push(`| ${tr('audit.surface.mcp')} | ${s.mcpServers || '—'} | ${unmeasured} |`);
  L.push(`| ${tr('audit.surface.other')} | — | ${unmeasured} |`);
  L.push('', tr('audit.surfaceTotal', { n: s.total + (hookTokens ?? 0) }));
  const { here, used } = mine(sessions.filter((x) => x.prefix != null));
  if (used.length) {
    const vars = { n: Math.round(median(used.map((x) => x.prefix))), sessions: used.length };
    L.push('', tr(here ? 'audit.surfaceMeasuredHere' : 'audit.surfaceMeasuredAll', vars));
  }
  if (s.largest.length) L.push('', tr('audit.surfaceLargest'), ...s.largest.map((i) => `- ${i.file}: ~${i.tokens}`));
  return L;
}

export function report({ total, sessions, inv, unpriced }, { since, loaded }) {
  const $ = (x) => `$${x.toFixed(0)}`;
  const L = [];
  L.push(tr('audit.title', { date: since.toISOString().slice(0, 10) }), '');
  L.push(tr('audit.total', { total: $(total), sessions: sessions.length, calls: sessions.reduce((a, s) => a + s.calls, 0) }), '');
  L.push(tr('audit.head'), '|---|---|---|---|---|---|');
  for (const [k, d] of Object.entries(INVARIANTS)) {
    const r = inv[k];
    const pct = total ? (r.usd / total) * 100 : 0;
    const keep = k === 'I6' ? tr('audit.keepUnmeasured') : pct >= 1 ? tr('audit.keepYes') : tr('audit.keepNo');
    L.push(`| ${k} ${d} | ${r.n} | ${$(r.usd)} | ${pct.toFixed(1)}% | ${keep} | ${r.worst?.where ?? '—'} |`);
  }
  L.push('', tr('audit.overlap'), '');
  const big = [...sessions].sort((a, b) => b.cost - a.cost);
  const over = big.filter((s) => s.cost > LIMITS.session);
  L.push(tr('audit.over', { limit: LIMITS.session, n: over.length, sum: $(over.reduce((a, s) => a + s.cost, 0)) }), '');
  L.push(tr('audit.sessionHead'), '|---|---|---|---|---|');
  for (const s of big.slice(0, 15)) {
    const top = Object.entries(s.v).filter(([k]) => k !== 'I8').sort((a, b) => b[1].usd - a[1].usd).slice(0, 2).map(([k, r]) => `${k} ${$(r.usd)}`).join(', ');
    L.push(`| ${s.project.replace(/^[A-Za-z]--/, '')}/${s.id.slice(0, 8)} | ${$(s.cost)} | ${s.calls} | ${s.first.toISOString().slice(5, 10)}→${s.last.toISOString().slice(5, 10)} | ${top} |`);
  }
  const unknown = Object.keys(unpriced).filter((m) => isUnknown('claude', m));
  const known = Object.keys(unpriced).filter((m) => !unknown.includes(m));
  if (loaded) L.push(...preloaded(loaded, sessions));
  if (known.length) L.push('', tr('audit.noPrice', { list: known.join(', ') }));
  if (unknown.length) L.push('', tr('common.unknownModels', { list: unknown.join(', ') }));
  for (const w of MODEL_WARNINGS) L.push('', tr('common.modelOverrideIgnored', { warning: w }));
  return L.join('\n');
}

async function main() {
  const a = process.argv.slice(2);
  const arg = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  const root = arg('--root', path.join(os.homedir(), '.claude', 'projects'));
  const days = arg('--days');
  const since = days ? new Date(Date.now() - Number(days) * 864e5) : new Date(arg('--since', '1970-01-01'));
  const res = await audit({ root, since });
  const md = report(res, { since, loaded: surface(arg('--cwd', process.cwd())) });
  const out = arg('--out');
  if (out) fs.writeFileSync(out, md);
  const js = arg('--json');
  if (js) fs.writeFileSync(js, JSON.stringify({ total: res.total, inv: res.inv, sessions: res.sessions.map((s) => ({ ...s, v: undefined, violations: Object.fromEntries(Object.entries(s.v).map(([k, r]) => [k, { n: r.n, usd: +r.usd.toFixed(2) }])) })) }, null, 1));
  console.log(md);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

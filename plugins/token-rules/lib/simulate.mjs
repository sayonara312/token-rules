#!/usr/bin/env node
// Simulates the 2 core rules on transcript history:
//  R1 "one session, one outcome": when a session (main file) reaches $BUDGET or context CTX it splits into a new session,
//     and the new session starts with the preloaded part + a HANDOFF-token handoff.
//  R2 "a cheaper model does the work": every deep-tier call outside architect/reviewer is priced at the reference model's price (models.json).
// Assumption: the number of calls and the output stay the same (same amount of work). This is a simulation, not a measurement.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { callCost, ctxOf, DEEP_OK } from './audit.mjs';
import { thresholds } from './config.mjs';
import { t } from './i18n.mjs';
import { MODELS, MODEL_WARNINGS, familyOf, priceOf, isUnknown } from './models.mjs';

const T = thresholds();
export const SIM = { budget: T.budget, ctx: T.ctxWarn, handoff: 5e3 };

async function readCalls(file, since, seen, unknown) {
  const calls = [];
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"usage"')) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    const m = j.message;
    if (!m?.usage || !j.timestamp || new Date(j.timestamp) < since) continue;
    if (!priceOf('claude', m.model)) {
      if (isUnknown('claude', m.model)) unknown.add(m.model);
      continue;
    }
    const k = `${m.id ?? ''}|${j.requestId ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    calls.push({ model: m.model, u: m.usage });
  }
  return calls;
}

// Returns { real cost, R1 cost, R1+R2 cost, number of splits }
export function simulateFile(calls, { agentType = 'main', rules = SIM } = {}) {
  if (!calls.length) return { real: 0, r1: 0, r12: 0, splits: 0 };
  const prefix = Math.min(...calls.map((c) => ctxOf(c.u)));
  let real = 0, r1 = 0, r12 = 0, splits = 0;
  let base = 0;          // real context at the most recent split
  let start = prefix;    // starting context of the current simulated session
  let segCost = 0;
  for (const { model, u } of calls) {
    real += callCost(model, u).cost;
    const ctx = ctxOf(u);
    if (ctx < base) base = Math.max(prefix, ctx - (start - prefix)); // real context dropped (compact) → drop with it
    let sim = Math.min(ctx, start + Math.max(0, ctx - base));
    const isMain = agentType === 'main';
    if ((sim > rules.ctx || (isMain && segCost > rules.budget)) && sim > prefix + rules.handoff) {
      splits++;
      base = ctx;
      start = prefix + rules.handoff;
      sim = start;
      segCost = 0;
    }
    // Cache writes and output stay the same; cache reads shrink with the simulated context.
    const write = u.cache_creation_input_tokens || 0;
    const su = { ...u, cache_read_input_tokens: Math.max(0, sim - write - (u.input_tokens || 0)) };
    const c1 = callCost(model, su).cost;
    const keep = DEEP_OK.has(agentType) || familyOf('claude', model)?.tier !== 'deep';
    const c2 = keep ? c1 : callCost(model, su, MODELS.claude.reference)?.cost ?? c1;
    r1 += c1;
    r12 += c2;
    segCost += c2;
  }
  return { real, r1, r12, splits };
}

async function main() {
  const a = process.argv.slice(2);
  const arg = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  const root = arg('--root', path.join(os.homedir(), '.claude', 'projects'));
  const since = new Date(arg('--since', '1970-01-01'));
  const seen = new Set();
  const unknown = new Set();
  const rows = [];
  for (const proj of fs.readdirSync(root, { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const pdir = path.join(root, proj.name);
    for (const e of fs.readdirSync(pdir)) {
      if (!e.endsWith('.jsonl')) continue;
      const id = e.slice(0, -6);
      const row = { project: proj.name, id, real: 0, r1: 0, r12: 0, splits: 0 };
      const add = (r) => { row.real += r.real; row.r1 += r.r1; row.r12 += r.r12; row.splits += r.splits; };
      add(simulateFile(await readCalls(path.join(pdir, e), since, seen, unknown)));
      const sd = path.join(pdir, id, 'subagents');
      if (fs.existsSync(sd)) for (const f of fs.readdirSync(sd).filter((x) => x.endsWith('.jsonl'))) {
        let agentType = '?';
        try { agentType = JSON.parse(fs.readFileSync(path.join(sd, f.replace(/\.jsonl$/, '.meta.json')), 'utf8')).agentType ?? '?'; } catch { /* no meta */ }
        add(simulateFile(await readCalls(path.join(sd, f), since, seen, unknown), { agentType }));
      }
      if (row.real) rows.push(row);
    }
  }
  const sum = (k) => rows.reduce((x, r) => x + r[k], 0);
  const real = sum('real'), r1 = sum('r1'), r12 = sum('r12');
  const $ = (x) => `$${x.toFixed(0)}`;
  const pct = (x) => `${((1 - x / real) * 100).toFixed(1)}%`;
  console.log(t('simulate.header', { sessions: rows.length, budget: SIM.budget, ctx: SIM.ctx / 1e3, handoff: SIM.handoff / 1e3 }));
  console.log(t('simulate.totals', { real: $(real), r1: $(r1), p1: pct(r1), r12: $(r12), p12: pct(r12), x: (real / r12).toFixed(1) }));
  const over = (k) => rows.filter((r) => r[k] > 20).length;
  console.log(t('simulate.over', { real: over('real'), r12: over('r12') }));
  console.log(t('simulate.top'));
  for (const r of [...rows].sort((x, y) => y.real - x.real).slice(0, 10)) console.log(`  ${r.project.replace(/^[A-Za-z]--/, '').slice(0, 40).padEnd(40)} ${r.id.slice(0, 8)} ${$(r.real).padStart(5)} → ${$(r.r12).padStart(4)}  ${t('simulate.split', { n: r.splits })}`);
  if (unknown.size) console.log(t('common.unknownModels', { list: [...unknown].join(', ') }));
  for (const w of MODEL_WARNINGS) console.log(t('common.modelOverrideIgnored', { warning: w }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

#!/usr/bin/env node
// Mô phỏng 2 quy tắc cốt lõi trên lịch sử transcript:
//  R1 "một session, một kết quả": session (file main) chạm $BUDGET hoặc context CTX thì tách sang session mới,
//     session mới bắt đầu bằng phần nạp sẵn + bàn giao HANDOFF token.
//  R2 "model rẻ để làm": mọi lượt bậc Sâu ngoài architect/reviewer tính theo giá model tham chiếu (models.json).
// Giả định: số lượt gọi và output giữ nguyên (cùng khối lượng việc). Đây là mô phỏng, không phải đo thật.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { callCost, ctxOf, DEEP_OK } from './audit.mjs';
import { thresholds } from './config.mjs';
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

// Trả về [chi phí thật, chi phí R1, chi phí R1+R2, số lần tách]
export function simulateFile(calls, { agentType = 'main', rules = SIM } = {}) {
  if (!calls.length) return { real: 0, r1: 0, r12: 0, splits: 0 };
  const prefix = Math.min(...calls.map((c) => ctxOf(c.u)));
  let real = 0, r1 = 0, r12 = 0, splits = 0;
  let base = 0;          // context thật tại thời điểm tách gần nhất
  let start = prefix;    // context khởi đầu của session mô phỏng hiện tại
  let segCost = 0;
  for (const { model, u } of calls) {
    real += callCost(model, u).cost;
    const ctx = ctxOf(u);
    if (ctx < base) base = Math.max(prefix, ctx - (start - prefix)); // context thật tụt (compact) → tụt theo
    let sim = Math.min(ctx, start + Math.max(0, ctx - base));
    const isMain = agentType === 'main';
    if ((sim > rules.ctx || (isMain && segCost > rules.budget)) && sim > prefix + rules.handoff) {
      splits++;
      base = ctx;
      start = prefix + rules.handoff;
      sim = start;
      segCost = 0;
    }
    // Giữ nguyên phần ghi cache và output; phần đọc cache co lại theo context mô phỏng.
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
        try { agentType = JSON.parse(fs.readFileSync(path.join(sd, f.replace(/\.jsonl$/, '.meta.json')), 'utf8')).agentType ?? '?'; } catch { /* không có meta */ }
        add(simulateFile(await readCalls(path.join(sd, f), since, seen, unknown), { agentType }));
      }
      if (row.real) rows.push(row);
    }
  }
  const sum = (k) => rows.reduce((x, r) => x + r[k], 0);
  const real = sum('real'), r1 = sum('r1'), r12 = sum('r12');
  const $ = (x) => `$${x.toFixed(0)}`;
  const pct = (x) => `${((1 - x / real) * 100).toFixed(1)}%`;
  console.log(`MÔ PHỎNG (không phải đo thật) · ${rows.length} session · ngân sách $${SIM.budget}, trần context ${SIM.ctx / 1e3}K, bàn giao ${SIM.handoff / 1e3}K`);
  console.log(`Thật ${$(real)} | chỉ R1 ${$(r1)} (giảm ${pct(r1)}) | R1+R2 ${$(r12)} (giảm ${pct(r12)}) | gấp ${(real / r12).toFixed(1)} lần`);
  const over = (k) => rows.filter((r) => r[k] > 20).length;
  console.log(`Session > $20: thật ${over('real')} → R1+R2 ${over('r12')}`);
  console.log('Top 10 session (thật → R1+R2, số lần tách):');
  for (const r of [...rows].sort((x, y) => y.real - x.real).slice(0, 10)) console.log(`  ${r.project.replace(/^[A-Za-z]--/, '').slice(0, 40).padEnd(40)} ${r.id.slice(0, 8)} ${$(r.real).padStart(5)} → ${$(r.r12).padStart(4)}  tách ${r.splits}`);
  if (unknown.size) console.log(`Model chưa biết (không đoán bậc, không đoán giá): ${[...unknown].join(', ')}`);
  for (const w of MODEL_WARNINGS) console.log(`Khai model bị bỏ qua: ${w}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

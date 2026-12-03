#!/usr/bin/env node
// Đếm token từ log Codex và Antigravity trên máy. Chỉ đọc, chỉ in ra máy bạn.
// Codex đọc rollout; Antigravity đọc database hội thoại (cần Node 22.13+) và đối chiếu với transcript.
// Chạy: node usage.mjs --tool codex|antigravity [--root DIR] [--days N] [--json]
// Tiền chỉ tính cho model có giá công khai; không đoán giá và không đoán token.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { antigravityUsage } from './antigravity-usage.mjs';
import { codexCost } from './codex.mjs';
import { addTo, readLines, walk } from './usage-files.mjs';
import { MODEL_WARNINGS, isUnknown } from './models.mjs';

export { antigravityUsage };

function scan(files, since, each) {
  const res = { files: 0, read: 0, badLines: 0, unreadable: [] };
  for (const file of files) {
    if (fs.statSync(file).mtimeMs < since) continue;
    res.files++;
    try {
      const { rows, bad } = readLines(file);
      res.read++;
      res.badLines += bad;
      each(file, rows);
    } catch (e) { res.unreadable.push({ file, reason: e.message }); }
  }
  return res;
}

// Đi theo bộ đếm luỹ kế do chính Codex ghi: mỗi bước phải tăng đúng bằng usage của lượt đó.
// inherited: bộ đếm đã có sẵn khi thread bắt đầu (fork, tiếp nối). reset: bộ đếm tụt lại. gap: phần không giải thích được.
export function walkCounter(steps) {
  const r = { inherited: 0, reset: 0, gap: 0 };
  let prev = null;
  for (const [used, counter] of steps) {
    const d = counter - (prev ?? 0) - used;
    if (prev === null) r.inherited = d; else if (d < 0) r.reset -= d; else r.gap += d;
    prev = counter;
  }
  return r;
}

export function codexUsage({ root = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), since = 0 } = {}) {
  const files = ['sessions', 'archived_sessions'].flatMap((d) => walk(path.join(root, d)))
    .filter((f) => /rollout-.*\.jsonl(\.zst)?$/.test(f)).sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  const threads = new Map(); // một thread có thể trải trên nhiều file
  const res = scan(files, since, (file, rows) => {
    const id = /([0-9a-f]{8}-[0-9a-f-]{27})(?:_[0-9a-f-]{36})?\.jsonl/.exec(file)?.[1] ?? file;
    const t = threads.get(id) ?? { records: new Map(), counts: new Map() };
    threads.set(id, t);
    let model;
    for (const j of rows) {
      const p = j.payload;
      if (j.type === 'turn_context') model = p?.model ?? model;
      else if (j.type === 'token_usage_record' && p?.usage) {
        t.records.set(p.response_id, { model, u: p.usage, counter: p.thread_token_usage?.total_tokens ?? 0 });
      } else if (p?.type === 'token_count' && p.info?.last_token_usage) {
        t.counts.set(JSON.stringify(p.info.total_token_usage), { model, u: p.info.last_token_usage, counter: p.info.total_token_usage?.total_tokens ?? 0 });
      }
    }
  });
  const models = {};
  const check = { threads: 0, noUsage: 0, fromRecords: 0, fromCounts: 0, matched: 0, explained: 0, unexplained: 0, differFromTokenCount: 0, mismatched: [] };
  const seen = new Set(); // thread fork có thể chép lại record của thread cha
  const steps = (calls) => [...calls.values()].map((c) => [c.u.total_tokens || 0, c.counter]);
  const sumOf = (calls) => [...calls.values()].reduce((a, c) => a + (c.u.total_tokens || 0), 0);
  for (const [id, t] of threads) {
    const useRecords = t.records.size > 0;
    const calls = useRecords ? t.records : t.counts;
    if (!calls.size) { check.noUsage++; continue; }
    check.threads++;
    check[useRecords ? 'fromRecords' : 'fromCounts']++;
    for (const [key, { model, u }] of calls) {
      if (useRecords) { if (seen.has(key)) continue; seen.add(key); }
      addTo(models, model, u.input_tokens - (u.cached_input_tokens || 0), u.cached_input_tokens || 0, u.output_tokens || 0, codexCost(model, u));
    }
    const parsed = sumOf(calls);
    const codex = Math.max(...steps(calls).map((x) => x[1]));
    if (t.counts.size && parsed !== Math.max(...steps(t.counts).map((x) => x[1]))) check.differFromTokenCount++;
    if (parsed === codex) { check.matched++; continue; }
    const why = walkCounter(steps(calls));
    check[why.gap ? 'unexplained' : 'explained']++;
    check.mismatched.push({ thread: id.slice(-8), parsed, codex, ...why });
  }
  return { tool: 'codex', ...res, models, check };
}

export function report(r) {
  const n = (x) => x.toLocaleString('en-US');
  const L = [`# Token ${r.tool}`, '', `${r.files} file, đọc được ${r.read}${r.badLines ? `, ${r.badLines} dòng hỏng` : ''}`, ''];
  L.push('| Model | Lượt | Input (không cache) | Đọc cache | Output | $ quy đổi |', '|---|---|---|---|---|---|');
  for (const [name, m] of Object.entries(r.models).sort((a, b) => b[1].input - a[1].input)) {
    L.push(`| ${name} | ${n(m.calls)} | ${n(m.input)} | ${n(m.cacheRead)} | ${n(m.output)} | ${m.cost == null ? 'không có giá' : `$${m.cost.toFixed(2)}`} |`);
  }
  const unknown = Object.keys(r.models).filter((m) => isUnknown(r.tool, m));
  if (unknown.length) L.push('', `Model chưa biết (không đoán bậc, không đoán giá): ${unknown.join(', ')}`);
  for (const w of MODEL_WARNINGS) L.push(`Khai model bị bỏ qua: ${w}`);
  const { mismatched, note, forms, drift, ...counts } = r.check;
  L.push('', `Kiểm tra: ${Object.entries(counts).map(([key, v]) => `${key}=${v}`).join(', ')}`);
  if (drift) L.push(`Lệch database so với transcript trên các lượt cả hai cùng ghi: ${Object.entries(drift).map(([key, v]) => `${key} ${v}`).join(', ')}`);
  if (forms) {
    L.push('', '| Dạng dòng (nguồn/loại) | Đọc | Bỏ qua | Lý do bỏ qua |', '|---|---|---|---|');
    for (const [form, x] of Object.entries(forms).sort()) L.push(`| ${form} | ${n(x.read)} | ${n(x.skipped)} | ${x.reason ?? ''} |`);
  }
  if (note) L.push(note);
  for (const m of mismatched ?? []) {
    L.push(`- thread …${m.thread}: cộng được ${n(m.parsed)}, bộ đếm Codex cao nhất ${n(m.codex)} (kế thừa ${n(m.inherited)}, reset ${n(m.reset)}, chưa giải thích ${n(m.gap)})`);
  }
  for (const u of r.unreadable) L.push(`- không đọc được ${u.file}: ${u.reason}`);
  return L.join('\n');
}

function main() {
  const a = process.argv.slice(2);
  const arg = (name) => { const i = a.indexOf(name); return i >= 0 ? a[i + 1] : undefined; };
  const run = { codex: codexUsage, antigravity: antigravityUsage }[arg('--tool')];
  if (!run) { console.error('Dùng: node usage.mjs --tool codex|antigravity [--root DIR] [--days N] [--json]'); process.exitCode = 1; return; }
  const days = arg('--days');
  const r = run({ root: arg('--root'), since: days ? Date.now() - Number(days) * 864e5 : 0 });
  console.log(a.includes('--json') ? JSON.stringify(r, null, 1) : report(r));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

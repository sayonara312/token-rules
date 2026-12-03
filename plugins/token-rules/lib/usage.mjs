#!/usr/bin/env node
// Đếm token từ log Codex và Antigravity trên máy. Chỉ đọc, chỉ in ra máy bạn.
// Chạy: node usage.mjs --tool codex|antigravity [--root DIR] [--days N] [--json]
// Tiền chỉ tính cho model có giá công khai; không đoán giá và không đoán token.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { codexCost } from './codex.mjs';
import { MODEL_WARNINGS, isUnknown } from './models.mjs';

const walk = (dir, out = []) => {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};

function readLines(file) {
  let buf = fs.readFileSync(file);
  if (file.endsWith('.zst')) {
    if (!zlib.zstdDecompressSync) throw new Error('cần Node 22.15 trở lên để giải nén .zst');
    buf = zlib.zstdDecompressSync(buf);
  }
  let bad = 0;
  const rows = [];
  for (const line of buf.toString('utf8').split('\n')) {
    if (!line) continue;
    try { rows.push(JSON.parse(line)); } catch { bad++; }
  }
  if (!rows.length && bad) throw new Error('không có dòng JSON nào đọc được');
  return { rows, bad };
}

function totals() {
  return { calls: 0, input: 0, cacheRead: 0, output: 0, cost: null };
}
function addTo(models, model, input, cacheRead, output, cost) {
  const m = (models[model ?? '(không ghi model)'] ??= totals());
  m.calls++;
  m.input += input;
  m.cacheRead += cacheRead;
  m.output += output;
  if (cost != null) m.cost = (m.cost ?? 0) + cost;
}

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

export function antigravityUsage({ root = path.join(process.env.GEMINI_HOME || path.join(os.homedir(), '.gemini')), since = 0 } = {}) {
  const files = ['antigravity', 'antigravity-cli', 'antigravity-ide'].flatMap((app) => {
    const brain = path.join(root, app, 'brain');
    let ids = [];
    try { ids = fs.readdirSync(brain); } catch { return []; }
    return ids.map((id) => path.join(brain, id, '.system_generated', 'logs', 'transcript.jsonl')).filter((f) => fs.existsSync(f));
  });
  const models = {};
  const check = { sessions: 0, noUsage: 0, note: 'không có nguồn độc lập để đối chiếu: số lấy nguyên từ transcript' };
  const res = scan(files, since, (file, rows) => {
    const calls = new Map();
    let model;
    for (const j of rows) {
      if (j.input_tokens == null) continue;
      model = j.model ?? model;
      calls.set(j.step_index, { model, j });
    }
    if (!calls.size) { check.noUsage++; return; }
    check.sessions++;
    for (const { model: m, j } of calls.values()) addTo(models, m, j.input_tokens, j.cache_read_tokens || 0, j.output_tokens || 0, null);
  });
  return { tool: 'antigravity', ...res, models, check };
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
  const { mismatched, note, ...counts } = r.check;
  L.push('', `Kiểm tra: ${Object.entries(counts).map(([key, v]) => `${key}=${v}`).join(', ')}`);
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

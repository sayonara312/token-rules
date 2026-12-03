#!/usr/bin/env node
// token-audit: kiểm 8 bất biến tiêu token trên transcript Claude Code (~/.claude/projects).
// Chạy: node audit.mjs [--root DIR] [--since YYYY-MM-DD] [--out report.md] [--json out.json]
// Tiền là quy đổi theo giá API (USD), không phải tiền gói thuê bao.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { MODELS, MODEL_WARNINGS, familyOf, defaultFamily, priceOf, isUnknown } from './models.mjs';

// [input, output, cacheRead] USD / 1M token, từ models.json.
export const PRICES = MODELS.claude.prices;
export const LIMITS = {
  ctx: 200e3,        // I1 context tối đa mỗi lượt gọi
  prefix: 20e3,      // I2 phần nạp sẵn mỗi lượt
  toolResult: 8e3,   // I3 kết quả tool lớn nhất được nằm trong session chính
  idleMs: 5 * 60e3,  // I5 nghỉ lâu hơn mức này coi là cache hết hạn
  rewrite: 50e3,     // I5 lượng ghi cache lại coi là "ghi lại toàn bộ"
  fullReads: 2,      // I7 số lần đọc đầy đủ cùng một file trong một session
  session: 20,       // I8 trần $ mỗi session (gồm subagent)
};
export const INVARIANTS = {
  I1: `context > ${LIMITS.ctx / 1e3}K`,
  I2: `nạp sẵn > ${LIMITS.prefix / 1e3}K/lượt`,
  I3: `kết quả tool > ${LIMITS.toolResult / 1e3}K nằm lại session chính`,
  I4: `${defaultFamily('claude', 'deep')?.name ?? 'bậc Sâu'} ngoài architect/reviewer`,
  I5: `ghi lại cache > ${LIMITS.rewrite / 1e3}K sau khi nghỉ`,
  I6: 'vượt ngân sách $ đã khai',
  I7: `đọc đầy đủ cùng file > ${LIMITS.fullReads} lần`,
  I8: `session > $${LIMITS.session}`,
};
export const DEEP_OK = new Set(['architect', 'reviewer']);

// Ước lượng token của nội dung tool_result. Ảnh ~1.6K; PDF/tài liệu base64 ước theo dung lượng
// (~2K token mỗi 100KB), vì độ dài chuỗi base64 không phản ánh token thật.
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
  // Độ dài prompt (để chọn bậc giá) gồm cả token đọc và ghi cache.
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
    try { yield JSON.parse(line); } catch { /* dòng hỏng */ }
  }
}

function agentTypeOf(file) {
  try {
    const m = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
    return m.agentType || m.subagent_type || m.type || '?';
  } catch { return '?'; }
}

// Quét một file transcript (main hoặc subagent); cộng dồn vào session state `s`.
async function scanFile(file, role, s, opts) {
  const { since, seen } = opts;
  const agentType = role === 'sub' ? agentTypeOf(file) : 'main';
  const tag = `${s.project}/${s.id.slice(0, 8)}${role === 'sub' ? `/${agentType}` : ''}`;
  const toolUse = {};
  let liveI3 = 0, liveI7 = 0, lastT = null;
  const ctxs = []; // [ctx, pr] mỗi lượt, để tính I2 sau khi biết phần nạp sẵn
  const fullReads = {};
  for await (const j of jsonl(file)) {
    if (j.type === 'system' && j.subtype === 'compact_boundary') { liveI3 = 0; liveI7 = 0; continue; }
    const m = j.message;
    if (!m) continue;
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
    // I1: phần vượt trần bị đọc lại ở lượt này
    if (c.ctx > LIMITS.ctx) add(s.v, 'I1', (c.ctx - LIMITS.ctx) * c.pr / 1e6, where);
    ctxs.push([c.ctx, c.pr]);
    // I3/I7: kết quả tool vi phạm bị đọc lại ở mỗi lượt sau
    if (liveI3) { s.v.I3.usd += liveI3 * c.pr / 1e6; }
    if (liveI7) { s.v.I7.usd += liveI7 * c.pr / 1e6; }
    // I4: model bậc Sâu ngoài architect/reviewer → phần chênh so với giá model tham chiếu
    if (familyOf('claude', m.model)?.tier === 'deep' && !DEEP_OK.has(agentType)) {
      const alt = callCost(m.model, m.usage, MODELS.claude.reference);
      if (alt) add(s.v, 'I4', Math.max(0, c.cost - alt.cost), where);
    }
    // I5: ghi lại cache lớn sau khi nghỉ
    const wTok = m.usage.cache_creation_input_tokens || 0;
    if (lastT && t - lastT > LIMITS.idleMs && wTok > LIMITS.rewrite) add(s.v, 'I5', c.write, `${where} nghỉ ${Math.round((t - lastT) / 60e3)}p`);
    lastT = t;
  }
  // I2: phần nạp sẵn = context nhỏ nhất của file (lượt đầu có thể đã chứa lịch sử khi resume).
  // Mỗi lượt bị tính phần nạp sẵn vượt trần, không quá context thật của lượt đó.
  if (ctxs.length) {
    const prefix = Math.min(...ctxs.map(([x]) => x));
    if (prefix > LIMITS.prefix) {
      const usd = ctxs.reduce((a, [, pr]) => a + (prefix - LIMITS.prefix) * pr / 1e6, 0);
      add(s.v, 'I2', usd, `${tag} nạp sẵn ${Math.round(prefix / 1e3)}K`);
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

export function report({ total, sessions, inv, unpriced }, { since }) {
  const $ = (x) => `$${x.toFixed(0)}`;
  const L = [];
  L.push(`# Token audit (từ ${since.toISOString().slice(0, 10)})`, '');
  L.push(`Tổng: **${$(total)}** quy đổi giá API · ${sessions.length} session · ${sessions.reduce((a, s) => a + s.calls, 0)} lượt gọi`, '');
  L.push('| Bất biến | Vi phạm | $ chặn được (ước tính) | % tổng | Giữ? | Ví dụ tệ nhất |', '|---|---|---|---|---|---|');
  for (const [k, d] of Object.entries(INVARIANTS)) {
    const r = inv[k];
    const pct = total ? (r.usd / total) * 100 : 0;
    const keep = k === 'I6' ? 'chưa đo được' : pct >= 1 ? 'giữ' : 'bỏ (<1%)';
    L.push(`| ${k} ${d} | ${r.n} | ${$(r.usd)} | ${pct.toFixed(1)}% | ${keep} | ${r.worst?.where ?? '—'} |`);
  }
  L.push('', 'Các khoản chồng lên nhau (một lượt gọi có thể vi phạm nhiều bất biến), không cộng thành tổng.', '');
  const big = [...sessions].sort((a, b) => b.cost - a.cost);
  const over = big.filter((s) => s.cost > LIMITS.session);
  L.push(`Session > $${LIMITS.session}: **${over.length}** (chiếm ${$(over.reduce((a, s) => a + s.cost, 0))})`, '');
  L.push('| Session | $ | Lượt | Ngày | Vi phạm lớn nhất |', '|---|---|---|---|---|');
  for (const s of big.slice(0, 15)) {
    const top = Object.entries(s.v).filter(([k]) => k !== 'I8').sort((a, b) => b[1].usd - a[1].usd).slice(0, 2).map(([k, r]) => `${k} ${$(r.usd)}`).join(', ');
    L.push(`| ${s.project.replace(/^[A-Za-z]--/, '')}/${s.id.slice(0, 8)} | ${$(s.cost)} | ${s.calls} | ${s.first.toISOString().slice(5, 10)}→${s.last.toISOString().slice(5, 10)} | ${top} |`);
  }
  const unknown = Object.keys(unpriced).filter((m) => isUnknown('claude', m));
  const known = Object.keys(unpriced).filter((m) => !unknown.includes(m));
  if (known.length) L.push('', `Model chưa có giá (bỏ qua): ${known.join(', ')}`);
  if (unknown.length) L.push('', `Model chưa biết (không đoán bậc, không đoán giá): ${unknown.join(', ')}`);
  for (const w of MODEL_WARNINGS) L.push('', `Khai model bị bỏ qua: ${w}`);
  return L.join('\n');
}

async function main() {
  const a = process.argv.slice(2);
  const arg = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  const root = arg('--root', path.join(os.homedir(), '.claude', 'projects'));
  const days = arg('--days');
  const since = days ? new Date(Date.now() - Number(days) * 864e5) : new Date(arg('--since', '1970-01-01'));
  const res = await audit({ root, since });
  const md = report(res, { since });
  const out = arg('--out');
  if (out) fs.writeFileSync(out, md);
  const js = arg('--json');
  if (js) fs.writeFileSync(js, JSON.stringify({ total: res.total, inv: res.inv, sessions: res.sessions.map((s) => ({ ...s, v: undefined, violations: Object.fromEntries(Object.entries(s.v).map(([k, r]) => [k, { n: r.n, usd: +r.usd.toFixed(2) }])) })) }, null, 1));
  console.log(md);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

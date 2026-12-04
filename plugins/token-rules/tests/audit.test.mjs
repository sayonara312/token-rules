import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { audit, callCost, report, LIMITS } from '../lib/audit.mjs';
import { surface, projectFolder } from '../lib/surface.mjs';

let n = 0;
const T0 = Date.parse('2026-11-10T00:00:00Z');
const ts = (min) => new Date(T0 + min * 60e3).toISOString();
const call = (min, { model = 'claude-sonnet-5-5', read = 10e3, write = 0, out = 100, content = [] } = {}) => ({
  type: 'assistant', timestamp: ts(min), requestId: `r${++n}`,
  message: { id: `m${n}`, model, content, usage: { input_tokens: 0, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write } },
});
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const toolResult = (min, id, chars) => ({ type: 'user', timestamp: ts(min), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x'.repeat(chars) }] } });

function fixture(lines, { subs = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tka-'));
  const pdir = path.join(root, 'D--Proj');
  fs.mkdirSync(pdir);
  fs.writeFileSync(path.join(pdir, 'sess1.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  for (const [name, { type, lines: sl }] of Object.entries(subs)) {
    const sd = path.join(pdir, 'sess1', 'subagents');
    fs.mkdirSync(sd, { recursive: true });
    fs.writeFileSync(path.join(sd, `${name}.jsonl`), sl.map((l) => JSON.stringify(l)).join('\n'));
    fs.writeFileSync(path.join(sd, `${name}.meta.json`), JSON.stringify({ agentType: type }));
  }
  return root;
}

test('clean session has no violations', async () => {
  const r = await audit({ root: fixture([call(0), call(1), call(2)]) });
  for (const [k, v] of Object.entries(r.inv)) assert.equal(v.n, 0, k);
  assert.ok(r.total > 0);
});

test('I1 flags calls over the context cap and prices only the excess', async () => {
  const r = await audit({ root: fixture([call(0), call(1, { read: 250e3 })]) });
  assert.equal(r.inv.I1.n, 1);
  assert.ok(Math.abs(r.inv.I1.usd - (50e3 * 0.1) / 1e6) < 1e-9);
});

test('I2 counts an oversized prefix once per file but charges every call', async () => {
  const r = await audit({ root: fixture([call(0, { read: 30e3 }), call(1, { read: 31e3 }), call(2, { read: 32e3 })]) });
  assert.equal(r.inv.I2.n, 1);
  assert.ok(Math.abs(r.inv.I2.usd - (3 * 10e3 * 0.1) / 1e6) < 1e-9);
});

test('I2 uses the smallest context as the prefix (resumed session starts big)', async () => {
  const r = await audit({ root: fixture([call(0, { read: 500e3 }), call(1, { read: 25e3 }), call(2, { read: 26e3 })]) });
  assert.equal(r.inv.I2.n, 1);
  assert.ok(Math.abs(r.inv.I2.usd - (3 * 5e3 * 0.1) / 1e6) < 1e-9);
});

test('PDF document blocks are estimated by size, not base64 length', async () => {
  const data = 'A'.repeat(400e3); // ~300KB PDF → ~6K tokens, under the I3 cap
  const r = await audit({ root: fixture([
    call(0, { content: [toolUse('p', 'Read', { file_path: 'a.pdf' })] }),
    { type: 'user', timestamp: ts(0.5), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'p', content: [{ type: 'document', source: { type: 'base64', data } }] }] } },
    call(1),
  ]) });
  assert.equal(r.inv.I3.n, 0);
});

test('I3 carries a big main-session tool result until compaction', async () => {
  const big = LIMITS.toolResult * 3.2 * 2; // ~16K tokens
  const r = await audit({ root: fixture([
    call(0, { content: [toolUse('t1', 'Bash', { command: 'cat big.log' })] }),
    toolResult(0.5, 't1', big),
    call(1), call(2),
    { type: 'system', subtype: 'compact_boundary', timestamp: ts(3) },
    call(4),
  ]) });
  assert.equal(r.inv.I3.n, 1);
  assert.ok(Math.abs(r.inv.I3.usd - (2 * 16e3 * 0.1) / 1e6) < 1e-6);
});

test('I3 ignores big tool results inside subagents', async () => {
  const big = LIMITS.toolResult * 3.2 * 2;
  const r = await audit({ root: fixture([call(0)], { subs: { a1: { type: 'implementer', lines: [
    call(1, { content: [toolUse('s1', 'Read', { file_path: 'a.ts' })] }), toolResult(1.5, 's1', big), call(2),
  ] } } }) });
  assert.equal(r.inv.I3.n, 0);
});

test('I4 charges Opus outside architect/reviewer as the Sonnet price gap', async () => {
  const r = await audit({ root: fixture([call(0, { model: 'claude-opus-5-5' })], { subs: {
    a1: { type: 'architect', lines: [call(1, { model: 'claude-opus-5-5' })] },
    a2: { type: 'implementer', lines: [call(2, { model: 'claude-opus-5-5' })] },
  } }) });
  assert.equal(r.inv.I4.n, 2);
  const u = { input_tokens: 0, output_tokens: 100, cache_read_input_tokens: 10e3, cache_creation_input_tokens: 0 };
  const gap = callCost('claude-opus-5-5', u).cost - callCost('x', u, 'claude-sonnet-5-5').cost;
  assert.ok(Math.abs(r.inv.I4.usd - 2 * gap) < 1e-9);
});

test('a prompt over the long tier threshold, cache reads and writes included, is priced higher as a whole', () => {
  const u = (extra) => ({ input_tokens: 10e3, output_tokens: 1000, cache_read_input_tokens: 60e3, cache_creation_input_tokens: 30e3 + extra });
  const at = callCost('claude-haiku-5-5', u(0));   // exactly 100,000
  const over = callCost('claude-haiku-5-5', u(1)); // 100.001
  const usd = (pi, po, pr, w) => (10e3 * pi + 1000 * po + 60e3 * pr + w * pi * 1.25) / 1e6;
  assert.equal(at.ctx, 100e3);
  assert.ok(Math.abs(at.cost - usd(0.1, 0.5, 0.01, 30e3)) < 1e-12);
  assert.equal(at.pr, 0.01);
  assert.ok(Math.abs(over.cost - usd(0.5, 2.5, 0.05, 30e3 + 1)) < 1e-12);
  assert.equal(over.pr, 0.05);
  // The reference price decides the tier, not the call's model name.
  assert.equal(callCost('x', u(1), 'claude-haiku-5-5').cost, over.cost);
});

test('I5 flags a large cache rewrite after idle, not a quick one', async () => {
  const r = await audit({ root: fixture([call(0), call(2, { write: 80e3 }), call(20, { write: 80e3 }), call(21, { write: 10e3 })]) });
  assert.equal(r.inv.I5.n, 1);
});

test('I7 flags the third full read of the same file, not ranged reads', async () => {
  const lines = [];
  for (let i = 0; i < 3; i++) lines.push(call(i, { content: [toolUse(`f${i}`, 'Read', { file_path: 'X.tsx' })] }), toolResult(i + 0.5, `f${i}`, 3200));
  lines.push(call(5, { content: [toolUse('g', 'Read', { file_path: 'X.tsx', offset: 1, limit: 50 })] }), toolResult(5.5, 'g', 3200), call(6));
  const r = await audit({ root: fixture(lines) });
  assert.equal(r.inv.I7.n, 1);
  assert.ok(r.inv.I7.usd > 0);
});

test('I8 charges only the part of a session above the cap', async () => {
  const lines = [];
  for (let i = 0; i < 30; i++) lines.push(call(i, { model: 'claude-opus-5-5', out: 50e3 })); // $1 each → ~$30
  const r = await audit({ root: fixture(lines) });
  assert.equal(r.inv.I8.n, 1);
  assert.ok(Math.abs(r.inv.I8.usd - (r.total - LIMITS.session)) < 1e-9);
});

test('duplicate usage lines (same message+request) are counted once', async () => {
  const c = call(0);
  const r = await audit({ root: fixture([c, c, c]) });
  assert.equal(r.sessions[0].calls, 1);
});

test('since filter skips older calls', async () => {
  const r = await audit({ root: fixture([call(0), call(60 * 24 * 3)]), since: new Date(T0 + 864e5) });
  assert.equal(r.sessions[0].calls, 1);
});

// ---------- preloaded text ----------

const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const chars = (n) => 'x'.repeat(n);
function machine() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-'));
  const claude = path.join(home, '.claude');
  const cwd = path.join(home, 'proj');
  fs.mkdirSync(cwd);
  return { home, claude, cwd, env: { HOME: home, USERPROFILE: home } };
}
const byKind = (s) => Object.fromEntries(s.rows.map((r) => [r.name ?? r.kind, r]));

test('preloaded text: memory with @imports, rules, index and two plugins', () => {
  const m = machine();
  put(path.join(m.claude, 'CLAUDE.md'), `@extra.md\n\`@skip.md\`\n${chars(298)}`);
  put(path.join(m.claude, 'extra.md'), chars(320));
  put(path.join(m.claude, 'skip.md'), chars(9999));
  put(path.join(m.claude, 'rules', 'scoped.md'), `---\npaths: ["*.ts"]\n---\n${chars(9999)}`);
  put(path.join(m.cwd, 'CLAUDE.md'), chars(640));
  put(path.join(m.cwd, 'AGENTS.md'), chars(9999));
  put(path.join(m.claude, 'projects', projectFolder(m.cwd), 'memory', 'MEMORY.md'), chars(160));
  const plugins = {};
  for (const name of ['one', 'two']) {
    const dir = path.join(m.home, 'plugins', name);
    plugins[`${name}@mk`] = [{ scope: 'user', installPath: dir }];
    put(path.join(dir, 'skills', 'abc', 'SKILL.md'), `---\nname: abc\ndescription: "${chars(317)}"\n---\nbody`);
    put(path.join(dir, 'skills', 'off', 'SKILL.md'), `---\ndescription: ${chars(999)}\ndisable-model-invocation: true\n---\n`);
    put(path.join(dir, 'agents', 'ag.md'), `---\nname: ag\ndescription: >\n  ${chars(318)}\n---\n`);
  }
  put(path.join(m.claude, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins }));
  put(path.join(m.cwd, '.mcp.json'), JSON.stringify({ mcpServers: { a: {}, b: {} } }));
  const s = surface(m.cwd, m.env, m.home);
  const r = byKind(s);
  assert.deepEqual([r.userMemory.count, r.userMemory.tokens], [2, Math.round((298 + '@extra.md\n`@skip.md`\n'.length + 320) / 3.2)]);
  assert.deepEqual([r.projectMemory.count, r.projectMemory.tokens], [1, 200]);
  assert.equal(r.memoryIndex.tokens, 50);
  assert.deepEqual([r['one@mk'].count, r['one@mk'].tokens], [2, 200]);
  assert.equal(r['two@mk'].tokens, 200);
  assert.equal(s.mcpServers, 2);
});

test('preloaded text: a missing source is unmeasured, never 0; AGENTS.md counts without a CLAUDE.md', () => {
  const m = machine();
  const empty = byKind(surface(m.cwd, m.env, m.home));
  for (const kind of ['userMemory', 'projectMemory', 'memoryIndex', 'userDescriptions']) assert.equal(empty[kind].tokens, null, kind);
  put(path.join(m.cwd, 'AGENTS.md'), chars(320));
  assert.equal(byKind(surface(m.cwd, m.env, m.home)).projectMemory.tokens, 100);
});

test('preloaded text: the report shows the section next to the measured preload', async () => {
  const m = machine();
  const hook = (event, chars_) => ({ type: 'attachment', attachment: { type: 'hook_additional_context', hookEvent: event, content: [chars(chars_)] } });
  const res = await audit({ root: fixture([hook('SessionStart', 320), call(0, { read: 30e3 }), hook('SessionStart', 9999), call(1, { read: 31e3 })]) });
  const md = report(res, { since: new Date(0), loaded: surface(m.cwd, m.env, m.home) });
  assert.match(md, /## Phần nạp sẵn của /);
  assert.match(md, /\| chưa đo \|/);
  assert.match(md, /hook SessionStart.*\| 1 \| 100 \|/);
  const bare = await audit({ root: fixture([call(0)]) });
  assert.match(report(bare, { since: new Date(0), loaded: surface(m.cwd, m.env, m.home) }), /hook SessionStart.*\| — \| chưa đo \|/);
  assert.match(md, /Mọi dự án: trung vị.*30000 token \(1 session\)/);
});

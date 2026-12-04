import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// All data in this file is fake. Model names take the shape of real names so prices can be looked up.
for (const v of Object.keys(process.env)) if ((v.startsWith('TOKEN_RULES_') && v !== 'TOKEN_RULES_LANG')) delete process.env[v];
const { antigravityCost, readConversation, sqlite } = await import('../lib/antigravity.mjs');
const { antigravityUsage } = await import('../lib/antigravity-usage.mjs');
const { ANTIGRAVITY_FORMS, antigravityLine, classifyAntigravity } = await import('../lib/readers.mjs');
const { loadModels, priceOf } = await import('../lib/models.mjs');
const { report } = await import('../lib/usage.mjs');

const root = path.join(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ag-'));
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
const needsSqlite = { skip: sqlite() ? false : 'cần node:sqlite' };

// ---- Minimal protobuf encoding: { field number: number | string | object | array | Buffer } ----
function varint(n) {
  const out = [];
  do { out.push((n % 128) | (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return Buffer.from(out);
}
function pb(message) {
  return Buffer.concat(Object.entries(message).flatMap(([field, value]) => [value].flat().filter((v) => v !== undefined).map((v) => {
    if (typeof v === 'number') return Buffer.concat([varint(field * 8), varint(v)]);
    const body = Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v) : pb(v);
    return Buffer.concat([varint(field * 8 + 2), varint(body.length), body]);
  })));
}
const usage = (id, input, output, cacheRead = 0, { code = 7, cacheWrite } = {}) =>
  ({ 1: code, 2: input, 3: output, 4: cacheWrite, 5: cacheRead || undefined, 11: id });
const gen = (u, { step, display = 'Gemini 4 Hydrogen (High)', internal = 'internal-x', retries = [] } = {}) =>
  pb({ 1: { 4: u, 17: retries.map((r) => ({ 2: r })), 19: internal, 21: display }, 2: step === undefined ? undefined : varint(step) });
const meta = (extra = {}, when = Date.parse('2026-12-01')) => pb({ 1: { 1: when / 1000 }, ...extra });

// Fake database: gens = [Buffer], steps = [{ idx, type, metadata, payload }]
function database(file, gens, steps = []) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new (sqlite().DatabaseSync)(file);
  db.exec('create table if not exists gen_metadata (idx integer primary key, data blob);'
    + 'create table if not exists steps (idx integer primary key, step_type integer, metadata blob, step_payload blob)');
  const g = db.prepare('insert or replace into gen_metadata values (?, ?)');
  gens.forEach((data, i) => g.run(i, data));
  const s = db.prepare('insert or replace into steps values (?, ?, ?, ?)');
  for (const x of steps) s.run(x.idx, x.type ?? 15, x.metadata ?? meta(), x.payload ?? null);
  db.close();
  return file;
}

// A fake app: returns the db path and transcript of conversation `id`.
function session(home, id, { app = 'antigravity-cli', gens, steps, lines }) {
  const dir = path.join(home, app);
  const logs = path.join(dir, 'brain', id, '.system_generated', 'logs');
  fs.mkdirSync(logs, { recursive: true });
  const transcript = path.join(logs, 'transcript.jsonl');
  if (lines) fs.writeFileSync(transcript, jsonl(lines));
  const db = path.join(dir, 'conversations', `${id}.db`);
  if (gens) database(db, gens, steps);
  return { db, transcript, dir };
}

const guard = (id, transcriptPath, env = {}, modelName) => {
  const out = execFileSync(process.execPath, [path.join(root, 'hooks', 'antigravity.mjs'), 'guard'], {
    input: JSON.stringify({ conversationId: id, transcriptPath, modelName }), env: { ...process.env, ...env }, encoding: 'utf8',
  });
  return JSON.parse(out).injectSteps?.[0].systemMessage.systemMessage ?? '';
};

// ---- Line form classification ----
const line = (form, extra = {}) => { const [source, type] = form.split('/'); return { step_index: 1, source, type, status: 'DONE', content: 'x', ...extra }; };

for (const [form, { usage: carries, reason }] of Object.entries(ANTIGRAVITY_FORMS)) {
  test(`line form ${form}: ${carries ? 'read when it carries tokens, skipped with a reason otherwise' : 'skipped with a reason'}`, () => {
    assert.deepEqual(classifyAntigravity(line(form)), { form, known: true, read: false, reason });
    assert.ok(reason.length > 5);
    const f = { cost: 0, keys: [] };
    const st = {};
    antigravityLine(JSON.stringify(line(form)), f, st);
    assert.deepEqual(f.keys, []);
    if (!carries) return;
    const full = line(form, { input_tokens: 10, cache_read_tokens: 20, output_tokens: 3 });
    assert.deepEqual([classifyAntigravity(full).read, classifyAntigravity(full).reason], [true, null]);
    antigravityLine(JSON.stringify(full), f, st);
    assert.equal(f.keys.length, 1);
  });
}

test('an unseen line form is reported as unknown, and its tokens are still counted', () => {
  assert.deepEqual(classifyAntigravity(line('MODEL/SOMETHING_NEW')), { form: 'MODEL/SOMETHING_NEW', known: false, read: false, reason: 'dạng chưa gặp' });
  assert.equal(classifyAntigravity(line('MODEL/SOMETHING_NEW', { input_tokens: 1 })).read, true);
  assert.equal(classifyAntigravity(null).known, false);
});

test('a rewritten step is a second call; a checkpoint does not move the context', () => {
  const f = { cost: 0, keys: [], main: true };
  const st = {};
  const read = (x) => antigravityLine(JSON.stringify(x), f, st);
  read(line('MODEL/PLANNER_RESPONSE', { input_tokens: 10, output_tokens: 1 }));
  read(line('MODEL/PLANNER_RESPONSE', { input_tokens: 10, output_tokens: 1 }));
  read(line('MODEL/PLANNER_RESPONSE', { input_tokens: 30, output_tokens: 1 }));
  read(line('SYSTEM/CHECKPOINT', { step_index: 2, input_tokens: 999, output_tokens: 1 }));
  assert.deepEqual([f.keys.length, st.ctx], [3, 30]);
});

// ---- Prices ----
test('cost: by public display name, other vendors from their own price list, nothing without grounds', () => {
  const call = (name, extra) => ({ name, input: 1e6, output: 1e6, cacheRead: 0, cacheWrite: 0, at: Date.parse('2026-12-01'), ...extra });
  assert.equal(antigravityCost(call('Gemini 4 Hydrogen (High)')), 1.5 + 7.5);
  assert.equal(antigravityCost(call('Claude Sonnet 4.6 (Thinking)')), 3 + 15);
  for (const name of ['Orchestrator (Neon)', 'gemini-4-hydrogen-tiered-high', 'gemini-9-new', null]) assert.equal(antigravityCost(call(name)), null);
  assert.equal(antigravityCost(call('Gemini 4 Hydrogen (High)', { cacheWrite: 5 })), null);
});

test('cost: an announced price change applies from its date; without a call time there is no figure', () => {
  const call = (at) => ({ name: 'Gemini 3.8 Flash (Medium)', input: 1e6, output: 0, cacheRead: 0, at });
  assert.equal(antigravityCost(call(Date.parse('2026-12-31T23:59:59Z'))), 0.75);
  assert.equal(antigravityCost(call(Date.parse('2027-01-01T00:00:00Z'))), 1.5);
  assert.equal(antigravityCost(call(undefined)), null);
  const { data } = loadModels({ TOKEN_RULES_MODELS: '{"antigravity":{"prices":{"gemini-3.8-flash":[1,2,0.1]}}}' });
  assert.equal(data.antigravity.priceChanges['gemini-3.8-flash'], undefined);
});

test('cost: the long-prompt tier counts cached tokens too', () => {
  assert.deepEqual(priceOf('antigravity', 'gemini-3.1-pro', 200000), [2, 12, 0.2]);
  assert.equal(antigravityCost({ name: 'Gemini 3.1 Pro (High)', input: 1, output: 0, cacheRead: 1e6 }), (4 + 1e6 * 0.4) / 1e6);
});

// ---- Database ----
test('database: planner calls, retries, checkpoint and browser calls, each counted once', needsSqlite, () => {
  const file = database(path.join(tmp(), 'c.db'),
    [gen(usage('a', 10, 5, 100), { step: 1, retries: [usage('a', 10, 5, 100), usage('failed', 8, 1)] })],
    [
      { idx: 1, metadata: meta({ 9: usage('a', 10, 5, 100) }) },
      { idx: 2, type: 23, metadata: meta({ 9: usage('summary', 20, 2), 28: { 2: usage('summary', 20, 2) } }) },
      { idx: 3, type: 85, payload: pb({ 6: { 2: { 5: { 9: usage('browser', 30, 3) } } } }) },
    ]);
  const r = readConversation(file);
  assert.deepEqual(r.calls.map((c) => [c.key, c.input, c.main]), [['a', 10, true], ['failed', 8, false], ['summary', 20, false], ['browser', 30, false]]);
  assert.deepEqual(r.names, { 7: 'Gemini 4 Hydrogen (High)' });
  assert.deepEqual([r.calls[0].at, r.gen, r.step], [Date.parse('2026-12-01'), 0, 3]);
  // Reading on after stepping back a few lines: only old calls are seen again (the caller skips them by key), the cursor does not change.
  const again = readConversation(file, r);
  assert.ok(again.calls.every((c) => r.calls.some((x) => x.key === c.key)));
  assert.deepEqual([again.gen, again.step, again.mark], [r.gen, r.step, r.mark]);
  assert.equal(readConversation(path.join(tmp(), 'missing.db')), null);
  fs.writeFileSync(file, 'not a database');
  assert.equal(readConversation(file), null);
});

// ---- Hook ----
const state = () => ({ TOKEN_GUARD_STATE_DIR: tmp() });

test('guard: prices the session from the database even when the transcript has no tokens (IDE)', needsSqlite, () => {
  const home = tmp();
  const s = session(home, 'main', {
    app: 'antigravity-ide',
    lines: [line('MODEL/PLANNER_RESPONSE')],
    gens: [gen(usage('a', 8e6, 0, 160e3), { step: 1 })],
    steps: [{ idx: 1 }],
  });
  const env = state();
  assert.match(guard('main', s.transcript, env), /R1: session ~\$12 quy đổi, context ~8160K/);
  assert.equal(guard('main', s.transcript, env), '');
});

test('guard: child conversations add to the cost, and new calls are not counted twice', needsSqlite, () => {
  const home = tmp();
  const s = session(home, 'main', { lines: [], gens: [gen(usage('a', 1e6, 0), { step: 1 })], steps: [{ idx: 1 }] });
  session(home, 'child', { gens: [gen(usage('b', 1e6, 0), { step: 1 })], steps: [{ idx: 1 }] });
  const subs = path.join(s.dir, 'brain', 'main', '.system_generated', 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  fs.writeFileSync(path.join(subs, 'child.json'), '{}');
  const env = { ...state(), TOKEN_RULES_BUDGET: '2', TOKEN_RULES_CTX_WARN: '100M', TOKEN_RULES_CTX_HARD: '200M' };
  assert.match(guard('main', s.transcript, env), /session ~\$3 quy đổi, context ~1000K/);
  const st = () => JSON.parse(fs.readFileSync(path.join(env.TOKEN_GUARD_STATE_DIR, 'main.json'), 'utf8'));
  database(s.db, [gen(usage('a', 1e6, 0), { step: 1 }), gen(usage('c', 1e6, 0), { step: 2 })], [{ idx: 1 }, { idx: 2 }]);
  guard('main', s.transcript, env);
  guard('main', s.transcript, env);
  const files = Object.values(st().files);
  assert.equal(files.reduce((a, f) => a + f.cost, 0), 4.5);
  assert.equal(st().mainCalls, 2);
});

test('guard: R2 fires after 20 planner calls, named from the database when the hook gives no model', needsSqlite, () => {
  const home = tmp();
  const gens = Array.from({ length: 20 }, (_, i) => gen(usage(`g${i}`, 10, 1), { step: i, display: 'Gemini 4 Neon (High)' }));
  const s = session(home, 'main', { lines: [], gens, steps: gens.map((_, idx) => ({ idx })) });
  assert.match(guard('main', s.transcript, state()), /R2: session đang chạy model bậc Sâu trở lên/);
});

test('guard: an unpriced model warns on context without a dollar figure', needsSqlite, () => {
  const s = session(tmp(), 'main', { lines: [], gens: [gen(usage('a', 160e3, 1), { step: 1, display: 'Orchestrator (Neon)' })], steps: [{ idx: 1 }] });
  const note = guard('main', s.transcript, state());
  assert.match(note, /session context ~160K/);
  assert.doesNotMatch(note, /\$/);
});

test('guard: without a readable database it falls back to the transcript, context only', () => {
  const s = session(tmp(), 'main', { lines: [line('MODEL/PLANNER_RESPONSE', { input_tokens: 160e3, output_tokens: 1 })] });
  assert.match(guard('main', s.transcript, state()), /session context ~160K/);
});

test('guard: a rewind that reuses row numbers still counts the new calls', needsSqlite, () => {
  const turns = (ids) => [ids.map((id, i) => gen(usage(id, 1e6, 0), { step: i })), ids.map((_, idx) => ({ idx }))];
  const s = session(tmp(), 'main', { lines: [], gens: turns(['a', 'b', 'c', 'd', 'e', 'f'])[0], steps: turns(['a', 'b', 'c', 'd', 'e', 'f'])[1] });
  const env = state();
  guard('main', s.transcript, env);
  fs.rmSync(s.db);
  database(s.db, ...turns(['a', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7']));
  guard('main', s.transcript, env);
  guard('main', s.transcript, env);
  const st = JSON.parse(fs.readFileSync(path.join(env.TOKEN_GUARD_STATE_DIR, 'main.json'), 'utf8'));
  assert.deepEqual([st.mainCalls, Object.values(st.files)[0].cost], [13, 13 * 1.5]);
});

test('guard: re-reading rows without a response id, far from their steps, adds nothing', needsSqlite, () => {
  const gens = [0, 1, 2, 3, 4].map((i) => gen(usage(undefined, 100 + i, 1), { step: i * 6 }));
  const steps = Array.from({ length: 30 }, (_, idx) => ({ idx }));
  const s = session(tmp(), 'main', { lines: [], gens, steps });
  const env = state();
  for (let i = 0; i < 3; i++) guard('main', s.transcript, env);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.TOKEN_GUARD_STATE_DIR, 'main.json'), 'utf8')).mainCalls, 5);
});

test('guard: calls first read from the transcript are not counted again from the database', needsSqlite, () => {
  const s = session(tmp(), 'main', { lines: [line('MODEL/PLANNER_RESPONSE', { input_tokens: 10, output_tokens: 1 })] });
  const env = state();
  guard('main', s.transcript, env);
  database(s.db, [gen(usage('a', 10, 1), { step: 1 })], [{ idx: 1 }]);
  guard('main', s.transcript, env);
  const st = JSON.parse(fs.readFileSync(path.join(env.TOKEN_GUARD_STATE_DIR, 'main.json'), 'utf8'));
  assert.deepEqual([st.mainCalls, Object.keys(st.files).length], [1, 1]);
});

test('usage: the same line written twice is not a rewritten step', needsSqlite, () => {
  const home = tmp();
  const same = line('MODEL/PLANNER_RESPONSE', { input_tokens: 40, output_tokens: 1 });
  session(home, 'x', { lines: [same, same], gens: [gen(usage('a', 41, 1), { step: 1 })] });
  const c = antigravityUsage({ root: home }).check;
  assert.deepEqual([c.rewritten, c.unexplained], [0, 1]);
});

// ---- Measuring and cross-checking ----
test('usage: reconciles every transcript line with the database and counts every conversation', needsSqlite, () => {
  const home = tmp();
  const planner = (step_index, input_tokens) => line('MODEL/PLANNER_RESPONSE', { step_index, input_tokens, output_tokens: 1 });
  session(home, 'compared', {
    lines: [planner(1, 10), planner(2, 20), planner(2, 25), planner(3, 999), planner(4, 40), line('USER_EXPLICIT/USER_INPUT', { step_index: 4 })],
    gens: [gen(usage('a', 10, 1), { step: 1 }), gen(usage('b', 25, 1), { step: 2 }), gen(usage('extra', 7, 1))],
  });
  const ide = [gen(usage('i', 100, 2), { step: 1 })];
  session(home, 'from-ide', { app: 'antigravity-ide', lines: [line('MODEL/PLANNER_RESPONSE')], gens: ide });
  session(home, 'from-ide', { app: 'antigravity', gens: ide }); // the app's copy
  const old = path.join(home, 'antigravity', 'conversations');
  fs.writeFileSync(path.join(old, 'legacy.pb'), 'encrypted');

  const r = antigravityUsage({ root: home });
  const c = r.check;
  assert.deepEqual([c.conversations, c.withDatabase, c.compared, c.databaseOnly, c.legacyNoTokens], [3, 2, 1, 1, 1]);
  // 999 is not in the database and its step was not rewritten: unexplained. 20 and 40 belong to a rewritten step.
  assert.deepEqual([c.lines, c.matched, c.rewritten, c.unexplained, c.callsOnlyInDatabase], [5, 2, 2, 1, 1]);
  assert.deepEqual([c.mismatchedConversations, c.unknownForms, c.drift.input], [1, 0, '0.000%']);
  assert.equal(r.models['gemini-4-hydrogen'].calls, 4);
  assert.equal(r.models['gemini-4-hydrogen'].input, 10 + 25 + 7 + 100);
  assert.match(report(r), /gemini-4-hydrogen \| 4 \|.*\$0\.00/);
  assert.match(report(r), /MODEL\/PLANNER_RESPONSE \| 5 \| 1 \|/);
});

test('usage: honours --days by the newest file of a conversation, and lists unreadable databases', needsSqlite, () => {
  const home = tmp();
  const s = session(home, 'x', { gens: [gen(usage('a', 10, 1))] });
  assert.equal(antigravityUsage({ root: home, since: Date.now() + 1e6 }).check.conversations, 0);
  fs.writeFileSync(s.db, 'broken');
  assert.equal(antigravityUsage({ root: home }).unreadable.length, 1);
});

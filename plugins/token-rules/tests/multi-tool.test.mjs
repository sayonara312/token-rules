import './isolate-home.mjs'; // must come first: lib reads HOME as soon as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { check } from '../hooks/token-guard.mjs';
import { codexCost } from '../lib/codex.mjs';
import { R2, isCodex } from '../lib/tools.mjs';
import { codexUsage, antigravityUsage, report, walkCounter } from '../lib/usage.mjs';

// All data in this file is fake.
for (const v of Object.keys(process.env)) if ((v.startsWith('TOKEN_RULES_') && v !== 'TOKEN_RULES_LANG') || v === 'PLUGIN_ROOT' || v === 'CLAUDECODE') delete process.env[v];
const root = path.join(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mt-'));
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
const run = (file, args, input, env) => execFileSync(process.execPath, [path.join(root, 'hooks', file), ...args], {
  input: typeof input === 'string' ? input : JSON.stringify(input), env: { ...process.env, ...env }, encoding: 'utf8',
});

const ID = '00000000-0000-4000-8000-000000000001';
const usage = (input, output = 0, cached = 0) => ({
  input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0, output_tokens: output, total_tokens: input + output,
});
const turn = (model) => ({ type: 'turn_context', payload: { model } });
const count = (last, total) => ({ type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: last, total_token_usage: total } } });
const record = (id, u, thread) => ({ type: 'token_usage_record', payload: { response_id: id, usage: u, thread_token_usage: thread } });

function rollout(rows, name = `rollout-2026-12-03T00-00-00-${ID}.jsonl`) {
  const dir = path.join(tmp(), 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, name.endsWith('.zst') ? zlib.zstdCompressSync(jsonl(rows)) : jsonl(rows));
  return { file, home: path.dirname(dir) };
}

test('codexCost: cached tokens are part of input; long context costs more; unknown model is not priced', () => {
  assert.equal(codexCost('gpt-6-sol', usage(100e3, 10e3, 60e3)), (40e3 * 2 + 60e3 * 0.2 + 10e3 * 10) / 1e6);
  assert.equal(codexCost('gpt-6-sol', usage(300e3, 10e3)), (300e3 * 2 * 2 + 10e3 * 10 * 1.5) / 1e6);
  assert.equal(codexCost('some-new-model', usage(1)), null);
});

test('Codex guard: counts each call once from both record kinds and warns on context', () => {
  const u = usage(160e3, 100e3);
  const { file } = rollout([turn('gpt-6-sol'), count(u, u), record('r1', u, u), count(u, u)]);
  const state = tmp();
  const out = check({ session_id: 'c', transcript_path: file }, state);
  assert.match(out.hookSpecificOutput.additionalContext, /R1: session ~\$1 quy đổi, context ~160K/);
  const st = JSON.parse(fs.readFileSync(path.join(state, 'c.json'), 'utf8'));
  assert.equal(st.files[file].cost, codexCost('gpt-6-sol', u));
  assert.equal(st.mainCalls, 1);
});

test('Codex guard: the \\\\?\\ form of a transcript path is the same file, not a second one', { skip: process.platform !== 'win32' }, () => {
  const u = usage(160e3, 100e3);
  const { file } = rollout([turn('gpt-6-sol'), count(u, u)]);
  const state = tmp();
  check({ session_id: 'c', transcript_path: file }, state);
  check({ session_id: 'c', transcript_path: `\\\\?\\${file}` }, state);
  const st = JSON.parse(fs.readFileSync(path.join(state, 'c.json'), 'utf8'));
  assert.deepEqual(Object.keys(st.files), [file]);
  assert.equal(st.files[file].cost, codexCost('gpt-6-sol', u));
});

test('Codex guard: unpriced model warns on context without inventing a dollar figure', () => {
  const u = usage(160e3);
  const { file } = rollout([turn('some-new-model'), count(u, u)]);
  const out = check({ session_id: 'c', transcript_path: file }, tmp());
  assert.match(out.systemMessage, /session context ~160K/);
  assert.doesNotMatch(out.systemMessage, /\$/);
});

test('Codex guard: R2 names Astra after 20 calls', () => {
  const rows = [turn('gpt-6.2-astra')];
  for (let i = 1; i <= 20; i++) rows.push(count(usage(1000), usage(1000 * i)));
  const { file } = rollout(rows);
  assert.match(check({ session_id: 'c', transcript_path: file }, tmp()).systemMessage, /Astra/);
});

test('Codex usage: reads .zst, merges segments of a thread, reconciles with Codex totals', () => {
  const a = usage(1000, 10), b = usage(2000, 20, 500);
  const { home, file } = rollout([turn('gpt-6-sol'), record('r1', a, a), count(a, a)], `rollout-2026-12-03T00-00-00-${ID}.jsonl.zst`);
  fs.writeFileSync(path.join(path.dirname(file), `rollout-2026-12-03T01-00-00-${ID}_${ID}.jsonl`),
    jsonl([turn('gpt-6-sol'), record('r2', b, usage(3000, 30)), count(b, usage(3000, 30))]));
  const r = codexUsage({ root: home });
  assert.deepEqual([r.files, r.read, r.check.threads, r.check.matched, r.check.mismatched.length], [2, 2, 1, 1, 0]);
  assert.deepEqual([r.models['gpt-6-sol'].calls, r.models['gpt-6-sol'].input, r.models['gpt-6-sol'].cacheRead], [2, 2500, 500]);
  assert.match(report(r), /gpt-6-sol \| 2 \|/);
});

test('Codex usage: lists unreadable files and mismatches', () => {
  const a = usage(1000);
  const { home, file } = rollout([count(a, usage(5000))]);
  fs.writeFileSync(path.join(path.dirname(file), 'rollout-2026-12-03T00-00-00-broken.jsonl.zst'), 'not zstd');
  const r = codexUsage({ root: home });
  assert.equal(r.unreadable.length, 1);
  assert.equal(r.check.mismatched.length, 1);
  assert.deepEqual([r.check.explained, r.check.mismatched[0].inherited], [1, 4000]);
});

test('Codex usage: separates counter resets from unexplained gaps', () => {
  assert.deepEqual(walkCounter([[10, 10], [10, 20], [5, 5], [1, 9]]), { inherited: 0, reset: 20, gap: 3 });
});

const step = (i, input, extra = {}) => ({ step_index: i, type: 'PLANNER_RESPONSE', input_tokens: input, cache_read_tokens: 100e3, output_tokens: 5, ...extra });

test('Antigravity guard: injects a nested systemMessage once, silent otherwise', () => {
  const tp = path.join(tmp(), 'transcript.jsonl');
  fs.writeFileSync(tp, jsonl([step(1, 60e3)]));
  const env = { TOKEN_GUARD_STATE_DIR: tmp() };
  const input = { conversationId: 'a', transcriptPath: tp, modelName: 'x' };
  const first = JSON.parse(run('antigravity.mjs', ['guard'], input, env));
  assert.match(first.injectSteps[0].systemMessage.systemMessage, /R1: session context ~160K/);
  assert.equal(run('antigravity.mjs', ['guard'], input, env), '{}');
  assert.equal(run('antigravity.mjs', ['guard'], 'not json', env), '{}');
});

test('a stray PLUGIN_ROOT does not turn a Claude session into Codex', () => {
  const tp = path.join(tmp(), 's.jsonl');
  fs.writeFileSync(tp, jsonl([{ requestId: 'r', message: { id: 'm', model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 200e3, cache_creation_input_tokens: 0 } } }]));
  const out = check({ session_id: 's', transcript_path: tp }, tmp(), undefined, { PLUGIN_ROOT: 'x' });
  assert.match(out.systemMessage, /\$0 quy đổi, context ~200K/);
  assert.equal(isCodex({ transcript_path: null }, { PLUGIN_ROOT: 'x', CLAUDECODE: '1' }), false);
});

test('Antigravity SessionStart injects rules even with empty stdin', () => {
  assert.match(run('antigravity.mjs', ['session-start'], '', { GEMINI_HOME: tmp() }), /injectSteps/);
});

test('Antigravity R2 covers the Deep tiers but not the Orchestrator', () => {
  for (const m of ['claude-opus-5-5-medium', 'gemini-4-carbon-medium', 'gemini-4-neon-high']) assert.match(m, R2.antigravity.test);
  for (const m of ['gemini-pro-orchestrator-neon', 'gemini-4-hydrogen-high', 'claude-sonnet-5-5']) assert.doesNotMatch(m, R2.antigravity.test);
});

test('Antigravity and Codex SessionStart: generic rules, skipped when the user already has them', () => {
  const home = tmp();
  const env = { GEMINI_HOME: home, CODEX_HOME: home, PLUGIN_ROOT: root };
  const ag = () => run('antigravity.mjs', ['session-start'], {}, env);
  const cx = () => run('session-start.mjs', [], { source: 'startup', transcript_path: null }, env);
  assert.match(JSON.parse(ag()).injectSteps[0].systemMessage.systemMessage, /bậc Chuẩn/);
  assert.match(JSON.parse(cx()).hookSpecificOutput.additionalContext, /bậc Chuẩn/);
  fs.writeFileSync(path.join(home, 'AGENTS.md'), '**R1. Một session, một kết quả.**');
  assert.equal(ag(), '{}');
  assert.equal(cx(), '');
});

test('Antigravity SessionStart skips the rules from every place the user may keep them', () => {
  for (const file of ['GEMINI.md', 'AGENTS.md', path.join('config', 'rules', 'mine.md')]) {
    const home = tmp();
    fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    fs.writeFileSync(path.join(home, file), '**R1. Một session, một kết quả.**');
    assert.equal(run('antigravity.mjs', ['session-start'], '', { GEMINI_HOME: home }), '{}', file);
  }
});

test('Cursor SessionStart answers with additional_context, tolerating a BOM', () => {
  const out = run('session-start.mjs', [], '\uFEFF{"cursor_version":"1.0.0"}', {});
  assert.match(JSON.parse(out).additional_context, /R1\. Một session/);
});

test('Antigravity usage without a database: counts unique steps, carries the model forward, no price', () => {
  const home = tmp();
  const logs = path.join(home, 'antigravity-cli', 'brain', 'x', '.system_generated', 'logs');
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(logs, 'transcript.jsonl'), jsonl([step(1, 10, { model: 'm1' }), step(1, 10), step(2, 20), { step_index: 3 }]));
  const r = antigravityUsage({ root: home });
  assert.deepEqual([r.models.m1.calls, r.models.m1.input, r.models.m1.cost], [2, 30, null]);
});

test('manifests point at files that exist', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const commands = [
    ...Object.values(read('hooks.json')['token-rules']).flat(),
    ...Object.values(read(read('.cursor-plugin/plugin.json').hooks).hooks).flat(),
  ].map((h) => h.command.split(' ')[1]);
  for (const f of commands) assert.ok(fs.existsSync(path.join(root, f)), f);
  const version = read('.claude-plugin/plugin.json').version;
  for (const f of ['.antigravity-plugin/plugin.json', '.cursor-plugin/plugin.json']) assert.equal(read(f).version, version);
});

import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { check } from '../hooks/token-guard.mjs';

for (const v of Object.keys(process.env)) if ((v.startsWith('TOKEN_RULES_') && v !== 'TOKEN_RULES_LANG')) delete process.env[v];
let n = 0;
const line = ({ model = 'claude-sonnet-5-5', read = 10e3, out = 100 } = {}) => JSON.stringify({
  type: 'assistant', timestamp: '2026-12-03T00:00:00Z', requestId: `r${++n}`,
  message: { id: `m${n}`, model, usage: { input_tokens: 0, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: 0 } },
}) + '\n';
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-'));
  return { dir, tp: path.join(dir, 's.jsonl'), state: path.join(dir, 'state') };
}
const run = (s) => check({ session_id: 's', transcript_path: s.tp }, s.state);

test('quiet below thresholds', () => {
  const s = setup();
  fs.writeFileSync(s.tp, line() + line());
  assert.equal(run(s), null);
});

test('context over 150K warns once, then again only at 250K', () => {
  const s = setup();
  fs.writeFileSync(s.tp, line({ read: 160e3 }));
  assert.match(run(s).hookSpecificOutput.additionalContext, /R1/);
  fs.appendFileSync(s.tp, line({ read: 170e3 }));
  assert.equal(run(s), null);
  fs.appendFileSync(s.tp, line({ read: 260e3 }));
  assert.match(run(s).systemMessage, /260K/);
});

test('cost counts subagents and warns at each $10 step', () => {
  const s = setup();
  fs.writeFileSync(s.tp, line());
  const sd = path.join(s.dir, 's', 'subagents');
  fs.mkdirSync(sd, { recursive: true });
  let sub = '';
  for (let i = 0; i < 6; i++) sub += line({ out: 1e6 }); // Sonnet: $10 per 1M output → ~$60
  fs.writeFileSync(path.join(sd, 'a.jsonl'), sub);
  const r = run(s);
  assert.match(r.systemMessage, /\$60/);
  assert.equal(run(s), null);
});

test('reads only new bytes and ignores duplicate usage lines', () => {
  const s = setup();
  const l = line({ out: 1e6 });
  fs.writeFileSync(s.tp, l + l);
  run(s);
  const st = JSON.parse(fs.readFileSync(path.join(s.state, 's.json'), 'utf8'));
  assert.ok(Math.abs(st.files[s.tp].cost - 10.001) < 0.01);
  fs.appendFileSync(s.tp, line({ out: 1e6 }));
  run(s);
  const st2 = JSON.parse(fs.readFileSync(path.join(s.state, 's.json'), 'utf8'));
  assert.ok(Math.abs(st2.files[s.tp].cost - 20.002) < 0.01);
});

test('R2 reminds once when the main session runs Opus', () => {
  const s = setup();
  let t = '';
  for (let i = 0; i < 20; i++) t += line({ model: 'claude-opus-5-5' });
  fs.writeFileSync(s.tp, t);
  assert.match(run(s).hookSpecificOutput.additionalContext, /R2/);
  fs.appendFileSync(s.tp, line({ model: 'claude-opus-5-5' }));
  assert.equal(run(s), null);
});

test('CLI never fails: bad input exits 0 with no output', () => {
  const out = execFileSync(process.execPath, [path.join(import.meta.dirname, '..', 'hooks', 'token-guard.mjs')], { input: 'not json' });
  assert.equal(out.length, 0);
});

// ---------- cold-cache warning ----------

const AT = Date.parse('2026-12-03T00:00:00Z');
const MIN = 60e3;
const cached = ({ model = 'claude-sonnet-5-5', read = 80e3, ttl = '1h' } = {}) => JSON.stringify({
  type: 'assistant', timestamp: new Date(AT).toISOString(), requestId: `r${++n}`,
  message: { id: `m${n}`, model, usage: { input_tokens: 0, output_tokens: 100, cache_read_input_tokens: read,
    cache_creation_input_tokens: 1000, cache_creation: { [`ephemeral_${ttl}_input_tokens`]: 1000 } } },
}) + '\n';
const after = (s, minutes) => check({ session_id: 's', transcript_path: s.tp }, s.state, undefined, {}, AT + minutes * MIN);

test('cold cache: one line for the user only, once per pause', () => {
  const s = setup();
  fs.writeFileSync(s.tp, cached());
  const r = after(s, 90);
  assert.match(r.systemMessage, /90 phút.*60 phút.*81K.*\$0\.\d\d/);
  assert.equal(r.hookSpecificOutput, undefined);
  assert.equal(after(s, 95), null);
});

test('cold cache: quiet within the TTL, on a small context, after a compaction and without a known TTL', () => {
  for (const [text, minutes] of [
    [cached(), 59],
    [cached({ read: 10e3 }), 90],
    [cached() + JSON.stringify({ type: 'system', subtype: 'compact_boundary' }) + '\n', 90],
    [line({ read: 80e3 }), 90],
  ]) {
    const s = setup();
    fs.writeFileSync(s.tp, text);
    assert.equal(after(s, minutes), null);
  }
});

test('cold cache: the 5-minute TTL is read from usage; a model without a price gets no money figure', () => {
  const s = setup();
  fs.writeFileSync(s.tp, cached({ model: 'claude-unknown-9', ttl: '5m' }));
  const r = after(s, 10);
  assert.match(r.systemMessage, /5 phút/);
  assert.doesNotMatch(r.systemMessage, /\$/);
});

test('cold cache: silent when guard is off', () => {
  const s = setup();
  fs.writeFileSync(s.tp, cached());
  const out = execFileSync(process.execPath, [path.join(import.meta.dirname, '..', 'hooks', 'token-guard.mjs')], {
    input: JSON.stringify({ session_id: 'off', transcript_path: s.tp, cwd: s.dir }),
    env: { ...process.env, TOKEN_RULES_GUARD: 'off', TOKEN_GUARD_STATE_DIR: s.state },
  });
  assert.equal(out.length, 0);
});

test('cold cache: with both TTLs written in one call, the larger write decides', () => {
  const s = setup();
  fs.writeFileSync(s.tp, cached().replace('"ephemeral_1h_input_tokens":1000', '"ephemeral_1h_input_tokens":10,"ephemeral_5m_input_tokens":990'));
  assert.match(after(s, 10).systemMessage, /5 phút/);
});

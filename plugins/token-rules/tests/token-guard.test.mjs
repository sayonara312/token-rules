import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { check } from '../hooks/token-guard.mjs';

for (const v of Object.keys(process.env)) if (v.startsWith('TOKEN_RULES_')) delete process.env[v];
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
  for (let i = 0; i < 6; i++) sub += line({ out: 1e6 }); // Sonnet: $10 mỗi 1M output → ~$60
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

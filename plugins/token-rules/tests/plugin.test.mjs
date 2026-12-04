import './isolate-home.mjs'; // must come first: lib reads HOME as soon as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const hooks = path.join(import.meta.dirname, '..', 'hooks');
const run = (file, input, env) => execFileSync(process.execPath, [path.join(hooks, file)], {
  input: JSON.stringify(input), env: { ...process.env, ...env }, encoding: 'utf8',
});
for (const v of Object.keys(process.env)) if ((v.startsWith('TOKEN_RULES_') && v !== 'TOKEN_RULES_LANG')) delete process.env[v];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));

test('SessionStart injects rules on a new machine, not on resume', () => {
  const env = { CLAUDE_CONFIG_DIR: tmp() };
  assert.match(run('session-start.mjs', { source: 'startup' }, env), /R1\. Một session.*R2\. Sonnet/s);
  assert.equal(run('session-start.mjs', { source: 'resume' }, env), '');
});

test('SessionStart stays quiet when user CLAUDE.md already has the rules', () => {
  const home = tmp();
  fs.writeFileSync(path.join(home, 'CLAUDE.md'), '**R1. Một session, một kết quả.**');
  assert.equal(run('session-start.mjs', { source: 'startup' }, { CLAUDE_CONFIG_DIR: home }), '');
});

test('plugin guard warns, but defers to a token-guard registered in settings.json', () => {
  const home = tmp();
  const tp = path.join(home, 's.jsonl');
  fs.writeFileSync(tp, JSON.stringify({ requestId: 'r', message: { id: 'm', model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 200e3, cache_creation_input_tokens: 0 } } }) + '\n');
  const env = () => ({ CLAUDE_CONFIG_DIR: home, TOKEN_GUARD_STATE_DIR: tmp() });
  assert.match(run('token-guard.mjs', { session_id: 's', transcript_path: tp }, env()), /R1/);
  fs.writeFileSync(path.join(home, 'settings.json'), '{"command":"node ~/.claude/hooks/token-guard.mjs"}');
  assert.equal(run('token-guard.mjs', { session_id: 's', transcript_path: tp }, env()), '');
});

test('thresholds come from env, in both hooks', () => {
  const home = tmp();
  const env = { CLAUDE_CONFIG_DIR: home, TOKEN_GUARD_STATE_DIR: tmp(), TOKEN_RULES_BUDGET: '25', TOKEN_RULES_CTX_WARN: '90K' };
  assert.match(run('session-start.mjs', { source: 'startup' }, env), /Ngân sách: \$25.*chạm \$25 hoặc context 90K/s);
  const tp = path.join(home, 's.jsonl');
  fs.writeFileSync(tp, JSON.stringify({ requestId: 'r', message: { id: 'm', model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 100e3, cache_creation_input_tokens: 0 } } }) + '\n');
  assert.match(run('token-guard.mjs', { session_id: 's', transcript_path: tp }, env), /R1/);
});

test('SessionStart leaves no placeholder with default thresholds', () => {
  const out = run('session-start.mjs', { source: 'startup' }, { CLAUDE_CONFIG_DIR: tmp() });
  assert.match(out, /Ngân sách: \$10.*context 150K/s);
  assert.doesNotMatch(out, /\{\{/);
});

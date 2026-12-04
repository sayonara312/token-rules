import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check } from '../hooks/token-guard.mjs';

// A model missing from the price table must still get a context reminder.
for (const v of Object.keys(process.env)) if ((v.startsWith('TOKEN_RULES_') && v !== 'TOKEN_RULES_LANG')) delete process.env[v];
let n = 0;
const line = (model, read = 160e3) => JSON.stringify({
  requestId: `r${++n}`,
  message: { id: `m${n}`, model, usage: { input_tokens: 0, output_tokens: 100, cache_read_input_tokens: read, cache_creation_input_tokens: 0 } },
}) + '\n';
const guard = (...lines) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'um-'));
  const tp = path.join(dir, 's.jsonl');
  fs.writeFileSync(tp, lines.join(''));
  return check({ session_id: 's', transcript_path: tp }, path.join(dir, 'state'));
};

test('Claude guard: unpriced model warns on context without a dollar figure', () => {
  const out = guard(line('claude-zephyr-9'));
  assert.match(out.systemMessage, /session context ~160K/);
  assert.doesNotMatch(out.systemMessage, /\$/);
});

test('Claude guard: <synthetic> and model-less lines are not real calls', () => {
  assert.equal(guard(line('<synthetic>'), line(undefined)), null);
});

test('Claude guard: priced total is marked as partial when some calls have no price', () => {
  assert.match(guard(line('claude-sonnet-5-5'), line('claude-zephyr-9')).systemMessage, /\$0 quy đổi \(chưa gồm model không có giá\), context ~160K/);
});

import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateFile } from '../lib/simulate.mjs';

const rules = { budget: 10, ctx: 150e3, handoff: 5e3 };
const call = (read, model = 'claude-sonnet-5-5') => ({ model, u: { input_tokens: 0, output_tokens: 100, cache_read_input_tokens: read, cache_creation_input_tokens: 0 } });

test('splits a session that grows past the context mark and costs less', () => {
  const r = simulateFile([call(20e3), call(200e3), call(210e3)], { rules });
  assert.ok(r.splits >= 1);
  assert.ok(r.r1 < r.real);
});

test('reprices main-session Opus as Sonnet under R2', () => {
  const r = simulateFile([call(20e3, 'claude-opus-5-5')], { rules });
  assert.ok(r.r12 < r.r1);
});

import './lang-vi.mjs'; // must come first: the language is cached on first use
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thresholds, DEFAULTS } from '../lib/config.mjs';

test('defaults when unset', () => assert.deepEqual(thresholds({}), DEFAULTS));

test('accepts plain numbers, K, M and $', () => {
  assert.deepEqual(thresholds({ TOKEN_RULES_BUDGET: '$5', TOKEN_RULES_CTX_WARN: '100k', TOKEN_RULES_CTX_HARD: '1.5M' }), { budget: 5, ctxWarn: 100e3, ctxHard: 1.5e6 });
});

test('bad, zero or negative values fall back', () => {
  assert.deepEqual(thresholds({ TOKEN_RULES_BUDGET: '0', TOKEN_RULES_CTX_WARN: '-3', TOKEN_RULES_CTX_HARD: 'abc' }), DEFAULTS);
});

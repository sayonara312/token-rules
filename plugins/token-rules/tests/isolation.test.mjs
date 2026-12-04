import './lang-vi.mjs'; // must come first: the language is cached on first use
// A machine with its own configuration (keys turned off, thresholds changed, prices declared, rules copied) must not change test results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

test('plugin.test và multi-tool.test không đọc HOME của máy', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'iso-'));
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    fs.writeFileSync(path.join(home, file), content);
  };
  write('.token-rules/config.json', JSON.stringify({ rules: false, guard: false, budget: 99, ctxWarn: '900K', ctxHard: '950K' }));
  write('.token-rules/models.json', JSON.stringify({ codex: { prices: { 'gpt-6-sol': [100, 200, 10] } } }));
  for (const file of ['.claude/CLAUDE.md', '.codex/AGENTS.md', '.gemini/GEMINI.md']) write(file, '**R1. Một session, một kết quả.**');
  const { NODE_TEST_CONTEXT: _, CLAUDE_CONFIG_DIR: __, CODEX_HOME: ___, GEMINI_HOME: ____, ...env } = process.env;
  const files = ['plugin.test.mjs', 'multi-tool.test.mjs'].map((f) => path.join(import.meta.dirname, f));
  const r = spawnSync(process.execPath, ['--test', ...files], { env: { ...env, HOME: home, USERPROFILE: home }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout.split('\n').filter((l) => /^(✖|ℹ (pass|fail))/.test(l.trim())).join('\n'));
});

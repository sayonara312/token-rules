// Bộ mẫu của setup-ide: không còn phần plugin đã lo, model của từng công cụ đúng bậc theo models.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MODELS, familyOf } from '../lib/models.mjs';

const tpl = path.join(import.meta.dirname, '..', 'skills', 'setup-ide', 'template');
const read = (rel) => fs.readFileSync(path.join(tpl, rel), 'utf8').replace(/\r/g, '');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.relative(tpl, path.join(dir, e.name)).replaceAll('\\', '/')]));

// Bậc của từng vai. null: không đặt model (không có họ nào ở bậc đó cho công cụ này).
const ROLES = { 'code-finder': 'light', implementer: 'standard', architect: 'deep', reviewer: 'deep' };

test('không còn phần plugin đã lo: .claude/, opusplan; CLAUDE.md dẫn vào AGENTS.md', () => {
  assert.ok(!fs.existsSync(path.join(tpl, '.claude')));
  assert.match(read('CLAUDE.md'), /^@AGENTS\.md\n/);
  for (const f of files(tpl)) assert.doesNotMatch(read(f), /opusplan/i, f);
});

test('không còn model không được xếp bậc trong models.json, không có đường dẫn máy', () => {
  for (const f of files(tpl)) assert.doesNotMatch(read(f), /argon|gpt-oss|terra|[A-Z]:\\(Work|SetupIDE)/i, f);
});

test('Codex: model đúng bậc và có trong bảng giá', () => {
  const model = (text) => /^model = "([^"]+)"/m.exec(text)?.[1];
  const check = (id, tier, f) => {
    assert.ok(MODELS.codex.prices[id], `${f}: ${id} không có trong models.json`);
    assert.equal(familyOf('codex', id)?.tier, tier, f);
  };
  for (const [role, tier] of Object.entries(ROLES)) check(model(read(`.codex/agents/${role}.toml`)), tier, role);
  check(model(read('.codex/config.toml')), 'standard', 'config.toml');
  for (const id of read('.codex/config.toml').match(/gpt-[\w.-]*[a-z]/g)) assert.ok(MODELS.codex.prices[id], id);
});

test('Cursor, Gemini CLI, Copilot: model của từng vai đúng bậc', () => {
  const model = (rel) => /^model: *(.+?)( +#.*)?$/m.exec(read(rel))?.[1] ?? null;
  for (const [role, tier] of Object.entries(ROLES)) {
    assert.equal(familyOf('cursor', model(`.cursor/agents/${role}.md`))?.tier, tier, `cursor ${role}`);
    assert.equal(familyOf('claude', model(`.github/agents/${role}.agent.md`).toLowerCase())?.tier, tier, `copilot ${role}`);
    const gemini = model(`.gemini/agents/${role}.md`);
    if (tier === 'standard') assert.equal(gemini, null, 'models.json không có họ Gemini bậc Chuẩn');
    else {
      assert.ok(MODELS.antigravity.prices[gemini], gemini);
      assert.equal(familyOf('antigravity', gemini)?.tier, tier, `gemini ${role}`);
    }
  }
});

test('Antigravity: hook nhắc coi đúng các họ bậc Sâu trở lên là model mạnh', () => {
  const { strongModelPattern } = JSON.parse(read('.agents/hooks/strong-model-hint.json'));
  const strong = Object.entries(MODELS.antigravity.families).filter(([, t]) => ['deep', 'top'].includes(t)).map(([key]) => key);
  assert.deepEqual(strongModelPattern.split('|').sort(), strong.sort());
});

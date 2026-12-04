import './lang-vi.mjs'; // must come first: the language is cached on first use
// setup-ide templates: nothing the plugin already covers, and each tool's model at the right tier per models.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MODELS, familyOf } from '../lib/models.mjs';
import { ownRoutingFile } from '../lib/session.mjs';

const tpl = path.join(import.meta.dirname, '..', 'skills', 'setup-ide', 'template');
const read = (rel) => fs.readFileSync(path.join(tpl, rel), 'utf8').replace(/\r/g, '');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.relative(tpl, path.join(dir, e.name)).replaceAll('\\', '/')]));

// Tier of each role. null: no model set (this tool has no family at that tier).
const ROLES = { 'code-finder': 'light', implementer: 'standard', architect: 'deep', reviewer: 'deep' };

test('frontmatter workflow của Antigravity: description có ": " thì phải đặt trong ngoặc kép', () => {
  for (const f of files(tpl).filter((f) => f.startsWith('.agents/workflows/'))) {
    const [, value] = read(f).match(/^description: (.*)$/m);
    if (value.includes(': ')) assert.match(value, /^"[^"]*"$/, f);
  }
});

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

test('SKILL setup-ide nhận cả heading tiếng Việt do bản mẫu cũ cài', () => {
  const skill = fs.readFileSync(path.join(tpl, '..', 'SKILL.md'), 'utf8').replace(/\r/g, '');
  const common = /^## Common rules[\s\S]*?(?=^## )/m.exec(skill)[0];
  for (const heading of ['Phân tầng model', 'Tự chọn model', 'Riêng cho <công cụ>', 'Dự án này']) {
    assert.ok(common.includes(`"${heading}"`), heading);
  }
});

test('dấu nhận luật chia việc riêng (gộp en + vi) khớp heading của bộ mẫu, không khớp heading trơn', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-'));
  const env = { CLAUDE_CONFIG_DIR: path.join(dir, 'no-user') };
  const file = path.join(dir, 'AGENTS.md');
  const found = (text) => { fs.writeFileSync(file, `# x\n\n${text}\n`); return ownRoutingFile(dir, env) === file; };
  const headings = read('AGENTS.md').split('\n').filter((line) => line.startsWith('## '));
  assert.deepEqual(headings.filter(found), ['## Automatic model selection (routing)']);
  for (const line of ['## Delegation (token-rules)', '## Tự chọn model (định tuyến)', '## Giao việc']) assert.ok(found(line), line);
  for (const line of ['## Delegation', '## Model selection']) assert.ok(!found(line), line);
});

test('Antigravity: hook nhắc coi đúng các họ bậc Sâu trở lên là model mạnh', () => {
  const { strongModelPattern } = JSON.parse(read('.agents/hooks/strong-model-hint.json'));
  const strong = Object.entries(MODELS.antigravity.families).filter(([, t]) => ['deep', 'top'].includes(t)).map(([key]) => key);
  assert.deepEqual(strongModelPattern.split('|').sort(), strong.sort());
});

import './lang-vi.mjs'; // must come first: the language is cached on first use
// One rules source: generated files match byte for byte; SKILL.md and SessionStart context sizes; own rules are recognised.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { build } from '../scripts/build.mjs';
import { render, ruleVars } from '../lib/rules.mjs';
import { DEFAULTS } from '../lib/config.mjs';
import { withLang } from '../lib/i18n.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ru-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const bytes = (text) => Buffer.byteLength(text);

const SKILL = 'skills/model-selection-rule/SKILL.md';
const GENERATED = [SKILL, 'skills/model-selection-rule/references/models.md', 'skills/model-selection-rule/references/tools.md', 'skills/setup-ide/template/AGENTS.md', 'skills/setup-ide/template/.agents/rules/agents.md'];

test('file sinh khớp từng byte với rules/source.en.md, models.json và routing.json', () => {
  const out = build();
  assert.deepEqual(Object.keys(out), GENERATED);
  for (const [rel, text] of Object.entries(out)) {
    assert.ok(fs.readFileSync(path.join(root, rel)).equals(Buffer.from(text)), `${rel} lệch: chạy node scripts/build.mjs`);
    assert.doesNotMatch(text, /\{\{|\r/, rel);
  }
});

test('build không lấy model người dùng tự khai trên máy', () => {
  const home = tmp();
  write(path.join(home, '.token-rules', 'models.json'), '{"claude":{"families":{"zephyr":"deep"}}}');
  const env = { ...process.env, HOME: home, USERPROFILE: home, TOKEN_RULES_MODELS: '{"codex":{"families":{"zephyr":"deep"}}}' };
  assert.match(execFileSync(process.execPath, [path.join(root, 'scripts', 'build.mjs'), '--check'], { env: { ...env, TOKEN_RULES_LANG: 'en' }, encoding: 'utf8' }), /up to date/);
});

test('SKILL.md tối đa 5120 byte, không có ký hiệu đô-la liền chữ số, dẫn tới references', () => {
  const skill = read(SKILL);
  assert.ok(bytes(skill) <= 5120, `${bytes(skill)} byte`);
  assert.doesNotMatch(skill, /\$\d/);
  for (const ref of skill.matchAll(/\]\((references\/[\w-]+\.md)\)/g)) assert.ok(fs.existsSync(path.join(root, path.dirname(SKILL), ref[1])), ref[1]);
});

test('R1 và R2 của SessionStart và SKILL.md cùng sinh từ một đoạn', () => {
  const vars = ruleVars({ tool: 'skill', thresholds: DEFAULTS });
  // Shipped files are English even when this process runs in Vietnamese.
  for (const name of ['r1', 'r2']) assert.ok(read(SKILL).includes(withLang('en', () => render(name, ruleVars({ tool: 'skill', thresholds: DEFAULTS })))), name);
  // A Vietnamese preview renders without writing anything.
  for (const name of ['r1', 'r2']) assert.ok(build('vi')[SKILL].includes(render(name, vars)), name);
  const session = ruleVars({ tool: 'claude', thresholds: DEFAULTS });
  for (const name of ['r1', 'r2']) assert.ok(render('session.rules', session).includes(render(name, session)), name);
});

test('rules/source.vi.md có đủ mọi block của rules/source.en.md', () => {
  const names = (rel) => [...read(rel).replace(/\r/g, '').matchAll(/^<!-- @([\w.-]+) -->$/gm)].map((m) => m[1]).filter((n) => n !== 'end');
  const vi = new Set(names('rules/source.vi.md'));
  const en = names('rules/source.en.md');
  assert.ok(en.length > 0);
  assert.deepEqual(en.filter((n) => !vi.has(n)), []);
});

test('không còn file luật cũ, không còn opusplan trong chữ luật', () => {
  for (const f of ['rules.md', 'rules-generic.md', 'rules/claude-code.md']) assert.ok(!fs.existsSync(path.join(root, f)), f);
  for (const f of [...GENERATED, 'rules/source.en.md', 'rules/source.vi.md']) assert.doesNotMatch(read(f), /opusplan/, f);
  assert.match(read('skills/setup-ide/template/AGENTS.md'), /^## Automatic model selection \(routing\)$/m); // marker used to recognise a project that already has its own rules
});

test('lỗi thiếu block nêu đúng file đang mở block hỏng', () => {
  const copy = tmp();
  for (const dir of ['lib', 'locales', 'rules']) fs.cpSync(path.join(root, dir), path.join(copy, dir), { recursive: true });
  fs.copyFileSync(path.join(root, 'models.json'), path.join(copy, 'models.json'));
  // Opening marker without its end marker, so the block is not read.
  fs.appendFileSync(path.join(copy, 'rules', 'source.vi.md'), '\n<!-- @test.broken -->\nhalf a block\n');
  const script = `const { render } = await import(${JSON.stringify(pathToFileURL(path.join(copy, 'lib', 'rules.mjs')).href)});
    for (const name of ['test.broken', 'test.absent']) try { render(name); } catch (e) { console.log(e.message); }`;
  const [broken, absent] = execFileSync(process.execPath, ['--input-type=module', '-e', script],
    { encoding: 'utf8', env: { ...process.env, HOME: copy, USERPROFILE: copy, TOKEN_RULES_LANG: 'vi' } }).split('\n');
  assert.match(broken, /rules\/source\.vi\.md/);
  assert.match(absent, /rules\/source\.en\.md/);
});

// ---------- SessionStart context ----------

const clean = Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !/^(TOKEN_RULES_(?!LANG$)|CLAUDE_PLUGIN_|CLAUDE_CODE_(ENTRYPOINT|REMOTE)$|PLUGIN_ROOT$)/.test(k)));

function session({ hook = 'session-start.mjs', args = [], input, env = {}, claudeMd }) {
  const home = tmp();
  if (claudeMd) write(path.join(home, 'CLAUDE.md'), claudeMd);
  const out = execFileSync(process.execPath, [path.join(root, 'hooks', hook), ...args], {
    input: JSON.stringify(input), encoding: 'utf8',
    env: { ...clean, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, GEMINI_HOME: home, ...env },
  });
  const o = out ? JSON.parse(out) : {};
  return o.hookSpecificOutput?.additionalContext ?? o.additional_context ?? o.injectSteps?.[0]?.systemMessage?.systemMessage ?? '';
}

function project(config, files = {}) {
  const dir = tmp();
  if (config) write(path.join(dir, '.claude', 'token-rules.json'), JSON.stringify(config));
  for (const [rel, text] of Object.entries(files)) write(path.join(dir, rel), text);
  return dir;
}

const KEYS = ['RULES', 'GUARD', 'ROUTING', 'SHOW_MODEL', 'NUDGE'];
const keys = (mask) => Object.fromEntries(KEYS.map((k, i) => [`TOKEN_RULES_${k}`, mask & (1 << i) ? 'on' : 'off']));
const ALL = keys(31);
const APPS = { cli: { CLAUDE_CODE_ENTRYPOINT: 'cli' }, desktop: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }, cloud: { CLAUDE_CODE_REMOTE: 'true' } };
// The most text: every role differs from the default in both model and effort, and the reviewer is required.
const WORST = {
  profile: 'critical', tiers: { cheap: 'sonnet', mid: 'haiku', strong: 'sonnet' },
  effortDefaults: { 'code-finder': 'medium', implementer: 'xhigh', architect: 'xhigh', reviewer: 'medium' },
};
const startup = (cwd) => ({ source: 'startup', cwd });
// The 2560-byte cap is only for rules and delegation both on (the only two keys that add text); otherwise 2048.
const cap = (env) => (env.TOKEN_RULES_RULES === 'on' && env.TOKEN_RULES_ROUTING === 'on' ? 2560 : 2048);

test('kích thước: mọi tổ hợp khoá, kể cả ở trường hợp nhiều chữ nhất', () => {
  const cwd = project(WORST);
  for (let mask = 0; mask < 32; mask++) {
    const env = keys(mask);
    const text = session({ input: startup(cwd), env: { ...env, ...APPS.cloud } });
    assert.ok(bytes(text) <= cap(env), `tổ hợp ${mask}: ${bytes(text)} byte`);
  }
});

test('kích thước: bật hết, theo app và profile; không thêm gì thì dưới 2048', () => {
  for (const [app, appEnv] of Object.entries(APPS)) {
    const plain = bytes(session({ input: startup(project()), env: { ...ALL, ...appEnv } }));
    assert.ok(plain <= 2048, `${app}: ${plain} byte`);
    for (const config of [{ profile: 'critical' }, { profile: 'small' }, WORST]) {
      const n = bytes(session({ input: startup(project(config)), env: { ...ALL, ...appEnv } }));
      assert.ok(n <= 2560, `${app} ${config.profile}: ${n} byte`);
    }
  }
});

test('kích thước: Codex, Cursor, Antigravity dưới 2048 và không có khối chia việc', () => {
  for (let mask = 0; mask < 4; mask++) {
    const env = { ...ALL, ...keys(31 - (3 - mask)) };
    const texts = [
      session({ input: { source: 'startup', transcript_path: '/x/rollout-1.jsonl' }, env }),
      session({ input: { cursor_version: '3' }, env }),
      session({ hook: 'antigravity.mjs', args: ['session-start'], input: {}, env }),
    ];
    for (const text of texts) {
      assert.ok(bytes(text) <= 2048, `${bytes(text)} byte`);
      assert.doesNotMatch(text, /Giao việc/);
    }
  }
});

// Character ceilings on text that every session pays for. Raise one only on purpose.
const frontmatter = (rel) => read(rel).replace(/\r/g, '').split('\n---')[0];
const MANUAL_SKILLS = ['doctor', 'setup-ide'];

test('doctor and setup-ide are manual only, so their descriptions are not loaded', () => {
  for (const name of MANUAL_SKILLS) assert.match(frontmatter(`skills/${name}/SKILL.md`), /^disable-model-invocation: true$/m, name);
});

test('loaded skill and agent descriptions stay under the ceiling', () => {
  const files = [
    ...fs.readdirSync(path.join(root, 'agents')).map((f) => `agents/${f}`),
    ...fs.readdirSync(path.join(root, 'skills')).filter((d) => !MANUAL_SKILLS.includes(d)).map((d) => `skills/${d}/SKILL.md`),
  ];
  const total = files.reduce((sum, f) => sum + frontmatter(f).match(/^description: "?(.*?)"?$/m)[1].length, 0);
  assert.ok(total <= 560, `${total} characters`);
});

test('SessionStart text and the guard note stay under the ceiling', () => {
  for (const lang of ['en', 'vi']) {
    const length = (env) => session({ input: startup(project()), env: { TOKEN_RULES_LANG: lang, ...env } }).length;
    const plain = length({});
    const routed = length({ TOKEN_RULES_ROUTING: 'on' });
    assert.ok(plain > 0 && plain <= 1200, `${lang} default: ${plain} characters`);
    assert.ok(routed <= 1600, `${lang} routing: ${routed} characters`);
    const note = JSON.parse(read(`locales/${lang}.json`))['guard.note'];
    assert.ok(note.length <= 160, `${lang} guard.note: ${note.length} characters`);
  }
});

test('dòng theo app và dòng critical: mỗi dòng tối đa 150 byte, chỉ khi đúng điều kiện', () => {
  const lines = { desktop: render('app.desktop'), cloud: render('app.cloud'), critical: render('session.critical') };
  for (const [name, line] of Object.entries(lines)) assert.ok(bytes(line) <= 150, `${name}: ${bytes(line)} byte`);
  const get = (app, config) => session({ input: startup(project(config)), env: { ...ALL, ...APPS[app] } });
  assert.ok(get('desktop').includes(lines.desktop));
  assert.ok(get('cloud').includes(lines.cloud));
  const cli = get('cli');
  for (const line of Object.values(lines)) assert.ok(!cli.includes(line));
  assert.doesNotMatch(cli, /truyền khác mặc định/);
  assert.ok(get('cli', { profile: 'critical' }).includes(lines.critical));
});

test('guard tắt thì luật không nhắc tới hook token-guard', () => {
  const on = session({ input: startup(project()) });
  const off = session({ input: startup(project({ guard: false })) });
  assert.match(on, /Hook `token-guard` báo/);
  assert.match(off, /Session chạm \$10 hoặc context 150K \(tự ước lượng\)/);
  assert.doesNotMatch(off, /token-guard/);
});

test('mỗi mục một dấu: có mục chia việc riêng thì bỏ bảng vai, có R1 riêng thì bỏ luật', () => {
  const env = { TOKEN_RULES_ROUTING: 'on' };
  for (const heading of ['## Giao việc', '## Tự chọn model (định tuyến)']) {
    const own = [
      session({ input: startup(project(null, { 'AGENTS.md': `${heading}\n` })), env }),
      session({ input: startup(project()), env, claudeMd: `${heading}\n` }), // theo CLAUDE_CONFIG_DIR
    ];
    for (const text of own) {
      assert.match(text, /R1\. Một session/, heading);
      assert.match(text, /`token-rules:<vai>`/, heading);
      assert.doesNotMatch(text, /## Giao việc|- code-finder:/, heading);
    }
  }
  const mine = session({ input: startup(project()), env, claudeMd: '**R1. Một session, một kết quả.**\n' });
  assert.doesNotMatch(mine, /R1\./);
  assert.match(mine, /## Giao việc/);
});

test('resume không nạp lại luật hay khối chia việc', () => {
  assert.equal(session({ input: { source: 'resume', cwd: project() }, env: ALL }), '');
});

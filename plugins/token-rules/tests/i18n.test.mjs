// i18n: locale files stay in sync, every key used in code exists, no Vietnamese is left in code or data,
// language resolution order, and English output from the hooks. Deliberately does NOT import lang-vi.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { resolveLang } from '../lib/i18n.mjs';

const root = path.join(import.meta.dirname, '..');
const locale = (code) => JSON.parse(fs.readFileSync(path.join(root, 'locales', `${code}.json`), 'utf8'));
const en = locale('en');
const vi = locale('vi');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const sources = ['lib', 'hooks', 'scripts'].flatMap((d) => walk(path.join(root, d))).filter((f) => f.endsWith('.mjs'));
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('en.json and vi.json have identical keys and identical placeholders per key', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], 'string', key);
    assert.equal(typeof vi[key], 'string', key);
    assert.equal(placeholders(en[key]), placeholders(vi[key]), `placeholders differ for ${key}`);
  }
});

test('every t() key used in lib/hooks/scripts exists in en.json', () => {
  const namespaces = new Set(Object.keys(en).map((k) => k.split('.')[0]));
  const used = new Set();
  const prefixes = new Set();
  for (const file of sources) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!/\b(?:t|tr|tAll)\(/.test(line)) continue;
      for (const m of line.matchAll(/'([A-Za-z]+\.[\w.]+)'/g)) if (namespaces.has(m[1].split('.')[0])) used.add(m[1]);
      for (const m of line.matchAll(/`([A-Za-z][\w.]*)\.\$\{/g)) prefixes.add(m[1]);
    }
  }
  assert.ok(used.size > 100, `scan found only ${used.size} keys`);
  for (const key of used) assert.ok(Object.hasOwn(en, key), `missing in en.json: ${key}`);
  for (const prefix of prefixes) assert.ok(Object.keys(en).some((k) => k.startsWith(`${prefix}.`)), `no keys under ${prefix}.`);
  // And the other way round: nothing in en.json is dead (a key may be used through a computed prefix).
  const unused = Object.keys(en).filter((k) => !used.has(k) && ![...prefixes].some((p) => k.startsWith(`${p}.`)));
  assert.deepEqual(unused, []);
});

test('no Vietnamese characters in code or data outside locales/', () => {
  const files = [...sources, path.join(root, 'models.json'), ...walk(path.join(root, 'config')), ...walk(path.join(root, 'hooks')).filter((f) => f.endsWith('.json'))];
  const bad = files.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')
    .flatMap((line, i) => (VIETNAMESE.test(line) ? [`${path.relative(root, f)}:${i + 1}`] : [])));
  assert.deepEqual(bad, []);
});

test('lang(): env > config > default; unsupported values are ignored', () => {
  const home = tmp();
  const env = (extra = {}) => ({ HOME: home, USERPROFILE: home, ...extra });
  const config = (data) => {
    fs.mkdirSync(path.join(home, '.token-rules'), { recursive: true });
    fs.writeFileSync(path.join(home, '.token-rules', 'config.json'), JSON.stringify(data));
  };
  assert.deepEqual(resolveLang(env()), { lang: 'en', source: 'default' });
  config({ language: 'vi' });
  assert.deepEqual(resolveLang(env()), { lang: 'vi', source: 'config' });
  assert.deepEqual(resolveLang(env({ CLAUDE_PLUGIN_OPTION_LANGUAGE: 'en' })), { lang: 'en', source: 'config' });
  assert.deepEqual(resolveLang(env({ TOKEN_RULES_LANG: 'en' })), { lang: 'en', source: 'env' });
  config({ language: 'en' });
  assert.deepEqual(resolveLang(env({ TOKEN_RULES_LANG: ' VI ' })), { lang: 'vi', source: 'env' });
  // Invalid values fall through to the lower layer and finally to en.
  config({ language: 'klingon' });
  assert.deepEqual(resolveLang(env()), { lang: 'en', source: 'default' });
  assert.deepEqual(resolveLang(env({ TOKEN_RULES_LANG: 'xx' })), { lang: 'en', source: 'default' });
  config({ language: 'vi' });
  assert.deepEqual(resolveLang(env({ TOKEN_RULES_LANG: 'xx' })), { lang: 'vi', source: 'config' });
});

test('t(): placeholders, fallback to en, then the key; lang() is cached per process', () => {
  const home = tmp();
  const probe = (lang, code) => execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    env: { ...cleanEnv(home), ...(lang ? { TOKEN_RULES_LANG: lang } : {}) }, encoding: 'utf8', cwd: root,
  }).trim();
  const code = "import { t, lang } from './lib/i18n.mjs'; console.log(JSON.stringify([lang(), t('tier.deep'), t('config.turnedOff', { key: 'guard' }), t('no.such.key'), t('config.turnedOff')]));";
  assert.deepEqual(JSON.parse(probe('vi', code)), ['vi', 'Sâu', 'tắt guard', 'no.such.key', 'tắt {key}']);
  assert.deepEqual(JSON.parse(probe('', code)), ['en', 'Deep', 'turned off guard', 'no.such.key', 'turned off {key}']);
});

function cleanEnv(home) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TOKEN_RULES_|CLAUDE_PLUGIN_|CLAUDE_CODE_(ENTRYPOINT|REMOTE)$|PLUGIN_ROOT$|CLAUDECODE$)/.test(k)));
  return { ...env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_HOME: path.join(home, '.codex'), GEMINI_HOME: path.join(home, '.gemini'), TOKEN_GUARD_STATE_DIR: tmp() };
}

const runHook = (file, input, env) => {
  const out = execFileSync(process.execPath, [path.join(root, 'hooks', file)], { input: JSON.stringify(input), env, encoding: 'utf8' });
  return out ? JSON.parse(out) : {};
};

test('session-start speaks English with no Vietnamese when the language is unset or en', () => {
  for (const lang of [undefined, 'en']) {
    const home = tmp();
    const project = tmp();
    fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(project, '.claude', 'token-rules.json'), '{ broken');
    const env = { ...cleanEnv(home), ...(lang ? { TOKEN_RULES_LANG: lang } : {}), TOKEN_RULES_RULES: 'off', TOKEN_RULES_SHOW_MODEL: 'on' };
    const out = runHook('session-start.mjs', { source: 'startup', cwd: project }, env);
    assert.match(out.systemMessage, /^token-rules .* · rules: plugin · .* · light=\S+ standard=\S+ deep=\S+/);
    assert.match(out.systemMessage, /token-rules\.json has invalid JSON \(ignored\)/);
    assert.doesNotMatch(JSON.stringify(out), VIETNAMESE);
  }
});

test('session-start: a project file that loosens things is reported in English', () => {
  const project = tmp();
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(project, '.claude', 'token-rules.json'), JSON.stringify({ guard: false, budget: 99 }));
  const env = { ...cleanEnv(tmp()), TOKEN_RULES_RULES: 'off' };
  const out = runHook('session-start.mjs', { source: 'startup', cwd: project }, env);
  assert.match(out.systemMessage, /the project's \.claude\/token-rules\.json changes: turned off guard, budget \$10 → \$99/);
  assert.doesNotMatch(JSON.stringify(out), VIETNAMESE);
});

test('token-guard speaks English with no Vietnamese when the language is unset or en', () => {
  for (const lang of [undefined, 'en']) {
    const dir = tmp();
    const tp = path.join(dir, 's.jsonl');
    const call = (i) => JSON.stringify({
      type: 'assistant', timestamp: '2026-12-03T00:00:00Z', requestId: `r${i}`,
      message: { id: `m${i}`, model: 'claude-opus-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 260e3, cache_creation_input_tokens: 0 } },
    });
    fs.writeFileSync(tp, `${Array.from({ length: 20 }, (_, i) => call(i)).join('\n')}\n`);
    const env = { ...cleanEnv(tmp()), ...(lang ? { TOKEN_RULES_LANG: lang } : {}) };
    const out = runHook('token-guard.mjs', { session_id: 's', transcript_path: tp }, env);
    assert.match(out.systemMessage, /^⚠ session ~\$\d+ API-equivalent, context ~260K: consider wrapping up and opening a new session\./);
    assert.match(out.systemMessage, /The session is running Opus: implementation should use Sonnet/);
    assert.match(out.hookSpecificOutput.additionalContext, /token-guard R1: .*Wrap up the result in progress/);
    assert.match(out.hookSpecificOutput.additionalContext, /token-guard R2: the main session is running Opus/);
    assert.doesNotMatch(JSON.stringify(out), VIETNAMESE);
  }
});

test('the same hook with TOKEN_RULES_LANG=vi still speaks Vietnamese', () => {
  const dir = tmp();
  const tp = path.join(dir, 's.jsonl');
  fs.writeFileSync(tp, `${JSON.stringify({ type: 'assistant', requestId: 'r', message: { id: 'm', model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 260e3, cache_creation_input_tokens: 0 } } })}\n`);
  const out = runHook('token-guard.mjs', { session_id: 's', transcript_path: tp }, { ...cleanEnv(tmp()), TOKEN_RULES_LANG: 'vi' });
  assert.match(out.systemMessage, /nên chốt và mở session mới/);
});

test('doctor prints the active language and where it came from', () => {
  const run = (extra) => execFileSync(process.execPath, [path.join(root, 'scripts', 'doctor.mjs'), '--cwd', tmp()], { env: { ...cleanEnv(tmp()), ...extra }, encoding: 'utf8' });
  assert.match(run({}), /^OK\s+language\s+en \(from default\)/m);
  assert.match(run({ TOKEN_RULES_LANG: 'vi' }), /^OK\s+ngôn ngữ\s+vi \(từ biến môi trường TOKEN_RULES_LANG\)/m);
  const home = tmp();
  fs.mkdirSync(path.join(home, '.token-rules'), { recursive: true });
  fs.writeFileSync(path.join(home, '.token-rules', 'config.json'), JSON.stringify({ language: 'en' }));
  const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'doctor.mjs'), '--cwd', tmp()], { env: cleanEnv(home), encoding: 'utf8' });
  assert.match(out, /^OK\s+language\s+en \(from config file\)/m);
});

test('locales/routing.vi.json covers every keyword list and rule in config/routing.json', () => {
  const routing = JSON.parse(fs.readFileSync(path.join(root, 'config', 'routing.json'), 'utf8'));
  const extra = JSON.parse(fs.readFileSync(path.join(root, 'locales', 'routing.vi.json'), 'utf8'));
  assert.deepEqual(Object.keys(extra.taskKeywords).sort(), Object.keys(routing.taskKeywords).sort());
  const ids = Object.entries(routing.taskRouting).flatMap(([agent, spec]) => spec.rules.map((r) => `${agent}.${r.id}`));
  assert.deepEqual(Object.keys(extra.rules).sort(), ids.sort());
});

test('corrupt ~/.token-rules/config.json with no language set: hooks and doctor still run and warn', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.token-rules'), { recursive: true });
  fs.writeFileSync(path.join(home, '.token-rules', 'config.json'), '{ broken');
  const env = cleanEnv(home);
  const start = runHook('session-start.mjs', { source: 'startup', cwd: tmp() }, env);
  assert.match(start.hookSpecificOutput.additionalContext, /R1/);
  assert.match(start.systemMessage ?? '', /config\.json has invalid JSON/);
  const tp = path.join(tmp(), 's.jsonl');
  fs.writeFileSync(tp, '');
  assert.deepEqual(runHook('token-guard.mjs', { session_id: 's', transcript_path: tp }, env), {});
  const doctor = execFileSync(process.execPath, [path.join(root, 'scripts', 'doctor.mjs'), '--cwd', tmp()], { env, encoding: 'utf8' });
  assert.match(doctor, /FAIL\s+config file\s+.*has invalid JSON/);
});

const routingProbe = (lang, code, cwd = root) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], {
  env: { ...cleanEnv(tmp()), ...(lang ? { TOKEN_RULES_LANG: lang } : {}) }, encoding: 'utf8', cwd,
}));

test('routing keywords follow the prompt language: Vietnamese and English prompts route the same under en and vi', () => {
  const code = `import { loadRouting, classifyPrompt } from './lib/routing.mjs';
    const kw = loadRouting().taskKeywords;
    console.log(JSON.stringify([
      'sửa bug đăng nhập', 'lên kiến trúc cho module X', 'tìm file config', 'đổi tên biến',
      'fix the login bug', 'plan the architecture for module X', 'find file config', 'tag this release', 'add tags to these items',
    ].map((p) => classifyPrompt(p, kw))));`;
  const expected = ['standard', 'deep', 'light', null, 'standard', 'deep', 'light', null, 'light'];
  assert.deepEqual(routingProbe('en', code), expected);
  assert.deepEqual(routingProbe('vi', code), expected);
});

test('a corrupt locales/routing.vi.json falls back to the base keywords instead of throwing', () => {
  const copy = tmp();
  for (const dir of ['lib', 'config', 'locales']) fs.cpSync(path.join(root, dir), path.join(copy, dir), { recursive: true });
  fs.copyFileSync(path.join(root, 'models.json'), path.join(copy, 'models.json'));
  fs.writeFileSync(path.join(copy, 'locales', 'routing.vi.json'), '{ broken');
  const code = "import { loadRouting } from './lib/routing.mjs'; console.log(JSON.stringify(loadRouting().taskKeywords.standard));";
  assert.ok(routingProbe('vi', code, copy).includes('fix bug'));
});

test('a language added by files only: its blocks load, the rest falls back to English', () => {
  const copy = tmp();
  for (const dir of ['lib', 'hooks', 'rules', 'locales', 'config', 'agents', '.claude-plugin']) fs.cpSync(path.join(root, dir), path.join(copy, dir), { recursive: true });
  fs.copyFileSync(path.join(root, 'models.json'), path.join(copy, 'models.json'));
  const fixture = path.join(root, 'tests', 'fixtures', 'lang-xx');
  fs.copyFileSync(path.join(fixture, 'xx.json'), path.join(copy, 'locales', 'xx.json'));
  fs.copyFileSync(path.join(fixture, 'source.xx.md'), path.join(copy, 'rules', 'source.xx.md'));
  const out = execFileSync(process.execPath, [path.join(copy, 'hooks', 'session-start.mjs')], {
    input: JSON.stringify({ source: 'startup', cwd: tmp() }), env: { ...cleanEnv(tmp()), TOKEN_RULES_LANG: 'XX' }, encoding: 'utf8',
  });
  const text = JSON.parse(out).hookSpecificOutput.additionalContext;
  assert.match(text, /R1\. XX-FIXTURE block\./);
  assert.match(text, /# Token-saving rules/);
  assert.match(text, /\*\*R2\. Sonnet does, Opus thinks\.\*\*/);
});

test('session-start rules are English by default and Vietnamese with vi', () => {
  const load = (lang) => runHook('session-start.mjs', { source: 'startup', cwd: tmp() }, { ...cleanEnv(tmp()), ...(lang ? { TOKEN_RULES_LANG: lang } : {}) }).hookSpecificOutput.additionalContext;
  assert.match(load(), /R1\. One session, one outcome\./);
  assert.doesNotMatch(load(), VIETNAMESE);
  assert.match(load('vi'), /R1\. Một session, một kết quả\./);
});

// Everything shipped is English, except the Vietnamese edition itself and the trigger phrases listed here.
test('no Vietnamese characters in shipped files outside the allow-list', () => {
  const repo = path.join(root, '..', '..');
  const files = [
    ...['agents', 'skills', 'docs/i18n', '.claude-plugin', '.cursor-plugin', '.antigravity-plugin'].flatMap((d) => {
      const dir = path.join(d.startsWith('docs') ? repo : root, d);
      return fs.existsSync(dir) ? walk(dir) : [];
    }),
    path.join(root, 'README.md'), path.join(root, 'rules', 'source.en.md'), path.join(repo, 'README.md'),
    path.join(repo, '.claude-plugin', 'marketplace.json'), // nura-setup-ide's notice.mjs speaks Vietnamese on purpose (its users did): migrate.test.mjs
    ...['be-delusional', 'model-selection-rule', 'nura-setup-ide'].map((p) => path.join(repo, 'plugins', p, '.claude-plugin', 'plugin.json')),
  ];
  const allowed = [
    /Tiếng Việt/, // language switch link
    /"cài SetupIDE"|"cài luật chia model cho dự án này"|"cập nhật cấu hình từ bộ mẫu"/, // skill triggers
    /"Phân tầng model", "Tự chọn model"/, // headings of old hand-made copies that setup-ide looks for
    /"Riêng cho <công cụ>", "Dự án này"/, // headings of older Vietnamese installs of the template set
    /"## Tự chọn model" or "## Giao việc"/, // delegation headings the plugin recognises
    /Trọng Phan/, // author name
  ];
  // Prompt keywords the Antigravity template hook matches must stay Vietnamese too.
  const bad = files.filter((f) => !/\.png$|strong-model-hint\.json$|LICENSE$/.test(f))
    .flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').flatMap((line, i) => {
      const rest = allowed.reduce((s, re) => s.replace(new RegExp(re, 'g'), ''), line);
      return VIETNAMESE.test(rest) ? [`${path.relative(repo, f)}:${i + 1}`] : [];
    }));
  assert.deepEqual(bad, []);
});

import './lang-vi.mjs'; // must come first: the language is cached on first use
// Conversion: the old plugin's stub, migrate in a temporary HOME, doctor, manifest and links in the docs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execSync, spawnSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const repo = path.join(root, '..', '..');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !['.git', '.claude', 'node_modules'].includes(e.name))
  .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).replaceAll('\\', '/')]));
const clean = Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !/^(TOKEN_RULES_(?!LANG$)|CLAUDE_PLUGIN_|CLAUDE_CODE_(ENTRYPOINT|REMOTE)$|PLUGIN_ROOT$)/.test(k)));
function machine() {
  const home = tmp();
  const claude = path.join(home, '.claude');
  fs.mkdirSync(claude);
  return { home, claude, config: path.join(home, '.token-rules', 'config.json'), env: { ...clean, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: home, GEMINI_HOME: home } };
}
const script = (name, args, env) => spawnSync(process.execPath, [path.join(root, 'scripts', name), ...args], { env, encoding: 'utf8' });

// ---------- stub ----------

test('stub nura: chỉ một hook SessionStart in lời nhắc chuyển, không nạp context', () => {
  const stub = path.join(repo, 'plugins', 'nura-setup-ide');
  assert.deepEqual(files(stub).sort(), ['.claude-plugin/icon.png', '.claude-plugin/plugin.json', 'hooks/hooks.json', 'hooks/notice.mjs']);
  const { hooks } = json(stub, 'hooks', 'hooks.json');
  assert.deepEqual(Object.keys(hooks), ['SessionStart']);
  const [{ hooks: [hook] }] = hooks.SessionStart;
  for (const source of ['startup', 'resume']) {
    const out = execSync(hook.command.replace('${CLAUDE_PLUGIN_ROOT}', stub), { input: JSON.stringify({ source }), env: machine().env, encoding: 'utf8' });
    const parsed = JSON.parse(out);
    assert.deepEqual(Object.keys(parsed), ['systemMessage']);
    for (const text of ['claude plugin install token-rules@token-rules', 'claude plugin uninstall nura-setup-ide@token-rules', '/token-rules:setup-ide user']) {
      assert.ok(parsed.systemMessage.includes(text), text);
    }
  }
  const manifest = json(stub, '.claude-plugin', 'plugin.json');
  assert.deepEqual([manifest.version, manifest.userConfig], ['2.0.0', undefined]);
});

test('stub nura: lời nhắc tiếng Việt mặc định (người dùng cũ chỉ dùng tiếng Việt), tiếng Anh khi TOKEN_RULES_LANG=en', () => {
  const stub = path.join(repo, 'plugins', 'nura-setup-ide');
  const run = (lang) => {
    const env = Object.fromEntries(Object.entries(machine().env).filter(([k]) => k !== 'TOKEN_RULES_LANG'));
    if (lang) env.TOKEN_RULES_LANG = lang;
    return JSON.parse(execSync(`"${process.execPath}" "${path.join(stub, 'hooks', 'notice.mjs')}"`, { input: '{}', env, encoding: 'utf8' })).systemMessage;
  };
  for (const lang of [undefined, 'vi']) {
    const text = run(lang);
    assert.match(text, /^nura-setup-ide đã gộp vào plugin token-rules/);
    assert.match(text, /"language": "vi"/);
  }
  assert.match(run('en'), /^nura-setup-ide was merged into the token-rules plugin/);
  assert.doesNotMatch(run('en'), /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i);
});

test('stub model-selection-rule: chỉ còn manifest 2.0.0', () => {
  const stub = path.join(repo, 'plugins', 'model-selection-rule');
  assert.deepEqual(files(stub), ['.claude-plugin/plugin.json']);
  assert.equal(json(stub, '.claude-plugin', 'plugin.json').version, '2.0.0');
});

// ---------- migrate ----------

test('migrate --from nura: ghi bốn khoá vào config.json mới trong HOME tạm', () => {
  const m = machine();
  const r = script('migrate.mjs', ['--from', 'nura'], m.env);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(json(m.config), { routing: true, showModel: true, nudge: true, language: 'vi' });
  assert.match(r.stdout, /\/plugin configure token-rules@token-rules/);
});

test('migrate: không ghi đè khoá người dùng đã đặt, giữ khoá khác; chạy lại không đổi gì', () => {
  const m = machine();
  write(m.config, { routing: false, nudge: { maxSelfEdits: 9 }, budget: 20 });
  const r = script('migrate.mjs', ['--from', 'nura'], m.env);
  assert.deepEqual(json(m.config), { routing: false, nudge: { maxSelfEdits: 9 }, budget: 20, showModel: true, language: 'vi' });
  assert.match(r.stdout, /Giữ nguyên khoá đã đặt: routing, nudge/);
  const before = fs.readFileSync(m.config, 'utf8');
  assert.match(script('migrate.mjs', ['--from', 'nura'], m.env).stdout, /Không ghi gì/);
  assert.equal(fs.readFileSync(m.config, 'utf8'), before);
});

test('migrate: không ghi đè language người dùng đã đặt', () => {
  const m = machine();
  write(m.config, { language: 'en' });
  const r = script('migrate.mjs', ['--from', 'nura'], m.env);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(json(m.config), { language: 'en', routing: true, showModel: true, nudge: true });
  assert.match(r.stdout, /Giữ nguyên khoá đã đặt: language/);
});

test('migrate: config hỏng thì không ghi và exit 1; thiếu --from cũng vậy', () => {
  const m = machine();
  write(m.config, '{ hỏng');
  const broken = script('migrate.mjs', ['--from', 'nura'], m.env);
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /hỏng JSON/);
  assert.equal(fs.readFileSync(m.config, 'utf8'), '{ hỏng');
  const other = machine();
  for (const args of [[], ['--from', 'khac']]) assert.equal(script('migrate.mjs', args, other.env).status, 1);
  assert.ok(!fs.existsSync(other.config));
});

// ---------- doctor ----------

function installed(m, keys) {
  const plugins = Object.fromEntries(keys.map(([key, hooks]) => {
    const installPath = path.join(m.home, 'cache', key.replace(/\W/g, '-'));
    for (const f of hooks ?? []) write(path.join(installPath, f), '');
    return [key, [{ installPath }]];
  }));
  write(path.join(m.claude, 'plugins', 'installed_plugins.json'), { version: 2, plugins });
}
const doctor = (m, cwd = tmp()) => {
  const r = script('doctor.mjs', ['--cwd', cwd], m.env);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test('doctor: máy mới không báo bản cũ, nêu khoá đang bật, không ghi gì', () => {
  const m = machine();
  const out = doctor(m);
  assert.match(out, /OK +tính năng +rules=bật guard=bật routing=tắt showModel=tắt nudge=tắt/);
  assert.match(out, /OK +bản cũ +không thấy/);
  assert.match(out, /OK +luật R1\/R2 +plugin nạp/);
  assert.deepEqual([...files(m.home), ...files(m.claude)], []);
});

test('doctor: báo trùng với từng bản cũ và đưa lệnh gỡ', () => {
  const m = machine();
  installed(m, [['nura-setup-ide@token-rules', ['hooks/model-context.mjs']], ['model-selection-rule@token-rules'], ['token-rules@sayonara-setup']]);
  write(path.join(m.claude, 'skills', 'model-selection-rule', 'SKILL.md'), 'x');
  const out = doctor(m);
  for (const key of ['nura-setup-ide@token-rules', 'model-selection-rule@token-rules', 'token-rules@sayonara-setup']) {
    assert.match(out, new RegExp(`WARN +bản cũ +${key}`), key);
    assert.ok(out.includes(`claude plugin uninstall ${key}`), key);
  }
  assert.match(out, /migrate\.mjs --from nura/);
  assert.match(out, /skills\/model-selection-rule\/SKILL\.md trùng skill/);
  assert.match(out, /rules=tắt guard=tắt/);
});

test('doctor: hook cũ mà plugin đã tự im (cấp user) không bị báo trùng, hook khác vẫn báo', () => {
  const m = machine();
  const reg = (...names) => ({ hooks: { SubagentStop: names.map((n) => ({ hooks: [{ type: 'command', command: `node "C:/Users/x/.claude/hooks/${n}.mjs"` }] })) } });
  const settings = path.join(m.claude, 'settings.json');
  write(settings, reg('subagent-model', 'token-guard'));
  assert.match(doctor(m), /OK +hook trùng/);
  write(settings, reg('subagent-model', 'main-model'));
  assert.match(doctor(m), /WARN +hook trùng/);
  // The plugin only goes silent for the user-level settings.json: registered in another file it still runs twice.
  write(settings, {});
  write(path.join(m.claude, 'settings.local.json'), reg('subagent-model'));
  assert.match(doctor(m), /WARN +hook trùng/);
});

test('doctor: userConfig trong settings.json và file dự án tên cũ được tính', () => {
  const m = machine();
  write(path.join(m.claude, 'settings.json'), { pluginConfigs: { 'token-rules@token-rules': { options: { routing: 'on', model_mid: 'opus' } } } });
  const cwd = tmp();
  write(path.join(cwd, '.claude', 'nura-setup-ide.json'), { showModel: true });
  const out = doctor(m, cwd);
  assert.match(out, /routing=bật showModel=tắt/);
  assert.match(out, /vừa=opus \(máy\)/);
  assert.match(out, /nura-setup-ide\.json \(tên cũ, vẫn đọc/);
});

test('doctor: bản cũ đang tắt vẫn được nhắc gỡ, không nói là đang làm tắt khoá', () => {
  const m = machine();
  installed(m, [['nura-setup-ide@token-rules', ['hooks/model-context.mjs']], ['token-rules@sayonara-setup']]);
  write(path.join(m.claude, 'settings.json'), { enabledPlugins: { 'nura-setup-ide@token-rules': false, 'token-rules@sayonara-setup': false } });
  const out = doctor(m);
  for (const key of ['nura-setup-ide@token-rules', 'token-rules@sayonara-setup']) {
    assert.match(out, new RegExp(`WARN +bản cũ +${key} còn cài`), key);
    assert.ok(out.includes(`claude plugin uninstall ${key}`), key);
  }
  assert.doesNotMatch(out, /đang tắt (rules|routing)|bản chuyển đổi/);
  assert.match(out, /rules=bật guard=bật/);
});

test('doctor: tên thư mục transcript thay mọi ký tự không phải chữ, số ASCII bằng "-"', () => {
  const m = machine();
  const cwd = path.join(tmp(), 'app_ab12', 'dự án (v2).x@1');
  fs.mkdirSync(cwd, { recursive: true });
  const name = cwd.replace(/[^A-Za-z0-9]/g, '-');
  assert.match(name, /-app-ab12-d---n--v2--x-1$/);
  write(path.join(m.claude, 'projects', name, 's.jsonl'),
    `${JSON.stringify({ type: 'attachment', attachment: { hookEvent: 'SessionStart', content: 'token-rules' } })}\n`);
  assert.match(doctor(m, cwd), /OK +hook chạy +SessionStart đều có/);
});

// ---------- manifest and docs ----------

test('manifest của mọi công cụ: 2.1.0, đường dẫn skills và hooks có thật', () => {
  for (const dir of ['.claude-plugin', '.cursor-plugin', '.antigravity-plugin']) {
    const manifest = json(root, dir, 'plugin.json');
    assert.equal(manifest.version, '2.1.0', dir);
    for (const key of ['skills', 'hooks']) if (manifest[key]) assert.ok(fs.existsSync(path.join(root, manifest[key])), `${dir} ${manifest[key]}`);
  }
  for (const { source, name } of json(repo, '.claude-plugin', 'marketplace.json').plugins) {
    assert.equal(json(repo, source, '.claude-plugin', 'plugin.json').name, name);
  }
});

test('link tương đối trong file .md đều trỏ tới file có thật', () => {
  // rules/source.<lang>.md is skipped: links in it are resolved relative to the generated file.
  const broken = files(repo).filter((f) => f.endsWith('.md') && !/rules\/source\.\w+\.md$/.test(f.replaceAll('\\', '/'))).flatMap((f) =>
    [...fs.readFileSync(path.join(repo, f), 'utf8').matchAll(/\]\(([^)\s]+)\)/g)]
      .map((m) => m[1].split('#')[0])
      .filter((to) => to && !/^[a-z]+:/i.test(to) && !fs.existsSync(path.join(repo, path.dirname(f), to)))
      .map((to) => `${f} → ${to}`));
  assert.deepEqual(broken, []);
});

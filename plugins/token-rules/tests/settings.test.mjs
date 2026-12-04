import './lang-vi.mjs'; // must come first: the language is cached on first use
// Each config key on/off, override order, silence in Codex/Cursor, and silence while an old version is installed.
// Hooks run as real child processes; HOME and CLAUDE_CONFIG_DIR are both temporary directories.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadSettings, legacyPlugins, DEFAULTS, FEATURES } from '../lib/config.mjs';
import { loadConfig } from '../lib/routing.mjs';

const root = path.join(import.meta.dirname, '..');
const OPUS = path.join(import.meta.dirname, 'fixtures', 'transcript-opus.jsonl');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
};
const clean = Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !/^(TOKEN_RULES_(?!LANG$)|CLAUDE_PLUGIN_|CLAUDE_CODE_(ENTRYPOINT|REMOTE)$|PLUGIN_ROOT$)/.test(k)));

// Fake machine: its own HOME and its own ~/.claude.
function machine(extra = {}) {
  const home = tmp();
  const claude = path.join(home, '.claude');
  fs.mkdirSync(claude);
  return {
    home, claude,
    env: { ...clean, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: path.join(home, '.codex'), GEMINI_HOME: path.join(home, '.gemini'), TOKEN_GUARD_STATE_DIR: tmp(), CLAUDE_PLUGIN_DATA: tmp(), ...extra },
  };
}
const project = (content, name = 'token-rules.json') => {
  const dir = tmp();
  write(path.join(dir, '.claude', name), content);
  return dir;
};
const run = (file, input, env, args = []) => {
  const out = execFileSync(process.execPath, [path.join(root, 'hooks', file), ...args], { input: JSON.stringify(input), env, encoding: 'utf8' });
  return out ? JSON.parse(out) : {};
};

// ---------- config layers ----------

test('mặc định: rules và guard bật; routing, showModel, nudge tắt', () => {
  const s = loadSettings(tmp(), {});
  assert.deepEqual({ rules: s.rules, guard: s.guard, routing: s.routing, showModel: s.showModel, nudge: s.nudge }, FEATURES);
  assert.deepEqual(FEATURES, { rules: true, guard: true, routing: false, showModel: false, nudge: false });
  assert.deepEqual(s.thresholds, DEFAULTS);
  assert.deepEqual([s.errors, s.notes], [[], []]);
});

const ENV_KEY = { rules: 'RULES', guard: 'GUARD', routing: 'ROUTING', showModel: 'SHOW_MODEL', nudge: 'NUDGE' };

for (const [key, suffix] of Object.entries(ENV_KEY)) {
  test(`khoá ${key}: config.json → env → userConfig → file dự án, lớp sau thắng`, () => {
    const m = machine();
    const flip = !FEATURES[key];
    const word = (v) => (v ? 'on' : 'off');
    const get = (env, cwd = tmp()) => loadSettings(cwd, env)[key];
    write(path.join(m.home, '.token-rules', 'config.json'), { [key]: flip });
    assert.equal(get(m.env), flip, 'config.json đè mặc định');
    const env = { ...m.env, [`TOKEN_RULES_${suffix}`]: word(!flip) };
    assert.equal(get(env), !flip, 'env đè config.json');
    const opt = { ...env, [`CLAUDE_PLUGIN_OPTION_${suffix}`]: word(flip) };
    assert.equal(get(opt), flip, 'userConfig đè env');
    assert.equal(get(opt, project({ [key]: !flip })), !flip, 'file dự án đè userConfig');
    assert.equal(get({ ...env, [`CLAUDE_PLUGIN_OPTION_${suffix}`]: 'auto' }), !flip, '"auto" là chưa chọn');
    assert.equal(get({ ...m.env, [`TOKEN_RULES_${suffix}`]: 'bậy' }), flip, 'giá trị lạ bị bỏ qua');
  });
}

test('nudge dạng object: ở config.json thì bật, ở file dự án chỉ đặt ngưỡng', () => {
  const dir = project({ nudge: { maxSelfEdits: 9 } });
  assert.equal(loadSettings(dir, {}).nudge, false);
  assert.equal(loadConfig(dir, {}).nudge.maxSelfEdits, 9);
  const m = machine();
  write(path.join(m.home, '.token-rules', 'config.json'), { nudge: { maxSelfEdits: 4 } });
  assert.equal(loadSettings(tmp(), m.env).nudge, true);
  assert.equal(loadSettings(dir, m.env).nudge, true, 'object ở file dự án không tắt');
  assert.equal(loadSettings(project({ nudge: true }), {}).nudge, true);
  assert.equal(loadSettings(project({ nudge: false }), { TOKEN_RULES_NUDGE: '1' }).nudge, false);
});

test('mốc nhắc, profile và tiers đi cùng thứ tự đè', () => {
  const m = machine();
  write(path.join(m.home, '.token-rules', 'config.json'), { budget: 20, ctxWarn: '90K', profile: 'critical', tiers: { cheap: 'sonnet' } });
  assert.deepEqual(loadSettings(tmp(), m.env).thresholds, { budget: 20, ctxWarn: 90e3, ctxHard: 250e3 });
  assert.equal(loadSettings(tmp(), { ...m.env, TOKEN_RULES_BUDGET: '30' }).thresholds.budget, 30);
  assert.equal(loadSettings(project({ budget: 40, ctxHard: -1 }), { ...m.env, TOKEN_RULES_BUDGET: '30' }).thresholds.budget, 40);
  const user = loadConfig(tmp(), m.env);
  assert.deepEqual([user.profile, user.sources.profile, user.tiers.light, user.sources.light], ['critical', 'máy', 'sonnet', 'máy']);
  assert.equal(loadConfig(tmp(), { ...m.env, CLAUDE_PLUGIN_OPTION_MODEL_CHEAP: 'haiku' }).tiers.light, 'haiku');
  assert.equal(loadConfig(tmp(), { ...m.env, CLAUDE_PLUGIN_OPTION_MODEL_CHEAP: 'auto' }).tiers.light, 'sonnet');
  const own = loadConfig(project({ profile: 'default' }), m.env);
  assert.deepEqual([own.profile, own.sources.profile, own.requireReview], ['default', 'dự án', false]);
});

test('file dự án cũ vẫn đọc; có file mới thì dùng file mới; file hỏng thì báo và bỏ qua', () => {
  const dir = project({ routing: true, profile: 'small' }, 'nura-setup-ide.json');
  assert.equal(loadSettings(dir, {}).routing, false);
  assert.equal(loadConfig(dir, {}).profile, 'small');
  write(path.join(dir, '.claude', 'token-rules.json'), { profile: 'critical' });
  assert.equal(loadSettings(dir, {}).routing, false);
  assert.equal(loadConfig(dir, {}).profile, 'critical');
  const broken = project('{ hỏng');
  assert.match(loadSettings(broken, {}).errors[0], /token-rules\.json hỏng JSON/);
  assert.match(loadConfig(broken, {}).error, /hỏng JSON/);
});

test('userConfig trong manifest: mọi khoá mặc định "auto" để không đè lớp dưới', () => {
  const { userConfig } = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.deepEqual(Object.keys(userConfig), ['rules', 'guard', 'routing', 'show_model', 'nudge', 'language', 'model_cheap', 'model_mid', 'model_strong']);
  for (const [key, o] of Object.entries(userConfig)) assert.deepEqual([o.default, o.options[0]], ['auto', 'auto'], key);
});

// ---------- hooks per key ----------

const startup = (cwd) => ({ session_id: 's', source: 'startup', cwd });
const context = (out) => out.hookSpecificOutput?.additionalContext ?? out.additional_context;

function bigTranscript() {
  return write(path.join(tmp(), 's.jsonl'), JSON.stringify({ requestId: 'r', message: { id: 'm', model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 200e3, cache_creation_input_tokens: 0 } } }) + '\n');
}

test('rules tắt: SessionStart không nạp luật (Claude, Codex, Cursor, Antigravity)', () => {
  const m = machine({ TOKEN_RULES_RULES: 'off' });
  assert.deepEqual(run('session-start.mjs', startup(tmp()), m.env), {});
  assert.deepEqual(run('session-start.mjs', { source: 'startup', transcript_path: '/x/rollout-1.jsonl' }, m.env), {});
  assert.deepEqual(run('session-start.mjs', { cursor_version: '3' }, m.env), {});
  assert.deepEqual(run('antigravity.mjs', {}, m.env, ['session-start']), {});
  assert.match(context(run('session-start.mjs', startup(tmp()), machine().env)), /R1\./);
});

test('rules tắt theo dự án; mốc ngân sách theo dự án hiện trong luật', () => {
  const m = machine();
  const off = run('session-start.mjs', startup(project({ rules: false })), m.env);
  assert.deepEqual(Object.keys(off), ['systemMessage']);
  assert.match(context(run('session-start.mjs', startup(project({ budget: 33 })), m.env)), /Ngân sách: \$33/);
});

test('guard tắt: token-guard và Antigravity guard im', () => {
  const tp = bigTranscript();
  const input = { session_id: 's', transcript_path: tp, cwd: tmp() };
  assert.match(run('token-guard.mjs', input, machine().env).systemMessage, /context ~200K/);
  assert.deepEqual(run('token-guard.mjs', input, machine({ TOKEN_RULES_GUARD: 'off' }).env), {});
  assert.deepEqual(run('token-guard.mjs', { ...input, cwd: project({ guard: false }) }, machine().env), {});

  const ag = write(path.join(tmp(), 'transcript.jsonl'), JSON.stringify({ step_index: 1, input_tokens: 160e3, output_tokens: 5 }) + '\n');
  const call = { conversationId: 'a', transcriptPath: ag, modelName: 'x' };
  assert.ok(run('antigravity.mjs', call, machine().env, ['guard']).injectSteps);
  assert.deepEqual(run('antigravity.mjs', call, machine({ TOKEN_RULES_GUARD: 'off' }).env, ['guard']), {});
});

// Each hook is for Claude Code only: the key that controls it, and an input that makes it speak when the key is on.
const claudeHooks = {
  'session-start.mjs': ['routing', () => startup(tmp())],
  'model-context.mjs': ['routing', () => ({ session_id: 's', transcript_path: OPUS, cwd: tmp(), prompt: 'tìm file cấu hình ở đâu' })],
  'subagent-model.mjs': ['showModel', () => ({ agent_type: 'x', agent_transcript_path: OPUS, cwd: tmp() })],
  'main-model.mjs': ['showModel', () => ({ session_id: 's', transcript_path: OPUS, cwd: tmp() })],
  'tool-counter.mjs': ['nudge', () => ({ session_id: 's', prompt_id: 'p', transcript_path: OPUS, cwd: project({ nudge: { maxSelfEdits: 1 } }), tool_name: 'Edit', tool_input: { file_path: 'a.js' } })],
};
const ALL_ON = { TOKEN_RULES_ROUTING: '1', TOKEN_RULES_SHOW_MODEL: '1', TOKEN_RULES_NUDGE: '1' };
// SessionStart also loads R1/R2 for every tool: turn "rules" off to look only at the Claude Code part.
const only = (file, env) => (file === 'session-start.mjs' ? { TOKEN_RULES_RULES: '0', ...env } : env);

for (const [file, [key, input]] of Object.entries(claudeHooks)) {
  test(`${file}: tắt khi "${key}" tắt, chạy khi bật`, () => {
    const on = { [`TOKEN_RULES_${ENV_KEY[key]}`]: '1' };
    const out = run(file, input(), machine(only(file, on)).env);
    assert.notDeepEqual(out, {}, 'bật thì phải có output');
    const others = Object.fromEntries(Object.entries(ALL_ON).filter(([k]) => k !== `TOKEN_RULES_${ENV_KEY[key]}`));
    const off = { ...input(), cwd: tmp() };
    const partial = run(file, off, machine(only(file, others)).env);
    // SessionStart still shows the status line when another key is on, but loads no context.
    if (file === 'session-start.mjs') assert.equal(context(partial), undefined);
    else assert.deepEqual(partial, {});
    assert.deepEqual(run(file, off, machine(only(file, {})).env), {});
  });

  test(`${file}: input Codex hoặc Cursor không ra gì dù mọi khoá bật`, () => {
    const env = machine(only(file, ALL_ON)).env;
    const base = input();
    const rollout = write(path.join(tmp(), 'rollout-x.jsonl'), fs.readFileSync(OPUS, 'utf8'));
    assert.deepEqual(run(file, { ...base, transcript_path: rollout }, env), {}, 'Codex theo tên transcript');
    assert.deepEqual(run(file, { ...base, cursor_version: '3' }, env), {}, 'Cursor');
    const { transcript_path: _, ...noPath } = base;
    const { CLAUDECODE: __, ...bare } = env;
    assert.deepEqual(run(file, noPath, { ...bare, PLUGIN_ROOT: root }), {}, 'Codex không có transcript');
  });
}

test('showModel bật mà routing tắt: SessionStart chỉ hiện dòng trạng thái, không nạp context', () => {
  const out = run('session-start.mjs', startup(tmp()), machine({ TOKEN_RULES_SHOW_MODEL: '1', TOKEN_RULES_RULES: '0' }).env);
  assert.match(out.systemMessage, /^token-rules /);
  assert.equal(context(out), undefined);
});

test('Codex và Cursor chỉ nhận R1/R2, không nhận khối chia việc hay dòng trạng thái', () => {
  const env = machine(ALL_ON).env;
  for (const input of [{ source: 'startup', transcript_path: '/x/rollout-1.jsonl' }, { cursor_version: '3' }]) {
    const out = run('session-start.mjs', input, env);
    assert.match(context(out), /R1\./);
    assert.doesNotMatch(context(out), /Giao việc|token-rules:/);
    assert.equal(out.systemMessage, undefined);
  }
});

// ---------- must stay silent ----------

test('settings.json đã đăng ký hooks/subagent-model.mjs: bỏ riêng phần SubagentStop', () => {
  for (const command of ['node ~/.claude/hooks/subagent-model.mjs', 'node "C:\\x\\.claude\\hooks\\subagent-model.mjs"']) {
    const m = machine(ALL_ON);
    write(path.join(m.claude, 'settings.json'), { hooks: { SubagentStop: [{ hooks: [{ command }] }] } });
    assert.deepEqual(run('subagent-model.mjs', claudeHooks['subagent-model.mjs'][1](), m.env), {}, command);
    assert.match(run('main-model.mjs', claudeHooks['main-model.mjs'][1](), m.env).systemMessage, /phiên chính/);
  }
});

function installed(m, key, files = [], entry = {}) {
  const installPath = path.join(m.home, 'cache', key.replace(/\W/g, '-'));
  for (const f of files) write(path.join(installPath, f), '');
  const file = path.join(m.claude, 'plugins', 'installed_plugins.json');
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: 2, plugins: {} };
  data.plugins[key] = [{ scope: 'user', installPath, version: '1.0.0', ...entry }];
  write(file, data);
  return installPath;
}

test('nura-setup-ide cũ còn hook: tắt routing/showModel/nudge và báo lệnh gỡ', () => {
  const m = machine(ALL_ON);
  installed(m, 'nura-setup-ide@token-rules', ['hooks/model-context.mjs']);
  for (const [file, [, input]] of Object.entries(claudeHooks)) {
    const out = run(file, input(), m.env);
    if (file === 'session-start.mjs') assert.doesNotMatch(context(out), /Giao việc/);
    else assert.deepEqual(out, {}, file);
  }
  const start = run('session-start.mjs', startup(tmp()), m.env);
  assert.match(start.systemMessage, /claude plugin uninstall nura-setup-ide@token-rules/);
  assert.match(context(start), /R1\./, 'rules vẫn nạp');
  assert.match(run('token-guard.mjs', { session_id: 's', transcript_path: bigTranscript() }, m.env).systemMessage, /context/);
});

test('bản stub của nura (không còn hooks/model-context.mjs) không làm tắt gì', () => {
  const m = machine(ALL_ON);
  installed(m, 'nura-setup-ide@token-rules', ['.claude-plugin/plugin.json']);
  assert.equal(legacyPlugins(m.env).nura, null);
  assert.match(run('main-model.mjs', claudeHooks['main-model.mjs'][1](), m.env).systemMessage, /phiên chính/);
  const start = run('session-start.mjs', startup(tmp()), m.env);
  assert.doesNotMatch(start.systemMessage, /uninstall/);
  assert.match(context(start), /Giao việc/);
});

test('token-rules@sayonara-setup còn cài: tắt rules/guard và in lệnh gỡ; Codex không bị ảnh hưởng', () => {
  const m = machine();
  installed(m, 'token-rules@sayonara-setup');
  const start = run('session-start.mjs', startup(tmp()), m.env);
  assert.equal(context(start), undefined);
  assert.match(start.systemMessage, /claude plugin uninstall token-rules@sayonara-setup/);
  assert.deepEqual(run('token-guard.mjs', { session_id: 's', transcript_path: bigTranscript() }, m.env), {});
  const codex = run('session-start.mjs', { source: 'startup', transcript_path: '/x/rollout-1.jsonl' }, m.env);
  assert.match(context(codex), /R1\./);
  assert.equal(codex.systemMessage, undefined);
});

test('đang chạy chính bản sayonara-setup thì không tự tắt mình', () => {
  const m = machine();
  write(path.join(m.claude, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'token-rules@sayonara-setup': [{ installPath: root }] } });
  assert.equal(legacyPlugins(m.env).sayonara, null);
  assert.match(context(run('session-start.mjs', startup(tmp()), m.env)), /R1\./);
});

test('file dự án tên cũ không bật, tắt khoá nào; profile, tiers, ngưỡng nhắc, requireReview vẫn đọc', () => {
  const old = {
    rules: false, guard: false, routing: true, showModel: true, nudge: true, budget: 99, ctxWarn: '900K', ctxHard: '950K',
    profile: 'small', tiers: { cheap: 'sonnet' }, requireReview: true,
  };
  const dir = project(old, 'nura-setup-ide.json');
  const s = loadSettings(dir, {});
  assert.deepEqual(Object.fromEntries(Object.keys(FEATURES).map((key) => [key, s[key]])), FEATURES);
  assert.deepEqual(s.thresholds, DEFAULTS);
  const c = loadConfig(dir, {});
  assert.deepEqual([c.profile, c.tiers.light, c.requireReview], ['small', 'sonnet', true]);
  assert.equal(loadConfig(project({ nudge: { maxSelfSearches: 4 } }, 'nura-setup-ide.json'), {}).nudge.maxSelfSearches, 4);
  const on = loadSettings(project({ routing: false, nudge: false }, 'nura-setup-ide.json'), { TOKEN_RULES_ROUTING: '1', TOKEN_RULES_NUDGE: '1' });
  assert.deepEqual([on.routing, on.nudge], [true, true]);
});

// ---------- an old version only counts when it really runs for this directory ----------

const SAYONARA = 'token-rules@sayonara-setup';
const NURA = 'nura-setup-ide@token-rules';
const bothOld = (entry) => {
  const m = machine(ALL_ON);
  installed(m, SAYONARA, [], entry);
  installed(m, NURA, ['hooks/model-context.mjs'], entry);
  return m;
};
const NONE = { nura: null, sayonara: null };
const BOTH = { nura: NURA, sayonara: SAYONARA };
const disabled = { enabledPlugins: { [SAYONARA]: false, [NURA]: false } };
const enabled = { enabledPlugins: { [SAYONARA]: true, [NURA]: true } };

function assertUntouched(m, cwd) {
  assert.deepEqual(legacyPlugins(m.env, cwd), NONE);
  const s = loadSettings(cwd, m.env);
  assert.deepEqual([s.rules, s.guard, s.routing, s.showModel, s.nudge, s.notes], [true, true, true, true, true, []]);
  const start = run('session-start.mjs', startup(cwd), m.env);
  assert.match(context(start), /R1\./);
  assert.doesNotMatch(start.systemMessage, /uninstall/);
}

test('bản cũ đang bị tắt trong settings.json cấp user (theo CLAUDE_CONFIG_DIR): không làm tắt gì', () => {
  const m = bothOld();
  assert.deepEqual(legacyPlugins(m.env, tmp()), BOTH);
  write(path.join(m.claude, 'settings.json'), disabled);
  assertUntouched(m, tmp());
});

for (const name of ['settings.json', 'settings.local.json']) {
  test(`bản cũ bị tắt trong .claude/${name} của dự án: chỉ dự án đó không bị ảnh hưởng`, () => {
    const m = bothOld();
    const cwd = tmp();
    write(path.join(cwd, '.claude', name), disabled);
    assertUntouched(m, cwd);
    assert.deepEqual(legacyPlugins(m.env, tmp()), BOTH);
  });
}

test('lớp gần hơn thắng: user tắt, dự án bật lại; settings.local.json thắng settings.json của dự án', () => {
  const m = bothOld();
  write(path.join(m.claude, 'settings.json'), disabled);
  const cwd = tmp();
  write(path.join(cwd, '.claude', 'settings.json'), enabled);
  assert.deepEqual(legacyPlugins(m.env, cwd), BOTH);
  write(path.join(cwd, '.claude', 'settings.local.json'), disabled);
  assert.deepEqual(legacyPlugins(m.env, cwd), NONE);
});

for (const scope of ['project', 'local']) {
  test(`bản cũ cài scope ${scope}: chỉ tính khi projectPath khớp cwd`, () => {
    const cwd = tmp();
    const m = bothOld({ scope, projectPath: cwd });
    assert.deepEqual(legacyPlugins(m.env, cwd), BOTH);
    assert.equal(loadSettings(cwd, m.env).rules, false);
    assertUntouched(m, tmp());
  });
}

// ---------- a project file that loosens things must be visible to the user ----------

const rollout = '/x/rollout-1.jsonl';

test('file dự án tắt rules/guard hoặc nâng mốc: một dòng systemMessage nêu khoá, không vào context', () => {
  const m = machine();
  const cwd = project({ rules: false, guard: false, budget: 40, ctxWarn: '500K', ctxHard: '900K' });
  for (const source of ['startup', 'resume']) {
    const out = run('session-start.mjs', { ...startup(cwd), source }, m.env);
    assert.deepEqual(Object.keys(out), ['systemMessage'], source);
    for (const text of ['.claude/token-rules.json', 'tắt rules', 'tắt guard', 'budget $10 → $40', 'ctxWarn 150K → 500K', 'ctxHard 250K → 900K']) {
      assert.ok(out.systemMessage.includes(text), `${source}: ${text}`);
    }
    assert.doesNotMatch(out.systemMessage, /\n/);
  }
  const raised = run('session-start.mjs', startup(project({ budget: 33 })), m.env);
  assert.match(raised.systemMessage, /budget \$10 → \$33/);
  assert.doesNotMatch(context(raised), /token-rules\.json/);
  const codex = run('session-start.mjs', { source: 'startup', transcript_path: rollout, cwd: project({ guard: false }) }, m.env);
  assert.match(codex.systemMessage, /tắt guard/);
  assert.equal(run('session-start.mjs', { cursor_version: '3', cwd: project({ budget: 33 }) }, m.env).systemMessage, undefined);
});

test('file dự án không nới lỏng gì (hạ mốc, bật, hoặc khoá đã tắt sẵn): không có dòng báo', () => {
  const m = machine();
  for (const content of [{ budget: 5, ctxWarn: '100K' }, { rules: true, guard: true }, { profile: 'small' }, { budget: 10 }]) {
    assert.equal(run('session-start.mjs', startup(project(content)), m.env).systemMessage, undefined, JSON.stringify(content));
  }
  const off = machine({ TOKEN_RULES_GUARD: 'off', TOKEN_RULES_BUDGET: '50' });
  assert.equal(run('session-start.mjs', startup(project({ guard: false, budget: 40 })), off.env).systemMessage, undefined);
});

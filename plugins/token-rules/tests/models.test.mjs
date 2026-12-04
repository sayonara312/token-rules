// Model bịa cho mọi công cụ, chạy qua hook thật trong tiến trình con; quét repo; đối chiếu SKILL.md với models.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadModels, MODELS, TOOLS, familyOf, r2Pattern, isUnknown } from '../lib/models.mjs';
import { audit, report as auditReport } from '../lib/audit.mjs';
import { report as usageReport } from '../lib/usage.mjs';
import { build } from '../scripts/build.mjs';

const root = path.join(import.meta.dirname, '..');
const repo = path.join(root, '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'md-'));
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

// HOME tạm: phần tự khai thật trên máy không lọt vào test.
function env(extra = {}) {
  const home = tmp();
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('TOKEN_RULES_') && k !== 'PLUGIN_ROOT'));
  return { ...clean, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, GEMINI_HOME: home, TOKEN_GUARD_STATE_DIR: tmp(), ...extra };
}
const run = (file, args, input, e) => {
  const out = execFileSync(process.execPath, [path.join(root, 'hooks', file), ...args], { input: JSON.stringify(input), env: e, encoding: 'utf8' });
  return out ? JSON.parse(out) : {};
};
const declare = (o) => ({ TOKEN_RULES_MODELS: JSON.stringify(o) });

// 20 lượt, context nhỏ hoặc lớn; trả về câu nhắc (chuỗi rỗng nếu hook im).
const guards = {
  claude(model, ctx, e) {
    const tp = path.join(tmp(), 's.jsonl');
    fs.writeFileSync(tp, jsonl(Array.from({ length: 20 }, (_, i) => ({
      requestId: `r${i}`, message: { id: `m${i}`, model, usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: ctx, cache_creation_input_tokens: 0 } },
    }))));
    return run('token-guard.mjs', [], { session_id: 's', transcript_path: tp }, e).systemMessage ?? '';
  },
  codex(model, ctx, e) {
    const tp = path.join(tmp(), 'rollout-x.jsonl');
    const calls = Array.from({ length: 20 }, (_, i) => ({ type: 'event_msg', payload: { type: 'token_count', info: {
      last_token_usage: { input_tokens: ctx, output_tokens: 1 }, total_token_usage: { total_tokens: i + 1 },
    } } }));
    fs.writeFileSync(tp, jsonl([{ type: 'turn_context', payload: { model } }, ...calls]));
    return run('token-guard.mjs', [], { session_id: 's', transcript_path: tp }, e).systemMessage ?? '';
  },
  antigravity(model, ctx, e) {
    const tp = path.join(tmp(), 'transcript.jsonl');
    fs.writeFileSync(tp, jsonl(Array.from({ length: 20 }, (_, i) => ({ step_index: i, input_tokens: ctx, output_tokens: 1 }))));
    const out = run('antigravity.mjs', ['guard'], { conversationId: 'c', transcript_path: tp, transcriptPath: tp, modelName: model }, e);
    return out.injectSteps?.[0].systemMessage.systemMessage ?? '';
  },
};

const cases = {
  claude: { newer: 'claude-opus-9-9', family: 'claude-zephyr-1', unknown: 'mystery-model', r2: /đang chạy Opus.*nên dùng Sonnet/, r2New: /đang chạy Zephyr.*nên dùng Sonnet/ },
  codex: { newer: 'gpt-9-astra', family: 'gpt-9-zephyr', unknown: 'mystery-model', r2: /đang chạy Astra.*nên dùng Sol/, r2New: /đang chạy Zephyr.*nên dùng Sol/ },
  antigravity: { newer: 'gemini-9-carbon-high', family: 'gemini-9-zephyr-high', unknown: 'mystery-model', r2: /R2: session đang chạy model bậc Sâu trở lên/, r2New: /R2: session đang chạy model bậc Sâu trở lên/ },
};

for (const [tool, c] of Object.entries(cases)) {
  test(`${tool}: a newer version of a known family gets its tier with nothing to edit`, () => {
    assert.match(guards[tool](c.newer, 1000, env()), c.r2);
  });

  test(`${tool}: a brand new family is silent on R2 until declared in one line`, () => {
    assert.equal(guards[tool](c.family, 1000, env()), '');
    assert.match(guards[tool](c.family, 1000, env(declare({ [tool]: { families: { zephyr: 'deep' } } }))), c.r2New);
  });

  test(`${tool}: an unknown model still warns on context, with no tier and no dollar figure`, () => {
    const msg = guards[tool](c.unknown, 160e3, env());
    assert.match(msg, /context ~160K/);
    assert.doesNotMatch(msg, /\$|model đắt|đang chạy/);
  });
}

test('declarations also come from ~/.token-rules/models.json or a path in the variable, and the variable wins', () => {
  const zephyr = (tier) => ({ claude: { families: { zephyr: tier } } });
  const e = env();
  fs.mkdirSync(path.join(e.HOME, '.token-rules'));
  fs.writeFileSync(path.join(e.HOME, '.token-rules', 'models.json'), JSON.stringify(zephyr('deep')));
  assert.match(guards.claude('claude-zephyr-1', 1000, e), /Zephyr/);
  const file = path.join(tmp(), 'extra.json');
  fs.writeFileSync(file, JSON.stringify(zephyr('standard')));
  assert.equal(guards.claude('claude-zephyr-1', 1000, { ...e, TOKEN_GUARD_STATE_DIR: tmp(), TOKEN_RULES_MODELS: file }), '');
});

test('a broken declaration never breaks a hook and is reported as a warning', () => {
  for (const bad of ['{oops', '{"claude":null}', 'no-such-file.json', '{"claude":{"families":{"(x":"deep"},"prices":{"m":[1]}}}']) {
    assert.match(guards.claude('claude-opus-5-5', 1000, env({ TOKEN_RULES_MODELS: bad })), /Opus/, bad);
  }
  assert.equal(loadModels({ TOKEN_RULES_MODELS: '{"claud":{},"claude":{"families":{"zephyr":"huge"}}}' }).warnings.length, 2);
});

test('a declared family and price show up in the injected rules and in the money', () => {
  const e = env(declare({ claude: { families: { zephyr: 'deep' }, prices: { 'claude-zephyr-1': [1, 1e6, 1] } } }));
  assert.match(run('session-start.mjs', [], { source: 'startup' }, e).hookSpecificOutput.additionalContext, /R2\. Sonnet làm, Zephyr nghĩ/);
  assert.match(guards.claude('claude-zephyr-1', 1000, e), /\$20 quy đổi, /);
});

test('a declared long-prompt tier applies; redeclaring a price drops the built-in tier; a bad tier warns', () => {
  const claude = (o) => loadModels({ TOKEN_RULES_MODELS: JSON.stringify({ claude: o }) });
  const tier = { over: 5, prices: [3, 3, 3] };
  assert.deepEqual(claude({ prices: { 'claude-zephyr-1': [1, 1, 1] }, longPrompt: { 'claude-zephyr-1': tier } }).data.claude.longPrompt['claude-zephyr-1'], tier);
  const model = Object.keys(MODELS.claude.longPrompt)[0];
  assert.equal(claude({ prices: { [model]: [1, 1, 1] } }).data.claude.longPrompt[model], undefined);
  const bad = claude({ longPrompt: { [model]: { over: 5, prices: [1] } } });
  assert.equal(bad.warnings.length, 1);
  assert.deepEqual(bad.data.claude.longPrompt[model], MODELS.claude.longPrompt[model]);
});

test('a known family without a price does not borrow the older price', () => {
  assert.equal(familyOf('claude', 'claude-opus-9-9').tier, 'deep');
  const msg = guards.claude('claude-opus-9-9', 160e3, env());
  assert.match(msg, /session context ~160K/);
  assert.doesNotMatch(msg, /\$/);
});

test('checkers list unknown models apart from known ones without a price', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'p'));
  const row = (model, i) => ({ type: 'assistant', timestamp: '2026-12-03T00:00:00Z', requestId: `r${i}`, message: { id: `m${i}`, model, content: [], usage: { input_tokens: 1, output_tokens: 1 } } });
  fs.writeFileSync(path.join(dir, 'p', 's.jsonl'), jsonl(['claude-opus-9-9', 'mystery-model', '<synthetic>'].map(row)));
  const md = auditReport(await audit({ root: dir }), { since: new Date(0) });
  assert.match(md, /Model chưa có giá \(bỏ qua\): claude-opus-9-9\n/);
  assert.match(md, /Model chưa biết [^:]*: mystery-model$/m);
  assert.doesNotMatch(md, /synthetic/);
  const models = Object.fromEntries(['gpt-9-astra', 'gpt-5.5', 'mystery-model', '(không ghi model)'].map((m) => [m, { calls: 1, input: 1, cacheRead: 0, output: 0, cost: null }]));
  const text = usageReport({ tool: 'codex', files: 1, read: 1, badLines: 0, unreadable: [], models, check: {} });
  assert.match(text, /Model chưa biết [^:]*: mystery-model$/m);
});

test('the R2 pattern and familyOf agree on every family and tool', () => {
  for (const tool of TOOLS.filter((t) => MODELS[t].r2)) {
    const names = Object.keys(MODELS.names);
    for (const m of [...names, ...names.flatMap((a) => names.map((b) => `x-${a}-${b}`)), 'solar', 'megaopus']) {
      assert.equal(r2Pattern(tool).test(m), MODELS[tool].r2.includes(familyOf(tool, m)?.tier), `${tool} ${m}`);
    }
  }
  assert.equal(isUnknown('claude', 'claude-opus-5-5'), false);
});

// Tên model chỉ được nằm ở: models.json, test, frontmatter "model:" của agent, "options" của userConfig,
// cấu hình riêng của từng công cụ trong bộ mẫu, và file sinh có header (scripts/build.mjs).
test('no model family name outside the places that must carry it', () => {
  const names = [...new Set([...Object.keys(MODELS.names), ...TOOLS.flatMap((t) => Object.keys(MODELS[t].families))])];
  const re = new RegExp(`(?<![\\p{L}])(${names.join('|')})(?![\\p{L}])`, 'iu');
  const generated = Object.entries(build()).filter(([, text]) => /<!--[^\n]*[Ss]inh từ/.test(text)).map(([rel]) => `plugins/token-rules/${rel}`);
  assert.equal(generated.length, Object.keys(build()).length, 'file sinh nào cũng có header');
  const allowedFile = new RegExp([
    '^plugins/token-rules/models\\.json$', '(^|/)tests/',
    '^plugins/token-rules/skills/setup-ide/template/\\.(agents|codex|cursor|gemini|github|windsurf)/',
    // Tạm: bộ mẫu chưa rút gọn và plugin cũ chưa thành bản chuyển đổi.
    '^plugins/token-rules/skills/setup-ide/template/(README|SETUP-PROMPTS|CLAUDE)\\.md$', '^plugins/nura-setup-ide/',
  ].join('|'));
  const allowedLine = [
    [/^plugins\/token-rules\/agents\/[\w-]+\.md$/, /^model: [a-z]+\r?$/],
    [/^plugins\/token-rules\/\.claude-plugin\/plugin\.json$/, /^\s*"options": \[[^\]]*\],?\r?$/],
  ];
  const skip = new Set(['.git', '.claude', 'node_modules']);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !skip.has(e.name))
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const hits = walk(repo).map((f) => path.relative(repo, f).replaceAll('\\', '/'))
    .filter((f) => !allowedFile.test(f) && !generated.includes(f))
    .flatMap((f) => fs.readFileSync(path.join(repo, f), 'utf8').split('\n').flatMap((l, i) =>
      (re.test(l) && !allowedLine.some(([name, line]) => name.test(f) && line.test(l)) ? [`${f}:${i + 1}: ${l.trim()}`] : [])));
  assert.deepEqual(hits, []);
});

test('routing.json chỉ ghi bậc có trong models.json, không ghi tên model', () => {
  const routing = JSON.parse(fs.readFileSync(path.join(root, 'config', 'routing.json'), 'utf8'));
  const tiers = Object.keys(MODELS.tierNames);
  const used = [
    ...Object.values(routing.profiles).flatMap((p) => Object.entries(p.tiers ?? {}).flat()),
    ...Object.values(routing.taskRouting).flatMap((a) => [a.default.tier, a.minTier ?? a.default.tier, ...a.rules.map((r) => r.tier)]),
    ...routing.expensiveMainTiers,
  ];
  for (const t of used) assert.ok(tiers.includes(t), t);
  for (const k of Object.keys(routing.taskKeywords)) assert.ok([...tiers, 'exclude'].includes(k), k);
});

// Hai bảng nằm ở references/models.md của skill, sinh từ models.json.
const skill = fs.readFileSync(path.join(repo, 'plugins/token-rules/skills/model-selection-rule/references/models.md'), 'utf8').replace(/\r/g, '');
// Các dòng dữ liệu của bảng đầu tiên sau một tiêu đề.
function table(heading) {
  const lines = skill.slice(skill.indexOf(heading)).split('\n');
  const start = lines.findIndex((l) => l.startsWith('|'));
  assert.ok(skill.includes(heading) && start > 0, heading);
  const end = lines.findIndex((l, i) => i > start && !l.startsWith('|'));
  return lines.slice(start + 2, end).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
}
const keyOf = (name) => Object.keys(MODELS.names).find((k) => MODELS.names[k] === name);

test('the skill tier table matches models.json', () => {
  const columns = ['claude', 'codex', 'cursor', 'antigravity'];
  const tiers = Object.entries(MODELS.tierNames);
  const rows = table('## Model của từng bậc theo công cụ');
  assert.deepEqual(rows.map((r) => r[0]), tiers.map(([, n]) => n));
  columns.forEach((tool, i) => {
    const seen = {};
    rows.forEach((row, t) => {
      for (const part of row[i + 1].replace(/ với .*/, '').split(' hoặc ')) {
        const name = part.replace(/^(GPT|Gemini|Claude) /, '');
        assert.ok(keyOf(name), `${tool}: "${name}" chưa có trong models.json`);
        // Một họ lặp ở bậc cao hơn (khác mức suy luận) thì tính bậc thấp nhất.
        seen[keyOf(name)] ??= tiers[t][0];
      }
    });
    const data = { ...MODELS[tool].families };
    if (tool === 'antigravity') delete data.fable; // hook vẫn nhận, bảng trong skill không liệt kê
    assert.deepEqual(data, seen, tool);
  });
  const [d, m, y] = /Kiểm tra ngày (\d+)\/(\d+)\/(\d+)/.exec(skill).slice(1);
  assert.equal(MODELS.tiersChecked, `${y}-${m}-${d}`);
});

test('the skill price table matches models.json', () => {
  const rows = table('### Giá model Claude');
  assert.equal(rows.length, 5);
  const long = [];
  for (const [label, ...cells] of rows) {
    const id = `claude-${label.replace(/ \(.*/, '').toLowerCase().replace(/[ .]/g, '-')}`;
    const [, side, k] = /\(prompt ([≤>])(\d+)K\)/.exec(label) ?? [];
    const prices = cells.map((c) => Number.parseFloat(c));
    if (k) assert.equal(MODELS.claude.longPrompt[id]?.over, k * 1000, label);
    if (side === '>') { long.push(id); assert.deepEqual(MODELS.claude.longPrompt[id].prices, prices, label); }
    else assert.deepEqual(MODELS.claude.prices[id], prices, label);
  }
  assert.deepEqual(Object.keys(MODELS.claude.longPrompt), long);
});

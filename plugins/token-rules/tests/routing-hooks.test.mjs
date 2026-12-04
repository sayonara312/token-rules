import './lang-vi.mjs'; // must come first: the language is cached on first use
// Tests for the routing hooks. Run: node --test "plugins/token-rules/tests/*.test.mjs"
// Hooks are run as real child processes (stdin JSON in, stdout JSON out), as Claude Code does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = join(HERE, '..');
const FIX = (name) => join(HERE, 'fixtures', name);
const OPUS = FIX('transcript-opus.jsonl');
const SONNET = FIX('transcript-sonnet.jsonl');
const EMPTY = FIX('transcript-empty.jsonl');

const { loadConfig, modelFamily, detectApp, lastMainModel, classifyPrompt, loadRouting, routeFor, effortFor, tierOfModel, isExpensive } =
  await import(pathToFileURL(join(PLUGIN, 'lib', 'routing.mjs')).href);

const pick = (r) => ({ tier: r.tier, model: r.model, effort: r.effort });
const tmp = () => mkdtempSync(join(tmpdir(), 'routing-test-'));

// Clean env: the tests run inside Claude Code itself, so drop anything that would leak in.
function baseEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (k.startsWith('CLAUDE_PLUGIN_OPTION_') || (k.startsWith('TOKEN_RULES_') && k !== 'TOKEN_RULES_LANG') || k === 'CLAUDE_CODE_ENTRYPOINT' || k === 'CLAUDE_CODE_REMOTE' || k === 'PLUGIN_ROOT') delete env[k];
  }
  const home = tmp();
  // routing, showModel and nudge are off by default: these tests check behaviour once they are on.
  const on = { TOKEN_RULES_ROUTING: '1', TOKEN_RULES_SHOW_MODEL: '1', TOKEN_RULES_NUDGE: '1' };
  return { ...env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: home, ...on, CLAUDE_PLUGIN_ROOT: PLUGIN, ...extra };
}

function runHook(file, input, env) {
  const r = spawnSync('node', [join(PLUGIN, 'hooks', file)], { input: JSON.stringify(input), env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${file} exit ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function projectWith(content) {
  const dir = tmp();
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'nura-setup-ide.json'), typeof content === 'string' ? content : JSON.stringify(content));
  return dir;
}

// ---------- (a) loadConfig ----------

test('loadConfig: chỉ preset default', () => {
  const c = loadConfig(tmp(), {});
  assert.equal(c.profile, 'default');
  assert.deepEqual(c.tiers, { light: 'haiku', standard: 'sonnet', deep: 'opus', top: 'fable' });
  assert.deepEqual(c.nudge, { maxSelfEdits: 3, maxSelfSearches: 8 });
  assert.equal(c.requireReview, false);
  assert.deepEqual(c.sources, { profile: 'mặc định', light: 'mặc định', standard: 'mặc định', deep: 'mặc định', top: 'mặc định', effort: 'mặc định' });
  assert.equal(c.error, undefined);
});

test('loadConfig: userConfig (env) đè preset', () => {
  const c = loadConfig(tmp(), { CLAUDE_PLUGIN_OPTION_MODEL_STRONG: 'sonnet', CLAUDE_PLUGIN_OPTION_MODEL_CHEAP: ' ' });
  assert.equal(c.tiers.deep, 'sonnet');
  assert.equal(c.sources.deep, 'máy');
  assert.equal(c.tiers.light, 'haiku');
  assert.equal(c.sources.light, 'mặc định');
});

test('loadConfig: dự án profile small + tiers riêng đè userConfig', () => {
  const dir = projectWith({ profile: 'small', tiers: { cheap: 'sonnet' }, nudge: { maxSelfEdits: 7 } });
  const c = loadConfig(dir, { CLAUDE_PLUGIN_OPTION_MODEL_MID: 'opus', CLAUDE_PLUGIN_OPTION_MODEL_STRONG: 'opus' });
  assert.equal(c.profile, 'small');
  assert.equal(c.sources.profile, 'dự án');
  assert.equal(c.tiers.deep, 'sonnet'); // the small preset beats userConfig
  assert.equal(c.tiers.standard, 'sonnet');    // the small preset beats userConfig opus
  assert.equal(c.tiers.light, 'sonnet');  // the project's own key
  assert.equal(c.sources.light, 'dự án');
  assert.equal(c.nudge.maxSelfEdits, 7);
  assert.equal(c.nudge.maxSelfSearches, 12);
});

test('loadConfig: dự án chỉ có tiers (không profile) vẫn giữ userConfig cho tầng khác', () => {
  const dir = projectWith({ tiers: { strong: 'fable' } });
  const c = loadConfig(dir, { CLAUDE_PLUGIN_OPTION_MODEL_MID: 'opus' });
  assert.equal(c.profile, 'default');
  assert.equal(c.tiers.deep, 'fable');
  assert.equal(c.tiers.standard, 'opus');
  assert.equal(c.sources.standard, 'máy');
});

test('loadConfig: profile critical', () => {
  const c = loadConfig(projectWith({ profile: 'critical' }), {});
  assert.equal(c.requireReview, true);
  assert.equal(c.tiers.standard, 'opus');
  assert.equal(c.nudge.maxSelfEdits, 2);
});

test('loadConfig: file dự án hỏng JSON → bỏ qua và có error', () => {
  const c = loadConfig(projectWith('{ không phải json'), { CLAUDE_PLUGIN_OPTION_MODEL_MID: 'opus' });
  assert.ok(c.error, 'phải có error');
  assert.equal(c.profile, 'default');
  assert.equal(c.tiers.standard, 'opus');
});

test('loadConfig: "tiers" nhận tên bậc mới và khoá cũ; khoá theo tên bậc thắng khoá cũ', () => {
  const old = loadConfig(projectWith({ tiers: { cheap: 'sonnet', mid: 'opus', strong: 'fable' } }), {});
  assert.deepEqual(old.tiers, { light: 'sonnet', standard: 'opus', deep: 'fable', top: 'fable' });
  const both = loadConfig(projectWith({ tiers: { mid: 'opus', standard: 'haiku', deep: 'standard', top: 'deep' } }), {});
  assert.deepEqual(both.tiers, { light: 'haiku', standard: 'haiku', deep: 'sonnet', top: 'opus' });
  assert.equal(both.sources.top, 'dự án');
  const option = loadConfig(tmp(), { CLAUDE_PLUGIN_OPTION_MODEL_MID: 'deep' });
  assert.deepEqual([option.tiers.standard, option.sources.standard], ['opus', 'máy']);
});

test('tier của model theo models.json; bản mới cùng họ vẫn nhận ra, model lạ thì không', () => {
  assert.deepEqual(['claude-haiku-9', 'claude-sonnet-9', 'claude-opus-9', 'claude-fable-9', 'mystery', null].map(tierOfModel),
    ['light', 'standard', 'deep', 'top', null, null]);
  assert.deepEqual(['claude-sonnet-9', 'claude-opus-9', 'claude-fable-9', 'mystery'].map((m) => isExpensive(m)), [false, true, true, false]);
});

test('modelFamily / detectApp / classifyPrompt', () => {
  assert.equal(modelFamily('claude-opus-5-5'), 'opus');
  assert.equal(modelFamily('claude-sonnet-5-5'), 'sonnet');
  assert.equal(modelFamily('claude-haiku-5'), 'haiku');
  assert.equal(modelFamily('fable-1'), 'fable');
  assert.equal(modelFamily('gpt-x'), 'gpt-x');
  assert.equal(detectApp({ CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_ENTRYPOINT: 'cli' }), 'cloud');
  assert.equal(detectApp({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), 'desktop');
  assert.equal(detectApp({ CLAUDE_CODE_ENTRYPOINT: 'cli' }), 'cli');
  assert.equal(detectApp({ CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }), 'sdk-ts');
  assert.equal(detectApp({}), 'unknown');
  const kw = loadRouting().taskKeywords;
  assert.equal(classifyPrompt('Tìm file cấu hình ở đâu', kw), 'light');
  assert.equal(classifyPrompt('Lên KIẾN TRÚC cho module X', kw), 'deep');
  assert.equal(classifyPrompt('fix lỗi đăng nhập', kw), 'standard');
  assert.equal(classifyPrompt('tìm chỗ cần fix và review lại', kw), 'deep'); // strong > mid > cheap
  assert.equal(classifyPrompt('cảm ơn nhé', kw), null);
  assert.equal(classifyPrompt('giải thích logic này', kw), null); // "log" does not match inside "logic"
  assert.equal(classifyPrompt('tìm hiểu trên mạng xem', kw), null); // exclude: not cheap
  assert.equal(classifyPrompt('tìm file docs ở đâu', kw), null);
  assert.equal(classifyPrompt('research cách fix lỗi này', kw), 'standard'); // exclude only blocks cheap
  assert.equal(classifyPrompt('tìm file rồi fix lỗi', kw), null); // mid + cheap is ambiguous
  assert.equal(classifyPrompt('xem log lỗi', kw), 'light');
  assert.equal(classifyPrompt('phân loại 500 ticket', kw), 'light');
  assert.equal(classifyPrompt('gắn tag cho bài viết', kw), 'light');
  assert.equal(classifyPrompt('trích xuất email từ file', kw), 'light');
  assert.equal(classifyPrompt('phân tích BA cho tính năng X', kw), 'deep');
  assert.equal(classifyPrompt('tìm root cause lỗi timeout', kw), 'deep');
  assert.equal(classifyPrompt('viết tài liệu hướng dẫn', kw), 'standard');
  assert.equal(classifyPrompt('tóm tắt cuộc họp', kw), 'standard');
  assert.equal(classifyPrompt('tìm file docs chính thức rồi tóm tắt', kw), 'standard'); // exclude only blocks cheap
  assert.equal(classifyPrompt('find the bug, tìm cho tôi', kw), null); // single-word keywords were dropped
});

test('từ khoá chỉ khớp nguyên từ, kể cả khi dính chữ tiếng Việt, tiếng Anh hoặc số', () => {
  const kw = loadRouting().taskKeywords;
  assert.equal(classifyPrompt('thêm prefix cho biến', kw), null); // "fix" trong "prefix"
  assert.equal(classifyPrompt('chạy codex', kw), null); // "code" trong "codex"
  assert.equal(classifyPrompt('mở preview trang chủ', kw), null); // "review" trong "preview"
  assert.equal(classifyPrompt('review trang preview', kw), 'deep');
  assert.equal(classifyPrompt('nâng lên fix2', kw), null);
  assert.equal(classifyPrompt('đổi biến đcode', kw), null);
  assert.equal(classifyPrompt('(fix) {code}', kw), 'standard'); // punctuation is a boundary
  assert.equal(effortFor('implementer', 'reformat dữ liệu', loadConfig(tmp(), {})), 'medium'); // "format" trong "reformat"
});

test('lastMainModel: bỏ sidechain và synthetic', () => {
  assert.equal(lastMainModel(OPUS), 'claude-opus-5-5');
  assert.equal(lastMainModel(SONNET), 'claude-sonnet-5-5');
  assert.equal(lastMainModel(EMPTY), null);
  assert.equal(lastMainModel(join(HERE, 'khong-co.jsonl')), null);
});

// ---------- (b) tool-counter ----------

function counter(env, over) {
  return runHook('tool-counter.mjs', {
    session_id: 's1', prompt_id: 'p1', transcript_path: OPUS, cwd: tmp(),
    hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'a.js' }, ...over,
  }, env);
}
const ctx = (out) => out.hookSpecificOutput?.additionalContext;
const edit = (env, f, over = {}) => counter(env, { tool_input: { file_path: f }, ...over });

test('tool-counter: opus sửa 3 file khác nhau → nhắc ở lần 3, không nhắc lại ở lần 4', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  assert.equal(ctx(edit(env, 'a.js')), undefined);
  assert.equal(ctx(edit(env, 'b.js')), undefined);
  const third = ctx(edit(env, 'c.js'));
  assert.match(third, /token-rules: phiên chính \(claude-opus-5-5\) đã tự sửa 3 file/);
  assert.match(third, /token-rules:implementer/);
  assert.match(third, /model sonnet/);
  assert.equal(ctx(edit(env, 'd.js')), undefined);
});

test('tool-counter: sửa lại cùng 1 file không tính thêm', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  for (let i = 0; i < 5; i++) assert.equal(ctx(edit(env, 'a.js')), undefined);
});

test('tool-counter: input có agent_id → không đếm', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js']) assert.equal(ctx(edit(env, f, { agent_id: 'ag1', agent_type: 'token-rules:implementer' })), undefined);
  assert.equal(ctx(edit(env, 'e.js')), undefined); // only 1 file from the main session so far
  assert.equal(ctx(edit(env, 'f.js')), undefined);
  assert.ok(ctx(edit(env, 'g.js')), 'đủ 3 file của phiên chính mới nhắc');
});

test('tool-counter: đã giao Agent trong lượt → không nhắc', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  edit(env, 'a.js');
  edit(env, 'b.js');
  counter(env, { tool_name: 'Agent', tool_input: { subagent_type: 'token-rules:code-finder' } });
  assert.equal(ctx(edit(env, 'c.js')), undefined);
  assert.equal(ctx(edit(env, 'd.js')), undefined);
});

test('tool-counter: prompt_id mới → reset đếm', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  edit(env, 'a.js');
  edit(env, 'b.js');
  assert.equal(ctx(edit(env, 'c.js', { prompt_id: 'p2' })), undefined);
  assert.equal(ctx(edit(env, 'd.js', { prompt_id: 'p2' })), undefined);
  assert.ok(ctx(edit(env, 'e.js', { prompt_id: 'p2' })));
});

test('tool-counter: phiên chính sonnet → không nhắc', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js']) assert.equal(ctx(edit(env, f, { transcript_path: SONNET })), undefined);
});

test('tool-counter: tìm nhiều lần → nhắc code-finder đúng 1 lần', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  const outs = [];
  for (let i = 0; i < 10; i++) outs.push(ctx(counter(env, { tool_name: i % 2 ? 'Grep' : 'Read', tool_input: { pattern: 'x' } })));
  const hits = outs.filter(Boolean);
  assert.equal(hits.length, 1);
  assert.match(hits[0], /tự tìm\/đọc 8 lần/);
  assert.match(hits[0], /token-rules:code-finder/);
  assert.match(hits[0], /model haiku/);
});

test('tool-counter: dự án đặt ngưỡng riêng (nudge.maxSelfEdits=1)', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  const cwd = projectWith({ nudge: { maxSelfEdits: 1 } });
  assert.ok(ctx(edit(env, 'a.js', { cwd })));
});

test('tool-counter: tool khác / stdin rỗng / transcript hỏng → {} và exit 0', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  assert.deepEqual(counter(env, { tool_name: 'Bash' }), {});
  assert.deepEqual(counter(env, { transcript_path: join(HERE, 'khong-co.jsonl') }), {});
  const r = spawnSync('node', [join(PLUGIN, 'hooks', 'tool-counter.mjs')], { input: '', env, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '{}');
});

test('main-model: cảnh báo khi opus tự sửa quá ngưỡng; không có khi prompt_id khác', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  for (const f of ['a.js', 'b.js', 'c.js']) edit(env, f);
  const stop = (over) => runHook('main-model.mjs', { session_id: 's1', prompt_id: 'p1', transcript_path: OPUS, cwd: tmp(), ...over }, env);
  assert.match(stop().systemMessage, /^↳ phiên chính · claude-opus-5-5 .* · ⚠ claude-opus-5-5 tự sửa 3 file$/);
  assert.doesNotMatch(stop({ prompt_id: 'p9' }).systemMessage, /⚠/);
  assert.doesNotMatch(stop({ prompt_id: undefined }).systemMessage, /⚠/);
});

test('main-model: đã giao subagent → không cảnh báo', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp() });
  counter(env, { tool_name: 'Task', tool_input: {} });
  for (const f of ['a.js', 'b.js', 'c.js']) edit(env, f);
  const out = runHook('main-model.mjs', { session_id: 's1', prompt_id: 'p1', transcript_path: OPUS, cwd: tmp() }, env);
  assert.doesNotMatch(out.systemMessage, /⚠/);
});

// ---------- (c) model-context ----------

function promptCtx(transcript, prompt, cwd = tmp()) {
  return ctx(runHook('model-context.mjs', { session_id: 's1', transcript_path: transcript, cwd, prompt, hook_event_name: 'UserPromptSubmit' }, baseEnv({ CLAUDE_PLUGIN_DATA: tmp(), TOKEN_GUARD_STATE_DIR: tmp() })));
}

test('model-context: opus + việc tìm kiếm → gợi ý code-finder', () => {
  const t = promptCtx(OPUS, 'tìm file cấu hình ở đâu');
  assert.match(t, /^Model\/effort phiên chính .*claude-opus-5-5/);
  assert.match(t, /Gợi ý tầng: việc này thuộc tầng rẻ \(khớp: "tìm file"\) → giao `token-rules:code-finder` \(haiku, effort low\), đừng tự làm bằng claude-opus-5-5\./);
});

test('model-context: opus + việc code → gợi ý implementer theo model dự án', () => {
  const cwd = projectWith({ tiers: { mid: 'haiku' } });
  assert.match(promptCtx(OPUS, 'implement tính năng đăng nhập', cwd), /tầng vừa \(khớp: "implement"\) → giao `token-rules:implementer` \(haiku, effort medium\)/);
});

test('model-context: sonnet + việc kiến trúc → gợi ý tầng mạnh', () => {
  const t = promptCtx(SONNET, 'lên kiến trúc cho module X');
  assert.match(t, /Gợi ý tầng: việc thuộc tầng mạnh \(khớp: "kiến trúc"\) → giao `token-rules:architect` \(opus, effort high\) \/ `reviewer` \(opus, effort xhigh\)/);
});

test('model-context: prompt trung tính, hoặc model đã đúng tầng → không có Gợi ý tầng', () => {
  assert.doesNotMatch(promptCtx(OPUS, 'cảm ơn, tiếp tục nhé'), /Gợi ý tầng/);
  assert.doesNotMatch(promptCtx(SONNET, 'cảm ơn, tiếp tục nhé'), /Gợi ý tầng/);
  assert.doesNotMatch(promptCtx(OPUS, 'lên kiến trúc cho module X'), /Gợi ý tầng/); // opus doing deep work is correct
  assert.doesNotMatch(promptCtx(SONNET, 'tìm file cấu hình ở đâu'), /Gợi ý tầng/);
});

test('model-context: lượt đầu chưa có model → giữ câu cũ, không gợi ý', () => {
  const t = promptCtx(EMPTY, 'tìm file cấu hình ở đâu');
  assert.match(t, /chưa có lượt trước/);
  assert.doesNotMatch(t, /Gợi ý tầng/);
});

test('model-context: dòng model chỉ chèn khi đổi, khi có gợi ý, hoặc sau compact', () => {
  const env = baseEnv({ CLAUDE_PLUGIN_DATA: tmp(), TOKEN_GUARD_STATE_DIR: tmp() });
  const tp = join(tmp(), 't.jsonl');
  const reply = (model, effort) => `${JSON.stringify({ type: 'assistant', effort, message: { model } })}\n`;
  const send = (prompt = 'cảm ơn, tiếp tục nhé') =>
    ctx(runHook('model-context.mjs', { session_id: 'once', transcript_path: tp, cwd: tmp(), prompt, hook_event_name: 'UserPromptSubmit' }, env));
  writeFileSync(tp, reply('claude-opus-5-5', 'high'));
  assert.match(send(), /claude-opus-5-5 · effort high/);
  assert.equal(send(), undefined);
  assert.match(send('tìm file cấu hình ở đâu'), /claude-opus-5-5[\s\S]*Gợi ý tầng/);
  appendFileSync(tp, reply('claude-opus-5-5', 'low'));
  assert.match(send(), /effort low/);
  appendFileSync(tp, reply('claude-sonnet-5-5', 'low'));
  assert.match(send(), /claude-sonnet-5-5/);
  assert.equal(send(), undefined);
  appendFileSync(tp, `${JSON.stringify({ type: 'system', subtype: 'compact_boundary' })}\n`);
  assert.match(send(), /claude-sonnet-5-5/);
  for (let i = 0; i < 9; i++) assert.equal(send(), undefined);
  assert.match(send(), /claude-sonnet-5-5/); // the 10th prompt repeats it
});

// ---------- (d) session-start ----------

function sessionStart(env, cwd = tmp(), source = 'startup') {
  return runHook('session-start.mjs', { session_id: 's1', cwd, source, hook_event_name: 'SessionStart' }, baseEnv({ CLAUDE_PLUGIN_DATA: tmp(), ...env }));
}

test('session-start: desktop → dặn đặt model cho session con, không còn opusplan', () => {
  const out = sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' });
  const c = ctx(out);
  assert.match(c, /Desktop: session con để code đặt `sonnet`, chỉ đọc đặt `haiku`/);
  assert.doesNotMatch(c, /opusplan/);
  assert.match(out.systemMessage, /app: desktop/);
  assert.match(out.systemMessage, /profile: default \(mặc định\)/);
  assert.doesNotMatch(c, /Dự án dùng profile critical/);
});

test('session-start: cli → không có dòng theo app', () => {
  const out = sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'cli' });
  assert.doesNotMatch(ctx(out), /opusplan|\/model|Desktop:|Session cloud/);
  assert.match(out.systemMessage, /app: cli/);
});

test('session-start: cloud → không tự nâng lên Opus', () => {
  const out = sessionStart({ CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_ENTRYPOINT: 'cli' });
  assert.match(ctx(out), /không tự nâng lên Opus/);
  assert.match(out.systemMessage, /app: cloud/);
});

test('session-start: dự án profile critical → reviewer bắt buộc + trạng thái', () => {
  const out = sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'cli' }, projectWith({ profile: 'critical' }));
  assert.match(ctx(out), /token-rules:reviewer/);
  assert.match(ctx(out), /Dự án dùng profile critical/);
  assert.match(out.systemMessage, /profile: critical \(dự án\)/);
  // standard tier = opus differs from the default sonnet → tell it to pass the model
  assert.match(ctx(out), /truyền khác mặc định: implementer model=opus/);
});

test('session-start: truyền model so với mặc định của agent bằng tiers hiệu lực', () => {
  const out = sessionStart({ CLAUDE_PLUGIN_OPTION_MODEL_STRONG: 'sonnet' });
  assert.match(ctx(out), /truyền khác mặc định: .*architect model=sonnet/);
  assert.doesNotMatch(ctx(out), /code-finder model=/);
});

test('session-start: file dự án hỏng → vẫn chạy, status có cảnh báo; resume không nạp context', () => {
  const dir = projectWith('{ hỏng');
  const out = sessionStart({}, dir);
  assert.match(out.systemMessage, /hỏng JSON/);
  assert.ok(ctx(out));
  const resumed = sessionStart({}, dir, 'resume');
  assert.equal(ctx(resumed), undefined);
  assert.ok(resumed.systemMessage);
});

test('session-start: context không vượt 10 000 ký tự', () => {
  const out = sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }, projectWith({ profile: 'critical' }));
  assert.ok(ctx(out).length < 10000);
});

// ---------- (e) effort + model by kind of task ----------

test('effortFor: implementer vặt → low, khó → high, trung tính → medium', () => {
  const cfg = loadConfig(tmp(), {});
  assert.equal(effortFor('implementer', 'đổi tên biến x thành y', cfg), 'low');
  assert.equal(effortFor('implementer', 'sửa bug race condition trong queue', cfg), 'high');
  assert.equal(effortFor('implementer', 'thêm nút xoá vào danh sách', cfg), 'medium');
  assert.equal(effortFor('implementer', 'ĐỔI TÊN biến', cfg), 'low'); // case-insensitive
  assert.equal(effortFor('implementer', 'đổi tên và sửa race condition', cfg), 'high'); // the heaviest level wins
  assert.equal(effortFor('code-finder', 'bảo mật', cfg), 'low');
});

test('effortFor: architect / reviewer', () => {
  const cfg = loadConfig(tmp(), {});
  assert.equal(effortFor('architect', 'audit bảo mật module auth', cfg), 'xhigh');
  assert.equal(effortFor('architect', 'chia task cho module X', cfg), 'high');
  assert.equal(effortFor('reviewer', 'review nhanh diff nhỏ', cfg), 'medium');
  assert.equal(effortFor('reviewer', 'review trước release', cfg), 'xhigh');
  assert.equal(effortFor('reviewer', 'review module X', cfg), 'high');
  assert.equal(effortFor('reviewer', 'review diff nhỏ nhưng có bảo mật', cfg), 'xhigh');
});

test('routeFor: tầng + model thật + effort', () => {
  const cfg = loadConfig(tmp(), {});
  assert.deepEqual(pick(routeFor('implementer', 'đổi tên biến x', cfg)), { tier: 'light', model: 'haiku', effort: 'low' });
  assert.deepEqual(pick(routeFor('implementer', 'sửa bug race condition', cfg)), { tier: 'standard', model: 'sonnet', effort: 'high' });
  assert.deepEqual(pick(routeFor('implementer', 'làm tính năng mới', cfg)), { tier: 'standard', model: 'sonnet', effort: 'medium' });
  assert.deepEqual(pick(routeFor('reviewer', 'review nhanh diff nhỏ', cfg)), { tier: 'standard', model: 'sonnet', effort: 'medium' });
  assert.deepEqual(pick(routeFor('reviewer', 'review PR này', cfg)), { tier: 'deep', model: 'opus', effort: 'high' }); // deep by default
  assert.deepEqual(pick(routeFor('implementer', 'refactor lớn module auth', cfg)), { tier: 'deep', model: 'opus', effort: 'high' });
  assert.deepEqual(pick(routeFor('architect', 'phân tích BA yêu cầu mới', cfg)), { tier: 'deep', model: 'opus', effort: 'high' });
  assert.deepEqual(pick(routeFor('architect', 'tìm root cause lỗi này', cfg)), { tier: 'deep', model: 'opus', effort: 'high' });
  assert.deepEqual(pick(routeFor('reviewer', 'review bảo mật module auth', cfg)), { tier: 'deep', model: 'opus', effort: 'xhigh' });
  assert.deepEqual(pick(routeFor('reviewer', 'audit bảo mật thanh toán', cfg)), { tier: 'deep', model: 'opus', effort: 'xhigh' });
  assert.deepEqual(pick(routeFor('code-finder', 'tìm file', cfg)), { tier: 'light', model: 'haiku', effort: 'low' });
  assert.deepEqual(pick(routeFor('code-finder', 'đối chiếu log dài giữa 2 service', cfg)), { tier: 'standard', model: 'sonnet', effort: 'medium' });
  assert.equal(routeFor('implementer', 'đổi tên x', cfg).reason, 'khớp: "đổi tên"');
  assert.equal(routeFor('implementer', '', cfg).reason, 'mặc định');
  assert.equal(routeFor('không-có', 'x', cfg), null);
  // reviewer never drops to the cheap tier
  const cheapRouting = { ...loadRouting(), taskRouting: { reviewer: { default: { tier: 'light', effort: 'low' }, minTier: 'standard', rules: [] } } };
  assert.equal(routeFor('reviewer', 'x', cfg, cheapRouting).tier, 'standard');
  assert.equal(loadRouting().taskRouting.reviewer.minTier, 'standard');
});

test('routeFor: userConfig / profile quyết định model thật; rule có model cụ thể được tôn trọng', () => {
  const cfg = loadConfig(tmp(), { CLAUDE_PLUGIN_OPTION_MODEL_CHEAP: 'sonnet' });
  assert.equal(routeFor('implementer', 'đổi tên biến x', cfg).model, 'sonnet');
  const small = loadConfig(projectWith({ profile: 'small' }), {});
  assert.equal(routeFor('architect', 'audit bảo mật', small).model, 'sonnet');
  const critical = loadConfig(projectWith({ profile: 'critical' }), {});
  assert.deepEqual(pick(routeFor('reviewer', 'review PR này', critical)), { tier: 'deep', model: 'opus', effort: 'xhigh' });
  const routing = { ...loadRouting(), taskRouting: { reviewer: { default: { tier: 'deep', effort: 'high' },
    rules: [{ when: ['audit lớn'], tier: 'deep', model: 'fable', effort: 'max' }] } } };
  assert.deepEqual(pick(routeFor('reviewer', 'audit lớn toàn hệ thống', cfg, routing)), { tier: 'deep', model: 'fable', effort: 'max' });
});

test('loadConfig: effortDefaults — mặc định, profile small/critical, file dự án đè', () => {
  const d = loadConfig(tmp(), {});
  assert.deepEqual(d.effortDefaults, { 'code-finder': 'low', implementer: 'medium', architect: 'high', reviewer: 'high' });
  assert.equal(d.sources.effort, 'mặc định');
  const small = loadConfig(projectWith({ profile: 'small' }), {});
  assert.equal(small.effortDefaults.implementer, 'low');
  assert.equal(small.effortDefaults.architect, 'medium');
  assert.equal(small.effortDefaults.reviewer, 'medium');
  assert.equal(small.sources.effort, 'dự án');
  const critical = loadConfig(projectWith({ profile: 'critical' }), {});
  assert.equal(critical.effortDefaults.implementer, 'high');
  assert.equal(critical.effortDefaults.reviewer, 'xhigh');
  const own = loadConfig(projectWith({ profile: 'small', effortDefaults: { reviewer: 'max', architect: 'bậy' } }), {});
  assert.equal(own.effortDefaults.reviewer, 'max');
  assert.equal(own.effortDefaults.architect, 'medium'); // an invalid level is ignored
  assert.equal(own.effortDefaults.implementer, 'low');
  const only = loadConfig(projectWith({ effortDefaults: { reviewer: 'max' } }), {});
  assert.equal(only.effortDefaults.reviewer, 'max');
  assert.equal(only.sources.effort, 'dự án');
  assert.equal(effortFor('reviewer', 'review module X', only), 'max');
  assert.equal(effortFor('implementer', 'làm tính năng', small), 'low');
});

test('routing.json: không profile nào đặt max làm effort mặc định của architect', () => {
  const r = loadRouting();
  assert.notEqual(r.taskRouting.architect.default.effort, 'max');
  for (const p of Object.values(r.profiles)) assert.notEqual(p.effortDefaults?.architect, 'max');
  assert.equal(loadConfig(tmp(), {}).effortDefaults.architect, 'high');
});

test('agents/*.md: implementer medium, reviewer opus; còn lại giữ nguyên', () => {
  const field = (n, f) => readFileSync(join(PLUGIN, 'agents', `${n}.md`), 'utf8').match(new RegExp(`^${f}: (\\w+)\\r?$`, 'm'))?.[1];
  assert.equal(field('implementer', 'effort'), 'medium');
  assert.equal(field('code-finder', 'effort'), 'low');
  assert.equal(field('architect', 'effort'), 'high');
  assert.equal(field('reviewer', 'effort'), 'high');
  assert.equal(field('reviewer', 'model'), 'opus');
  assert.equal(field('architect', 'model'), 'opus');
  assert.equal(field('implementer', 'model'), 'sonnet');
  assert.equal(field('code-finder', 'model'), 'haiku');
  assert.match(readFileSync(join(PLUGIN, 'skills', 'setup-ide', 'template', '.codex', 'agents', 'implementer.toml'), 'utf8'), /^model_reasoning_effort = "medium"\r?$/m);
});

test('bảng Model + effort theo loại việc ở references, không nạp đầu session; tổng ≤ 9500 ký tự', () => {
  const c = ctx(sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }));
  assert.doesNotMatch(c, /Model \+ effort theo loại việc/);
  const ref = readFileSync(join(PLUGIN, 'skills', 'model-selection-rule', 'references', 'models.md'), 'utf8');
  assert.match(ref, /\| implementer \| sonnet\/medium \| haiku\/low: rename/);
  assert.match(ref, /\| reviewer \| opus\/high \|/);
  assert.ok(c.length <= 9500, `độ dài ${c.length}`);
  const crit = ctx(sessionStart({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }, projectWith({ profile: 'critical' })));
  assert.ok(crit.length <= 9500, `độ dài ${crit.length}`);
  assert.match(crit, /reviewer effort=xhigh/);
});

test('model-context: tìm hiểu trên mạng → không gợi ý code-finder; tìm file → có khớp', () => {
  for (const p of ['tìm hiểu trên mạng xem', 'research cách tìm file trên mạng', 'tìm file docs chính thức ở đâu']) {
    const t = promptCtx(OPUS, p);
    assert.doesNotMatch(t, /code-finder/, p);
    assert.doesNotMatch(t, /Gợi ý/, p);
  }
  assert.match(promptCtx(OPUS, 'tìm file cấu hình build ở đâu'), /code-finder.*\(haiku, effort low\)/);
  assert.match(promptCtx(OPUS, 'tìm file cấu hình build ở đâu'), /khớp: "tìm file"/);
  assert.doesNotMatch(promptCtx(OPUS, 'tìm file rồi fix lỗi'), /Gợi ý/); // mid + cheap is ambiguous
  assert.match(promptCtx(OPUS, 'đọc log dài của service và đối chiếu'), /code-finder.*sonnet, effort medium/);
});

test('model-context: opus + việc vặt → gợi ý haiku, effort low; việc khó; trung tính không thêm gì', () => {
  const t = promptCtx(OPUS, 'đổi tên hàm foo');
  assert.match(t, /Gợi ý effort: .*`token-rules:implementer`.*haiku, effort low/);
  assert.match(t, /\(việc vặt; khớp: "đổi tên"\)/);
  assert.doesNotMatch(t, /Gợi ý tầng/);
  assert.match(promptCtx(OPUS, 'sửa bug race condition trong queue'), /implementer` \(sonnet, effort high\)/);
  assert.match(promptCtx(SONNET, 'cập nhật README'), /Gợi ý effort: .*implementer.*haiku, effort low \(việc vặt; khớp: "cập nhật README"\)/);
  assert.doesNotMatch(promptCtx(OPUS, 'cảm ơn, tiếp tục nhé'), /Gợi ý/);
  const cwd = projectWith({ tiers: { cheap: 'sonnet' } });
  assert.match(promptCtx(OPUS, 'đổi tên hàm foo', cwd), /sonnet, effort low/);
});

// ---------- hooks.json / manifest ----------

test('hooks.json: có PostToolUse đúng matcher, giữ hook cũ', () => {
  const h = JSON.parse(readFileSync(join(PLUGIN, 'hooks', 'hooks.json'), 'utf8')).hooks;
  for (const ev of ['SessionStart', 'SubagentStop', 'Stop', 'UserPromptSubmit', 'PostToolUse']) assert.ok(h[ev], ev);
  assert.equal(h.PostToolUse[0].matcher, 'Edit|Write|MultiEdit|NotebookEdit|Grep|Glob|Read|Agent|Task');
  assert.match(h.PostToolUse[0].hooks[0].command, /tool-counter\.mjs/);
  assert.equal(JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version, '2.1.0');
});

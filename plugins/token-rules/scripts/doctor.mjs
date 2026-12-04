// token-rules doctor: read-only checks that the plugin is installed, its hooks fire, and nothing is
// registered twice. Usage: node doctor.mjs [--cwd <project dir>]. Prints one line per check:
// "OK", "WARN" or "FAIL", then a fix when there is one. Never writes anything.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { loadConfig, loadRouting, routeFor, detectApp } from '../lib/routing.mjs';

const ROOT = join(import.meta.dirname, '..');
const HOME = homedir();
const argCwd = process.argv.indexOf('--cwd');
const CWD = argCwd > 0 ? process.argv[argCwd + 1] : process.cwd();
const HOOK_SCRIPTS = /(subagent-model|main-model|model-context|session-start|tool-counter)\.mjs/;
const AGENTS = ['code-finder', 'architect', 'implementer', 'reviewer'];
const MARKER = /^## Tự chọn model/m;

const results = [];
const add = (level, item, detail, fix) => results.push({ level, item, detail, fix });
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const short = (p) => p.replace(HOME, '~').replace(/\\/g, '/');

// 1. node
const major = Number(process.versions.node.split('.')[0]);
if (major >= 18) add('OK', 'node', `v${process.versions.node}`);
else add('FAIL', 'node', `v${process.versions.node} quá cũ`, 'cài Node.js 18 trở lên, hook chạy bằng node');

// 2. plugin files + version
const manifest = readJson(join(ROOT, '.claude-plugin', 'plugin.json'));
const hooksJson = readJson(join(ROOT, 'hooks', 'hooks.json'));
if (manifest && hooksJson) {
  add('OK', 'plugin', `${manifest.name} ${manifest.version} tại ${short(ROOT)} · hook: ${Object.keys(hooksJson.hooks).join(', ')}`);
} else add('FAIL', 'plugin', `thiếu plugin.json hoặc hooks.json trong ${short(ROOT)}`, 'cài lại: claude plugin install token-rules@token-rules');

// 3. enabled in user settings
const userSettingsPath = join(HOME, '.claude', 'settings.json');
const userSettings = readJson(userSettingsPath) || {};
const enabledKey = Object.keys(userSettings.enabledPlugins || {}).find((k) => k.startsWith('token-rules@'));
if (enabledKey && userSettings.enabledPlugins[enabledKey]) add('OK', 'bật plugin', `${enabledKey} (cấp user)`);
else add('WARN', 'bật plugin', 'không thấy token-rules trong enabledPlugins của ~/.claude/settings.json',
  'có thể bật ở cấp dự án; nếu không thì /plugin → Installed → bật token-rules');

// 4. duplicate hook registrations in settings files
const settingsFiles = [userSettingsPath, join(HOME, '.claude', 'settings.local.json'),
  join(CWD, '.claude', 'settings.json'), join(CWD, '.claude', 'settings.local.json')];
const dupHooks = settingsFiles.filter((p) => existsSync(p) && HOOK_SCRIPTS.test(readFileSync(p, 'utf8')));
if (dupHooks.length) add('WARN', 'hook trùng', `đăng ký thêm trong ${dupHooks.map(short).join(', ')}`,
  'gỡ các hook subagent-model / main-model / model-context / tool-counter khỏi file đó, nếu không mỗi dòng ↳ hiện 2 lần');
else add('OK', 'hook trùng', 'không có hook nào đăng ký lại trong settings');

// 5. hooks actually fired in the latest transcript of this project
const projDir = join(HOME, '.claude', 'projects', CWD.replace(/[:\\/]/g, '-'));
let transcript = null;
if (existsSync(projDir)) {
  transcript = readdirSync(projDir).filter((f) => f.endsWith('.jsonl'))
    .map((f) => join(projDir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] || null;
}
if (!transcript) add('WARN', 'hook chạy', `chưa có transcript nào cho ${short(CWD)}`, 'gửi 1 tin nhắn rồi chạy lại doctor');
else {
  // Hook output is recorded as {"type":"attachment","attachment":{"hookEvent":..., "content":...}} entries;
  // parse them instead of grepping, so tool output that merely quotes these strings does not count.
  const fired = { SessionStart: false, UserPromptSubmit: false, Stop: false };
  let postToolUse = false; // optional: PostToolUse only leaves a trace when it actually nudged
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.includes('"hookEvent"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const a = e.attachment; if (!a?.hookEvent) continue;
    const body = JSON.stringify(a.content ?? '') + (a.stdout ?? '');
    if (a.hookEvent === 'SessionStart' && body.includes('token-rules')) fired.SessionStart = true;
    if (a.hookEvent === 'UserPromptSubmit' && body.includes('Model/effort phiên chính')) fired.UserPromptSubmit = true;
    if (a.hookEvent === 'Stop' && body.includes('phiên chính ·')) fired.Stop = true;
    if (a.hookEvent === 'PostToolUse' && body.includes('token-rules:')) postToolUse = true;
  }
  const missing = Object.entries(fired).filter(([, v]) => !v).map(([k]) => k);
  if (!missing.length) add('OK', 'hook chạy', `SessionStart, UserPromptSubmit, Stop đều có trong ${short(transcript)}${postToolUse ? ' (+ PostToolUse đã nhắc)' : ''}`);
  else add(missing.length === 3 ? 'FAIL' : 'WARN', 'hook chạy', `chưa thấy ${missing.join(', ')} trong transcript mới nhất`,
    'plugin cài khi session đang chạy thì chưa nạp hook: chạy /reload-plugins hoặc thoát hẳn app rồi mở session mới');
}

// 6. agents: plugin copies present, stale user-level copies, project overrides
const pluginAgents = AGENTS.filter((a) => existsSync(join(ROOT, 'agents', `${a}.md`)));
if (pluginAgents.length === 4) add('OK', 'subagent', `token-rules:{${AGENTS.join(',')}}`);
else add('FAIL', 'subagent', `plugin thiếu agent: ${AGENTS.filter((a) => !pluginAgents.includes(a)).join(', ')}`, 'cài lại plugin');
const userAgents = AGENTS.filter((a) => existsSync(join(HOME, '.claude', 'agents', `${a}.md`)));
if (userAgents.length) add('WARN', 'subagent cũ', `~/.claude/agents/ còn ${userAgents.join(', ')} (bản chép tay trước đây)`,
  'chuyển chúng ra backup để tránh 2 bản cùng vai; plugin đã có token-rules:<tên>');
const projAgents = AGENTS.filter((a) => existsSync(join(CWD, '.claude', 'agents', `${a}.md`)));
if (projAgents.length) add('OK', 'subagent dự án', `dự án có ${projAgents.join(', ')}: luật dặn dùng bản dự án`);

// 7. where the rules come from
const ruleFiles = [join(CWD, 'AGENTS.md'), join(CWD, 'CLAUDE.md'), join(CWD, '.claude', 'CLAUDE.md'), join(HOME, '.claude', 'CLAUDE.md')];
const own = ruleFiles.find((p) => existsSync(p) && MARKER.test(readFileSync(p, 'utf8')));
if (!own) add('OK', 'nguồn luật', 'plugin nạp AGENTS.md mỗi session');
else if (own.startsWith(CWD)) add('OK', 'nguồn luật', `dự án có luật riêng: ${short(own)} (plugin chỉ nạp phần Claude Code)`);
else add('WARN', 'nguồn luật', '~/.claude/CLAUDE.md còn bản luật chép tay nên plugin không nạp AGENTS.md của nó',
  'sửa luật trong plugin sẽ không có tác dụng; thu gọn ~/.claude/CLAUDE.md (bỏ các mục luật chung) để dùng bản của plugin');

// 8. app, profile and effective per-tier models (preset -> userConfig -> .claude/nura-setup-ide.json)
add('OK', 'app', detectApp());
const cfgEntry = Object.entries(userSettings.pluginConfigs || {}).find(([k]) => k.startsWith('token-rules@'))?.[1];
const opts = cfgEntry?.options || cfgEntry || {};
const env = { ...process.env };
for (const t of ['cheap', 'mid', 'strong']) { // khoá userConfig giữ tên cũ
  const v = opts[`model_${t}`];
  if (v && !env[`CLAUDE_PLUGIN_OPTION_MODEL_${t.toUpperCase()}`]) env[`CLAUDE_PLUGIN_OPTION_MODEL_${t.toUpperCase()}`] = String(v);
}
const cfg = loadConfig(CWD, env);
add('OK', 'profile', `${cfg.profile} (${cfg.sources.profile}) · nhắc khi tự sửa ≥${cfg.nudge.maxSelfEdits} file / tìm ≥${cfg.nudge.maxSelfSearches} lần${cfg.requireReview ? ' · bắt buộc reviewer' : ''}`);
add('OK', 'model theo tầng', ['light', 'standard', 'deep'].map((t) => `${{ light: 'rẻ', standard: 'vừa', deep: 'mạnh' }[t]}=${cfg.tiers[t]} (${cfg.sources[t]})`).join(' · '));
const routing = loadRouting();
add('OK', 'định tuyến', ['code-finder', 'implementer', 'architect', 'reviewer'].map((a) => {
  const d = routeFor(a, '', cfg, routing);
  return `${a}=${d.model}/${d.effort} (${routing.taskRouting[a].rules.length} rule)`;
}).join(' · ') + ` · effort mặc định: ${cfg.sources.effort}`);
if (cfg.error) add('FAIL', 'file dự án', cfg.error, 'sửa JSON trong .claude/nura-setup-ide.json (hoặc xoá file); hiện đang bị bỏ qua');
else if (cfg.warning) add('WARN', 'file dự án', cfg.warning, 'dùng profile small, default hoặc critical');
else if (existsSync(join(CWD, '.claude', 'nura-setup-ide.json'))) add('OK', 'file dự án', short(join(CWD, '.claude', 'nura-setup-ide.json')));

const width = Math.max(...results.map((r) => r.item.length));
for (const r of results) {
  console.log(`${r.level.padEnd(4)} ${r.item.padEnd(width)}  ${r.detail}`);
  if (r.fix && r.level !== 'OK') console.log(`${' '.repeat(width + 6)}→ ${r.fix}`);
}
const fails = results.filter((r) => r.level === 'FAIL').length;
const warns = results.filter((r) => r.level === 'WARN').length;
console.log(`\n${fails ? 'FAIL' : warns ? 'WARN' : 'OK'}: ${fails} lỗi, ${warns} cảnh báo`);

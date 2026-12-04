// token-rules doctor: read-only checks that the plugin is installed, which features are on, whether their hooks
// fire, and nothing is installed or registered twice. Usage: node doctor.mjs [--cwd <project dir>].
// Prints one line per check: "OK", "WARN" or "FAIL", then a fix when there is one. Never writes anything.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { loadSettings, legacyInstalls, installedPlugins, claudeDir, FEATURES, PROJECT_FILES } from '../lib/config.mjs';
import { loadConfig, loadRouting, routeFor, detectApp } from '../lib/routing.mjs';
import { ownRoutingFile } from '../lib/session.mjs';
import { rulesText } from '../lib/tools.mjs';
import { MODEL_WARNINGS } from '../lib/models.mjs';

const ROOT = join(import.meta.dirname, '..');
const HOME = homedir();
const CLAUDE = claudeDir();
const argCwd = process.argv.indexOf('--cwd');
const CWD = argCwd > 0 ? process.argv[argCwd + 1] : process.cwd();
const HOOK_SCRIPTS = /(subagent-model|main-model|model-context|session-start|tool-counter|token-guard)\.mjs/;
const AGENTS = ['code-finder', 'architect', 'implementer', 'reviewer'];
const OPTIONS = ['rules', 'guard', 'routing', 'show_model', 'nudge', 'model_cheap', 'model_mid', 'model_strong'];

const results = [];
const add = (level, item, detail, fix) => results.push({ level, item, detail, fix });
const readText = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
const readJson = (p) => { try { return JSON.parse(readText(p).replace(/^﻿/, '')); } catch { return null; } };
const short = (p) => p.replace(HOME, '~').replace(/\\/g, '/');
const uninstall = (key) => `claude plugin uninstall ${key}`;

// 1. node (hooks use import.meta.dirname)
const [major, minor] = process.versions.node.split('.').map(Number);
if (major > 20 || (major === 20 && minor >= 11)) add('OK', 'node', `v${process.versions.node}`);
else add('FAIL', 'node', `v${process.versions.node} quá cũ`, 'cài Node.js 20.11 trở lên, hook chạy bằng node');

// 2. plugin files + version
const manifest = readJson(join(ROOT, '.claude-plugin', 'plugin.json'));
const hooksJson = readJson(join(ROOT, 'hooks', 'hooks.json'));
if (manifest && hooksJson) {
  add('OK', 'plugin', `${manifest.name} ${manifest.version} tại ${short(ROOT)} · hook: ${Object.keys(hooksJson.hooks).join(', ')}`);
} else add('FAIL', 'plugin', `thiếu plugin.json hoặc hooks.json trong ${short(ROOT)}`, 'cài lại: claude plugin install token-rules@token-rules');

// 3. enabled in user settings
const userSettingsPath = join(CLAUDE, 'settings.json');
const userSettings = readJson(userSettingsPath) || {};
const enabledKey = Object.keys(userSettings.enabledPlugins || {}).find((k) => k === 'token-rules@token-rules');
if (enabledKey && userSettings.enabledPlugins[enabledKey]) add('OK', 'bật plugin', `${enabledKey} (cấp user)`);
else add('WARN', 'bật plugin', `không thấy token-rules@token-rules trong enabledPlugins của ${short(userSettingsPath)}`,
  'có thể bật ở cấp dự án; nếu không thì /plugin → Installed → bật token-rules');

// 4. old plugins and hand-copied skill that duplicate this one
const legacy = legacyInstalls(process.env, CWD);
const idle = 'còn cài (không chạy ở thư mục này nên token-rules không tắt gì ở đây)';
const old = Object.keys(installedPlugins()).flatMap((key) => {
  const found = legacy.find((p) => p.key === key);
  if (found?.kind === 'nura') return [[`${key} ${found.active ? 'còn hook thật: token-rules đang tắt routing/showModel/nudge' : idle}`, `${uninstall(key)}, rồi node scripts/migrate.mjs --from nura (hoặc /token-rules:setup-ide user)`]];
  if (found) return [[`${key} ${found.active ? 'còn cài: token-rules đang tắt rules/guard' : idle}`, uninstall(key)]];
  if (key.startsWith('nura-setup-ide@')) return [[`${key} là bản chuyển đổi, không còn làm gì`, uninstall(key)]];
  if (key.startsWith('model-selection-rule@')) return [[`${key} trùng skill token-rules:model-selection-rule`, uninstall(key)]];
  return [];
});
const skillCopy = join(CLAUDE, 'skills', 'model-selection-rule', 'SKILL.md');
if (existsSync(skillCopy)) old.push([`${short(skillCopy)} trùng skill của plugin`, 'giữ một bản: xoá thư mục skill chép tay, hoặc giữ nó nếu cố ý dùng bản riêng']);
if (old.length) for (const [detail, fix] of old) add('WARN', 'bản cũ', detail, fix);
else add('OK', 'bản cũ', 'không thấy plugin hay skill cũ trùng');

// 5. duplicate hook registrations in settings files
const settingsFiles = [userSettingsPath, join(CLAUDE, 'settings.local.json'),
  join(CWD, '.claude', 'settings.json'), join(CWD, '.claude', 'settings.local.json')];
// Hai bản chép tay này đăng ký ở settings.json cấp user thì hook của plugin tự im (token-guard, subagent-model): không trùng.
const SILENCED = /\.claude[\\/]+hooks[\\/]+token-guard\.mjs|hooks[\\/]+subagent-model\.mjs/g;
const registered = (p) => (p === userSettingsPath ? (readText(p) ?? '').replace(SILENCED, '') : readText(p) ?? '');
const dupHooks = [...new Set(settingsFiles)].filter((p) => HOOK_SCRIPTS.test(registered(p)));
if (dupHooks.length) add('WARN', 'hook trùng', `đăng ký thêm trong ${dupHooks.map(short).join(', ')}`,
  'gỡ các hook đó khỏi file settings: plugin chỉ tự im với token-guard và subagent-model đăng ký ở settings.json cấp user, hook khác chạy 2 lần');
else add('OK', 'hook trùng', 'không có hook nào đăng ký lại trong settings');

// 6. effective features: config.json -> env -> userConfig (read from settings.json) -> project file
const cfgEntry = Object.entries(userSettings.pluginConfigs || {}).find(([k]) => k === 'token-rules@token-rules')?.[1];
const opts = cfgEntry?.options || cfgEntry || {};
const env = { ...process.env };
for (const key of OPTIONS) {
  const name = `CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`;
  if (opts[key] != null && !env[name]) env[name] = String(opts[key]);
}
const settings = loadSettings(CWD, env);
const on = (key) => (settings[key] ? 'bật' : 'tắt');
add('OK', 'tính năng', `${Object.keys(FEATURES).map((key) => `${key}=${on(key)}`).join(' ')} · ngân sách $${settings.thresholds.budget} · context ${settings.thresholds.ctxWarn / 1e3}K`);

// 7. hooks that leave a visible line actually fired in the latest transcript of this project
// Claude Code đặt tên thư mục transcript bằng cách thay mọi ký tự không phải chữ, số ASCII bằng "-".
const projDir = join(CLAUDE, 'projects', CWD.replace(/[^A-Za-z0-9]/g, '-'));
let transcript = null;
if (existsSync(projDir)) {
  transcript = readdirSync(projDir).filter((f) => f.endsWith('.jsonl'))
    .map((f) => join(projDir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] || null;
}
const injectsRules = settings.rules && rulesText('claude', env, settings.thresholds) != null;
const expected = [
  ...(injectsRules || settings.routing || settings.showModel || settings.nudge ? ['SessionStart'] : []),
  ...(settings.routing ? ['UserPromptSubmit'] : []),
  ...(settings.showModel ? ['Stop'] : []),
];
if (!expected.length) add('OK', 'hook chạy', 'không khoá nào đang bật để lại dòng cố định trong transcript');
else if (!transcript) add('WARN', 'hook chạy', `chưa có transcript nào cho ${short(CWD)}`, 'gửi 1 tin nhắn rồi chạy lại doctor');
else {
  // Hook output is recorded as {"type":"attachment","attachment":{"hookEvent":..., "content":...}} entries;
  // parse them instead of grepping, so tool output that merely quotes these strings does not count.
  const marks = { SessionStart: 'token-rules', UserPromptSubmit: 'Model/effort phiên chính', Stop: 'phiên chính ·' };
  const seen = new Set();
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.includes('"hookEvent"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const a = e.attachment; if (!a?.hookEvent) continue;
    const body = JSON.stringify(a.content ?? '') + (a.stdout ?? '');
    if (marks[a.hookEvent] && body.includes(marks[a.hookEvent])) seen.add(a.hookEvent);
  }
  const missing = expected.filter((event) => !seen.has(event));
  if (!missing.length) add('OK', 'hook chạy', `${expected.join(', ')} đều có trong ${short(transcript)}`);
  else add(missing.length === expected.length ? 'FAIL' : 'WARN', 'hook chạy', `chưa thấy ${missing.join(', ')} trong transcript mới nhất`,
    'plugin cài khi session đang chạy thì chưa nạp hook: chạy /reload-plugins hoặc thoát hẳn app rồi mở session mới');
}

// 8. agents: plugin copies present, stale user-level copies, project overrides
const pluginAgents = AGENTS.filter((a) => existsSync(join(ROOT, 'agents', `${a}.md`)));
if (pluginAgents.length === AGENTS.length) add('OK', 'subagent', `token-rules:{${AGENTS.join(',')}}`);
else add('FAIL', 'subagent', `plugin thiếu agent: ${AGENTS.filter((a) => !pluginAgents.includes(a)).join(', ')}`, 'cài lại plugin');
const userAgents = AGENTS.filter((a) => existsSync(join(CLAUDE, 'agents', `${a}.md`)));
if (userAgents.length) add('WARN', 'subagent cũ', `${short(join(CLAUDE, 'agents'))} còn ${userAgents.join(', ')} (bản chép tay hoặc bản riêng)`,
  'nếu là bản chép tay cũ thì chuyển ra backup để tránh 2 bản cùng vai; plugin đã có token-rules:<tên>');
const projAgents = AGENTS.filter((a) => existsSync(join(CWD, '.claude', 'agents', `${a}.md`)));
if (projAgents.length) add('OK', 'subagent dự án', `dự án có ${projAgents.join(', ')}: luật dặn dùng bản dự án`);

// 9. where the rules come from
if (!settings.rules) add('OK', 'luật R1/R2', 'khoá rules đang tắt');
else if (injectsRules) add('OK', 'luật R1/R2', 'plugin nạp đầu mỗi session');
else add('WARN', 'luật R1/R2', `${short(join(CLAUDE, 'CLAUDE.md'))} đã có R1/R2 nên plugin không nạp`,
  'sửa luật trong plugin sẽ không có tác dụng; muốn dùng bản của plugin thì bỏ mục đó khỏi CLAUDE.md cấp user');
const own = ownRoutingFile(CWD, env);
if (settings.routing) {
  if (!own) add('OK', 'bảng vai', 'plugin nạp khối "Giao việc"');
  else add('OK', 'bảng vai', `${short(own)} đã có mục chia việc riêng nên plugin không nạp bảng vai`);
}

// 10. app, profile and effective per-tier models (preset -> userConfig -> project file)
add('OK', 'app', detectApp());
const cfg = loadConfig(CWD, env);
add('OK', 'profile', `${cfg.profile} (${cfg.sources.profile}) · nhắc khi tự sửa ≥${cfg.nudge.maxSelfEdits} file / tìm ≥${cfg.nudge.maxSelfSearches} lần${cfg.requireReview ? ' · bắt buộc reviewer' : ''}`);
add('OK', 'model theo tầng', ['light', 'standard', 'deep'].map((t) => `${{ light: 'rẻ', standard: 'vừa', deep: 'mạnh' }[t]}=${cfg.tiers[t]} (${cfg.sources[t]})`).join(' · '));
const routing = loadRouting();
add('OK', 'định tuyến', ['code-finder', 'implementer', 'architect', 'reviewer'].map((a) => {
  const d = routeFor(a, '', cfg, routing);
  return `${a}=${d.model}/${d.effort} (${routing.taskRouting[a].rules.length} rule)`;
}).join(' · ') + ` · effort mặc định: ${cfg.sources.effort}${settings.routing ? '' : ' · routing đang tắt'}`);
const [newName, oldName] = PROJECT_FILES;
const projectFiles = PROJECT_FILES.filter((name) => existsSync(join(CWD, '.claude', name)));
for (const error of settings.errors) add('FAIL', 'file cấu hình', error, 'sửa JSON (hoặc xoá file); hiện đang bị bỏ qua');
if (cfg.warning) add('WARN', 'file cấu hình', cfg.warning, 'dùng profile small, default hoặc critical');
if (projectFiles.length === 2) add('WARN', 'file dự án', `.claude/${oldName} bị bỏ qua vì đã có .claude/${newName}`, 'chép phần còn cần sang file mới rồi xoá file cũ');
else if (projectFiles[0] === oldName) add('OK', 'file dự án', `.claude/${oldName} (tên cũ, vẫn đọc profile, tiers, ngưỡng nhắc; không bật, tắt khoá nào; nên đổi thành ${newName})`);
else if (projectFiles[0]) add('OK', 'file dự án', `.claude/${newName}`);
for (const warning of MODEL_WARNINGS) add('WARN', 'model tự khai', warning, 'sửa ~/.token-rules/models.json hoặc biến TOKEN_RULES_MODELS');

const width = Math.max(...results.map((r) => r.item.length));
for (const r of results) {
  console.log(`${r.level.padEnd(4)} ${r.item.padEnd(width)}  ${r.detail}`);
  if (r.fix && r.level !== 'OK') console.log(`${' '.repeat(width + 6)}→ ${r.fix}`);
}
const fails = results.filter((r) => r.level === 'FAIL').length;
const warns = results.filter((r) => r.level === 'WARN').length;
console.log(`\n${fails ? 'FAIL' : warns ? 'WARN' : 'OK'}: ${fails} lỗi, ${warns} cảnh báo`);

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
import { langInfo, t, tAll } from '../lib/i18n.mjs';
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

// 0. interface language and where it came from
const { lang, source: langSource } = langInfo();
add('OK', t('doctor.item.language'), t('doctor.language', { lang, source: t(`doctor.langSource.${langSource}`) }));

// 1. node (hooks use import.meta.dirname)
const [major, minor] = process.versions.node.split('.').map(Number);
if (major > 20 || (major === 20 && minor >= 11)) add('OK', 'node', `v${process.versions.node}`);
else add('FAIL', 'node', t('doctor.nodeOld', { version: process.versions.node }), t('doctor.nodeOldFix'));

// 2. plugin files + version
const manifest = readJson(join(ROOT, '.claude-plugin', 'plugin.json'));
const hooksJson = readJson(join(ROOT, 'hooks', 'hooks.json'));
if (manifest && hooksJson) {
  add('OK', 'plugin', t('doctor.pluginOk', { name: manifest.name, version: manifest.version, root: short(ROOT), hooks: Object.keys(hooksJson.hooks).join(', ') }));
} else add('FAIL', 'plugin', t('doctor.pluginMissing', { root: short(ROOT) }), t('doctor.pluginMissingFix'));

// 3. enabled in user settings
const userSettingsPath = join(CLAUDE, 'settings.json');
const userSettings = readJson(userSettingsPath) || {};
const enabledKey = Object.keys(userSettings.enabledPlugins || {}).find((k) => k === 'token-rules@token-rules');
if (enabledKey && userSettings.enabledPlugins[enabledKey]) add('OK', t('doctor.item.enabled'), t('doctor.enabledOk', { key: enabledKey }));
else add('WARN', t('doctor.item.enabled'), t('doctor.enabledMissing', { file: short(userSettingsPath) }), t('doctor.enabledFix'));

// 4. old plugins and hand-copied skill that duplicate this one
const legacy = legacyInstalls(process.env, CWD);
const old = Object.keys(installedPlugins()).flatMap((key) => {
  const found = legacy.find((p) => p.key === key);
  const idle = t('doctor.oldIdle', { key });
  if (found?.kind === 'nura') return [[found.active ? t('doctor.oldNuraActive', { key }) : idle, t('doctor.oldNuraFix', { cmd: uninstall(key) })]];
  if (found) return [[found.active ? t('doctor.oldRulesActive', { key }) : idle, uninstall(key)]];
  if (key.startsWith('nura-setup-ide@')) return [[t('doctor.oldStub', { key }), uninstall(key)]];
  if (key.startsWith('model-selection-rule@')) return [[t('doctor.oldSkill', { key }), uninstall(key)]];
  return [];
});
const skillCopy = join(CLAUDE, 'skills', 'model-selection-rule', 'SKILL.md');
if (existsSync(skillCopy)) old.push([t('doctor.skillCopy', { file: short(skillCopy) }), t('doctor.skillCopyFix')]);
if (old.length) for (const [detail, fix] of old) add('WARN', t('doctor.item.old'), detail, fix);
else add('OK', t('doctor.item.old'), t('doctor.oldNone'));

// 5. duplicate hook registrations in settings files
const settingsFiles = [userSettingsPath, join(CLAUDE, 'settings.local.json'),
  join(CWD, '.claude', 'settings.json'), join(CWD, '.claude', 'settings.local.json')];
// When these two hand-copied hooks are registered in the user-level settings.json, the plugin's hook stays silent (token-guard, subagent-model): no duplicate.
const SILENCED = /\.claude[\\/]+hooks[\\/]+token-guard\.mjs|hooks[\\/]+subagent-model\.mjs/g;
const registered = (p) => (p === userSettingsPath ? (readText(p) ?? '').replace(SILENCED, '') : readText(p) ?? '');
const dupHooks = [...new Set(settingsFiles)].filter((p) => HOOK_SCRIPTS.test(registered(p)));
if (dupHooks.length) add('WARN', t('doctor.item.dupHooks'), t('doctor.dupHooks', { files: dupHooks.map(short).join(', ') }), t('doctor.dupHooksFix'));
else add('OK', t('doctor.item.dupHooks'), t('doctor.dupNone'));

// 6. effective features: config.json -> env -> userConfig (read from settings.json) -> project file
const cfgEntry = Object.entries(userSettings.pluginConfigs || {}).find(([k]) => k === 'token-rules@token-rules')?.[1];
const opts = cfgEntry?.options || cfgEntry || {};
const env = { ...process.env };
for (const key of OPTIONS) {
  const name = `CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`;
  if (opts[key] != null && !env[name]) env[name] = String(opts[key]);
}
const settings = loadSettings(CWD, env);
const on = (key) => t(settings[key] ? 'doctor.on' : 'doctor.off');
add('OK', t('doctor.item.features'), t('doctor.features', { list: Object.keys(FEATURES).map((key) => `${key}=${on(key)}`).join(' '), budget: settings.thresholds.budget, ctx: settings.thresholds.ctxWarn / 1e3 }));

// 7. hooks that leave a visible line actually fired in the latest transcript of this project
// Claude Code names the transcript folder by replacing every character that is not an ASCII letter or digit with "-".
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
if (!expected.length) add('OK', t('doctor.item.hooksRun'), t('doctor.hooksNone'));
else if (!transcript) add('WARN', t('doctor.item.hooksRun'), t('doctor.noTranscript', { cwd: short(CWD) }), t('doctor.noTranscriptFix'));
else {
  // Hook output is recorded as {"type":"attachment","attachment":{"hookEvent":..., "content":...}} entries;
  // parse them instead of grepping, so tool output that merely quotes these strings does not count.
  // Each hook's visible line carries a fixed fragment; any language counts, since the transcript may predate a language change.
  const marks = { SessionStart: ['token-rules'], UserPromptSubmit: tAll('hook.markPrompt'), Stop: tAll('hook.markStop') };
  const seen = new Set();
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.includes('"hookEvent"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const a = e.attachment; if (!a?.hookEvent) continue;
    const body = JSON.stringify(a.content ?? '') + (a.stdout ?? '');
    if (marks[a.hookEvent]?.some((mark) => body.includes(mark))) seen.add(a.hookEvent);
  }
  const missing = expected.filter((event) => !seen.has(event));
  if (!missing.length) add('OK', t('doctor.item.hooksRun'), t('doctor.hooksSeen', { events: expected.join(', '), file: short(transcript) }));
  else add(missing.length === expected.length ? 'FAIL' : 'WARN', t('doctor.item.hooksRun'), t('doctor.hooksMissing', { events: missing.join(', ') }), t('doctor.hooksMissingFix'));
}

// 8. agents: plugin copies present, stale user-level copies, project overrides
const pluginAgents = AGENTS.filter((a) => existsSync(join(ROOT, 'agents', `${a}.md`)));
if (pluginAgents.length === AGENTS.length) add('OK', 'subagent', `token-rules:{${AGENTS.join(',')}}`);
else add('FAIL', 'subagent', t('doctor.agentsMissing', { list: AGENTS.filter((a) => !pluginAgents.includes(a)).join(', ') }), t('doctor.agentsMissingFix'));
const userAgents = AGENTS.filter((a) => existsSync(join(CLAUDE, 'agents', `${a}.md`)));
if (userAgents.length) add('WARN', t('doctor.item.oldAgents'), t('doctor.oldAgents', { dir: short(join(CLAUDE, 'agents')), list: userAgents.join(', ') }), t('doctor.oldAgentsFix'));
const projAgents = AGENTS.filter((a) => existsSync(join(CWD, '.claude', 'agents', `${a}.md`)));
if (projAgents.length) add('OK', t('doctor.item.projectAgents'), t('doctor.projectAgents', { list: projAgents.join(', ') }));

// 9. where the rules come from
if (!settings.rules) add('OK', t('doctor.item.rules'), t('doctor.rulesOff'));
else if (injectsRules) add('OK', t('doctor.item.rules'), t('doctor.rulesLoaded'));
else add('WARN', t('doctor.item.rules'), t('doctor.rulesOwn', { file: short(join(CLAUDE, 'CLAUDE.md')) }), t('doctor.rulesOwnFix'));
const own = ownRoutingFile(CWD, env);
if (settings.routing) {
  if (!own) add('OK', t('doctor.item.roleTable'), t('doctor.roleTableLoaded'));
  else add('OK', t('doctor.item.roleTable'), t('doctor.roleTableOwn', { file: short(own) }));
}

// 10. app, profile and effective per-tier models (preset -> userConfig -> project file)
add('OK', 'app', detectApp());
const cfg = loadConfig(CWD, env);
add('OK', 'profile', t('doctor.profile', { profile: cfg.profile, source: cfg.sources.profile, edits: cfg.nudge.maxSelfEdits, searches: cfg.nudge.maxSelfSearches, review: cfg.requireReview ? t('doctor.requireReview') : '' }));
add('OK', t('doctor.item.tierModels'), ['light', 'standard', 'deep'].map((tier) => `${t(`doctor.tier.${tier}`)}=${cfg.tiers[tier]} (${cfg.sources[tier]})`).join(' · '));
const routing = loadRouting();
add('OK', t('doctor.item.routing'), t('doctor.routing', {
  list: ['code-finder', 'implementer', 'architect', 'reviewer'].map((a) => {
    const d = routeFor(a, '', cfg, routing);
    return `${a}=${d.model}/${d.effort} (${routing.taskRouting[a].rules.length} rule)`;
  }).join(' · '),
  source: cfg.sources.effort,
  off: settings.routing ? '' : t('doctor.routingOff'),
}));
const [newName, oldName] = PROJECT_FILES;
const projectFiles = PROJECT_FILES.filter((name) => existsSync(join(CWD, '.claude', name)));
for (const error of settings.errors) add('FAIL', t('doctor.item.configFile'), error, t('doctor.configFileFix'));
if (cfg.warning) add('WARN', t('doctor.item.configFile'), cfg.warning, t('doctor.profileFix'));
if (projectFiles.length === 2) add('WARN', t('doctor.item.projectFile'), t('doctor.projectFileIgnored', { old: oldName, new: newName }), t('doctor.projectFileIgnoredFix'));
else if (projectFiles[0] === oldName) add('OK', t('doctor.item.projectFile'), t('doctor.projectFileOld', { old: oldName, new: newName }));
else if (projectFiles[0]) add('OK', t('doctor.item.projectFile'), `.claude/${newName}`);
for (const warning of MODEL_WARNINGS) add('WARN', t('doctor.item.modelOverride'), warning, t('doctor.modelOverrideFix'));

const width = Math.max(...results.map((r) => r.item.length));
for (const r of results) {
  console.log(`${r.level.padEnd(4)} ${r.item.padEnd(width)}  ${r.detail}`);
  if (r.fix && r.level !== 'OK') console.log(`${' '.repeat(width + 6)}→ ${r.fix}`);
}
const fails = results.filter((r) => r.level === 'FAIL').length;
const warns = results.filter((r) => r.level === 'WARN').length;
console.log(`\n${t('doctor.summary', { status: fails ? 'FAIL' : warns ? 'WARN' : 'OK', fails, warns })}`);

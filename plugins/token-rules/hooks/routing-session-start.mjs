// SessionStart hook: inject the routing rules into context and show a one-line plugin status.
// - Rules = template AGENTS.md + rules/claude-code.md, unless the project or ~/.claude/CLAUDE.md already
//   carries its own copy (marker "## Tự chọn model"); then only the Claude Code part is injected.
// - Per-tier models come from loadConfig (preset -> userConfig CLAUDE_PLUGIN_OPTION_MODEL_* -> project file
//   .claude/nura-setup-ide.json); when they differ from the agents' frontmatter defaults, tell the main model
//   to pass `model` when delegating. Also adds the rule block for the app (desktop/cli/cloud) and, for
//   profile critical, the "review before done" rule.
//   Then a "Model + effort theo loại việc" block built from config/routing.json (taskRouting).
// - Skipped on "resume" (the transcript already holds the earlier injection).
// Never blocks; on any problem it reports it in the status line and exits 0.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { loadConfig, loadRouting, routeFor, detectApp } from '../lib/routing.mjs';
import { loadSettings } from '../lib/config.mjs';
import { toolOf } from '../lib/tools.mjs';

const ROOT = process.env.CLAUDE_PLUGIN_ROOT || join(import.meta.dirname, '..');
const MARKER = /^## Tự chọn model/m;
const LIMIT = 9500; // Claude Code caps additionalContext at 10 000 chars

const AGENTS = [
  { name: 'code-finder', tier: 'cheap', def: 'haiku' },
  { name: 'implementer', tier: 'mid', def: 'sonnet' },
  { name: 'architect', tier: 'strong', def: 'opus' },
  { name: 'reviewer', tier: 'strong', def: 'opus' },
];
const APP_RULES = {
  desktop: 'Model phiên chính là model chọn trong app (opusplan trong settings.json không có tác dụng). Việc code/sửa vặt: nên dùng Sonnet; plan/review: Opus. Tạo session con để code thì đặt model sonnet; session con chỉ đọc dùng haiku.',
  cli: 'opusplan có tác dụng (Opus khi plan mode, Sonnet khi code); đổi bằng /model.',
  cloud: 'Session cloud: giữ đúng tầng session tổng đã giao; không tự nâng lên Opus.',
};
const REVIEW_RULE = 'Dự án dùng profile critical: mọi thay đổi code phải qua `token-rules:reviewer` trước khi báo xong.';

const ROUTING_RULE = 'Khi giao subagent, truyền `model` và `effort` theo loại việc; không chắc thì để mặc định của agent. Việc vặt giao implementer (tầng rẻ, effort low); chỉ dùng xhigh/max cho audit/bảo mật/kiến trúc lớn.';

// "## Model + effort theo loại việc": per agent the effective default (real model/effort) and each routing rule
// (keywords -> model/effort), generated from config/routing.json. `compact` = defaults only.
function routingBlock(config, compact) {
  const routing = loadRouting();
  const lines = [];
  for (const a of AGENTS) {
    const spec = routing.taskRouting?.[a.name];
    const d = routeFor(a.name, '', config, routing);
    if (!spec || !d) continue;
    let line = `- ${a.name}: mặc định ${d.model}/${d.effort}`;
    if (!compact) {
      for (const rule of spec.rules || []) {
        const model = rule.model || config.tiers[rule.tier || spec.default.tier];
        line += ` · ${model}/${rule.effort || d.effort}: ${rule.when.join(', ')}`;
      }
    }
    lines.push(line);
  }
  return `## Model + effort theo loại việc (plugin token-rules)\n\n${lines.join('\n')}\n${ROUTING_RULE}`;
}

const read = (p) => readFileSync(p, 'utf8');

function ownRulesFile(cwd) {
  const candidates = [
    join(cwd, 'AGENTS.md'),
    join(cwd, 'CLAUDE.md'),
    join(cwd, '.claude', 'CLAUDE.md'),
    join(homedir(), '.claude', 'CLAUDE.md'),
  ];
  return candidates.find((p) => existsSync(p) && MARKER.test(read(p))) || null;
}

function main(raw) {
  const input = raw.trim() ? JSON.parse(raw) : {};
  if (toolOf(input) !== 'claude') return {};
  const settings = loadSettings(input.cwd || process.cwd());
  if (!(settings.routing || settings.showModel || settings.nudge)) return {};
  const cwd = input.cwd || process.cwd();
  const version = JSON.parse(read(join(ROOT, '.claude-plugin', 'plugin.json'))).version;
  const config = loadConfig(cwd);
  const models = config.tiers;
  const app = detectApp();

  const overrides = AGENTS.filter((a) => models[a.tier] !== a.def).map(
    (a) => `- Khi gọi \`token-rules:${a.name}\`, truyền tham số \`model: "${models[a.tier]}"\` (cấu hình của máy/dự án này, mặc định là ${a.def}).`,
  );
  const tierLine = `Model theo tầng trên máy này: rẻ=${models.cheap} · vừa=${models.mid} · mạnh=${models.strong}.`;

  const own = ownRulesFile(cwd);
  const parts = [];
  if (!own) parts.push(read(join(ROOT, 'skills', 'setup-ide', 'template', 'AGENTS.md')));
  parts.push(read(join(ROOT, 'rules', 'claude-code.md')));
  parts.push(`## Model theo tầng (plugin token-rules)\n\n${tierLine}\n${overrides.join('\n')}`.trim());
  const extra = [];
  if (APP_RULES[app]) extra.push(`- App (${app}): ${APP_RULES[app]}`);
  if (config.requireReview) extra.push(`- ${REVIEW_RULE}`);
  if (extra.length) parts.push(`## Theo app và dự án (plugin token-rules)\n\n${extra.join('\n')}`);
  // Routing block goes after the tier block; over LIMIT -> shrink it first (compact, then drop), never the main rules.
  const withBlock = (block) => {
    const all = [...parts];
    if (block) all.splice(extra.length ? all.length - 1 : all.length, 0, block);
    return all.join('\n\n');
  };
  let context = withBlock(routingBlock(config, false));
  if (context.length > LIMIT) context = withBlock(routingBlock(config, true));
  if (context.length > LIMIT) context = withBlock(null);
  let note = '';
  if (context.length > LIMIT) { context = context.slice(0, LIMIT); note = ' · ⚠ luật bị cắt (quá 10k ký tự)'; }
  if (config.error) note += ' · ⚠ file cấu hình hỏng JSON (bỏ qua)';
  if (config.warning) note += ` · ⚠ ${config.warning}`;

  const rulesFrom = !own ? 'luật: plugin'
    : own.startsWith(cwd) ? `luật: dự án (${own.slice(cwd.length + 1).replace(/\\/g, '/')})`
    : 'luật: ~/.claude/CLAUDE.md';
  const status = `token-rules ${version} · node ${process.version} · ${rulesFrom} · app: ${app} · profile: ${config.profile} (${config.sources.profile}) · rẻ=${models.cheap} vừa=${models.mid} mạnh=${models.strong}${note}`;

  if (input.source === 'resume' || !settings.routing) return { systemMessage: status };
  return {
    systemMessage: status,
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context },
  };
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let out;
  try { out = main(raw); } catch (err) { out = { systemMessage: `token-rules SessionStart lỗi: ${err.message} → chạy /token-rules:doctor` }; }
  process.stdout.write(JSON.stringify(out));
});

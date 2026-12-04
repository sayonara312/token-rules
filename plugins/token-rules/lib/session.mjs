// Phần chia việc của SessionStart (chỉ Claude Code): khối "Giao việc" nạp vào context và dòng trạng thái.
// Chữ nằm ở rules/source.md; model/effort mặc định của từng vai đọc từ frontmatter agents/*.md.
// Dự án hoặc ~/.claude/CLAUDE.md đã có mục chia việc riêng thì bỏ bảng vai, giữ phần riêng của plugin.
import fs from 'node:fs';
import path from 'node:path';
import { claudeDir } from './config.mjs';
import { loadConfig, loadRouting, detectApp } from './routing.mjs';
import { render } from './rules.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const OWN_MARK = /^## (Tự chọn model|Giao việc)/m;

export function ownRoutingFile(cwd, env = process.env) {
  const files = [
    path.join(cwd, 'AGENTS.md'),
    path.join(cwd, 'CLAUDE.md'),
    path.join(cwd, '.claude', 'CLAUDE.md'),
    path.join(claudeDir(env), 'CLAUDE.md'),
  ];
  return files.find((f) => { try { return OWN_MARK.test(fs.readFileSync(f, 'utf8')); } catch { return false; } }) ?? null;
}

function frontmatter(agent) {
  const text = fs.readFileSync(path.join(ROOT, 'agents', `${agent}.md`), 'utf8');
  const field = (name) => new RegExp(`^${name}: *(\\S+)`, 'm').exec(text)?.[1];
  return { model: field('model'), effort: field('effort') };
}

// Vai nào có model hoặc effort hiệu lực khác mặc định của agent: "implementer model=… effort=…".
function overrides(config) {
  return Object.entries(loadRouting().taskRouting).flatMap(([agent, spec]) => {
    const def = frontmatter(agent);
    const now = { model: config.tiers[spec.default.tier], effort: config.effortDefaults[agent] };
    const diff = Object.keys(now).filter((key) => now[key] && now[key] !== def[key]).map((key) => `${key}=${now[key]}`);
    return diff.length ? [`${agent} ${diff.join(' ')}`] : [];
  });
}

export function routingSection(cwd, env = process.env) {
  const config = loadConfig(cwd, env);
  const app = detectApp(env);
  const own = ownRoutingFile(cwd, env);

  const lines = [render(own ? 'session.agents' : 'session.routing')];
  const diff = overrides(config);
  if (diff.length) lines.push(render('session.override', { LIST: diff.join('; ') }));
  if (app === 'desktop' || app === 'cloud') lines.push(render(`app.${app}`));
  if (config.requireReview) lines.push(render('session.critical'));

  const rulesFrom = !own ? 'luật: plugin'
    : own.startsWith(cwd) ? `luật: dự án (${own.slice(cwd.length + 1).replace(/\\/g, '/')})`
    : 'luật: ~/.claude/CLAUDE.md';
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  const { tiers } = config;
  let status = `token-rules ${version} · node ${process.version} · ${rulesFrom} · app: ${app} · profile: ${config.profile} (${config.sources.profile}) · rẻ=${tiers.light} vừa=${tiers.standard} mạnh=${tiers.deep}`;
  if (config.warning) status += ` · ⚠ ${config.warning}`;
  return { context: lines.join('\n'), status };
}

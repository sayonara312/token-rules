// The delegation part of SessionStart (Claude Code only): the routing block loaded into context, and the status line.
// The text lives in rules/source.en.md (rules/source.<lang>.md per language); each role's default model/effort is read from the agents/*.md frontmatter.
// When the project or ~/.claude/CLAUDE.md already has its own delegation section, the role table is dropped and
// the plugin keeps only its own part.
import fs from 'node:fs';
import path from 'node:path';
import { claudeDir } from './config.mjs';
import { t, tAll } from './i18n.mjs';
import { loadConfig, loadRouting, detectApp } from './routing.mjs';
import { render } from './rules.mjs';

const ROOT = path.join(import.meta.dirname, '..');
// Headings of an existing delegation section, in every language (the section may have been written in any of them).
const ownMark = () => new RegExp(`^## (${tAll('session.ownMark').join('|')})`, 'm');

export function ownRoutingFile(cwd, env = process.env) {
  const files = [
    path.join(cwd, 'AGENTS.md'),
    path.join(cwd, 'CLAUDE.md'),
    path.join(cwd, '.claude', 'CLAUDE.md'),
    path.join(claudeDir(env), 'CLAUDE.md'),
  ];
  const mark = ownMark();
  return files.find((f) => { try { return mark.test(fs.readFileSync(f, 'utf8')); } catch { return false; } }) ?? null;
}

function frontmatter(agent) {
  const text = fs.readFileSync(path.join(ROOT, 'agents', `${agent}.md`), 'utf8');
  const field = (name) => new RegExp(`^${name}: *(\\S+)`, 'm').exec(text)?.[1];
  return { model: field('model'), effort: field('effort') };
}

// Roles whose effective model or effort differs from the agent's default: "implementer model=… effort=…".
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

  const rulesFrom = !own ? t('session.rulesPlugin')
    : own.startsWith(cwd) ? t('session.rulesProject', { file: own.slice(cwd.length + 1).replace(/\\/g, '/') })
    : t('session.rulesUser');
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  const { tiers } = config;
  let status = t('session.status', {
    version, node: process.version, rulesFrom, app, profile: config.profile, source: config.sources.profile,
    light: tiers.light, standard: tiers.standard, deep: tiers.deep,
  });
  if (config.warning) status += ` · ⚠ ${config.warning}`;
  return { context: lines.join('\n'), status };
}

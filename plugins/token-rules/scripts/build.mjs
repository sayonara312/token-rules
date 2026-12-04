#!/usr/bin/env node
// Generates the shipped (English) text files from rules/source.en.md, models.json (the original, without this machine's user declarations) and config/routing.json.
//   node scripts/build.mjs           write the files
//   node scripts/build.mjs --check   only report files that differ, exit 1
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULTS } from '../lib/config.mjs';
import { DEFAULT_LANG, t, withLang } from '../lib/i18n.mjs';
import { tierName } from '../lib/models.mjs';
import { loadRoutingFor } from '../lib/routing.mjs';
import { render, ruleVars, nameOf, priceFor, keyFor } from '../lib/rules.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const COLUMNS = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', antigravity: 'Antigravity' };
const date = (iso) => {
  const [y, m, d] = iso.split('-');
  return t('build.date', { y, m, d });
};
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const usd = (n) => `${Number.isInteger(n) ? n : n.toFixed(2)} USD`;

// Name with the vendor, the way the tool's model picker writes it.
function label(data, tool, key) {
  const name = nameOf(data, key);
  if (tool === 'codex') return `GPT ${name}`;
  if (tool !== 'antigravity') return name;
  if (Object.hasOwn(data.claude.families, key)) return `Claude ${name}`;
  return Object.keys(data.antigravity.prices).some((m) => m.includes(`-${key}`)) ? `Gemini ${name}` : name;
}

function cell(data, tool, tier) {
  let keys = Object.entries(data[tool].families).filter(([, t]) => t === tier).map(([key]) => key);
  // Claude's top-tier model is not listed for Antigravity (the hook still recognises it).
  if (tool === 'antigravity') keys = keys.filter((key) => data.claude.families[key] !== 'top');
  // The tool has no family of its own for this tier: hand-written text in the rules source.
  if (!keys.length) return render(`cell.${tool}.${tier}`, {}, data);
  const suffix = tool === 'antigravity' && tier === 'top' ? render('suffix.antigravity.top', {}, data) : '';
  return keys.map((key) => label(data, tool, key)).join(t('build.or')) + suffix;
}

const tierTable = (data) => table([t('build.tier'), ...Object.values(COLUMNS)],
  data.tiers.map((tier) => [tierName(tier), ...Object.keys(COLUMNS).map((tool) => cell(data, tool, tier))]));

// One row per Claude family (the first entry in the price table), from the top tier down; a model with long-prompt pricing gets one more row.
function claudeModels(data) {
  return Object.keys(data.claude.families).reverse().flatMap((key) => {
    const id = Object.keys(data.claude.prices).find((m) => m.includes(`-${key}-`));
    if (!id) return [];
    const version = id.slice(id.indexOf(`-${key}-`) + key.length + 2).replaceAll('-', '.');
    return [{ key, id, name: `${nameOf(data, key)} ${version}`, price: data.claude.prices[id], long: data.claude.longPrompt?.[id] }];
  });
}

function priceTable(data) {
  const row = (name, price) => [name, ...price.map(usd)];
  return table(['Model', 'Input', 'Output', 'Cache hit'], claudeModels(data).flatMap((m) => (m.long
    ? [row(`${m.name} (prompt ≤${m.long.over / 1000}K)`, m.price), row(`${m.name} (prompt >${m.long.over / 1000}K)`, m.long.prices)]
    : [row(m.name, m.price)])));
}

const longTraps = (data) => claudeModels(data).filter((m) => m.long).map((m) => render('long.trap', {
  NAME: nameOf(data, m.key), OVER: `${m.long.over / 1000}K`, RATIO: String(Math.round((m.long.prices[0] / m.price[0]) * 10) / 10),
}, data)).join('\n');

function routingTable(routing, data) {
  return table([t('build.role'), t('build.default'), t('build.byKeyword')], Object.entries(routing.taskRouting).map(([agent, spec]) => {
    const model = (slot) => keyFor(data, 'claude', routing.profiles.default.tiers[slot]);
    const of = (r) => `${r.model || model(r.tier || spec.default.tier)}/${r.effort || spec.default.effort}`;
    return [agent, of(spec.default), spec.rules.map((r) => `${of(r)}: ${r.when.join(', ')}`).join(' · ')];
  }));
}

// Path inside the plugin → content. Shipped files are always English; another language only previews the text.
export function build(code = DEFAULT_LANG) {
  return withLang(code, () => generate(code));
}

function generate(code) {
  const data = json('models.json');
  const routing = loadRoutingFor(code);
  const skill = ruleVars({ tool: 'skill', thresholds: DEFAULTS, data });
  const price = (tier) => priceFor('claude', tier, data);
  const vars = {
    TIER_TABLE: tierTable(data),
    TIERS_DATE: date(data.tiersChecked),
    PRICES_DATE: date(data.claude.pricesChecked),
    PRICE_TABLE: priceTable(data),
    ROUTING_TABLE: routingTable(routing, data),
    LONG_TRAPS: longTraps(data),
    TOP_CACHE: usd(price('top')[2]),
    DEEP_CACHE: usd(price('deep')[2]),
    TOP_OUTPUT: usd(price('top')[1]),
    DEEP_OUTPUT: usd(price('deep')[1]),
    ...Object.fromEntries(data.tiers.map((tier) => [`AG_${tier.toUpperCase()}`, cell(data, 'antigravity', tier)])),
  };
  return {
    'skills/model-selection-rule/SKILL.md': `${render('skill', skill, data)}\n`,
    'skills/model-selection-rule/references/models.md': `${render('ref.models', vars, data)}\n`,
    'skills/model-selection-rule/references/tools.md': `${render('ref.tools', {}, data)}\n`,
    'skills/setup-ide/template/AGENTS.md': `${render('template', vars, data)}\n`,
    'skills/setup-ide/template/.agents/rules/agents.md': `${render('template.antigravity', vars, data)}\n`,
  };
}

function main() {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [rel, text] of Object.entries(build())) {
    const file = path.join(ROOT, rel);
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (old === text) continue;
    stale += 1;
    if (!check) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    console.log(t(check ? 'build.differs' : 'build.written', { rel, bytes: Buffer.byteLength(text) }));
  }
  if (check && stale) process.exitCode = 1;
  else if (!stale) console.log(t('build.upToDate'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

#!/usr/bin/env node
// Sinh các file chữ từ rules/source.md, models.json (bản gốc, không lấy phần tự khai trên máy) và config/routing.json.
//   node scripts/build.mjs           ghi các file
//   node scripts/build.mjs --check   chỉ báo file lệch, exit 1
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULTS } from '../lib/config.mjs';
import { render, ruleVars, nameOf, priceFor, keyFor } from '../lib/rules.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const COLUMNS = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', antigravity: 'Antigravity' };
const date = (iso) => iso.split('-').reverse().join('/');
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const usd = (n) => `${Number.isInteger(n) ? n : n.toFixed(2)} USD`;

// Tên kèm nhà cung cấp, theo cách model picker của công cụ ghi.
function label(data, tool, key) {
  const name = nameOf(data, key);
  if (tool === 'codex') return `GPT ${name}`;
  if (tool !== 'antigravity') return name;
  if (Object.hasOwn(data.claude.families, key)) return `Claude ${name}`;
  return Object.keys(data.antigravity.prices).some((m) => m.includes(`-${key}`)) ? `Gemini ${name}` : name;
}

function cell(data, tool, tier) {
  let keys = Object.entries(data[tool].families).filter(([, t]) => t === tier).map(([key]) => key);
  // Model bậc cao nhất của Claude không liệt kê cho Antigravity (hook vẫn nhận nó).
  if (tool === 'antigravity') keys = keys.filter((key) => data.claude.families[key] !== 'top');
  // Công cụ không có họ riêng cho bậc này: chữ viết tay trong source.md.
  if (!keys.length) return render(`cell.${tool}.${tier}`, {}, data);
  const suffix = tool === 'antigravity' && tier === 'top' ? render('suffix.antigravity.top', {}, data) : '';
  return keys.map((key) => label(data, tool, key)).join(' hoặc ') + suffix;
}

const tierTable = (data) => table(['Bậc', ...Object.values(COLUMNS)],
  Object.entries(data.tierNames).map(([tier, name]) => [name, ...Object.keys(COLUMNS).map((tool) => cell(data, tool, tier))]));

// Mỗi họ Claude một dòng (bản đứng đầu bảng giá), từ bậc cao xuống; model có giá theo độ dài prompt thêm một dòng.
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
  return table(['Vai', 'Mặc định', 'Đổi theo từ khoá'], Object.entries(routing.taskRouting).map(([agent, spec]) => {
    const model = (slot) => keyFor(data, 'claude', routing.profiles.default.tiers[slot]);
    const of = (r) => `${r.model || model(r.tier || spec.default.tier)}/${r.effort || spec.default.effort}`;
    return [agent, of(spec.default), spec.rules.map((r) => `${of(r)}: ${r.when.join(', ')}`).join(' · ')];
  }));
}

// Đường dẫn trong plugin → nội dung.
export function build() {
  const data = json('models.json');
  const routing = json('config/routing.json');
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
    ...Object.fromEntries(Object.keys(data.tierNames).map((tier) => [`AG_${tier.toUpperCase()}`, cell(data, 'antigravity', tier)])),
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
    console.log(`${check ? 'lệch' : 'đã ghi'}: ${rel} (${Buffer.byteLength(text)} B)`);
  }
  if (check && stale) process.exitCode = 1;
  else if (!stale) console.log('Các file sinh đã khớp.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

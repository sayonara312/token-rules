// Reads the rules source (the only hand-edited rules file) and fills in placeholders, for the hooks and scripts/build.mjs.
// rules/source.en.md is the original; rules/source.<lang>.md replaces the blocks it has.
// Model names come from the models.json data passed in: hooks use the version with user declarations, build uses the original.
import fs from 'node:fs';
import path from 'node:path';
import { k } from './config.mjs';
import { DEFAULT_LANG, lang, t } from './i18n.mjs';
import { MODELS, tierName } from './models.mjs';

const RULES = path.join(import.meta.dirname, '..', 'rules');
const fileOf = (code) => `source.${code}.md`;

function sourceOf(code) {
  try { return fs.readFileSync(path.join(RULES, fileOf(code)), 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; }
}

function blocksIn(code) {
  return Object.fromEntries([...sourceOf(code)
    .matchAll(/^<!-- @([\w.-]+) -->\n([\s\S]*?)\n<!-- @end -->$/gm)].map((m) => [m[1], m[2]]));
}

// Per language: English blocks, overlaid with the current language's own.
const cache = new Map();
function blocks() {
  const code = lang();
  if (!cache.has(code)) cache.set(code, { ...blocksIn(DEFAULT_LANG), ...blocksIn(code) });
  return cache.get(code);
}

// The file to name when a block is missing: the one that opens it but was not read, else the original.
const brokenFile = (name) => fileOf([lang(), DEFAULT_LANG].find((c) => sourceOf(c).includes(`<!-- @${name} -->`)) ?? DEFAULT_LANG);

export const nameOf = (data, key) => data.names[key] ?? key[0].toUpperCase() + key.slice(1);
export const keyFor = (data, tool, tier) => Object.entries(data[tool].families).find(([, t]) => t === tier)?.[0] ?? null;

export const nameFor = (tool, tier, data = MODELS) => {
  const key = keyFor(data, tool, tier);
  return key ? nameOf(data, key) : t('rules.tierModel', { tier: tierName(tier) });
};

// Price of the first entry in the price table for the family named for that tier.
export function priceFor(tool, tier, data = MODELS) {
  const key = keyFor(data, tool, tier);
  const own = key && new RegExp(`(?<![a-z])${key}(?![a-z])`);
  return Object.entries(data[tool].prices ?? {}).find(([m]) => own?.test(m))?.[1] ?? null;
}

// "~N times as expensive" comes from the output price; without prices no number is given.
function topCost(tool, data) {
  const ratio = Math.round((priceFor(tool, 'top', data)?.[1] / priceFor(tool, 'deep', data)?.[1]) * 10) / 10;
  const deep = nameFor(tool, 'deep', data);
  return ratio > 1 ? t('rules.costRatio', { ratio, name: deep }) : t('rules.costHigher', { name: deep });
}

// {{tool.tier}} and {{tool.tier.id}}.
function modelVar(data, name) {
  const [tool, tier, field] = name.split('.');
  if (!data[tool]?.families || !data.tiers.includes(tier)) return null;
  return field === 'id' ? keyFor(data, tool, tier) : nameFor(tool, tier, data);
}

export function render(name, vars = {}, data = MODELS) {
  const body = blocks()[name];
  if (body == null) throw new Error(t('rules.noBlock', { file: `rules/${brokenFile(name)}`, name }));
  return body.replace(/\{\{([>^]?)([\w.-]+)\}\}/g, (all, mod, key) => {
    if (mod === '>') return render(key, vars, data);
    const value = vars[key] ?? modelVar(data, key);
    if (value == null) return all;
    return mod === '^' ? value[0].toUpperCase() + value.slice(1) : value;
  });
}

// Variables for R1/R2. Claude Code names the model; other tools and the skill describe it by tier.
export function ruleVars({ tool, thresholds: T, guard = true, data = MODELS }) {
  const claude = tool === 'claude';
  const skill = tool === 'skill';
  const tier = (name) => t('rules.tierModel', { tier: tierName(name) });
  const marks = { BUDGET: skill ? `${T.budget} USD` : `$${T.budget}`, CTX_WARN: k(T.ctxWarn) };
  const trigger = skill ? 'trigger.skill' : !guard ? 'trigger.noguard' : claude ? 'trigger.claude' : 'trigger.generic';
  return {
    ...marks,
    TRIGGER: render(trigger, marks, data),
    STANDARD: claude ? nameFor('claude', 'standard', data) : tier('standard'),
    DEEP: claude ? nameFor('claude', 'deep', data) : tier('deep'),
    TOP: claude ? nameFor('claude', 'top', data) : tier('top'),
    TOP_COST: claude ? topCost('claude', data) : t('rules.costHigher', { name: tier('deep') }),
    AUDIT_EFFORT: claude || skill ? 'xhigh' : t('rules.maxEffort'),
  };
}

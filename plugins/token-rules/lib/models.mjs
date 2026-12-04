// Reads models.json (model families, tiers, display names, switch commands, prices) plus the user's own declarations.
// A model is recognised by the family name inside its id, so a newer version of a family needs no change. Prices
// match the exact model id.
// User declarations: ~/.token-rules/models.json, then TOKEN_RULES_MODELS (inline JSON or a file path).
// A wrong declaration is skipped with a warning; a hook never breaks because of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n.mjs';

export const TOOLS = ['claude', 'codex', 'cursor', 'antigravity'];
export const tierName = (tier) => t(`tier.${tier}`);
const BASE = new URL('../models.json', import.meta.url);
const isObject = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

function overrides(env, warnings) {
  const parse = (text, from) => {
    try {
      const o = JSON.parse(text.replace(/^﻿/, ''));
      if (isObject(o)) return o;
    } catch { /* reported below */ }
    warnings.push(t('models.notObject', { from }));
    return null;
  };
  const read = (file, required) => {
    try { return parse(fs.readFileSync(file, 'utf8'), file); } catch (e) {
      if (required || e.code !== 'ENOENT') warnings.push(t('models.unreadable', { file }));
      return null;
    }
  };
  const v = env.TOKEN_RULES_MODELS?.trim();
  return [
    read(path.join(os.homedir(), '.token-rules', 'models.json'), false),
    v ? (v.startsWith('{') ? parse(v, 'TOKEN_RULES_MODELS') : read(v, true)) : null,
  ].filter(Boolean);
}

// User entries go before the built-in ones: they match first and are the name given for that tier.
function merge(data, extra, warnings) {
  Object.assign(data.names, isObject(extra.names) ? extra.names : {});
  for (const key of Object.keys(extra)) {
    if (key !== 'names' && !TOOLS.includes(key)) warnings.push(t('models.unknownTool', { key, tools: TOOLS.join(', ') }));
  }
  for (const tool of TOOLS) {
    const from = extra[tool];
    if (!isObject(from)) continue;
    const to = data[tool];
    const families = {};
    for (const [name, tier] of Object.entries(isObject(from.families) ? from.families : {})) {
      const key = name.toLowerCase();
      if (/^[a-z][a-z0-9-]*$/.test(key) && data.tiers.includes(tier)) families[key] = tier;
      else warnings.push(t('models.badTier', { tool, name, tiers: data.tiers.join(', ') }));
    }
    to.families = { ...families, ...Object.fromEntries(Object.entries(to.families).filter(([k]) => !Object.hasOwn(families, k))) };
    const n = to.priceColumns?.length;
    const valid = (price) => n && Array.isArray(price) && price.length === n && price.every((x) => Number.isFinite(x) && x >= 0);
    const need = n ? t('models.needColumns', { n, columns: to.priceColumns?.join(', ') }) : t('models.noPricing');
    for (const [model, price] of Object.entries(isObject(from.prices) ? from.prices : {})) {
      if (valid(price)) {
        to.prices = { [model]: price, ...Object.fromEntries(Object.entries(to.prices).filter(([k]) => k !== model)) };
        delete to.longPrompt?.[model]; // a declared price does not keep the long-prompt tier of the old price
        delete to.priceChanges?.[model];
      } else warnings.push(t('models.badPrice', { tool, model, need }));
    }
    for (const [model, long] of Object.entries(isObject(from.longPrompt) ? from.longPrompt : {})) {
      if (to.longPrompt && Number.isFinite(long?.over) && long.over > 0 && valid(long.prices)) to.longPrompt[model] = long;
      else warnings.push(t('models.badLongPrompt', { tool, model, detail: to.longPrompt ? t('models.longNeed', { need }) : t('models.noLongTier') }));
    }
    if (typeof from.reference === 'string') to.reference = from.reference;
    if (typeof from.switch === 'string') to.switch = from.switch;
  }
}

export function loadModels(env = process.env) {
  const data = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  const warnings = [];
  for (const extra of overrides(env, warnings)) merge(data, extra, warnings);
  return { data, warnings };
}

export const { data: MODELS, warnings: MODEL_WARNINGS } = loadModels();

// A family name must stand alone between non-lowercase characters (hyphen, digit, space…).
const pattern = (key) => `(?<![a-z])${key}(?![a-z])`;
const nameOf = (key) => MODELS.names[key] ?? key[0].toUpperCase() + key.slice(1);
const family = (key, tier) => ({ key, tier, name: nameOf(key) });

export function familyOf(tool, model) {
  const hit = Object.entries(MODELS[tool].families).find(([key]) => new RegExp(pattern(key)).test(model ?? ''));
  return hit ? family(...hit) : null;
}

// The family named for a tier: the first family of that tier in the table.
export function defaultFamily(tool, tier) {
  const hit = Object.entries(MODELS[tool].families).find(([, t]) => t === tier);
  return hit ? family(...hit) : null;
}

// When promptTokens exceeds a model's "over" mark, the whole call is priced at the long-prompt rate.
// priceChanges: a published price that changes from a date; calls from that date (UTC) use the new price.
export const priceOf = (tool, model, promptTokens = 0, at = Date.now()) => {
  const { prices, longPrompt, priceChanges } = MODELS[tool];
  if (!prices || !Object.hasOwn(prices, model)) return null;
  const change = priceChanges && Object.hasOwn(priceChanges, model) ? priceChanges[model] : null;
  if (change && at >= Date.parse(change.from)) return change.prices;
  const long = longPrompt && Object.hasOwn(longPrompt, model) ? longPrompt[model] : null;
  return long && promptTokens > long.over ? long.prices : prices[model];
};

// A model with a price but no tier is still a known model. A line such as <synthetic> is not a model.
export const isUnknown = (tool, model) =>
  Boolean(model) && !/^[<(]/.test(model) && !familyOf(tool, model) && !priceOf(tool, model);

// RegExp matching exactly the models familyOf puts in the tiers that need an R2 reminder (the family listed first wins).
export function r2Pattern(tool) {
  const before = [];
  const alts = [];
  for (const [key, tier] of Object.entries(MODELS[tool].families)) {
    if (!MODELS[tool].r2.includes(tier)) { before.push(pattern(key)); continue; }
    alts.push(`${before.length ? `(?!.*(?:${before.join('|')}))` : ''}(?=.*${pattern(key)})`);
  }
  return alts.length ? new RegExp(`^(?:${alts.join('|')})`) : /(?!)/;
}

export const switchCommand = (tool, key) => MODELS[tool].switch.replace('{family}', key);

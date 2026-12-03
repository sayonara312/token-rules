// Đọc models.json (họ model, bậc, tên hiển thị, lệnh đổi model, giá) và phần người dùng tự khai.
// Nhận model theo họ nằm trong tên, nên bản mới cùng họ không phải sửa gì. Giá thì khớp đúng tên model.
// Phần tự khai: ~/.token-rules/models.json, rồi TOKEN_RULES_MODELS (JSON viết thẳng hoặc đường dẫn file).
// Khai sai thì bỏ qua phần sai và ghi cảnh báo, hook không bao giờ hỏng vì nó.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TOOLS = ['claude', 'codex', 'cursor', 'antigravity'];
const BASE = new URL('../models.json', import.meta.url);
const isObject = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

function overrides(env, warnings) {
  const parse = (text, from) => {
    try {
      const o = JSON.parse(text.replace(/^﻿/, ''));
      if (isObject(o)) return o;
    } catch { /* báo bên dưới */ }
    warnings.push(`${from}: không phải JSON object, bỏ qua`);
    return null;
  };
  const read = (file, required) => {
    try { return parse(fs.readFileSync(file, 'utf8'), file); } catch (e) {
      if (required || e.code !== 'ENOENT') warnings.push(`${file}: không đọc được, bỏ qua`);
      return null;
    }
  };
  const v = env.TOKEN_RULES_MODELS?.trim();
  return [
    read(path.join(os.homedir(), '.token-rules', 'models.json'), false),
    v ? (v.startsWith('{') ? parse(v, 'TOKEN_RULES_MODELS') : read(v, true)) : null,
  ].filter(Boolean);
}

// Mục tự khai đứng trước mục có sẵn: được khớp trước, và là tên được nêu cho bậc đó.
function merge(data, extra, warnings) {
  Object.assign(data.names, isObject(extra.names) ? extra.names : {});
  for (const key of Object.keys(extra)) {
    if (key !== 'names' && !TOOLS.includes(key)) warnings.push(`không có công cụ "${key}" (dùng: ${TOOLS.join(', ')})`);
  }
  for (const tool of TOOLS) {
    const from = extra[tool];
    if (!isObject(from)) continue;
    const to = data[tool];
    const families = {};
    for (const [name, tier] of Object.entries(isObject(from.families) ? from.families : {})) {
      const key = name.toLowerCase();
      if (/^[a-z][a-z0-9-]*$/.test(key) && Object.hasOwn(data.tierNames, tier)) families[key] = tier;
      else warnings.push(`${tool}.families "${name}": bậc phải là ${Object.keys(data.tierNames).join(', ')}`);
    }
    to.families = { ...families, ...Object.fromEntries(Object.entries(to.families).filter(([k]) => !Object.hasOwn(families, k))) };
    const n = to.priceColumns?.length;
    const valid = (price) => n && Array.isArray(price) && price.length === n && price.every((x) => Number.isFinite(x) && x >= 0);
    const need = n ? `cần ${n} số (${to.priceColumns?.join(', ')})` : 'công cụ này không tính tiền';
    for (const [model, price] of Object.entries(isObject(from.prices) ? from.prices : {})) {
      if (valid(price)) {
        to.prices = { [model]: price, ...Object.fromEntries(Object.entries(to.prices).filter(([k]) => k !== model)) };
        delete to.longPrompt?.[model]; // giá tự khai không đi kèm bậc dài của giá cũ
        delete to.priceChanges?.[model];
      } else warnings.push(`${tool}.prices "${model}": ${need}`);
    }
    for (const [model, long] of Object.entries(isObject(from.longPrompt) ? from.longPrompt : {})) {
      if (to.longPrompt && Number.isFinite(long?.over) && long.over > 0 && valid(long.prices)) to.longPrompt[model] = long;
      else warnings.push(`${tool}.longPrompt "${model}": ${to.longPrompt ? `cần "over" > 0 và "prices", ${need}` : 'công cụ này không có bậc giá theo độ dài prompt'}`);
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

// Tên họ phải đứng riêng giữa các ký tự không phải chữ thường (gạch nối, số, khoảng trắng…).
const pattern = (key) => `(?<![a-z])${key}(?![a-z])`;
const nameOf = (key) => MODELS.names[key] ?? key[0].toUpperCase() + key.slice(1);
const family = (key, tier) => ({ key, tier, name: nameOf(key) });

export function familyOf(tool, model) {
  const hit = Object.entries(MODELS[tool].families).find(([key]) => new RegExp(pattern(key)).test(model ?? ''));
  return hit ? family(...hit) : null;
}

// Họ được nêu tên cho một bậc: họ đầu tiên của bậc đó trong bảng.
export function defaultFamily(tool, tier) {
  const hit = Object.entries(MODELS[tool].families).find(([, t]) => t === tier);
  return hit ? family(...hit) : null;
}

// promptTokens vượt mốc "over" của model thì cả lượt gọi tính theo giá bậc dài.
// priceChanges: giá đã công bố sẽ đổi từ một ngày; lượt gọi từ ngày đó (UTC) tính giá mới.
export const priceOf = (tool, model, promptTokens = 0, at = Date.now()) => {
  const { prices, longPrompt, priceChanges } = MODELS[tool];
  if (!prices || !Object.hasOwn(prices, model)) return null;
  const change = priceChanges && Object.hasOwn(priceChanges, model) ? priceChanges[model] : null;
  if (change && at >= Date.parse(change.from)) return change.prices;
  const long = longPrompt && Object.hasOwn(longPrompt, model) ? longPrompt[model] : null;
  return long && promptTokens > long.over ? long.prices : prices[model];
};

// Có giá nhưng chưa xếp bậc vẫn là model đã biết. Dòng như <synthetic> không phải model.
export const isUnknown = (tool, model) =>
  Boolean(model) && !/^[<(]/.test(model) && !familyOf(tool, model) && !priceOf(tool, model);

// RegExp khớp đúng những model mà familyOf xếp vào các bậc cần nhắc R2 (họ đứng trước trong bảng thắng).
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

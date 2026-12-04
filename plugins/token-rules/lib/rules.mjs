// Đọc rules/source.md (file luật sửa tay duy nhất) và điền placeholder, cho hook và cho scripts/build.mjs.
// Tên model lấy từ dữ liệu models.json được đưa vào: hook dùng bản có phần tự khai, build dùng bản gốc.
import fs from 'node:fs';
import path from 'node:path';
import { k } from './config.mjs';
import { MODELS } from './models.mjs';

const SOURCE = path.join(import.meta.dirname, '..', 'rules', 'source.md');

let cache = null;
function blocks() {
  cache ??= Object.fromEntries([...fs.readFileSync(SOURCE, 'utf8').replace(/\r\n/g, '\n')
    .matchAll(/^<!-- @([\w.-]+) -->\n([\s\S]*?)\n<!-- @end -->$/gm)].map((m) => [m[1], m[2]]));
  return cache;
}

export const nameOf = (data, key) => data.names[key] ?? key[0].toUpperCase() + key.slice(1);
export const keyFor = (data, tool, tier) => Object.entries(data[tool].families).find(([, t]) => t === tier)?.[0] ?? null;

export const nameFor = (tool, tier, data = MODELS) => {
  const key = keyFor(data, tool, tier);
  return key ? nameOf(data, key) : `model bậc ${data.tierNames[tier]}`;
};

// Giá của bản đứng đầu bảng giá trong họ được nêu cho bậc đó.
export function priceFor(tool, tier, data = MODELS) {
  const key = keyFor(data, tool, tier);
  const own = key && new RegExp(`(?<![a-z])${key}(?![a-z])`);
  return Object.entries(data[tool].prices ?? {}).find(([m]) => own?.test(m))?.[1] ?? null;
}

// "Đắt ~N lần" lấy từ giá output; thiếu giá thì không nêu số.
function topCost(tool, data) {
  const ratio = Math.round((priceFor(tool, 'top', data)?.[1] / priceFor(tool, 'deep', data)?.[1]) * 10) / 10;
  return ratio > 1 ? `Đắt ~${ratio} lần ${nameFor(tool, 'deep', data)}` : `Đắt hơn ${nameFor(tool, 'deep', data)}`;
}

// {{công-cụ.bậc}} và {{công-cụ.bậc.id}}.
function modelVar(data, name) {
  const [tool, tier, field] = name.split('.');
  if (!data[tool]?.families || !data.tierNames[tier]) return null;
  return field === 'id' ? keyFor(data, tool, tier) : nameFor(tool, tier, data);
}

export function render(name, vars = {}, data = MODELS) {
  const body = blocks()[name];
  if (body == null) throw new Error(`rules/source.md không có khối "${name}"`);
  return body.replace(/\{\{([>^]?)([\w.-]+)\}\}/g, (all, mod, key) => {
    if (mod === '>') return render(key, vars, data);
    const value = vars[key] ?? modelVar(data, key);
    if (value == null) return all;
    return mod === '^' ? value[0].toUpperCase() + value.slice(1) : value;
  });
}

// Biến của R1/R2. Claude Code nêu tên model; công cụ khác và skill viết theo bậc.
export function ruleVars({ tool, thresholds: T, guard = true, data = MODELS }) {
  const claude = tool === 'claude';
  const skill = tool === 'skill';
  const tier = (t) => `model bậc ${data.tierNames[t]}`;
  const marks = { BUDGET: skill ? `${T.budget} USD` : `$${T.budget}`, CTX_WARN: k(T.ctxWarn) };
  const trigger = skill ? 'trigger.skill' : !guard ? 'trigger.noguard' : claude ? 'trigger.claude' : 'trigger.generic';
  return {
    ...marks,
    TRIGGER: render(trigger, marks, data),
    STANDARD: claude ? nameFor('claude', 'standard', data) : tier('standard'),
    DEEP: claude ? nameFor('claude', 'deep', data) : tier('deep'),
    TOP: claude ? nameFor('claude', 'top', data) : tier('top'),
    TOP_COST: claude ? topCost('claude', data) : `Đắt hơn ${tier('deep')}`,
    AUDIT_EFFORT: claude || skill ? 'xhigh' : 'cao nhất',
  };
}

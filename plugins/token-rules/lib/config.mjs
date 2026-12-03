// Mốc nhắc, đọc từ biến môi trường. Giá trị trống, bằng 0, âm hoặc không phải số thì dùng mặc định.
export const DEFAULTS = { budget: 10, ctxWarn: 150e3, ctxHard: 250e3 };

// Nhận "150000", "150K", "1.5M", "$10".
function num(v, fallback) {
  const m = /^\s*\$?\s*(\d+(?:\.\d+)?)\s*([km])?\s*$/i.exec(v ?? '');
  if (!m) return fallback;
  const n = Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] ?? 1);
  return n > 0 ? n : fallback;
}

export function thresholds(env = process.env) {
  return {
    budget: num(env.TOKEN_RULES_BUDGET, DEFAULTS.budget),
    ctxWarn: num(env.TOKEN_RULES_CTX_WARN, DEFAULTS.ctxWarn),
    ctxHard: num(env.TOKEN_RULES_CTX_HARD, DEFAULTS.ctxHard),
  };
}

export const k = (x) => `${Math.round(x / 1e3)}K`;

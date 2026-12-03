// Giá và cách đọc usage của Codex.
// Nguồn giá: https://developers.openai.com/api/docs/pricing.md (đọc 2026-12-03), bậc Standard.
// [input, cached input, cache write 30 phút, output] USD / 1M token. Model không có ở đây thì không tính tiền.
export const CODEX_PRICES = {
  'gpt-6.2-astra': [8, 0.4, 10, 40], 'gpt-6.2-sol': [2, 0.1, 2.5, 10], 'gpt-6.1-sol': [2, 0.1, 2.5, 10],
  'gpt-6.1-terra': [1, 0.05, 1.25, 5], 'gpt-6-astra': [10, 1, 12.5, 50], 'gpt-6-sol': [2, 0.2, 2.5, 10],
  'gpt-6-luna': [0.1, 0.01, 0.125, 0.5], 'gpt-5.6-sol': [5, 0.5, 6.25, 30], 'gpt-5.6-terra': [2, 0.2, 2.5, 12],
  'gpt-5.6-luna': [0.2, 0.02, 0.25, 1.2], 'gpt-5.5': [5, 0.5, 5, 30], 'gpt-5.4': [2.5, 0.25, 2.5, 15],
};
const LONG_CONTEXT = 272e3; // vượt mức này: input và cache x2, output x1.5 cho cả request

export function codexCost(model, u) {
  const p = CODEX_PRICES[model];
  if (!p) return null;
  const [pi, pr, pw, po] = p;
  const read = u.cached_input_tokens || 0;
  const write = u.cache_write_input_tokens || 0;
  // input_tokens đã gồm phần đọc và ghi cache; output_tokens đã gồm reasoning.
  const plain = Math.max(0, (u.input_tokens || 0) - read - write);
  const long = (u.input_tokens || 0) > LONG_CONTEXT;
  return ((plain * pi + read * pr + write * pw) * (long ? 2 : 1) + (u.output_tokens || 0) * po * (long ? 1.5 : 1)) / 1e6;
}

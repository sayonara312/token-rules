// How to price Codex usage. Prices live in models.json; a model that is not there is not priced.
import { MODELS, priceOf } from './models.mjs';

export const CODEX_PRICES = MODELS.codex.prices;

export function codexCost(model, u) {
  const p = priceOf('codex', model);
  if (!p) return null;
  const [pi, pr, pw, po] = p;
  const read = u.cached_input_tokens || 0;
  const write = u.cache_write_input_tokens || 0;
  // input_tokens already includes cache reads and writes; output_tokens already includes reasoning.
  const plain = Math.max(0, (u.input_tokens || 0) - read - write);
  // Over the long-context mark: input and cache x2, output x1.5 for the whole request.
  const long = (u.input_tokens || 0) > MODELS.codex.longContext;
  return ((plain * pi + read * pr + write * pw) * (long ? 2 : 1) + (u.output_tokens || 0) * po * (long ? 1.5 : 1)) / 1e6;
}

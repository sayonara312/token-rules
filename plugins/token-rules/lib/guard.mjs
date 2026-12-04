// Shared core of token-guard for every tool: reads transcripts incrementally, keeps state, decides whether to remind.
// Each tool only supplies a line reader (lib/readers.mjs) and packages the reply itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n.mjs';
import { priceOf } from './models.mjs';

const R2_MIN_CALLS = 20;
// Smallest context worth a cold-cache warning (the same mark audit uses for I5).
export const COLD_CTX = 50e3;
export const STATE_DIR = process.env.TOKEN_GUARD_STATE_DIR || path.join(os.tmpdir(), 'token-guard');

const blank = () => ({ offset: 0, cost: 0, keys: [] });

export function loadState(sid, stateDir = STATE_DIR) {
  fs.mkdirSync(stateDir, { recursive: true });
  const file = path.join(stateDir, `${String(sid).replace(/[^\w.-]/g, '_')}.json`);
  let st;
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { st = { files: {}, level: 0, r2: false }; }
  return { st, save: () => fs.writeFileSync(file, JSON.stringify(st)) };
}

// Reads only what is new since the last call. `main` marks the main transcript (context and model come from it).
export function readNew(file, st, onLine, main = false) {
  // Codex gives the same transcript with or without the \\?\ prefix (on resume): treat it as one, to avoid counting twice.
  file = file.replace(/^\\\\\?\\(?=[A-Za-z]:)/, '');
  const f = (st.files[file] ??= blank());
  if (main) f.main = true;
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return; }
  try {
    const size = fs.fstatSync(fd).size;
    if (size < f.offset) Object.assign(f, blank()); // the file was rewritten
    if (size === f.offset) return;
    const buf = Buffer.alloc(size - f.offset);
    fs.readSync(fd, buf, 0, buf.length, f.offset);
    const text = buf.toString('utf8');
    const end = text.lastIndexOf('\n');
    if (end < 0) return;
    f.offset += Buffer.byteLength(text.slice(0, end + 1));
    for (const line of text.slice(0, end).split('\n')) onLine(line, f, st);
  } finally { fs.closeSync(fd); }
}

// Records one call in the state, skipping a call whose key was already seen. cost = null means the model has no price.
export function addCall(st, f, { key, cost, ctx, model }) {
  if (f.keys.includes(key)) return;
  f.keys.push(key);
  if (f.keys.length > 50) f.keys.shift();
  if (cost != null) { f.cost += cost; f.priced = true; }
  if (!f.main) return;
  st.ctx = ctx;
  if (model) st.model = model;
  st.mainCalls = (st.mainCalls || 0) + 1;
}

/**
 * Reminds exactly once each time things get one level worse.
 * @param opts.showZeroCost  show "$0" when no cost could be computed (Claude). Other tools only show $ when the model has a price.
 * @param opts.r2            { test: RegExp for expensive-tier model names, message(model) → { note, user } } or null to skip R2.
 */
export function evaluate(st, T, { showZeroCost = false, r2 = null } = {}) {
  const files = Object.values(st.files);
  const cost = files.reduce((a, f) => a + f.cost, 0);
  const ctx = st.ctx || 0;
  // Level: each full budget is one level; context at the warning mark = level 1, at the hard mark = level 2.
  const level = Math.max(Math.floor(cost / T.budget), ctx >= T.ctxHard ? 2 : ctx >= T.ctxWarn ? 1 : 0);
  const notes = [];
  const user = [];
  if (level > st.level) {
    st.level = level;
    // Some calls could not be priced: do not show "$0", and say the total is incomplete.
    const priced = files.some((f) => f.priced);
    const unpriced = files.some((f) => f.unpriced);
    const partial = priced && unpriced ? t('guard.partial') : '';
    const money = priced || (showZeroCost && !unpriced) ? t('guard.money', { cost: cost.toFixed(0), partial }) : '';
    const s = t('guard.session', { money, ctx: Math.round(ctx / 1e3) });
    notes.push(t('guard.note', { s }));
    user.push(t('guard.user', { s }));
  }
  if (r2 && !st.r2 && r2.test.test(st.model || '') && (st.mainCalls || 0) >= R2_MIN_CALLS) {
    st.r2 = true;
    const m = r2.message(st.model);
    notes.push(m.note);
    user.push(m.user);
  }
  return notes.length ? { note: notes.join('\n'), user: user.join(' ') } : null;
}

/**
 * One line for the user (never for the model) when a prompt arrives after the prompt cache has expired on a large
 * context; null otherwise. Says it once per pause. A model without a price gets no money figure.
 */
export function coldCache(st, now = Date.now()) {
  const { last, ttl } = st;
  if (!last || !ttl || last.ctx < COLD_CTX || st.coldAt === last.at || now - last.at <= ttl) return null;
  st.coldAt = last.at;
  const price = priceOf('claude', last.model, last.ctx);
  // Cache writes cost 2x the input price for the 1-hour cache, 1.25x for the 5-minute one (as in audit.callCost).
  const money = price ? t('guard.coldMoney', { cost: (last.ctx * price[0] * (ttl > 300e3 ? 2 : 1.25) / 1e6).toFixed(2) }) : '';
  return t('guard.cold', { idle: Math.round((now - last.at) / 60e3), ttl: Math.round(ttl / 60e3), ctx: Math.round(last.ctx / 1e3), money });
}

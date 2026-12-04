// Per-tool functions that read one transcript line. The Codex and Antigravity formats are not guaranteed stable:
// a line that is not recognised is skipped, and the hook stays silent instead of reporting a guessed number.
import { callCost, ctxOf } from './audit.mjs';
import { codexCost } from './codex.mjs';
import { addCall } from './guard.mjs';
import { t } from './i18n.mjs';

const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

// The main session's latest call, for the cold-cache warning. The cache TTL comes from the call that wrote the
// cache (1 hour or 5 minutes); a call that only reads keeps the earlier one.
function rememberCall(st, j, m) {
  const at = Date.parse(j.timestamp);
  if (Number.isNaN(at)) return;
  const written = m.usage.cache_creation;
  const hour = written?.ephemeral_1h_input_tokens || 0;
  const short = written?.ephemeral_5m_input_tokens || 0;
  if (hour || short) st.ttl = hour >= short ? 3600e3 : 300e3; // the cache that took the larger write
  st.last = { at, ctx: ctxOf(m.usage), model: m.model };
}

export function claudeLine(line, f, st) {
  // After a compaction the old context is gone: nothing large is waiting to be written again.
  if (f.main && line.includes('"compact_boundary"') && parse(line)?.subtype === 'compact_boundary') {
    delete st.last;
    return;
  }
  if (!line.includes('"usage"')) return;
  const j = parse(line);
  const m = j?.message;
  // A line that is not a real call (no model, or <synthetic>) is skipped. A model without a price still counts toward context.
  if (!m?.usage || !m.model || m.model.startsWith('<')) return;
  const cost = callCost(m.model, m.usage)?.cost ?? null;
  addCall(st, f, { key: `${m.id ?? ''}|${j.requestId ?? ''}`, cost, ctx: ctxOf(m.usage), model: m.model });
  if (cost == null) f.unpriced = true;
  if (f.main && !j.isSidechain) rememberCall(st, j, m);
}

// Codex writes two kinds: `token_usage_record` (one line per response, the most complete) and `token_count` (older
// builds only have this one; it can miss compaction calls or reset). Each kind is summed separately and the larger
// total wins, so nothing is counted twice.
export function codexLine(line, f, st) {
  if (!line.includes('"token_usage_record"') && !line.includes('"token_count"') && !line.includes('"turn_context"')) return;
  const j = parse(line);
  const p = j?.payload;
  if (j?.type === 'turn_context') { f.model = p?.model ?? f.model; return; }
  if (j?.type === 'token_usage_record' && p?.usage) {
    f.ids ??= [];
    if (!p.response_id || f.ids.includes(p.response_id)) return;
    f.ids.push(p.response_id);
    if (f.ids.length > 50) f.ids.shift();
    addCodexCost(f, 'recCost', codexCost(f.model, p.usage));
    return;
  }
  if (j?.type !== 'event_msg' || p?.type !== 'token_count') return;
  const { last_token_usage: last, total_token_usage: total } = p.info ?? {};
  if (!last || !total) return;
  // Codex repeats an old token_count when only the rate limit changed: key on the cumulative total.
  const key = JSON.stringify(total);
  if (f.keys.includes(key)) return;
  addCall(st, f, { key, cost: null, ctx: last.input_tokens || 0, model: f.model });
  addCodexCost(f, 'tcCost', codexCost(f.model, last));
}

function addCodexCost(f, field, cost) {
  if (cost == null) { f.unpriced = true; return; }
  f[field] = (f[field] || 0) + cost;
  f.cost = Math.max(f.recCost || 0, f.tcCost || 0);
  f.priced = true;
}

// Every line form ("source/type") seen in the app, CLI and IDE transcripts and in the legacy overview.txt.
// Only the first two forms can carry tokens (usage: true); the others are skipped with the reason recorded.
const TOOL_RESULT = t('readers.toolResult');
const INJECTED = t('readers.injected');
const forms = (reason, ...names) => Object.fromEntries(names.map((n) => [n, { reason }]));
export const ANTIGRAVITY_FORMS = {
  'MODEL/PLANNER_RESPONSE': { usage: true, reason: t('readers.noTokens') },
  'SYSTEM/CHECKPOINT': { usage: true, reason: t('readers.checkpoint') },
  ...forms(TOOL_RESULT, 'MODEL/ASK_QUESTION', 'MODEL/BROWSER_SUBAGENT', 'MODEL/CODE_ACTION', 'MODEL/GENERIC', 'MODEL/GREP_SEARCH',
    'MODEL/LIST_DIRECTORY', 'MODEL/READ_URL_CONTENT', 'MODEL/RUN_COMMAND', 'MODEL/SEARCH_WEB', 'MODEL/VIEW_FILE'),
  ...forms(t('readers.userAction'), 'USER_EXPLICIT/CODE_ACTION', 'USER_EXPLICIT/RUN_COMMAND', 'USER_EXPLICIT/VIEW_FILE'),
  ...forms(t('readers.userInput'), 'USER_EXPLICIT/USER_INPUT'),
  ...forms(INJECTED, 'SYSTEM/CONVERSATION_HISTORY', 'SYSTEM/EPHEMERAL_MESSAGE', 'SYSTEM/KNOWLEDGE_ARTIFACTS', 'SYSTEM/SYSTEM_MESSAGE', 'SYSTEM_SDK/SYSTEM_MESSAGE'),
  ...forms(t('readers.errorMessage'), 'SYSTEM/ERROR_MESSAGE', 'SYSTEM_SDK/ERROR_MESSAGE'),
};

// { form, read, reason }. reason = null means the line is read; known = false is a form not seen before.
export function classifyAntigravity(j) {
  const form = `${j?.source}/${j?.type}`;
  const known = Object.hasOwn(ANTIGRAVITY_FORMS, form) ? ANTIGRAVITY_FORMS[form] : null;
  // Any line with tokens and a step is read, even a new form: the numbers are written by the log itself, not guessed.
  const read = j?.input_tokens != null && j.step_index != null;
  return { form, known: Boolean(known), read, reason: read ? null : known?.reason ?? t('readers.unseenForm') };
}

// A step that was redone has two lines with the same step_index but different numbers: they are two calls.
export const antigravityKey = (j) => `${j.step_index}|${j.input_tokens}|${j.cache_read_tokens || 0}|${j.output_tokens || 0}`;

export function antigravityLine(line, f, st) {
  if (!line.includes('"input_tokens"')) return;
  const j = parse(line);
  if (!j || !classifyAntigravity(j).read) return;
  if (j.model) f.model = j.model;
  // input_tokens excludes cache reads. The name in the transcript is an internal name: no cost is derived from it.
  // A summary (checkpoint) call does not reflect the main loop's context.
  const ctx = j.type === 'CHECKPOINT' ? st.ctx : j.input_tokens + (j.cache_read_tokens || 0);
  addCall(st, f, { key: antigravityKey(j), cost: null, ctx, model: f.model });
}

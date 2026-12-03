// Hàm đọc một dòng transcript cho từng công cụ. Định dạng của Codex và Antigravity không được cam kết ổn định:
// dòng không nhận ra thì bỏ qua, hook im lặng chứ không báo số đoán.
import { callCost, ctxOf } from './audit.mjs';
import { codexCost } from './codex.mjs';
import { addCall } from './guard.mjs';

const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

export function claudeLine(line, f, st) {
  if (!line.includes('"usage"')) return;
  const j = parse(line);
  const m = j?.message;
  // Dòng không phải lượt gọi thật (không có model, hoặc <synthetic>) thì bỏ. Model chưa có giá vẫn tính context.
  if (!m?.usage || !m.model || m.model.startsWith('<')) return;
  const cost = callCost(m.model, m.usage)?.cost ?? null;
  addCall(st, f, { key: `${m.id ?? ''}|${j.requestId ?? ''}`, cost, ctx: ctxOf(m.usage), model: m.model });
  if (cost == null) f.unpriced = true;
}

// Codex ghi hai loại: `token_usage_record` (mỗi response một dòng, đủ nhất) và `token_count` (bản cũ chỉ có loại này,
// có thể sót lượt compaction hoặc bị reset). Cộng riêng từng loại rồi lấy tổng lớn hơn, để không đếm hai lần.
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
  // Codex ghi lại token_count cũ khi chỉ có rate limit đổi: khoá theo tổng luỹ kế.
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

// Mọi dạng dòng ("nguồn/loại") đã thấy trong transcript của app, CLI, IDE và trong overview.txt đời cũ.
// Chỉ hai dạng đầu có thể mang token (usage: true); các dạng còn lại bỏ qua với lý do ghi kèm.
const TOOL_RESULT = 'kết quả công cụ, không phải lượt gọi model';
const INJECTED = 'nội dung đưa vào hội thoại, không phải lượt gọi model';
const forms = (reason, ...names) => Object.fromEntries(names.map((n) => [n, { reason }]));
export const ANTIGRAVITY_FORMS = {
  'MODEL/PLANNER_RESPONSE': { usage: true, reason: 'dòng không ghi token (bản IDE, overview.txt đời cũ, hoặc lượt lỗi)' },
  'SYSTEM/CHECKPOINT': { usage: true, reason: 'điểm tóm tắt không ghi token trên dòng' },
  ...forms(TOOL_RESULT, 'MODEL/ASK_QUESTION', 'MODEL/BROWSER_SUBAGENT', 'MODEL/CODE_ACTION', 'MODEL/GENERIC', 'MODEL/GREP_SEARCH',
    'MODEL/LIST_DIRECTORY', 'MODEL/READ_URL_CONTENT', 'MODEL/RUN_COMMAND', 'MODEL/SEARCH_WEB', 'MODEL/VIEW_FILE'),
  ...forms('thao tác do người dùng đưa vào, không phải lượt gọi model', 'USER_EXPLICIT/CODE_ACTION', 'USER_EXPLICIT/RUN_COMMAND', 'USER_EXPLICIT/VIEW_FILE'),
  ...forms('tin người dùng gõ', 'USER_EXPLICIT/USER_INPUT'),
  ...forms(INJECTED, 'SYSTEM/CONVERSATION_HISTORY', 'SYSTEM/EPHEMERAL_MESSAGE', 'SYSTEM/KNOWLEDGE_ARTIFACTS', 'SYSTEM/SYSTEM_MESSAGE', 'SYSTEM_SDK/SYSTEM_MESSAGE'),
  ...forms('thông báo lỗi, không ghi token', 'SYSTEM/ERROR_MESSAGE', 'SYSTEM_SDK/ERROR_MESSAGE'),
};

// { form, read, reason }. reason = null nghĩa là dòng được đọc; known = false là dạng chưa gặp.
export function classifyAntigravity(j) {
  const form = `${j?.source}/${j?.type}`;
  const known = Object.hasOwn(ANTIGRAVITY_FORMS, form) ? ANTIGRAVITY_FORMS[form] : null;
  // Dòng nào có token và step thì đọc, kể cả dạng mới: số do chính log ghi, không phải đoán.
  const read = j?.input_tokens != null && j.step_index != null;
  return { form, known: Boolean(known), read, reason: read ? null : known?.reason ?? 'dạng chưa gặp' };
}

// Một step được ghi lại (làm lại lượt) có hai dòng cùng step_index nhưng số khác: là hai lượt gọi.
export const antigravityKey = (j) => `${j.step_index}|${j.input_tokens}|${j.cache_read_tokens || 0}|${j.output_tokens || 0}`;

export function antigravityLine(line, f, st) {
  if (!line.includes('"input_tokens"')) return;
  const j = parse(line);
  if (!j || !classifyAntigravity(j).read) return;
  if (j.model) f.model = j.model;
  // input_tokens không gồm phần đọc cache. Tên trong transcript là tên nội bộ: không quy ra tiền từ đây.
  // Lượt tóm tắt (checkpoint) không phản ánh context của vòng chính.
  const ctx = j.type === 'CHECKPOINT' ? st.ctx : j.input_tokens + (j.cache_read_tokens || 0);
  addCall(st, f, { key: antigravityKey(j), cost: null, ctx, model: f.model });
}

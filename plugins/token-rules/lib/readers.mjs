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

export function antigravityLine(line, f, st) {
  if (!line.includes('"input_tokens"')) return;
  const j = parse(line);
  if (!j || j.input_tokens == null || j.step_index == null) return;
  if (j.model) f.model = j.model;
  // input_tokens không gồm phần đọc cache. Tên model nội bộ, không có giá công khai: không quy ra tiền.
  addCall(st, f, { key: String(j.step_index), cost: null, ctx: j.input_tokens + (j.cache_read_tokens || 0), model: f.model });
}

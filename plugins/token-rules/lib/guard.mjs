// Lõi chung của token-guard cho mọi công cụ: đọc transcript cộng dồn, giữ trạng thái, quyết định có nhắc không.
// Mỗi công cụ chỉ đưa vào một hàm đọc dòng (lib/readers.mjs) và tự đóng gói câu trả lời.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const R2_MIN_CALLS = 20;
export const STATE_DIR = process.env.TOKEN_GUARD_STATE_DIR || path.join(os.tmpdir(), 'token-guard');

const blank = () => ({ offset: 0, cost: 0, keys: [] });

export function loadState(sid, stateDir = STATE_DIR) {
  fs.mkdirSync(stateDir, { recursive: true });
  const file = path.join(stateDir, `${String(sid).replace(/[^\w.-]/g, '_')}.json`);
  let st;
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { st = { files: {}, level: 0, r2: false }; }
  return { st, save: () => fs.writeFileSync(file, JSON.stringify(st)) };
}

// Chỉ đọc phần mới từ lần trước. `main` đánh dấu transcript chính (context và model lấy từ đây).
export function readNew(file, st, onLine, main = false) {
  // Codex đưa cùng một transcript lúc có lúc không có tiền tố \\?\ (khi resume): coi là một, tránh đếm hai lần.
  file = file.replace(/^\\\\\?\\(?=[A-Za-z]:)/, '');
  const f = (st.files[file] ??= blank());
  if (main) f.main = true;
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return; }
  try {
    const size = fs.fstatSync(fd).size;
    if (size < f.offset) Object.assign(f, blank()); // file bị ghi lại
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

// Ghi một lượt gọi vào trạng thái, bỏ qua lượt trùng khoá. cost = null nghĩa là model không có giá.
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
 * Nhắc đúng một lần mỗi khi tình hình xấu thêm một bậc.
 * @param opts.showZeroCost  hiện "$0" khi chưa tính được tiền (Claude). Công cụ khác chỉ hiện $ khi model có giá.
 * @param opts.r2            { test: RegExp tên model bậc đắt, message(model) → { note, user } } hoặc null nếu không xét R2.
 */
export function evaluate(st, T, { showZeroCost = false, r2 = null } = {}) {
  const files = Object.values(st.files);
  const cost = files.reduce((a, f) => a + f.cost, 0);
  const ctx = st.ctx || 0;
  // Bậc: mỗi lần đủ một ngân sách là một bậc; context chạm mốc nhắc = bậc 1, mốc cứng = bậc 2.
  const level = Math.max(Math.floor(cost / T.budget), ctx >= T.ctxHard ? 2 : ctx >= T.ctxWarn ? 1 : 0);
  const notes = [];
  const user = [];
  if (level > st.level) {
    st.level = level;
    // Có lượt không tính được tiền: không hiện "$0", và ghi rõ tổng đang thiếu.
    const priced = files.some((f) => f.priced);
    const unpriced = files.some((f) => f.unpriced);
    const partial = priced && unpriced ? ' (chưa gồm model không có giá)' : '';
    const money = priced || (showZeroCost && !unpriced) ? `~$${cost.toFixed(0)} quy đổi${partial}, ` : '';
    const s = `session ${money}context ~${Math.round(ctx / 1e3)}K`;
    notes.push(`token-guard R1: ${s}. Chốt kết quả đang làm, ghi bàn giao ra file (đã làm, còn gì, file đang sửa) và đề xuất người dùng mở session mới cho phần còn lại. Nói việc này ở đầu câu trả lời, 1 dòng, rồi mới làm tiếp yêu cầu.`);
    user.push(`⚠ ${s}: nên chốt và mở session mới.`);
  }
  if (r2 && !st.r2 && r2.test.test(st.model || '') && (st.mainCalls || 0) >= R2_MIN_CALLS) {
    st.r2 = true;
    const m = r2.message(st.model);
    notes.push(m.note);
    user.push(m.user);
  }
  return notes.length ? { note: notes.join('\n'), user: user.join(' ') } : null;
}

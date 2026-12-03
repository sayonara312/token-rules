// Antigravity: đọc database hội thoại (`<app>/conversations/<id>.db`) và tính tiền.
// Database ghi usage của từng lượt gọi ở cả app, CLI và IDE, tách khỏi transcript, kèm tên hiển thị công khai của model.
// Định dạng không được cam kết ổn định: không đọc được thì trả null, không đoán.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { MODELS, priceOf } from './models.mjs';

// Giải mã protobuf vừa đủ dùng: [số trường, kiểu, giá trị]. Không phải protobuf thì trả [].
function decode(buf) {
  const out = [];
  let i = 0;
  const varint = () => {
    let r = 0, scale = 1, b;
    do {
      if (i >= buf.length || scale > 2 ** 63) throw new Error('varint');
      b = buf[i++];
      r += (b & 127) * scale;
      scale *= 128;
    } while (b & 128);
    return r;
  };
  try {
    while (i < buf?.length) {
      const tag = varint();
      const field = Math.floor(tag / 8), wire = tag % 8;
      if (wire === 0) out.push([field, wire, varint()]);
      else if (wire === 2) {
        const n = varint();
        if (i + n > buf.length) return [];
        out.push([field, wire, buf.subarray(i, (i += n))]);
      } else if (wire === 5 || wire === 1) i += wire === 5 ? 4 : 8;
      else return [];
    }
  } catch { return []; }
  return out;
}
const get = (msg, n) => msg.find((f) => f[0] === n)?.[2];
const all = (msg, n) => msg.filter((f) => f[0] === n).map((f) => f[2]);
// Đi theo đường dẫn số trường tới message con.
const at = (msg, ...path) => path.reduce((m, n) => { const v = get(m, n); return typeof v === 'object' ? decode(v) : []; }, msg);
const text = (msg, n) => { const v = get(msg, n); return typeof v === 'object' ? Buffer.from(v).toString('utf8') : undefined; };
// Danh sách số kiểu packed.
function packed(v) {
  const out = [];
  if (typeof v !== 'object') return out;
  let r = 0, scale = 1;
  for (const b of v) {
    r += (b & 127) * scale;
    if (b & 128) scale *= 128; else { out.push(r); r = 0; scale = 1; }
  }
  return out;
}

// Message usage của một lượt gọi. input không gồm phần đọc cache; output đã gồm phần suy luận.
function usageOf(u) {
  const input = get(u, 2) || 0, output = get(u, 3) || 0, cacheWrite = get(u, 4) || 0, cacheRead = get(u, 5) || 0;
  if (!input && !output && !cacheRead) return null;
  return { model: get(u, 1), input, output, cacheWrite, cacheRead, id: text(u, 11) || null };
}

const CHECKPOINT = 23, BROWSER = 85; // step_type có lượt gọi không nằm trong gen_metadata

export const sqlite = () => process.getBuiltinModule?.('node:sqlite') ?? null;

/**
 * Mọi lượt gọi trong một database hội thoại, mỗi lượt một lần (gộp theo response id).
 * @param from  chỉ đọc phần mới: { gen, step, mark } trả về từ lần đọc trước. Quay lui làm idx bị dùng lại: dòng ở
 *   con trỏ không còn như cũ thì đọc lại từ đầu (người gọi bỏ qua lượt đã thấy theo `key`).
 * @returns null nếu không đọc được. `main` đánh dấu lượt của vòng agent chính (context lấy từ lượt đó).
 */
export function readConversation(file, from = {}) {
  const lib = sqlite();
  if (!lib || !fs.existsSync(file)) return null;
  let db;
  try {
    db = new lib.DatabaseSync(file, { readOnly: true });
    const rowAt = db.prepare('select data from gen_metadata where idx = ?');
    const markOf = (idx) => { const row = rowAt.get(idx); return row ? createHash('sha1').update(row.data).digest('hex') : null; };
    const rewound = (from.gen ?? -1) >= 0 && markOf(from.gen) !== from.mark;
    // Lùi vài idx: dòng cuối có thể còn đang được ghi dở lúc đọc lần trước.
    const after = (idx, back) => (rewound || idx === undefined ? -1 : idx - back);
    const gens = db.prepare('select idx, data from gen_metadata where idx > ? order by idx').all(after(from.gen, 3));
    const steps = db.prepare(`select idx, step_type, metadata, case when step_type = ${BROWSER} then step_payload end as payload
      from steps where idx > ? order by idx`).all(after(from.step, 10));
    const calls = new Map();
    const names = {}; // mã model của Antigravity → tên hiển thị
    const add = (u, extra) => {
      if (!u) return;
      const key = u.id ?? `${u.model}|${u.input}|${u.cacheRead}|${u.output}`;
      if (!calls.has(key)) calls.set(key, { key, ...u, ...extra });
    };
    const times = new Map();
    const timeOf = (metadata) => { const seconds = get(at(decode(metadata), 1), 1); return seconds ? seconds * 1000 : undefined; };
    for (const s of steps) times.set(s.idx, timeOf(s.metadata));
    const stepAt = db.prepare('select metadata from steps where idx = ?');
    // Step của lượt gọi có thể nằm trước đoạn đang đọc.
    const timeAt = (idx) => (times.has(idx) ? times.get(idx) : timeOf(stepAt.get(idx)?.metadata));
    for (const g of gens) {
      const top = decode(g.data);
      const call = at(top, 1);
      const usage = usageOf(at(call, 4));
      const display = text(call, 21);
      if (usage && display) names[usage.model] = display;
      const when = packed(get(top, 2)).map(timeAt).find(Boolean);
      const extra = { display: display || null, name: display || text(call, 19) || null, at: when };
      add(usage, { ...extra, main: true });
      // Lần gọi hỏng rồi thử lại có response id riêng: vẫn tốn token.
      for (const retry of all(call, 17)) add(usageOf(at(decode(retry), 2)), { ...extra, main: false });
    }
    for (const s of steps) {
      const meta = decode(s.metadata);
      const when = times.get(s.idx);
      add(usageOf(at(meta, 9)), { name: null, at: when, main: s.step_type !== CHECKPOINT });
      for (const retry of all(meta, 28)) add(usageOf(at(decode(retry), 2)), { name: null, at: when, main: false });
      if (s.payload) add(usageOf(at(decode(s.payload), 6, 2, 5, 9)), { name: null, at: when, main: false });
    }
    const last = (table) => db.prepare(`select max(idx) as idx from ${table}`).get().idx ?? -1;
    const gen = last('gen_metadata');
    return { calls: [...calls.values()], names, gen, step: last('steps'), mark: markOf(gen) };
  } catch { return null; } finally { try { db?.close(); } catch { /* đã đóng */ } }
}

// "Họ 4.6 (High)" và "ho-4-6" là một: bỏ phần trong ngoặc (mức suy luận), mọi dấu thành gạch nối.
const slug = (s) => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Tên công khai có giá khớp đúng (sau chuẩn hoá). Giá của hãng khác lấy từ mục của hãng đó, không chép lại.
export function priced(name) {
  if (!name) return null;
  const want = slug(name);
  for (const tool of ['antigravity', ...(MODELS.antigravity.priceFallback ?? [])]) {
    const model = Object.keys(MODELS[tool].prices ?? {}).find((m) => slug(m) === want);
    if (model) return { tool, model };
  }
  return null;
}

// Tên dùng để tính tiền và gom bảng: tên hiển thị của lượt, không có thì tên đã thấy cho cùng mã model, rồi tên nội bộ.
export const nameOfCall = (call, names) => call.display ?? names[call.model] ?? call.name;

// null khi không đủ căn cứ: không có giá, có ghi cache (không có cột giá), hoặc giá đổi theo ngày mà lượt không ghi giờ.
export function antigravityCost(call) {
  const hit = priced(call.name);
  if (!hit || call.cacheWrite) return null;
  if (MODELS[hit.tool].priceChanges?.[hit.model] && !call.at) return null;
  const [input, output, cacheRead] = priceOf(hit.tool, hit.model, call.input + call.cacheRead, call.at);
  return (call.input * input + call.output * output + call.cacheRead * cacheRead) / 1e6;
}

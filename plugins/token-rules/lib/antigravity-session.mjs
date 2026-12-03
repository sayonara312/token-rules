// Trạng thái token-guard cho một hội thoại Antigravity. Ưu tiên database (đủ cả IDE, có tên công khai để tính tiền);
// không đọc được (Node cũ, định dạng đổi) thì đọc transcript, chỉ có context.
import fs from 'node:fs';
import path from 'node:path';
import { antigravityCost, nameOfCall, readConversation, sqlite } from './antigravity.mjs';
import { addCall, readNew } from './guard.mjs';
import { antigravityLine } from './readers.mjs';

// transcriptPath = <app>/brain/<id>/.system_generated/logs/<file>.jsonl
const appDir = (transcriptPath) => path.resolve(transcriptPath, '../../../../..');
const dbFile = (app, id) => path.join(app, 'conversations', `${id}.db`);

// Hội thoại con do hội thoại này mở; tiền của chúng tính vào session, như subagent bên Claude Code.
function children(app, id) {
  try {
    return fs.readdirSync(path.join(app, 'brain', id, '.system_generated', 'subagents'))
      .filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  } catch { return []; }
}

function readDatabase(st, file, main) {
  const f = st.files[file] ?? { cost: 0, keys: [], names: {} };
  const r = readConversation(file, f);
  if (!r) return false;
  st.files[file] = f;
  // Mọi lượt đã tính của session, chung cho hội thoại chính và con: đọc lại bao nhiêu lần cũng chỉ cộng một.
  const seen = new Set(st.seen);
  if (main) f.main = true;
  Object.assign(f.names, r.names);
  for (const c of r.calls) {
    if (seen.has(c.key)) continue;
    seen.add(c.key);
    const name = nameOfCall(c, f.names);
    const cost = antigravityCost({ ...c, name });
    if (cost == null) f.unpriced = true;
    const model = name?.toLowerCase();
    // Chỉ lượt của vòng agent chính cho biết context và được đếm cho R2; lượt khác chỉ cộng tiền.
    if (c.main) addCall(st, f, { key: c.key, cost, ctx: c.input + c.cacheRead, model });
    else if (cost != null) { f.cost += cost; f.priced = true; }
  }
  st.seen = [...seen];
  Object.assign(f, { gen: r.gen, step: r.step, mark: r.mark });
  return true;
}

export function track(st, id, transcriptPath) {
  const app = appDir(transcriptPath);
  const main = dbFile(app, id);
  if (!st.files[main]) {
    // Chưa đọc được database: đếm từ transcript, nhớ số lượt đã đếm để bỏ ra khi database đọc được.
    const before = st.mainCalls || 0;
    if (!sqlite() || !fs.existsSync(main)) {
      readNew(transcriptPath, st, antigravityLine, true);
      st.fromTranscript = (st.fromTranscript || 0) + (st.mainCalls || 0) - before;
      return;
    }
    st.mainCalls = (st.mainCalls || 0) - (st.fromTranscript || 0);
    st.fromTranscript = 0;
    delete st.files[transcriptPath];
  }
  // Đã từng đọc database mà lần này không đọc được thì giữ số cũ.
  if (!readDatabase(st, main, true)) return;
  for (const child of children(app, id)) readDatabase(st, dbFile(app, child), false);
}

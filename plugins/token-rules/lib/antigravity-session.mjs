// token-guard state for one Antigravity conversation. The database is preferred (covers the IDE too and has the public
// name needed for pricing); when it cannot be read (old Node, changed format) the transcript is read instead, giving context only.
import fs from 'node:fs';
import path from 'node:path';
import { antigravityCost, nameOfCall, readConversation, sqlite } from './antigravity.mjs';
import { addCall, readNew } from './guard.mjs';
import { antigravityLine } from './readers.mjs';

// transcriptPath = <app>/brain/<id>/.system_generated/logs/<file>.jsonl
const appDir = (transcriptPath) => path.resolve(transcriptPath, '../../../../..');
const dbFile = (app, id) => path.join(app, 'conversations', `${id}.db`);

// Child conversations opened by this one; their cost counts toward the session, like subagents in Claude Code.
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
  // Every call already counted in the session, shared by the main and child conversations: however often it is re-read, it is added once.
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
    // Only calls of the main agent loop tell the context and count toward R2; other calls only add cost.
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
    // Database not readable yet: count from the transcript, remembering how many calls were counted so they can be dropped once the database is readable.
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
  // If the database was read before but cannot be read now, keep the old numbers.
  if (!readDatabase(st, main, true)) return;
  for (const child of children(app, id)) readDatabase(st, dbFile(app, child), false);
}

// Counts Antigravity tokens. The numbers come from the conversation database; the transcript is a second source to cross-check each call.
// Legacy conversations (encrypted conversations/*.pb, overview.txt logs) record tokens nowhere readable: only their number is counted.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { antigravityCost, nameOfCall, priced, readConversation, sqlite } from './antigravity.mjs';
import { antigravityKey, classifyAntigravity } from './readers.mjs';
import { t } from './i18n.mjs';
import { addTo, readLines } from './usage-files.mjs';

const APPS = ['antigravity', 'antigravity-cli', 'antigravity-ide'];
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

// One entry per (app, conversation), gathering every related file.
function conversations(root) {
  return APPS.flatMap((app) => {
    const dir = path.join(root, app);
    const stored = list(path.join(dir, 'conversations'));
    const ids = new Set([...list(path.join(dir, 'brain')), ...stored.filter((f) => /^[^.].*\.(db|pb)$/.test(f)).map((f) => f.slice(0, -3))]);
    return [...ids].map((id) => {
      const logs = path.join(dir, 'brain', id, '.system_generated', 'logs');
      const file = (f) => (fs.existsSync(f) ? f : null);
      return {
        id,
        db: file(path.join(dir, 'conversations', `${id}.db`)),
        transcript: file(path.join(logs, 'transcript.jsonl')),
        overview: file(path.join(logs, 'overview.txt')),
        encrypted: file(path.join(dir, 'conversations', `${id}.pb`)),
      };
    }).filter((c) => c.db || c.transcript || c.overview || c.encrypted);
  });
}

const combo = (input, cacheRead, output) => `${input}|${cacheRead}|${output}`;
const percent = (a, b) => (b ? `${(((a - b) / b) * 100).toFixed(3)}%` : '0%');

export function antigravityUsage({ root = process.env.GEMINI_HOME || path.join(os.homedir(), '.gemini'), since = 0 } = {}) {
  const found = conversations(root)
    .filter((c) => Math.max(mtime(c.db), mtime(`${c.db}-wal`), mtime(c.transcript), mtime(c.overview), mtime(c.encrypted)) >= since);
  const res = { files: 0, read: 0, badLines: 0, unreadable: [] };
  const readFile = (file) => {
    res.files++;
    try {
      const { rows, bad } = readLines(file);
      res.read++;
      res.badLines += bad;
      return rows;
    } catch (e) { res.unreadable.push({ file, reason: e.message }); return []; }
  };

  // Read every database first: the display name of a model code may only be recorded in another conversation.
  const names = {};
  const dbs = new Map();
  for (const c of found) {
    if (!c.db) continue;
    res.files++;
    const r = readConversation(c.db);
    if (!r) { res.unreadable.push({ file: c.db, reason: sqlite() ? t('agUsage.dbUnreadable') : t('agUsage.needNode') }); continue; }
    res.read++;
    Object.assign(names, r.names);
    dbs.set(c, r.calls);
  }

  const models = {};
  const forms = {};
  const seen = new Set(); // the app keeps a copy of the IDE's conversation: each call is counted once
  const check = {
    conversations: new Set(), withDatabase: new Set(), legacyNoTokens: new Set(), noUsage: new Set(),
    compared: new Set(), transcriptOnly: new Set(), databaseOnly: new Set(), mismatchedConversations: new Set(),
    lines: 0, matched: 0, rewritten: 0, unexplained: 0, callsOnlyInDatabase: 0,
  };
  const drift = { input: [0, 0], cacheRead: [0, 0], output: [0, 0] };
  const label = (name) => priced(name)?.model ?? name;

  for (const c of found) {
    check.conversations.add(c.id);
    const calls = dbs.get(c);
    if (calls) check.withDatabase.add(c.id);
    for (const call of calls ?? []) {
      if (seen.has(call.key)) continue;
      seen.add(call.key);
      const name = nameOfCall(call, names);
      addTo(models, label(name) ?? t('agUsage.unnamed', { model: call.model ?? '?' }), call.input, call.cacheRead, call.output, antigravityCost({ ...call, name }));
    }

    const log = c.transcript ?? c.overview;
    const rows = new Map();
    const steps = new Map(); // step_index → the different contents that carried that number (usage, or line form)
    for (const j of log ? readFile(log) : []) {
      const x = classifyAntigravity(j);
      steps.set(j.step_index, (steps.get(j.step_index) ?? new Set()).add(x.read ? antigravityKey(j) : x.form));
      const f = (forms[x.form] ??= { read: 0, skipped: 0, known: x.known });
      f[x.read ? 'read' : 'skipped']++;
      if (!x.read) { f.reason = x.reason; continue; }
      const key = antigravityKey(j);
      rows.set(key, { ...rows.get(key), ...j }); // the same call written again: keep fields the later copy lacks
    }

    if (!calls) {
      // No database: only the transcript numbers remain, nothing to cross-check against.
      if (rows.size) check.transcriptOnly.add(c.id);
      else if (c.encrypted || c.overview) check.legacyNoTokens.add(c.id);
      else check.noUsage.add(c.id);
      let model;
      for (const [key, j] of rows) {
        model = j.model ?? model;
        if (seen.has(`${c.id}|${key}`)) continue;
        seen.add(`${c.id}|${key}`);
        addTo(models, model, j.input_tokens, j.cache_read_tokens || 0, j.output_tokens || 0, null);
      }
      continue;
    }
    if (!rows.size) { (calls.length ? check.databaseOnly : check.noUsage).add(c.id); continue; }

    check.compared.add(c.id);
    const pool = new Map();
    for (const call of calls) {
      const k = combo(call.input, call.cacheRead, call.output);
      pool.set(k, [...(pool.get(k) ?? []), call]);
    }
    let used = 0;
    for (const j of rows.values()) {
      check.lines++;
      const input = j.input_tokens, cacheRead = j.cache_read_tokens || 0, output = j.output_tokens || 0;
      const hit = pool.get(combo(input, cacheRead, output))?.pop();
      if (hit) {
        used++;
        check.matched++;
        for (const [field, a, b] of [['input', hit.input, input], ['cacheRead', hit.cacheRead, cacheRead], ['output', hit.output, output]]) {
          drift[field][0] += a;
          drift[field][1] += b;
        }
      } else if (steps.get(j.step_index).size > 1) {
        // A step that was written again (turn redone, rewound): the transcript keeps the old copy, the database does not. The tokens were still used.
        check.rewritten++;
        const key = `${c.id}|${antigravityKey(j)}`;
        if (!seen.has(key)) { seen.add(key); addTo(models, label(j.model), input, cacheRead, output, null); }
      } else {
        check.unexplained++;
        check.mismatchedConversations.add(c.id);
      }
    }
    check.callsOnlyInDatabase += calls.length - used;
  }

  const counts = Object.fromEntries(Object.entries(check).map(([key, v]) => [key, v instanceof Set ? v.size : v]));
  return {
    tool: 'antigravity', ...res, models,
    check: {
      ...counts,
      unknownForms: Object.values(forms).filter((f) => !f.known).length,
      drift: Object.fromEntries(Object.entries(drift).map(([key, [a, b]]) => [key, percent(a, b)])),
      forms,
    },
  };
}

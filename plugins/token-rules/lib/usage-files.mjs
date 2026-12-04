// Reads log files and accumulates per model, shared by the checkers.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { t } from './i18n.mjs';

export const walk = (dir, out = []) => {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};

export function readLines(file) {
  let buf = fs.readFileSync(file);
  if (file.endsWith('.zst')) {
    if (!zlib.zstdDecompressSync) throw new Error(t('usageFiles.needNode'));
    buf = zlib.zstdDecompressSync(buf);
  }
  let bad = 0;
  const rows = [];
  for (const line of buf.toString('utf8').split('\n')) {
    if (!line) continue;
    try { rows.push(JSON.parse(line)); } catch { bad++; }
  }
  if (!rows.length && bad) throw new Error(t('usageFiles.noJsonLines'));
  return { rows, bad };
}

function totals() {
  return { calls: 0, input: 0, cacheRead: 0, output: 0, cost: null };
}
export function addTo(models, model, input, cacheRead, output, cost) {
  const m = (models[model ?? t('usageFiles.noModel')] ??= totals());
  m.calls++;
  m.input += input;
  m.cacheRead += cacheRead;
  m.output += output;
  if (cost != null) m.cost = (m.cost ?? 0) + cost;
}


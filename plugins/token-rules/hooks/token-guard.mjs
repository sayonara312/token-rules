#!/usr/bin/env node
// token-guard: hook UserPromptSubmit cho R1 (một session, một kết quả) và R2 (Sonnet làm, Opus nghĩ).
// Đọc transcript theo kiểu cộng dồn (chỉ phần mới từ lần trước), tính $ quy đổi + context hiện tại,
// rồi nhắc đúng một lần mỗi khi tình hình xấu thêm một bậc. Không bao giờ chặn prompt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { callCost } from '../lib/audit.mjs';
import { thresholds } from '../lib/config.mjs';

const OPUS_MIN_CALLS = 20;
const STATE_DIR = process.env.TOKEN_GUARD_STATE_DIR || path.join(os.tmpdir(), 'token-guard');

function readNew(file, st) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return; }
  try {
    const size = fs.fstatSync(fd).size;
    const f = (st.files[file] ??= { offset: 0, cost: 0, keys: [] });
    if (size < f.offset) Object.assign(f, { offset: 0, cost: 0, keys: [] }); // file bị ghi lại
    if (size === f.offset) return;
    const buf = Buffer.alloc(size - f.offset);
    fs.readSync(fd, buf, 0, buf.length, f.offset);
    const text = buf.toString('utf8');
    const end = text.lastIndexOf('\n');
    if (end < 0) return;
    f.offset += Buffer.byteLength(text.slice(0, end + 1));
    for (const line of text.slice(0, end).split('\n')) {
      if (!line.includes('"usage"')) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      const m = j.message;
      if (!m?.usage) continue;
      const key = `${m.id ?? ''}|${j.requestId ?? ''}`;
      if (f.keys.includes(key)) continue;
      f.keys.push(key);
      if (f.keys.length > 50) f.keys.shift();
      const c = callCost(m.model, m.usage);
      if (!c) continue;
      f.cost += c.cost;
      if (f.main) { st.ctx = c.ctx; st.model = m.model; st.mainCalls = (st.mainCalls || 0) + 1; }
    }
  } finally { fs.closeSync(fd); }
}

export function check(input, stateDir = STATE_DIR, T = thresholds()) {
  const { session_id: sid, transcript_path: tp } = input;
  if (!sid || !tp) return null;
  fs.mkdirSync(stateDir, { recursive: true });
  const sf = path.join(stateDir, `${sid}.json`);
  let st;
  try { st = JSON.parse(fs.readFileSync(sf, 'utf8')); } catch { st = { files: {}, level: 0, r2: false }; }
  (st.files[tp] ??= { offset: 0, cost: 0, keys: [] }).main = true;
  readNew(tp, st);
  const subDir = path.join(tp.replace(/\.jsonl$/, ''), 'subagents');
  if (fs.existsSync(subDir)) for (const f of fs.readdirSync(subDir)) if (f.endsWith('.jsonl')) readNew(path.join(subDir, f), st);
  const cost = Object.values(st.files).reduce((a, f) => a + f.cost, 0);
  const ctx = st.ctx || 0;
  // Bậc: mỗi lần đủ một ngân sách là một bậc; context chạm mốc nhắc = bậc 1, mốc cứng = bậc 2.
  const level = Math.max(Math.floor(cost / T.budget), ctx >= T.ctxHard ? 2 : ctx >= T.ctxWarn ? 1 : 0);
  const notes = [];
  const user = [];
  if (level > st.level) {
    st.level = level;
    const s = `session ~$${cost.toFixed(0)} quy đổi, context ~${Math.round(ctx / 1e3)}K`;
    notes.push(`token-guard R1: ${s}. Chốt kết quả đang làm, ghi bàn giao ra file (đã làm, còn gì, file đang sửa) và đề xuất người dùng mở session mới cho phần còn lại. Nói việc này ở đầu câu trả lời, 1 dòng, rồi mới làm tiếp yêu cầu.`);
    user.push(`⚠ ${s}: nên chốt và mở session mới.`);
  }
  if (!st.r2 && /opus/.test(st.model || '') && (st.mainCalls || 0) >= OPUS_MIN_CALLS) {
    st.r2 = true;
    notes.push('token-guard R2: session chính đang chạy Opus. Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng chuyển `/model sonnet` (hoặc chọn Sonnet trong app).');
    user.push('⚠ Session đang chạy Opus: phần triển khai nên dùng Sonnet.');
  }
  fs.writeFileSync(sf, JSON.stringify(st));
  if (!notes.length) return null;
  return { systemMessage: user.join(' '), hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notes.join('\n') } };
}

// Máy còn đăng ký bản token-guard cũ trong settings.json thì bản của plugin im, tránh nhắc 2 lần.
function userHookRegistered() {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try { return /\.claude[\\/]+hooks[\\/]+token-guard\.mjs/.test(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')); } catch { return false; }
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const out = userHookRegistered() ? null : check(JSON.parse(raw));
    if (out) process.stdout.write(JSON.stringify(out));
  } catch { /* hook không bao giờ làm hỏng prompt */ }
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

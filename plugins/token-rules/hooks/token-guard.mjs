#!/usr/bin/env node
// token-guard: hook UserPromptSubmit (Claude Code và Codex) cho R1 (một session, một kết quả) và R2 (model rẻ để làm).
// Tính $ quy đổi + context hiện tại rồi nhắc đúng một lần mỗi khi tình hình xấu thêm một bậc. Không bao giờ chặn prompt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { thresholds } from '../lib/config.mjs';
import { STATE_DIR, loadState, readNew, evaluate } from '../lib/guard.mjs';
import { claudeLine, codexLine } from '../lib/readers.mjs';
import { R2, isCodex } from '../lib/tools.mjs';

export function check(input, stateDir = STATE_DIR, T = thresholds(), env = process.env) {
  const { session_id: sid, transcript_path: tp } = input;
  if (!sid || !tp) return null;
  const codex = isCodex(input, env);
  const { st, save } = loadState(sid, stateDir);
  readNew(tp, st, codex ? codexLine : claudeLine, true);
  if (!codex) {
    const subDir = path.join(tp.replace(/\.jsonl$/, ''), 'subagents');
    if (fs.existsSync(subDir)) for (const f of fs.readdirSync(subDir)) if (f.endsWith('.jsonl')) readNew(path.join(subDir, f), st, claudeLine);
  }
  const hit = evaluate(st, T, codex ? { r2: R2.codex } : { showZeroCost: true, r2: R2.claude });
  save();
  if (!hit) return null;
  return { systemMessage: hit.user, hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: hit.note } };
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
    const input = JSON.parse(raw.replace(/^\uFEFF/, ''));
    const out = !isCodex(input) && userHookRegistered() ? null : check(input);
    if (out) process.stdout.write(JSON.stringify(out));
  } catch { /* hook không bao giờ làm hỏng prompt */ }
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

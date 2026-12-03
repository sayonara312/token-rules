#!/usr/bin/env node
// SessionStart: nạp R1/R2 vào context. Bỏ qua khi ~/.claude/CLAUDE.md đã có bản riêng (tránh nạp 2 lần)
// hoặc khi resume (transcript đã có sẵn). Không bao giờ chặn.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { thresholds, k } from '../lib/config.mjs';

const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
try {
  const input = raw.trim() ? JSON.parse(raw) : {};
  let own = '';
  try { own = fs.readFileSync(path.join(home, 'CLAUDE.md'), 'utf8'); } catch { /* máy mới */ }
  if (input.source !== 'resume' && !own.includes('R1. Một session, một kết quả')) {
    const T = thresholds();
    const rules = fs.readFileSync(path.join(import.meta.dirname, '..', 'rules.md'), 'utf8')
      .replaceAll('{{BUDGET}}', `$${T.budget}`).replaceAll('{{CTX_WARN}}', k(T.ctxWarn));
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: rules } }));
  }
} catch { /* hook không làm hỏng session */ }

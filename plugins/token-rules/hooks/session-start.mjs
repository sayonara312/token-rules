#!/usr/bin/env node
// SessionStart (Claude Code, Codex, Cursor): nạp R1/R2 vào context. Bỏ qua khi người dùng đã có bản riêng
// (tránh nạp 2 lần) hoặc khi resume (transcript đã có sẵn). Không bao giờ chặn.
import { isCodex, isCursor, rulesText } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
try {
  const input = raw.trim() ? JSON.parse(raw.replace(/^\uFEFF/, '')) : {};
  const tool = isCursor(input) ? 'cursor' : isCodex(input) ? 'codex' : 'claude';
  const rules = input.source === 'resume' ? null : rulesText(tool);
  if (rules) {
    process.stdout.write(JSON.stringify(tool === 'cursor'
      ? { additional_context: rules }
      : { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: rules } }));
  }
} catch { /* hook không làm hỏng session */ }

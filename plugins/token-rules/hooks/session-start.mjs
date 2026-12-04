#!/usr/bin/env node
// SessionStart (Claude Code, Codex, Cursor): nạp R1/R2 vào context. Bỏ qua khi người dùng đã có bản riêng
// (tránh nạp 2 lần), khi tắt khoá "rules", hoặc khi resume (transcript đã có sẵn). Không bao giờ chặn.
import { loadSettings } from '../lib/config.mjs';
import { rulesText, toolOf } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
try {
  const input = raw.trim() ? JSON.parse(raw.replace(/^\uFEFF/, '')) : {};
  const tool = toolOf(input);
  const settings = loadSettings(input.cwd, process.env, tool);
  const rules = input.source === 'resume' || !settings.rules ? null : rulesText(tool, process.env, settings.thresholds);
  const out = {};
  if (settings.notes.length) out.systemMessage = settings.notes.join(' ');
  if (rules && tool === 'cursor') out.additional_context = rules;
  else if (rules) out.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: rules };
  if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
} catch { /* hook không làm hỏng session */ }

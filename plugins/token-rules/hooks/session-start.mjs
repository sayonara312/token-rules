#!/usr/bin/env node
// SessionStart (Claude Code, Codex, Cursor).
// - Khoá "rules": nạp R1/R2, bỏ qua khi người dùng đã có bản riêng (tránh nạp 2 lần).
// - Claude Code, khoá "routing": nạp thêm khối "Giao việc"; routing, showModel hoặc nudge bật thì hiện dòng trạng thái.
// - File dự án tắt rules/guard hoặc nâng mốc: một dòng cho người dùng thấy (Claude Code, Codex), không vào context.
// Resume không nạp lại (transcript đã có sẵn). Không bao giờ chặn.
import path from 'node:path';
import { loadSettings, PROJECT_FILES } from '../lib/config.mjs';
import { routingSection } from '../lib/session.mjs';
import { rulesText, toolOf } from '../lib/tools.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let tool = 'claude';
const out = {};
try {
  const input = raw.trim() ? JSON.parse(raw.replace(/^﻿/, '')) : {};
  tool = toolOf(input);
  const settings = loadSettings(input.cwd, process.env, tool);
  const startup = input.source !== 'resume';
  const parts = [];
  const messages = [];
  if (startup && settings.rules) parts.push(rulesText(tool, process.env, settings.thresholds, { guard: settings.guard }));
  if (tool === 'claude') {
    if (settings.routing || settings.showModel || settings.nudge) {
      const section = routingSection(input.cwd || process.cwd());
      messages.push(section.status);
      if (startup && settings.routing) parts.push(section.context);
    }
    messages.push(...settings.errors.map((e) => `⚠ ${path.basename(e.split(' hỏng JSON')[0])} hỏng JSON (bỏ qua)`), ...settings.notes);
  }
  // Cursor không có trường báo riêng cho người dùng ở sessionStart. Chỉ file tên mới đổi được các khoá này.
  if (tool !== 'cursor' && settings.projectChanges.length) {
    messages.push(`⚠ token-rules: .claude/${PROJECT_FILES[0]} của dự án đổi: ${settings.projectChanges.join(', ')}`);
  }
  const context = parts.filter(Boolean).join('\n\n');
  if (messages.length) out.systemMessage = messages.join(' · ');
  if (context && tool === 'cursor') out.additional_context = context;
  else if (context) out.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: context };
} catch (err) {
  // Hook không làm hỏng session; chỉ báo cho người dùng Claude Code.
  if (tool === 'claude') out.systemMessage = `token-rules SessionStart lỗi: ${err.message} → chạy /token-rules:doctor`;
}
if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));

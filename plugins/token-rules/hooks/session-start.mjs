#!/usr/bin/env node
// SessionStart (Claude Code, Codex, Cursor).
// - "rules" key: loads R1/R2, skipped when the user already has their own copy (avoids loading twice).
// - Claude Code, "routing" key: also loads the delegation block; when routing, showModel or nudge is on, shows a status line.
// - A project file that turns off rules/guard or raises a threshold: one line for the user (Claude Code, Codex), not added to context.
// Resume does not load again (the transcript already has it). Never blocks.
import path from 'node:path';
import { loadSettings, PROJECT_FILES } from '../lib/config.mjs';
import { t } from '../lib/i18n.mjs';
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
    messages.push(...settings.errorFiles.map((file) => t('sessionStart.badJson', { file: path.basename(file) })), ...settings.notes);
  }
  // Cursor has no separate field for the user at sessionStart. Only the new-name file can change these keys.
  if (tool !== 'cursor' && settings.projectChanges.length) {
    messages.push(t('sessionStart.projectChanged', { file: PROJECT_FILES[0], changes: settings.projectChanges.join(', ') }));
  }
  const context = parts.filter(Boolean).join('\n\n');
  if (messages.length) out.systemMessage = messages.join(' · ');
  if (context && tool === 'cursor') out.additional_context = context;
  else if (context) out.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: context };
} catch (err) {
  // The hook never breaks the session; it only informs Claude Code users.
  if (tool === 'claude') out.systemMessage = t('sessionStart.error', { message: err.message });
}
if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));

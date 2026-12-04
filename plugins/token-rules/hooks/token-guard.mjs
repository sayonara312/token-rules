#!/usr/bin/env node
// token-guard: UserPromptSubmit hook (Claude Code and Codex) for R1 (one session, one outcome) and R2 (a cheaper model does the work).
// Computes the $ equivalent + current context, then reminds exactly once each time things get one level worse. Never blocks a prompt.
// Claude Code only: a prompt sent after the prompt cache expired on a large context gets one line, shown to the user alone.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSettings, settingsRegisters, thresholds } from '../lib/config.mjs';
import { STATE_DIR, loadState, readNew, evaluate, coldCache } from '../lib/guard.mjs';
import { claudeLine, codexLine } from '../lib/readers.mjs';
import { R2, isCodex, toolOf } from '../lib/tools.mjs';

export function check(input, stateDir = STATE_DIR, T = thresholds(), env = process.env, now = Date.now()) {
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
  const cold = coldCache(st, now);
  save();
  if (!hit) return cold ? { systemMessage: cold } : null;
  return {
    systemMessage: [cold, hit.user].filter(Boolean).join(' '),
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: hit.note },
  };
}

// When the machine still registers an old token-guard in settings.json, the plugin's copy stays silent, to avoid reminding twice.
const USER_HOOK = /\.claude[\\/]+hooks[\\/]+token-guard\.mjs/;

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const input = JSON.parse(raw.replace(/^\uFEFF/, ''));
    const settings = loadSettings(input.cwd, process.env, toolOf(input));
    const silent = !settings.guard || (!isCodex(input) && settingsRegisters(USER_HOOK));
    const out = silent ? null : check(input, STATE_DIR, settings.thresholds);
    if (out) process.stdout.write(JSON.stringify(out));
  } catch { /* the hook never breaks a prompt */ }
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

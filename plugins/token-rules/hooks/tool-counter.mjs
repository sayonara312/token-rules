// PostToolUse hook: count what the MAIN session does by itself in the current user turn (files edited,
// searches/reads) and, when an expensive model (opus/fable) crosses the threshold without ever delegating,
// remind it once per kind per turn to hand the work to the cheaper subagent tier.
// State: <stateDir>/<session_id>.json, reset when prompt_id changes. Calls made inside subagents are ignored.
// Reminder only: never blocks; on any problem it prints {} and exits 0.
import { readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, loadRouting, modelFamily, lastMainModel, stateDir, turnStatePath, overThreshold } from '../lib/routing.mjs';
import { claudeFeature } from '../lib/tools.mjs';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SEARCH_TOOLS = new Set(['Grep', 'Glob', 'Read']);
const DELEGATE_TOOLS = new Set(['Agent', 'Task']);
const WEEK_MS = 7 * 24 * 3600 * 1000;

function cleanOld() {
  try {
    const dir = stateDir();
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      try { if (Date.now() - statSync(p).mtimeMs > WEEK_MS) unlinkSync(p); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

function main(raw) {
  const input = raw.trim() ? JSON.parse(raw) : {};
  if (input.agent_id) return null; // inside a subagent: not the main session's own work
  const tool = input.tool_name;
  const isEdit = EDIT_TOOLS.has(tool);
  const isSearch = SEARCH_TOOLS.has(tool);
  const isDelegate = DELEGATE_TOOLS.has(tool);
  if ((!isEdit && !isSearch && !isDelegate) || !claudeFeature(input, 'nudge')) return null;

  const promptId = input.prompt_id ?? null;
  const path = turnStatePath(input.session_id);
  let state = null;
  try { state = JSON.parse(readFileSync(path, 'utf8')); } catch { state = null; }
  if (!state || (state.prompt_id ?? null) !== promptId) {
    state = { prompt_id: promptId, edits: [], searches: 0, delegated: false, nudged: { edit: false, search: false } };
    cleanOld();
  }
  state.nudged ||= { edit: false, search: false };

  if (isDelegate) state.delegated = true;
  if (isEdit) {
    const f = input.tool_input?.file_path || input.tool_input?.notebook_path;
    if (f && !state.edits.includes(f)) state.edits.push(f);
  }
  if (isSearch) state.searches += 1;

  const msgs = [];
  if (!state.delegated) {
    const routing = loadRouting();
    // Parse the transcript (can be several MB) once per turn, not on every tool call.
    if (state.model === undefined) state.model = lastMainModel(input.transcript_path);
    const model = state.model;
    if (model && routing.expensiveMainModels.includes(modelFamily(model))) {
      const cfg = loadConfig(input.cwd);
      const over = overThreshold(state, cfg);
      if (over.edit && !state.nudged.edit) {
        state.nudged.edit = true;
        msgs.push(`token-rules: phiên chính (${model}) đã tự sửa ${state.edits.length} file trong lượt này. Việc code theo brief nên giao \`token-rules:implementer\` (model ${cfg.tiers.mid}).`);
      }
      if (over.search && !state.nudged.search) {
        state.nudged.search = true;
        msgs.push(`token-rules: phiên chính (${model}) đã tự tìm/đọc ${state.searches} lần trong lượt này. Việc tìm code, đọc log nên giao \`token-rules:code-finder\` (model ${cfg.tiers.cheap}).`);
      }
    }
  }
  try { writeFileSync(path, JSON.stringify(state)); } catch { /* keep the reminder even if state cannot be saved */ }
  return msgs.length ? msgs.join(' ') : null;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let text = null;
  try { text = main(raw); } catch { text = null; }
  process.stdout.write(text
    ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } })
    : '{}');
});

// UserPromptSubmit hook: tell the main model which model and effort this session is running,
// so the "→ [...]" line can state them. Reads the last assistant entry in the session transcript
// (message.model + perTurnEffort/effort). First turn of a session has none yet → says so.
// Also classifies the prompt (deep/standard/light keywords in config/routing.json) and, when the main model
// does not match the tier, adds a tier-hint line with the model + effort from routeFor (config/routing.json
// taskRouting). Without a tier hint, a non-default route (e.g. "rename" -> light tier, effort low) adds an effort-hint line.
// Reminder only.
// The model/effort line is added only when it changes, when there is a hint, or after a compaction (the old line may be gone), and again
// every REPEAT_EVERY prompts: a rewind can drop the line without leaving a mark.
// Never blocks the prompt; on any problem it adds nothing and exits 0.
import { readFileSync } from 'node:fs';
import { t, tAll } from '../lib/i18n.mjs';
import { loadConfig, loadRouting, isExpensive, tierOfModel, classifyDetail, excludedBy, routeFor } from '../lib/routing.mjs';
import { claudeFeature } from '../lib/tools.mjs';
import { loadState } from '../lib/guard.mjs';
import { MODELS } from '../lib/models.mjs';

const TIER_AGENT = { light: 'code-finder', standard: 'implementer' };
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const TIERS = MODELS.tiers;
const REPEAT_EVERY = 10;
const label = (r) => `${r.model}, effort ${r.effort}`;

function tierHint(input, model) {
  const routing = loadRouting();
  const found = classifyDetail(input.prompt, routing.taskKeywords);
  if (!found) return null;
  const { tier, keyword } = found;
  const cfg = loadConfig(input.cwd);
  if (isExpensive(model, routing) && TIER_AGENT[tier]) {
    const agent = TIER_AGENT[tier];
    return t('modelContext.tierCheap', { tier: t(`modelContext.tier.${tier}`), keyword, agent, route: label(routeFor(agent, input.prompt, cfg, routing)), model });
  }
  if (['light', 'standard'].includes(tierOfModel(model)) && tier === 'deep') {
    const a = routeFor('architect', input.prompt, cfg, routing);
    const r = routeFor('reviewer', input.prompt, cfg, routing);
    const who = label(a) === label(r)
      ? `\`token-rules:architect\`/\`reviewer\` (${label(a)})`
      : `\`token-rules:architect\` (${label(a)}) / \`reviewer\` (${label(r)})`;
    return t('modelContext.tierDeep', { keyword, who });
  }
  return null;
}

// Heavier = higher effort, then higher tier.
const weight = (r) => LEVELS.indexOf(r.effort) * 10 + TIERS.indexOf(r.tier);

// No tier hint, but the task text picks a non-default route for the agent that would take it
// -> tell which model/effort to pass. Neutral prompts, and research/web prompts (exclude list), add nothing.
function effortHint(input) {
  const routing = loadRouting();
  if (excludedBy(input.prompt, routing.taskKeywords)) return null;
  const tier = classifyDetail(input.prompt, routing.taskKeywords)?.tier;
  // A prompt about reviewing goes to reviewer first, even when its keywords are "strong" ones like "security".
  const isReview = new RegExp(`(?<![\\p{L}])(${tAll('modelContext.reviewWords').join('|')})(?![\\p{L}])`, 'iu').test(String(input.prompt || ''));
  const strongOrder = isReview ? ['reviewer', 'architect'] : ['architect', 'reviewer'];
  const agents = tier === 'light' ? ['code-finder'] : tier === 'standard' ? ['implementer']
    : tier === 'deep' ? strongOrder
    : isReview ? ['reviewer', 'implementer', 'architect'] : ['implementer', 'reviewer', 'architect'];
  const cfg = loadConfig(input.cwd);
  for (const agent of agents) {
    const r = routeFor(agent, input.prompt, cfg, routing);
    const d = routeFor(agent, '', cfg, routing);
    if (!r || !d || (r.model === d.model && r.effort === d.effort)) continue;
    return t('modelContext.effort', { agent, route: label(r), kind: t(weight(r) < weight(d) ? 'modelContext.minor' : 'modelContext.hard'), reason: r.reason });
  }
  return null;
}

// True when this exact model/effort was already given to the session and no compaction happened since.
// Without a session id or a writable state folder the line is added every time.
function alreadyTold(sid, key, compacts) {
  if (!sid) return false;
  try {
    // Its own file: token-guard runs on the same prompt, in parallel.
    const { st, save } = loadState(`${sid}.model`);
    const told = st.key === key && st.compacts === compacts && st.quiet < REPEAT_EVERY - 1;
    Object.assign(st, { key, compacts, quiet: told ? st.quiet + 1 : 0 });
    save();
    return told;
  } catch { return false; }
}

function main(raw) {
  const input = JSON.parse(raw);
  const file = input.transcript_path;
  if (!file || !claudeFeature(input, 'routing')) return null;
  let model = null;
  let effort = null;
  let compacts = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.includes('"compact_boundary"')) {
      try { if (JSON.parse(line).subtype === 'compact_boundary') compacts++; } catch { /* corrupt line */ }
    }
    if (!line.includes('"type":"assistant"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type !== 'assistant' || entry.isSidechain) continue;
    const m = entry.message?.model;
    if (m && m !== '<synthetic>') model = m;
    effort = entry.perTurnEffort || entry.effort || effort;
  }
  let hint = null;
  try { if (model) hint = tierHint(input, model) || effortHint(input); } catch { /* the hint is optional */ }
  const told = alreadyTold(input.session_id, model ? `${model}|${effort ?? '?'}` : '', compacts);
  if (told && !hint) return null;
  const text = model ? t('modelContext.current', { model, effort: effort ?? '?' }) : t('modelContext.noModel');
  return hint ? `${text}\n${hint}` : text;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let text = null;
  try { text = main(raw); } catch { text = null; }
  process.stdout.write(text
    ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text } })
    : '{}');
});

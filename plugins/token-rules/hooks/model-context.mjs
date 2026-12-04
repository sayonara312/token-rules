// UserPromptSubmit hook: tell the main model which model and effort this session is running,
// so the "→ [...]" line can state them. Reads the last assistant entry in the session transcript
// (message.model + perTurnEffort/effort). First turn of a session has none yet → says so.
// Also classifies the prompt (deep/standard/light keywords in config/routing.json) and, when the main model
// does not match the tier, adds a "Gợi ý tầng" line with the model + effort from routeFor (config/routing.json
// taskRouting). Without a tier hint, a non-default route (e.g. "đổi tên" -> light tier, effort low) adds a "Gợi ý effort" line.
// Reminder only.
// Never blocks the prompt; on any problem it adds nothing and exits 0.
import { readFileSync } from 'node:fs';
import { loadConfig, loadRouting, isExpensive, tierOfModel, classifyDetail, excludedBy, routeFor } from '../lib/routing.mjs';
import { claudeFeature } from '../lib/tools.mjs';
import { MODELS } from '../lib/models.mjs';

const TIER_LABEL = { light: 'rẻ', standard: 'vừa' };
const TIER_AGENT = { light: 'code-finder', standard: 'implementer' };
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const TIERS = Object.keys(MODELS.tierNames);
const label = (r) => `${r.model}, effort ${r.effort}`;

function tierHint(input, model) {
  const routing = loadRouting();
  const found = classifyDetail(input.prompt, routing.taskKeywords);
  if (!found) return null;
  const { tier, keyword } = found;
  const cfg = loadConfig(input.cwd);
  if (isExpensive(model, routing) && TIER_AGENT[tier]) {
    const agent = TIER_AGENT[tier];
    return `Gợi ý tầng: việc này thuộc tầng ${TIER_LABEL[tier]} (khớp: "${keyword}") → giao \`token-rules:${agent}\` (${label(routeFor(agent, input.prompt, cfg, routing))}), đừng tự làm bằng ${model}.`;
  }
  if (['light', 'standard'].includes(tierOfModel(model)) && tier === 'deep') {
    const a = routeFor('architect', input.prompt, cfg, routing);
    const r = routeFor('reviewer', input.prompt, cfg, routing);
    const who = label(a) === label(r)
      ? `\`token-rules:architect\`/\`reviewer\` (${label(a)})`
      : `\`token-rules:architect\` (${label(a)}) / \`reviewer\` (${label(r)})`;
    return `Gợi ý tầng: việc thuộc tầng mạnh (khớp: "${keyword}") → giao ${who} hoặc mở session riêng kèm bàn giao.`;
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
  // A prompt about reviewing goes to reviewer first, even when its keywords are "strong" ones like "bảo mật".
  const isReview = /(?<![\p{L}])(review|duyệt|kiểm tra code|audit)(?![\p{L}])/iu.test(String(input.prompt || ''));
  const strongOrder = isReview ? ['reviewer', 'architect'] : ['architect', 'reviewer'];
  const agents = tier === 'light' ? ['code-finder'] : tier === 'standard' ? ['implementer']
    : tier === 'deep' ? strongOrder
    : isReview ? ['reviewer', 'implementer', 'architect'] : ['implementer', 'reviewer', 'architect'];
  const cfg = loadConfig(input.cwd);
  for (const agent of agents) {
    const r = routeFor(agent, input.prompt, cfg, routing);
    const d = routeFor(agent, '', cfg, routing);
    if (!r || !d || (r.model === d.model && r.effort === d.effort)) continue;
    return `Gợi ý effort: nếu giao \`token-rules:${agent}\` thì dùng ${label(r)} (việc ${weight(r) < weight(d) ? 'vặt' : 'khó'}; ${r.reason}).`;
  }
  return null;
}

function main(raw) {
  const input = JSON.parse(raw);
  const file = input.transcript_path;
  if (!file || !claudeFeature(input, 'routing')) return null;
  let model = null;
  let effort = null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.includes('"type":"assistant"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type !== 'assistant' || entry.isSidechain) continue;
    const m = entry.message?.model;
    if (m && m !== '<synthetic>') model = m;
    effort = entry.perTurnEffort || entry.effort || effort;
  }
  if (!model) return 'Model/effort phiên chính: chưa có lượt trước để đọc → ghi "effort ?" ở lượt này.';
  let text = `Model/effort phiên chính (đọc từ lượt trả lời gần nhất trong transcript): ${model} · effort ${effort ?? '?'}. Dùng đúng giá trị này trong dòng "→ [...]".`;
  try {
    const hint = tierHint(input, model) || effortHint(input);
    if (hint) text += `\n${hint}`;
  } catch { /* the hint is optional */ }
  return text;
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

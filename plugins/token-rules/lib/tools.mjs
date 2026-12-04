// Những gì khác nhau giữa các công cụ: nhận diện, câu nhắc R2, và nơi người dùng có thể đã chép sẵn luật.
// Chữ luật nằm ở rules/source.md; tên model được điền từ models.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { thresholds, loadSettings } from './config.mjs';
import { MODELS, familyOf, r2Pattern } from './models.mjs';
import { render, ruleVars, nameFor } from './rules.mjs';

// `test` quyết định có nhắc không, `message(model)` trả câu nhắc cho đúng model đang chạy.
const r2 = (tool, message) => ({ test: r2Pattern(tool), message: (model) => message(familyOf(tool, model)) });

export const R2 = {
  claude: r2('claude', (now) => ({
    note: `token-guard R2: session chính đang chạy ${now.name}. Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng mở session mới chạy ${nameFor('claude', 'standard')} kèm bàn giao (không đổi model giữa session).`,
    user: `⚠ Session đang chạy ${now.name}: phần triển khai nên dùng ${nameFor('claude', 'standard')}, ở session mới kèm bàn giao.`,
  })),
  codex: r2('codex', (now) => ({
    note: `token-guard R2: session đang chạy model bậc ${MODELS.tierNames[now.tier]} (${now.name}). Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng mở session mới chạy ${nameFor('codex', 'standard')} kèm bàn giao.`,
    user: `⚠ Session đang chạy ${now.name}: phần triển khai nên dùng ${nameFor('codex', 'standard')}, ở session mới kèm bàn giao.`,
  })),
  antigravity: r2('antigravity', () => ({
    note: 'token-guard R2: session đang chạy model bậc Sâu trở lên. Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng mở session mới chạy model bậc Chuẩn kèm bàn giao.',
    user: '⚠ Session đang chạy model đắt: phần triển khai nên dùng model bậc Chuẩn, ở session mới kèm bàn giao.',
  })),
};

// Codex dùng chung hooks/hooks.json với Claude Code, nên phải nhận diện lúc chạy. Tên file transcript quyết định;
// PLUGIN_ROOT là tên biến quá chung, chỉ dùng khi Codex không đưa transcript.
export const isCodex = (input, env = process.env) =>
  input.transcript_path
    ? /(^|[\\/])rollout-[^\\/]*\.jsonl$/.test(input.transcript_path)
    : Boolean(env.PLUGIN_ROOT) && !env.CLAUDECODE;

export const isCursor = (input) => input.cursor_version != null;

export const toolOf = (input, env = process.env) => (isCursor(input) ? 'cursor' : isCodex(input, env) ? 'codex' : 'claude');

// Hook chỉ dành cho Claude Code: im trong Codex (dùng chung hooks/hooks.json), Cursor, hoặc khi khoá đang tắt.
export const claudeFeature = (input, key, env = process.env) =>
  toolOf(input, env) === 'claude' && loadSettings(input.cwd, env)[key];

const RULE_MARK = 'R1. Một session, một kết quả';

function ruleFiles(tool, env) {
  const home = os.homedir();
  if (tool === 'claude') return [path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'CLAUDE.md')];
  if (tool === 'codex') {
    const dir = env.CODEX_HOME || path.join(home, '.codex');
    return ['AGENTS.override.md', 'AGENTS.md'].map((f) => path.join(dir, f));
  }
  if (tool === 'antigravity') {
    const dir = env.GEMINI_HOME || path.join(home, '.gemini');
    let extra = [];
    try { extra = fs.readdirSync(path.join(dir, 'config', 'rules')).map((f) => path.join(dir, 'config', 'rules', f)); } catch { /* không có */ }
    return [path.join(dir, 'GEMINI.md'), path.join(dir, 'AGENTS.md'), ...extra];
  }
  return [];
}

// Nội dung luật cần nạp, hoặc null nếu người dùng đã có bản riêng.
export function rulesText(tool, env = process.env, T = thresholds(env), { guard = true } = {}) {
  const has = (f) => { try { return fs.readFileSync(f, 'utf8').includes(RULE_MARK); } catch { return false; } };
  if (ruleFiles(tool, env).some(has)) return null;
  return render('session.rules', ruleVars({ tool, thresholds: T, guard }));
}

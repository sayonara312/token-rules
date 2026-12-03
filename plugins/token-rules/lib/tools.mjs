// Những gì khác nhau giữa các công cụ: nhận diện, câu nhắc R2, và nơi người dùng có thể đã chép sẵn luật.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { thresholds, k } from './config.mjs';

export const R2 = {
  claude: {
    test: /opus/,
    note: 'token-guard R2: session chính đang chạy Opus. Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng chuyển `/model sonnet` (hoặc chọn Sonnet trong app).',
    user: '⚠ Session đang chạy Opus: phần triển khai nên dùng Sonnet.',
  },
  codex: {
    test: /astra/,
    note: 'token-guard R2: session đang chạy model bậc Sâu (Astra). Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng đổi sang Sol bằng `/model`.',
    user: '⚠ Session đang chạy Astra: phần triển khai nên dùng Sol.',
  },
  antigravity: {
    // Orchestrator là bậc Chuẩn dù tên model lập kế hoạch có thể nằm trong tên log.
    test: /^(?!.*orchestrator).*(opus|fable|carbon|neon)/,
    note: 'token-guard R2: session đang chạy model bậc Sâu trở lên. Nếu việc còn lại chỉ là triển khai/test, nhắc người dùng 1 dòng đổi sang model bậc Chuẩn.',
    user: '⚠ Session đang chạy model đắt: phần triển khai nên dùng model bậc Chuẩn.',
  },
};

// Codex dùng chung hooks/hooks.json với Claude Code, nên phải nhận diện lúc chạy. Tên file transcript quyết định;
// PLUGIN_ROOT là tên biến quá chung, chỉ dùng khi Codex không đưa transcript.
export const isCodex = (input, env = process.env) =>
  input.transcript_path
    ? /(^|[\\/])rollout-[^\\/]*\.jsonl$/.test(input.transcript_path)
    : Boolean(env.PLUGIN_ROOT) && !env.CLAUDECODE;

export const isCursor = (input) => input.cursor_version != null;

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
export function rulesText(tool, env = process.env) {
  const has = (f) => { try { return fs.readFileSync(f, 'utf8').includes(RULE_MARK); } catch { return false; } };
  if (ruleFiles(tool, env).some(has)) return null;
  const T = thresholds(env);
  const name = tool === 'claude' ? 'rules.md' : 'rules-generic.md';
  return fs.readFileSync(path.join(import.meta.dirname, '..', name), 'utf8')
    .replaceAll('{{BUDGET}}', `$${T.budget}`).replaceAll('{{CTX_WARN}}', k(T.ctxWarn));
}

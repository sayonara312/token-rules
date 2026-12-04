// HOME tạm cho cả tiến trình test và tiến trình con: cấu hình thật của máy không được ảnh hưởng kết quả.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
for (const key of Object.keys(process.env)) {
  if (/^(TOKEN_RULES_|CLAUDE_PLUGIN_)/.test(key) || key === 'CLAUDECODE' || key === 'PLUGIN_ROOT') delete process.env[key];
}
Object.assign(process.env, {
  HOME: home, USERPROFILE: home,
  CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_HOME: path.join(home, '.codex'), GEMINI_HOME: path.join(home, '.gemini'),
});

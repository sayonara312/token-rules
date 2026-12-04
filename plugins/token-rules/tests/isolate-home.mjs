// Temporary HOME for the test process and its child processes: the machine's real configuration must not affect results.
// The suite asserts Vietnamese output, so it runs with TOKEN_RULES_LANG=vi (child processes inherit it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
for (const key of Object.keys(process.env)) {
  if (/^(TOKEN_RULES_|CLAUDE_PLUGIN_)/.test(key) || key === 'CLAUDECODE' || key === 'PLUGIN_ROOT') delete process.env[key];
}
Object.assign(process.env, {
  TOKEN_RULES_LANG: 'vi',
  HOME: home, USERPROFILE: home,
  CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_HOME: path.join(home, '.codex'), GEMINI_HOME: path.join(home, '.gemini'),
});

// What Claude Code loads before the first prompt, as far as files on disk show it: memory files and their
// @imports, the memory index, skill/command/agent descriptions, and declared MCP servers. Read-only.
// A source that cannot be measured is reported as null ("unmeasured"), never as 0.
// Loading rules: https://code.claude.com/docs/en/memory and /skills (read 2026-12-04).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activePlugins, claudeDir } from './config.mjs';

const CHARS_PER_TOKEN = 3.2; // the same estimate audit uses for tool results
const IMPORT_HOPS = 4;
const INDEX_LINES = 200;
const INDEX_BYTES = 25 * 1024;
const DESCRIPTION_CAP = 1536;

const homeOf = (env) => (process.platform === 'win32' ? env.USERPROFILE : env.HOME) || os.homedir();
const read = (file) => { try { return fs.readFileSync(file, 'utf8').replace(/^﻿/, ''); } catch { return null; } };
const json = (file) => { try { return JSON.parse(read(file)); } catch { return null; } };
const entries = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
// statSync follows symlinks and Windows junctions; the depth limit stops a link loop.
const isDir = (file) => { try { return fs.statSync(file).isDirectory(); } catch { return false; } };
const markdown = (dir, depth = 0) => entries(dir).flatMap((e) => {
  const full = path.join(dir, e.name);
  if (isDir(full)) return depth < 5 ? markdown(full, depth + 1) : [];
  return e.name.endsWith('.md') ? [full] : [];
});
const key = (file) => (process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file));

export const projectFolder = (dir) => path.resolve(dir).replace(/[^A-Za-z0-9]/g, '-');

function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const fields = {};
  let name = null;
  for (const line of block.split(/\r?\n/)) {
    const m = /^([\w-]+):\s*(.*)$/.exec(line);
    if (m) {
      name = m[1];
      fields[name] = /^[|>][+-]?$/.test(m[2]) ? '' : m[2].replace(/^(["'])(.*)\1$/, '$2');
    } else if (name) fields[name] = `${fields[name]} ${line.trim()}`.trim();
  }
  return fields;
}

// @path imports outside code spans and code blocks; relative to the importing file. Only existing files count.
function importsOf(text, file, env) {
  const prose = text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  return [...prose.matchAll(/(?<=^|\s)@((?:\\ |[^\s"'])+)/g)].map((m) => {
    const target = m[1].replace(/\\ /g, ' ').replace(/[.,;:)]+$/, '');
    return path.resolve(path.dirname(file), target.replace(/^~(?=[\\/])/, homeOf(env)));
  }).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}

// Memory files plus what they import, each counted once across all groups.
function withImports(files, seen, env, hop = 0) {
  return files.flatMap((file) => {
    if (seen.has(key(file))) return [];
    const text = read(file);
    if (text == null) return [];
    seen.add(key(file));
    const nested = hop < IMPORT_HOPS ? withImports(importsOf(text, file, env), seen, env, hop + 1) : [];
    return [{ file, chars: text.length }, ...nested];
  });
}

// A rule with "paths:" loads only when a matching file is touched.
const startRules = (dir) => markdown(dir).filter((f) => !('paths' in frontmatter(read(f) ?? '')));

// The folder and its parents, root first; stopAt (used by tests) ends the walk early.
const upwards = (dir, stopAt) => {
  const parent = path.dirname(dir);
  return parent === dir || (stopAt && key(dir) === key(stopAt)) ? [dir] : [...upwards(parent, stopAt), dir];
};

function projectMemory(cwd, userFile, env, stopAt) {
  const dirs = upwards(path.resolve(cwd), stopAt);
  const claude = dirs.flatMap((d) => ['CLAUDE.md', path.join('.claude', 'CLAUDE.md'), 'CLAUDE.local.md'].map((n) => path.join(d, n)))
    .filter((f) => key(f) !== key(userFile) && fs.existsSync(f));
  // AGENTS.md is read on its own only when no CLAUDE.md exists in the folder or above it.
  const files = claude.length ? claude : dirs.map((d) => path.join(d, 'AGENTS.md'));
  const own = path.join(cwd, '.claude', 'rules');
  return key(own) === key(path.join(claudeDir(env), 'rules')) ? files : [...files, ...startRules(own)];
}

// The memory folder is named after the git repository (a worktree shares its main repository's folder).
function repoRoot(cwd) {
  for (const dir of upwards(path.resolve(cwd)).reverse()) {
    const git = path.join(dir, '.git');
    if (!fs.existsSync(git)) continue;
    const main = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(read(git) ?? '')?.[1];
    return main ? path.resolve(dir, main) : dir;
  }
  return path.resolve(cwd);
}

function memoryIndex(cwd, env) {
  const file = path.join(claudeDir(env), 'projects', projectFolder(repoRoot(cwd)), 'memory', 'MEMORY.md');
  const text = read(file);
  if (text == null) return [];
  const head = text.split('\n').slice(0, INDEX_LINES).join('\n');
  return [{ file, chars: Buffer.from(head).subarray(0, INDEX_BYTES).toString().length }];
}

// Characters a skill, command or agent adds to the listing: its name and description. null = not listed.
function listed(file, fallbackName) {
  const text = read(file);
  if (text == null) return null;
  const f = frontmatter(text);
  if (f['disable-model-invocation'] === 'true') return null;
  const description = [f.description, f.when_to_use].filter(Boolean).join(' ').slice(0, DESCRIPTION_CAP);
  return { file, chars: (f.name || fallbackName).length + description.length };
}

function descriptions(base) {
  const skills = entries(path.join(base, 'skills'))
    .map((e) => listed(path.join(base, 'skills', e.name, 'SKILL.md'), e.name));
  const others = ['commands', 'agents'].flatMap((sub) => markdown(path.join(base, sub)))
    .map((f) => listed(f, path.basename(f, '.md')));
  return [...skills, ...others].filter(Boolean);
}

// A plugin's server file may or may not wrap the servers in "mcpServers"; unrelated keys are not servers.
const serversIn = (data) => data?.mcpServers
  ?? Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => v?.command || v?.url));

// Names of declared MCP servers; only the names are kept.
function mcpServers(cwd, plugins, env) {
  const user = json(env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(homeOf(env), '.claude.json'));
  const local = Object.entries(user?.projects ?? {}).find(([dir]) => key(dir) === key(cwd))?.[1];
  const sources = [
    ['user', user?.mcpServers],
    ['local', local?.mcpServers],
    ['project', json(path.join(cwd, '.mcp.json'))?.mcpServers],
    ...plugins.flatMap((p) => {
      const declared = json(path.join(p.installPath, '.claude-plugin', 'plugin.json'))?.mcpServers;
      // plugin.json holds the servers or a path to them.
      const inline = typeof declared === 'string' ? json(path.resolve(p.installPath, declared)) : declared;
      return [[p.key, serversIn(json(path.join(p.installPath, '.mcp.json')))], [p.key, serversIn(inline)]];
    }),
  ];
  return new Set(sources.flatMap(([from, servers]) => Object.keys(servers ?? {}).map((name) => `${from}/${name}`))).size;
}

const row = (kind, items, name) => ({
  kind, name, count: items.length,
  tokens: items.length ? Math.round(items.reduce((a, i) => a + i.chars, 0) / CHARS_PER_TOKEN) : null,
  items,
});

export function surface(cwd = process.cwd(), env = process.env, stopAt) {
  const home = claudeDir(env);
  const userFile = path.join(home, 'CLAUDE.md');
  const seen = new Set();
  const plugins = activePlugins(env, cwd);
  const rows = [
    row('userMemory', withImports([userFile, ...startRules(path.join(home, 'rules'))], seen, env)),
    row('projectMemory', withImports(projectMemory(cwd, userFile, env, stopAt), seen, env)),
    row('memoryIndex', memoryIndex(cwd, env)),
    row('userDescriptions', descriptions(home)),
  ];
  if (key(path.join(cwd, '.claude')) !== key(home)) rows.push(row('projectDescriptions', descriptions(path.join(cwd, '.claude'))));
  for (const p of plugins) {
    const found = row('pluginDescriptions', descriptions(p.installPath), p.key);
    if (found.count) rows.push(found);
  }
  const total = rows.reduce((a, r) => a + (r.tokens ?? 0), 0);
  const largest = rows.flatMap((r) => r.items).sort((a, b) => b.chars - a.chars).slice(0, 5)
    .map((i) => ({ file: i.file.replace(homeOf(env), '~').replace(/\\/g, '/'), tokens: Math.round(i.chars / CHARS_PER_TOKEN) }));
  return { cwd: path.resolve(cwd), rows: rows.map(({ items, ...r }) => r), total, largest, mcpServers: mcpServers(cwd, plugins, env) };
}

// Interface language: lang() resolves it, t(key, vars) looks a string up in locales/<lang>.json.
// Resolution order: env TOKEN_RULES_LANG > plugin config key "language" > 'en'. Unsupported values are ignored.
// Everything is synchronous and cached per process: hooks are short-lived child processes.
import fs from 'node:fs';
import path from 'node:path';
import { LANGUAGES, language, languageSetting } from './config.mjs';

const DIR = path.join(import.meta.dirname, '..', 'locales');
export const DEFAULT_LANG = 'en';

// { lang, source }; source is 'env', 'config' or 'default'. Not cached: pass the env to inspect.
export function resolveLang(env = process.env) {
  const fromEnv = language(env.TOKEN_RULES_LANG);
  if (fromEnv) return { lang: fromEnv, source: 'env' };
  const fromConfig = languageSetting(env);
  if (fromConfig) return { lang: fromConfig, source: 'config' };
  return { lang: DEFAULT_LANG, source: 'default' };
}

let resolved = null;
let tables = {};

// Seed the default first: resolving reads config files, whose error messages call t() and would recurse into lang().
export const langInfo = () => {
  if (!resolved) {
    resolved = { lang: DEFAULT_LANG, source: 'default' };
    resolved = resolveLang();
  }
  return resolved;
};
export const lang = () => langInfo().lang;

// Runs fn (synchronous) in one language, whatever this machine is set to; used for files that ship in English.
export function withLang(code, fn) {
  const before = resolved;
  resolved = { lang: code, source: 'forced' };
  try { return fn(); } finally { resolved = before; }
}

// Test hook: forget the cached language and tables.
export function resetLang() {
  resolved = null;
  tables = {};
}

function table(code) {
  if (!Object.hasOwn(tables, code)) {
    try { tables[code] = JSON.parse(fs.readFileSync(path.join(DIR, `${code}.json`), 'utf8')); } catch { tables[code] = {}; }
  }
  return tables[code];
}

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => (vars[name] == null ? all : String(vars[name])));

// Current language, then English, then the key itself.
export function t(key, vars = {}) {
  for (const code of [lang(), DEFAULT_LANG]) {
    const text = table(code)[key];
    if (typeof text === 'string') return fill(text, vars);
  }
  return key;
}

// The value of one key in every language (for matching text that may have been written in any of them).
export const tAll = (key) => [...new Set(LANGUAGES.map((code) => table(code)[key]).filter((v) => typeof v === 'string'))];

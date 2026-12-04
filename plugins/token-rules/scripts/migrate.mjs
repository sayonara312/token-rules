#!/usr/bin/env node
// Migrates configuration from an old plugin to token-rules.
//   node scripts/migrate.mjs --from nura
// nura-setup-ide always delegates, shows the model and nudges against self-work; token-rules has all three off by
// default, so they are written to ~/.token-rules/config.json, with language "vi" because that plugin was
// Vietnamese only. Keys the user already set are kept; a corrupt file is not written.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { userFile, userLayer, legacyPlugins } from '../lib/config.mjs';
import { t } from '../lib/i18n.mjs';

const SOURCES = { nura: { routing: true, showModel: true, nudge: true, language: 'vi' } };

export function migrate(from, env = process.env) {
  if (!Object.hasOwn(SOURCES, from)) throw new Error(t('migrate.usage', { sources: Object.keys(SOURCES).join('|') }));
  const file = userFile(env);
  if (!file) throw new Error(t('migrate.noHome'));
  const old = userLayer(env);
  if (old?.error) throw new Error(t('migrate.corrupt', { error: old.error }));
  const data = old?.data ?? {};
  const added = Object.entries(SOURCES[from]).filter(([key]) => data[key] === undefined);
  const kept = Object.keys(SOURCES[from]).filter((key) => data[key] !== undefined);
  if (added.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ...data, ...Object.fromEntries(added) }, null, 2)}\n`);
  }
  return { file, added: added.map(([key]) => key), values: added.map(([key, value]) => `${key} = ${value}`), kept };
}

function main() {
  const at = process.argv.indexOf('--from');
  try {
    const { file, added, values, kept } = migrate(at > 0 ? process.argv[at + 1] : '');
    console.log(added.length ? t('migrate.written', { keys: values.join(', '), file }) : t('migrate.nothing', { file }));
    if (kept.length) console.log(t('migrate.kept', { keys: kept.join(', ') }));
    console.log(t('migrate.models'));
    console.log(t('migrate.projectFile'));
    const { nura } = legacyPlugins(process.env, process.cwd());
    if (nura) console.log(t('migrate.legacy', { name: nura }));
    console.log(t('migrate.restart'));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

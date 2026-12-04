#!/usr/bin/env node
// Chuyển cấu hình từ plugin cũ sang token-rules.
//   node scripts/migrate.mjs --from nura
// nura-setup-ide luôn chia việc, hiện model và nhắc tự làm; token-rules mặc định tắt cả ba, nên ghi chúng vào
// ~/.token-rules/config.json. Khoá người dùng đã đặt thì giữ nguyên; file hỏng thì không ghi.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { userFile, userLayer, legacyPlugins } from '../lib/config.mjs';

const SOURCES = { nura: { routing: true, showModel: true, nudge: true } };

export function migrate(from, env = process.env) {
  if (!Object.hasOwn(SOURCES, from)) throw new Error(`dùng: node scripts/migrate.mjs --from ${Object.keys(SOURCES).join('|')}`);
  const file = userFile(env);
  if (!file) throw new Error('không xác định được thư mục nhà');
  const old = userLayer(env);
  if (old?.error) throw new Error(`${old.error}. Chưa ghi gì: sửa file rồi chạy lại.`);
  const data = old?.data ?? {};
  const added = Object.entries(SOURCES[from]).filter(([key]) => data[key] === undefined);
  const kept = Object.keys(SOURCES[from]).filter((key) => data[key] !== undefined);
  if (added.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ...data, ...Object.fromEntries(added) }, null, 2)}\n`);
  }
  return { file, added: added.map(([key]) => key), kept };
}

function main() {
  const at = process.argv.indexOf('--from');
  try {
    const { file, added, kept } = migrate(at > 0 ? process.argv[at + 1] : '');
    console.log(added.length ? `Đã ghi ${added.join(', ')} = true vào ${file}` : `Không ghi gì: ${file} đã đặt đủ các khoá.`);
    if (kept.length) console.log(`Giữ nguyên khoá đã đặt: ${kept.join(', ')}`);
    console.log('Model theo bậc đã chọn ở plugin cũ không chuyển sang được: đặt lại bằng `/plugin configure token-rules@token-rules`.');
    console.log('File `.claude/nura-setup-ide.json` của dự án vẫn được đọc khi chưa có `.claude/token-rules.json`, nhưng không bật, tắt khoá nào.');
    const { nura } = legacyPlugins(process.env, process.cwd());
    if (nura) console.log(`${nura} bản cũ còn cài (đang làm tắt ba khoá trên): gỡ bằng \`claude plugin uninstall ${nura}\`.`);
    console.log('Mở session mới để có hiệu lực.');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

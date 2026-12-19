#!/usr/bin/env node
// Build a store's plugin with the Semantix remote updater inside.
//   node scripts/build-updater-plugin.mjs --src <plugin folder> --store <dbName> --version <new version> [--out <dir>]
// Copies the folder, adds plugin-updater/semantix-updater.php, registers it in the
// main file with the store's token, sets the new version (header + the main file's
// version constants that held the old version), and zips it as <slug>-<version>.zip.
// Tokens: data/plugin-tokens.json (git-ignored), one per store+slug, made once and
// reused, because the site keeps the token of the zip it runs.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, dirname } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = join(ROOT, 'data', 'plugin-tokens.json');
const UPDATER = join(ROOT, 'plugin-updater', 'semantix-updater.php');

export function tokenFor(store, slug, file = TOKENS) {
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const key = `${store}:${slug}`;
  if (!all[key]) {
    all[key] = randomBytes(32).toString('hex');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`, { mode: 0o600 });
  }
  return all[key];
}
export const tokenHash = (t) => createHash('sha256').update(t).digest('hex');

export function mainFileOf(dir) {
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.php')) continue;
    if (/Plugin Name:/i.test(readFileSync(join(dir, f), 'utf8').slice(0, 8192))) return f;
  }
  throw new Error(`No main plugin file in ${dir}`);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Pure: the new main file text.
export function patchMain(text, { slug, store, token, version }) {
  const old = text.slice(0, 8192).match(/^([\s*#@]*Version:\s*)([\d.]+)/mi);
  if (!old) throw new Error('Main file has no Version header');
  let out = text.replace(old[0], `${old[1]}${version}`);
  // Version constants that carried the old version (asset ?ver= etc.).
  out = out.replace(new RegExp(`(define\\(\\s*['"][A-Z0-9_]*VERSION['"]\\s*,\\s*['"])${esc(old[2])}(['"])`, 'g'), `$1${version}$2`);
  out = out.replace(new RegExp(`(const\\s+[A-Z0-9_]*VERSION\\s*=\\s*['"])${esc(old[2])}(['"])`, 'g'), `$1${version}$2`);
  out = out.replace(/\n\/\/ Semantix remote updater[\s\S]*?\/\/ end Semantix remote updater\n/, '\n');
  const block = `\n// Semantix remote updater (lets Semantix ship fixes without a manual install).\nrequire_once __DIR__ . '/semantix-updater.php';\nsemantix_updater_register(array('file' => __FILE__, 'slug' => '${slug}', 'store' => '${store}', 'token' => '${token}'));\n// end Semantix remote updater\n`;
  // After the ABSPATH guard when there is one, else after the header comment.
  const guard = out.match(/^.*defined\(\s*['"]ABSPATH['"]\s*\).*$/m);
  if (guard) return out.replace(guard[0], `${guard[0]}${block}`);
  const end = out.indexOf('*/');
  if (end < 0) throw new Error('No header comment end');
  return `${out.slice(0, end + 2)}\n${block}${out.slice(end + 2)}`;
}

export function build({ src, store, version, out = join(ROOT, 'exports', 'plugin-channel', store) }) {
  if (!/^\d+(\.\d+){1,3}$/.test(version)) throw new Error('version must look like 1.2.3');
  const slug = basename(resolve(src));
  const token = tokenFor(store, slug);
  const stage = join(out, `${slug}-${version}`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(src, join(stage, slug), { recursive: true, filter: (p) => !/(^|\/)(\.DS_Store|node_modules|tests?|fixtures|STAGING-QA\.md|\.git)(\/|$)/.test(p.slice(resolve(src).length)) });
  const dir = join(stage, slug);
  cpSync(UPDATER, join(dir, 'semantix-updater.php'));
  const main = mainFileOf(dir);
  writeFileSync(join(dir, main), patchMain(readFileSync(join(dir, main), 'utf8'), { slug, store, token, version }));
  try { execFileSync('php', ['-l', join(dir, main)], { stdio: 'pipe' }); execFileSync('php', ['-l', join(dir, 'semantix-updater.php')], { stdio: 'pipe' }); } catch (e) { throw new Error(`PHP lint failed: ${e.stdout || e.message}`); }
  const zip = join(out, `${slug}-${version}.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', '-X', zip, slug], { cwd: stage });
  const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
  return { store, slug, version, main, zip, sha256: sha, token_hash: tokenHash(token) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const res = build({ src: arg('src'), store: arg('store'), version: arg('version'), ...(arg('out') ? { out: arg('out') } : {}) });
  console.log(JSON.stringify(res, null, 2));
}

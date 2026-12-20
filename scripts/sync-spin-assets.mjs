#!/usr/bin/env node
/**
 * 360° 스핀 에셋 동기화·검증
 *
 * 사용:
 *   node scripts/sync-spin-assets.mjs                 # /workspace/cybertruck-3d-spin → public/product-spin (복사 + 검증)
 *   node scripts/sync-spin-assets.mjs --check        # 복사하지 않고 원본만 검증
 *   node scripts/sync-spin-assets.mjs --dry-run      # 무엇을 복사할지 출력만
 *   node scripts/sync-spin-assets.mjs --src <폴더> --dest <폴더>
 *   node scripts/sync-spin-assets.mjs --verify-dest  # public/product-spin 만 검증
 *
 * 원본 구조:
 *   <src>/manifest.json
 *   <src>/<slug>/poster.webp
 *   <src>/<slug>/mid/00.webp …  (기본 36장)
 *   <src>/<slug>/high/00.webp … (기본 24장)
 * '_' 로 시작하는 폴더(_bench 등)와 파일은 무시.
 * 원본에 manifest.json 이 없으면 폴더를 보고 만들어 줌(slug = 폴더명, 제품명은 slug).
 * 오류가 하나라도 있으면 종료 코드 1, 아무것도 복사하지 않음(원본 검증 먼저).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const SRC = resolve(opt('--src', '/workspace/cybertruck-3d-spin'));
const DEST = resolve(opt('--dest', new URL('../public/product-spin/', import.meta.url).pathname));
const CHECK = args.includes('--check');
const DRY = args.includes('--dry-run');
const VERIFY_DEST = args.includes('--verify-dest');
const DEFAULT_MID = 36;
const DEFAULT_HIGH = 24;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const errors = [];
const warns = [];

function isWebp(file) {
  try {
    const b = readFileSync(file);
    return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  } catch { return false; }
}

function normCount(v, d) {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : d;
}

/** 매니페스트 → [{name, slug, poster, midCount, highCount, defaultTab}] (앱 파서와 같은 규칙) */
function entriesOf(data) {
  const out = [];
  const push = (name, raw) => {
    if (typeof name !== 'string' || !name.trim()) return;
    const o = typeof raw === 'string' ? { slug: raw } : raw && typeof raw === 'object' ? raw : {};
    const slug = typeof o.slug === 'string' ? o.slug.trim() : '';
    if (!SLUG_RE.test(slug)) { errors.push(`slug 가 없거나 쓸 수 없는 문자: ${name} → ${JSON.stringify(o.slug)}`); return; }
    const e = { name: name.trim(), slug, poster: typeof o.poster === 'string' && o.poster.trim() ? o.poster.trim() : 'poster.webp', midCount: normCount(o.midCount ?? o.mid, DEFAULT_MID), highCount: normCount(o.highCount ?? o.high, DEFAULT_HIGH) };
    if (o.defaultTab === 'spin' || o.defaultTab === 'photo') e.defaultTab = o.defaultTab;
    else if (o.defaultTab !== undefined) warns.push(`defaultTab 값이 이상함(${name}): ${JSON.stringify(o.defaultTab)} → 무시`);
    out.push(e);
  };
  const arr = (a) => { for (const it of a) if (it && typeof it === 'object') push(it.name ?? it.product ?? it.key ?? it.title, it); };
  if (Array.isArray(data)) arr(data);
  else if (data && typeof data === 'object') {
    const body = data.products !== undefined ? data.products : data;
    if (Array.isArray(body)) arr(body);
    else if (body && typeof body === 'object') for (const [k, v] of Object.entries(body)) { if (body === data && ['version', 'generatedAt', 'updatedAt'].includes(k)) continue; push(k, v); }
  }
  return out;
}

function listDirs(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((d) => !d.startsWith('_') && !d.startsWith('.') && statSync(join(root, d)).isDirectory());
}

function readManifest(root) {
  const f = join(root, 'manifest.json');
  if (!existsSync(f)) return null;
  const text = readFileSync(f, 'utf8');
  if (!text.trim()) { warns.push(`${f} 가 비어 있음`); return {}; }
  try { return JSON.parse(text); } catch (e) { errors.push(`${f} JSON 파싱 실패: ${e.message}`); return {}; }
}

function checkFrames(dir, n, label) {
  if (n <= 0) return;
  if (!existsSync(dir)) { errors.push(`${label}: 폴더 없음 ${dir}`); return; }
  const files = readdirSync(dir).filter((f) => f.endsWith('.webp'));
  const missing = [];
  for (let i = 0; i < n; i++) {
    const f = join(dir, `${String(i).padStart(2, '0')}.webp`);
    if (!existsSync(f)) missing.push(basename(f));
    else if (!isWebp(f)) errors.push(`${label}: WebP 아님 ${basename(f)}`);
  }
  if (missing.length) errors.push(`${label}: ${n}장 중 ${missing.length}장 없음 (${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' …' : ''})`);
  const extra = files.filter((f) => { const m = /^(\d+)\.webp$/.exec(f); return !m || Number(m[1]) >= n; });
  if (extra.length) warns.push(`${label}: 개수(${n}) 밖의 파일 ${extra.length}개 — ${extra.slice(0, 5).join(', ')}`);
  const odd = files.filter((f) => !/^\d{2}\.webp$/.test(f));
  if (odd.length) warns.push(`${label}: 두 자리 이름이 아닌 파일 ${odd.join(', ')} (앱은 00.webp 형식만 읽음)`);
}

/** 렌더 작업 목록 <root>/_tools/jobs.txt (slug|폴더|제품명|…) 이 있으면 slug → 제품명 */
function jobsMap(root) {
  const f = join(root, '_tools', 'jobs.txt');
  const m = {};
  if (!existsSync(f)) return m;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const [slug, , name] = line.split('|').map((x) => x.trim());
    if (slug && name) m[slug] = name;
  }
  return m;
}

function validate(root) {
  if (!existsSync(root)) { warns.push(`폴더 없음: ${root} (아직 렌더링 전) → 빈 매니페스트로 처리`); return []; }
  let data = readManifest(root);
  let entries;
  if (data === null) {
    const dirs = listDirs(root);
    if (dirs.length) warns.push(`${root}/manifest.json 없음 → 폴더 이름으로 매니페스트 생성 (${dirs.join(', ')})`);
    const jobs = jobsMap(root);
    entries = dirs.map((d) => ({ name: jobs[d] || d, slug: d, poster: 'poster.webp', midCount: DEFAULT_MID, highCount: DEFAULT_HIGH }));
  } else entries = entriesOf(data);
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.slug)) warns.push(`slug 중복: ${e.slug}`);
    seen.add(e.slug);
    const d = join(root, e.slug);
    if (!existsSync(d)) { errors.push(`${e.name}: 폴더 없음 ${d}`); continue; }
    const poster = e.poster.includes('/') ? join(root, e.poster) : join(d, e.poster);
    if (!existsSync(poster)) errors.push(`${e.name}: poster 없음 ${poster}`);
    else if (!isWebp(poster)) errors.push(`${e.name}: poster 가 WebP 아님 ${poster}`);
    checkFrames(join(d, 'mid'), e.midCount, `${e.name} mid`);
    checkFrames(join(d, 'high'), e.highCount, `${e.name} high`);
  }
  const orphan = listDirs(root).filter((d) => !seen.has(d));
  if (orphan.length) warns.push(`매니페스트에 없는 폴더: ${orphan.join(', ')} (복사 안 함)`);
  return entries;
}

function standardManifest(entries) {
  const products = {};
  for (const e of entries) {
    products[e.name] = { slug: e.slug, poster: e.poster, midCount: e.midCount, highCount: e.highCount, ...(e.defaultTab ? { defaultTab: e.defaultTab } : {}) };
  }
  return { version: 1, generatedAt: new Date().toISOString(), products };
}

const root = VERIFY_DEST ? DEST : SRC;
const entries = validate(root);
const report = () => {
  for (const w of warns) console.log('주의:', w);
  for (const e of errors) console.log('오류:', e);
  console.log(`항목 ${entries.length}개 · 오류 ${errors.length} · 주의 ${warns.length}`);
};

if (CHECK || VERIFY_DEST || errors.length) {
  report();
  process.exit(errors.length ? 1 : 0);
}

// 복사: dest 의 스핀 폴더만 새로 맞춤
const plan = [];
for (const e of entries) {
  const sd = join(SRC, e.slug);
  plan.push([join(sd, 'poster.webp'), join(DEST, e.slug, 'poster.webp')]);
  if (e.poster.includes('/')) plan.push([join(SRC, e.poster), join(DEST, e.poster)]);
  else if (e.poster !== 'poster.webp') plan.push([join(sd, e.poster), join(DEST, e.slug, e.poster)]);
  for (const [a, n] of [['mid', e.midCount], ['high', e.highCount]]) for (let i = 0; i < n; i++) {
    const f = `${String(i).padStart(2, '0')}.webp`;
    plan.push([join(sd, a, f), join(DEST, e.slug, a, f)]);
  }
}
if (DRY) {
  report();
  console.log(`복사 예정 ${plan.length}개 파일 → ${DEST}`);
  process.exit(0);
}
mkdirSync(DEST, { recursive: true });
for (const d of listDirs(DEST)) rmSync(join(DEST, d), { recursive: true, force: true });
for (const [s, d] of plan) { if (!existsSync(s)) continue; mkdirSync(resolve(d, '..'), { recursive: true }); copyFileSync(s, d); }
writeFileSync(join(DEST, 'manifest.json'), JSON.stringify(standardManifest(entries), null, 2) + '\n');
report();
console.log(`완료: ${plan.length}개 파일 + manifest.json → ${DEST}`);

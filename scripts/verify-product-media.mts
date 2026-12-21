// 실차 사진·설치 영상 미디어 번들 검증. 실행: npx tsx scripts/verify-product-media.mts [dist 폴더]
// - public/product-media/manifest.json 파싱, 경로가 실제 파일과 1:1인지
// - dist/ 가 있으면 dist/product-media 도 같은 방식으로 확인
// - 스핀 매니페스트 별칭(한쑈 블랙박스 커버 ↔ 한쑈 블랙박스 벤틸 커버)
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const { parseMediaManifest, mediaUrl } = await import('../src/buyer/mediaManifest.ts');
const { parseSpinManifest } = await import('../src/buyer/spinManifest.ts');

let n = 0;
const errors: string[] = [];
const ok = (c: unknown, m: string) => { n++; if (!c) errors.push(m); };

const root = '/cybertruck-order-manager/';
// 파서 단위 검사
ok(mediaUrl('product-media/photos/a/01.webp', root) === root + 'product-media/photos/a/01.webp', 'base 경로');
ok(mediaUrl('photos/a/01.webp', root) === root + 'product-media/photos/a/01.webp', 'product-media 접두어 보정');
ok(mediaUrl('../x.webp', root) === null && mediaUrl('https://e.com/x.webp', root) === null, '경로 탈출·외부 URL 차단');
for (const bad of [null, undefined, 3, 'x', [], {}]) ok(Object.keys(parseMediaManifest(bad, root)).length === 0, '빈/잘못된 입력 → {}');

function walk(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...walk(p, base));
    else out.push(p.slice(base.length + 1));
  }
  return out;
}

function checkBundle(dir: string, label: string) {
  const mf = join(dir, 'manifest.json');
  if (!existsSync(mf)) { errors.push(label + ': manifest.json 없음'); return { photos: 0, cards: 0, videos: 0 }; }
  const raw = JSON.parse(readFileSync(mf, 'utf8'));
  const parsed = parseMediaManifest(raw, root);
  const refs = new Set<string>(['manifest.json']);
  let photos = 0, cards = 0, videos = 0, bytes = 0;
  for (const [name, p] of Object.entries<any>(raw.products || {})) {
    ok(!!parsed[name] || ((p.photos || []).length === 0 && (p.videos || []).length === 0), label + ': 파서가 항목을 버림 ' + name);
    for (const ph of p.photos || []) {
      photos++;
      for (const k of ['src', 'card']) {
        const rel = String(ph[k] || '').replace(/^product-media\//, '');
        if (k === 'card') cards++;
        ok(existsSync(join(dir, rel)), label + ': 파일 없음 ' + name + ' ' + ph[k]);
        refs.add(rel);
        const url = mediaUrl(ph[k], root);
        ok(url === root + 'product-media/' + rel, label + ': URL 해석 불일치 ' + ph[k]);
      }
    }
    for (const v of p.videos || []) {
      videos++;
      const rel = String(v.src || '').replace(/^product-media\//, '');
      ok(existsSync(join(dir, rel)), label + ': 영상 없음 ' + name + ' ' + v.src);
      refs.add(rel);
      if (existsSync(join(dir, rel))) {
        const size = statSync(join(dir, rel)).size;
        bytes += size;
        if (typeof v.sizeBytes === 'number') ok(v.sizeBytes === size, label + ': sizeBytes 불일치 ' + v.src);
        ok(size < 100 * 1024 * 1024, label + ': 100MB 초과 ' + v.src);
      }
    }
  }
  const files = walk(dir);
  const orphans = files.filter((f) => !refs.has(f));
  ok(orphans.length === 0, label + ': 매니페스트에 없는 파일 ' + orphans.join(', '));
  console.log(label + ': 제품 ' + Object.keys(raw.products || {}).length + ' · 사진 ' + photos + ' (+카드 ' + cards + ') · 영상 ' + videos + ' (' + (bytes / 1048576).toFixed(2) + 'MB) · 파일 ' + files.length + ' · 고아 ' + orphans.length);
  return { photos, cards, videos, parsed };
}

const pub = resolve('public/product-media');
const a = checkBundle(pub, 'public/product-media');
const distArg = process.argv[2] || 'dist';
if (existsSync(distArg)) {
  checkBundle(resolve(distArg, 'product-media'), distArg + '/product-media');
  const d = walk(resolve(distArg, 'product-media')).sort().join('\n');
  const s = walk(pub).sort().join('\n');
  ok(d === s, 'dist 와 public 파일 목록 불일치');
} else {
  console.log(distArg + ' 없음 — dist 검사 건너뜀');
}

// 사진 45장 기대
ok(a.photos === 45 && a.cards === 45 && a.videos === 6, '사진 45·카드 45·영상 6 이어야 함 (실제 ' + a.photos + '/' + a.cards + '/' + a.videos + ')');

// 스핀 별칭
const spinRaw = JSON.parse(readFileSync('public/product-spin/manifest.json', 'utf8'));
const spin = parseSpinManifest(spinRaw, root + 'product-spin/');
ok(spin['한쑈 블랙박스 커버'] && spin['한쑈 블랙박스 벤틸 커버'], '스핀: 한쑈 두 이름 모두 존재');
ok(spin['한쑈 블랙박스 커버']?.slug === spin['한쑈 블랙박스 벤틸 커버']?.slug, '스핀: 한쑈 두 이름이 같은 slug');
const media = (a as any).parsed as Record<string, any>;
ok(media['한쑈 블랙박스 벤틸 커버'] && media['한쑈 블랙박스 커버'], '미디어: 한쑈 두 이름 모두 존재');

// 신규 3종 미디어
for (const nm of ['중앙 센터 모니터 거치대', '한쑈 블랙박스 벤틸 커버', '한쑈 블랙박스 연장 거치대']) ok(!!media[nm], '미디어: ' + nm);
const st = media['스타링크 거치대(실내+트럭내부)'];
ok(st && st.videos.length === 2 && st.videos.map((v: any) => v.title).join('|') === '설치 영상|케이블 정리 영상', '스타링크 영상 2개');

if (errors.length) {
  console.error(errors.join('\n'));
  console.error('verify-product-media FAIL (' + errors.length + ')');
  process.exit(1);
}
console.log('verify-product-media OK (' + n + ' checks)');

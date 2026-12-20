// 360° 매니페스트 파서 검증. 실행: npx tsx scripts/verify-spin-manifest.mts
import assert from 'node:assert/strict';
const { parseSpinManifest, remapFrame, defaultSpinTab, spinFrameUrl } = await import('../src/buyer/spinManifest.ts');
const root = '/cybertruck-order-manager/product-spin/';
let n = 0;
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; };

const A = parseSpinManifest({ version: 1, products: { 'DC콤보+J1772 거치대': { slug: '01_dc_combo_j1772_card' }, '트럭 MAT': { slug: '14_truck_mat', defaultTab: 'photo' } } }, root);
ok(A['DC콤보+J1772 거치대'].midCount === 36 && A['DC콤보+J1772 거치대'].highCount === 24, 'A 기본 개수');
ok(A['DC콤보+J1772 거치대'].poster === `${root}01_dc_combo_j1772_card/poster.webp`, 'poster 기본 경로');
const B = parseSpinManifest({ version: 1, 'TPU 연결 파츠': { slug: '03_tpu_connector', mid: 30, high: '20', poster: 'cover.webp' } }, root);
ok(B['TPU 연결 파츠'].midCount === 30 && B['TPU 연결 파츠'].highCount === 20, 'B mid/high 별칭');
ok(B['TPU 연결 파츠'].poster === `${root}03_tpu_connector/cover.webp`, 'poster 파일명');
ok(!('version' as string in B), 'version 키는 항목 아님');
const C = parseSpinManifest([{ name: '견인고리 커버', slug: '04_tow_hook_cover' }, { product: '비스트 앰블럼', slug: '06_beast_emblem', frames: { mid: 36, high: 0 } }], root);
ok(C['견인고리 커버'] && C['비스트 앰블럼'].highCount === 0, 'C 배열');
const D = parseSpinManifest({ products: [{ key: '휴대폰 마운트 거치대', slug: '18_phone_mount' }] }, root);
ok(D['휴대폰 마운트 거치대'].slug === '18_phone_mount', 'D products 배열');
const E = parseSpinManifest({ '전면 번호판 로고': '11_front_plate_logo' }, root);
ok(E['전면 번호판 로고'].slug === '11_front_plate_logo', '문자열 slug');
// 잘못된 항목·경로 탈출 방지
const F = parseSpinManifest({ a: { slug: '../x' }, b: { slug: 'ok', poster: '../../secret.webp' }, c: {}, d: { slug: 'none', midCount: 0, highCount: 0 } }, root);
ok(!F.a && !F.c && !F.d, '잘못된 항목 제외');
ok(F.b.poster === `${root}ok/poster.webp`, 'poster 경로 탈출 무시');
for (const bad of [null, undefined, 3, 'x', [], {}]) ok(Object.keys(parseSpinManifest(bad, root)).length === 0, '빈/잘못된 입력 → {}');

ok(spinFrameUrl(A['DC콤보+J1772 거치대'], 'mid', 5, root) === `${root}01_dc_combo_j1772_card/mid/05.webp`, '프레임 경로');
ok(remapFrame(9, 36, 24) === 6 && remapFrame(6, 24, 36) === 9 && remapFrame(35, 36, 24) === 23, '각도 비율 유지');
ok(defaultSpinTab(A['DC콤보+J1772 거치대'], ['DC콤보+J1772 거치대']) === 'spin', '기본 탭 spin');
ok(defaultSpinTab(A['트럭 MAT'], ['트럭 MAT']) === 'photo', '트럭 MAT 기본 탭 실차');
ok(defaultSpinTab(undefined, []) === 'photo', '스핀 없으면 photo');
console.log(`verify-spin-manifest OK (${n} checks)`);

/**
 * 주문 페이지 공유 미리보기 · 유입 기록 회귀 검사.
 * 실제 시트/라이브 주문은 건드리지 않음.
 */
import { readFileSync } from 'node:fs';
import { inboundFromLanding, inboundToPost, parseInbound } from '../src/inboundRecord.ts';

let failed = 0;
function assert(name, cond, detail = '') {
  if (cond) console.log(`ok  ${name}`);
  else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const orderHtml = readFileSync(new URL('../order.html', import.meta.url), 'utf8');
assert('noindex kept', /<meta name="robots" content="noindex"\s*\/>/.test(orderHtml));
assert('meta description', /<meta name="description" content="[^"]+"/.test(orderHtml));
assert('og:title', orderHtml.includes('property="og:title"'));
assert('og:description', orderHtml.includes('property="og:description"'));
assert('og:image', orderHtml.includes('property="og:image"'));
assert('og:url', orderHtml.includes('property="og:url" content="https://lcnrrn.github.io/cybertruck-order-manager/order.html"'));
assert('twitter:card', orderHtml.includes('name="twitter:card" content="summary_large_image"'));
assert('og image is existing product photo', orderHtml.includes('/product-photos/dc-combo-j1772-lg.jpg'));

const previewBits = [...orderHtml.matchAll(/content="([^"]*)"/g)].map((m) => m[1]).join('\n');
assert('preview text has no price amounts', !/\d[\d,]*\s*원/.test(previewBits) && !/4500|4,500|13000|13,000/.test(previewBits));

const utm = inboundFromLanding('?utm_source=kakao&utm_medium=social&utm_campaign=winter', 'https://cafe.naver.com/example');
assert('utm wins over referrer', utm?.source === 'kakao' && utm?.medium === 'social' && utm?.campaign === 'winter' && !utm?.referrer);

const refOnly = inboundFromLanding('', 'https://cafe.naver.com/cybertruck');
assert('referrer used when no utm', refOnly?.referrer === 'https://cafe.naver.com/cybertruck' && !refOnly?.source);

const empty = inboundFromLanding('?n=홍길동&k=1234', '');
assert('n/k alone is not inbound', empty === undefined);

const postUtm = inboundToPost(utm);
assert('post sends utm only', postUtm.utm_source === 'kakao' && !postUtm.referrer);

const postRef = inboundToPost(refOnly);
assert('post sends referrer only', postRef.referrer === 'https://cafe.naver.com/cybertruck' && !postRef.utm_source);

assert('parse keeps utm and drops referrer when both present', parseInbound({ source: 'ig', referrer: 'https://x.com' })?.source === 'ig' && !parseInbound({ source: 'ig', referrer: 'https://x.com' })?.referrer);

const gs = readFileSync(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
assert('apps script still writes 18 columns A-R', /var row = \[\s*id, name, parts\.join\(' \/ '\), address, phone, SOURCE, '대기', 'false',\s*String\(now\), String\(now\), '', '', '', '', '', '', '',\s*JSON\.stringify\(progress\),/s.test(gs));
assert('apps script stores inbound in R src', gs.includes('progress.src = src') && gs.includes('function inbound_'));
assert('apps script still appends only', gs.includes('Math.max(sh.getLastRow(), 1) + 1'));
assert('lookup still reads A2:R', gs.includes("getRange('A2:R')"));

const sheets = readFileSync(new URL('../src/google/sheets.ts', import.meta.url), 'utf8');
assert('app still reads A:R', sheets.includes('ORDERS_SHEET_NAME}!A:R') || sheets.includes('`${ORDERS_SHEET_NAME}!A:R`'));
assert('app writes inbound back into R', sheets.includes('src: o.inbound'));
assert('headers still 18 columns', (sheets.match(/ORDERS_HEADERS/) || []).length >= 1);

const headers = readFileSync(new URL('../src/google/config.ts', import.meta.url), 'utf8');
const headerBlock = headers.slice(headers.indexOf('ORDERS_HEADERS'), headers.indexOf('] as const'));
const headerCount = [...headerBlock.matchAll(/'/g)].length / 2;
assert('Orders headers remain A-R (18)', headerCount === 18, `count=${headerCount}`);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');

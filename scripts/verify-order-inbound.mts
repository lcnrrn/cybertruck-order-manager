// npx tsx scripts/verify-order-inbound.mts — R열 src 왕복, 기존 A-R 열 유지
import assert from 'node:assert/strict';
(globalThis as unknown as { localStorage: { getItem: () => null; setItem: () => void; removeItem: () => void } }).localStorage = {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const s = await import('../src/google/sheets.ts');
const { normalizeOrder } = await import('../src/storage.ts');

const base = {
  id: 'ord1',
  name: '홍길동',
  items: '휴대폰 마운트 거치대 / 우체국 택배 / 요청: 닉네임 카페',
  address: '서울시 강남구 테헤란로 1',
  phone: '01012345678',
  group: 'TKC',
  status: '대기' as const,
  priority: false,
  createdAt: 1,
  updatedAt: 2,
};

const oldRow = s.orderToRow(base);
assert.equal(oldRow.length, 18);
const oldR = JSON.parse(oldRow[17]) as { i: string; v: number; src?: unknown };
assert.equal(oldR.i, 'ord1');
assert.equal(oldR.v, 2);
assert.equal(oldR.src, undefined);
assert.equal(oldRow[5], 'TKC');

const withIn = { ...base, inbound: { source: 'kakao', medium: 'social', campaign: 'winter' } };
const row = s.orderToRow(withIn);
assert.equal(row.length, 18);
assert.deepEqual(row.slice(0, 17), oldRow.slice(0, 17));
const parsed = s.rowToOrder(row)!;
assert.deepEqual(parsed.inbound, { source: 'kakao', medium: 'social', campaign: 'winter' });
assert.equal(parsed.name, '홍길동');
assert.equal(parsed.group, 'TKC');
assert.equal(parsed.items, base.items);

const refRow = s.orderToRow({ ...base, inbound: { referrer: 'https://cafe.naver.com/x' } });
assert.deepEqual(s.rowToOrder(refRow)!.inbound, { referrer: 'https://cafe.naver.com/x' });

const legacy = [...oldRow];
legacy[17] = JSON.stringify({ i: 'ord1', v: 2, p: { '휴대폰 마운트 거치대': 13000 }, x: {} });
const legacyOrder = s.rowToOrder(legacy)!;
assert.equal(legacyOrder.inbound, undefined);
assert.equal(legacyOrder.prices?.['휴대폰 마운트 거치대'], 13000);

const norm = normalizeOrder({ ...withIn });
assert.deepEqual(norm?.inbound, withIn.inbound);

console.log('order inbound roundtrip OK');

const { snapshotPrices, autoOrderAmount, LEGACY_PRICE_CUTOFF } = await import('../src/production.ts');
const { buildCatalog } = await import('../src/buyer/config.ts');
const ok = (n: string, c: boolean) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) process.exit(1); };
const C = (o: Record<string, number>) => Object.entries(o).map(([name, price]) => ({ name, price, color: { bg: '', border: '', text: '' } }));
const BELT = '안전벨트 클립 (뒷자석 3개)';
const cat = C({ [BELT]: 7000, '비스트 앰블럼': 5000, '우체국 택배': 4500 });
const oldO = { items: `${BELT} x2 / 비스트 앰블럼 / 우체국 택배`, createdAt: LEGACY_PRICE_CUTOFF - 1000 };
const p = snapshotPrices(oldO, cat)!;
ok('old order keeps old belt price', p[BELT] === 5000 && p['비스트 앰블럼'] === 5000 && p['우체국 택배'] === 4500);
ok('old total uses old price', autoOrderAmount({ ...oldO, prices: p }, cat) === 5000 * 2 + 5000 + 4500);
const newO = { items: `${BELT}`, createdAt: LEGACY_PRICE_CUTOFF + 1000 };
ok('new order gets new price', snapshotPrices(newO, cat)![BELT] === 7000);
ok('later price change does not affect snapshotted', autoOrderAmount({ ...oldO, prices: p }, C({ [BELT]: 9000, '비스트 앰블럼': 9000, '우체국 택배': 9000 })) === 19500);
ok('idempotent', snapshotPrices({ ...oldO, prices: p }, cat) === null);
ok('service 0 kept', snapshotPrices({ items: '비스트 앰블럼', createdAt: 0, prices: { '비스트 앰블럼': 0 } }, cat) === null);
ok('unknown price not frozen', snapshotPrices({ items: '비스트 앰블럼', createdAt: Date.now() }, C({ '비스트 앰블럼': 0 })) === null);
const b = buildCatalog([{ name: '휴대폰 마운트 거치대', price: 13000 }, { name: 'DC콤보+J1772 거치대', price: 25000 }, { name: BELT, price: 7000 }, { name: '스타링크 거치대', price: 15000 }, { name: '기타', price: 1 }, { name: '우체국 택배', price: 5000 }]);
const names = b.groups.flatMap((g) => g.options.map((o) => o.name));
ok('buyer list follows app', names.join('|') === `휴대폰 마운트 거치대|DC콤보+J1772 거치대|${BELT}|스타링크 거치대`);
ok('buyer price live', b.groups.flatMap((g) => g.options).find((o) => o.name === BELT)!.price === 7000 && b.shipping.price === 5000);
ok('fallback', buildCatalog(null).groups.length > 5);

// ── 손잡이 커버 분할: 기존 주문은 세트(2만 원) 그대로, 새 주문만 앞/뒤 ──
const {
  HANDLE_COVER_SET,
  HANDLE_COVER_FRONT,
  HANDLE_COVER_REAR,
  migrateHandleCovers,
  parseItemsAgainstCatalog,
  registerProductLife,
  scoreCatalogMatch,
} = await import('../src/products.ts');
const { parseOrderProducts, orderAmount, orderGrams, orderMinutes } = await import('../src/production.ts');

const setColor = { bg: '#713f12', border: '#eab308', text: '#fef08a' };
const oldCat = [
  { name: HANDLE_COVER_SET, color: setColor, price: 20000, grams: 391, minutes: 303, filaments: [{ typeId: 'default', grams: 391 }] },
  { name: '우체국 택배', color: setColor, price: 4500, grams: 0 },
  { name: '안전벨트 클립 (뒷자석 3개)', color: setColor, price: 7000, grams: 9, minutes: 38 },
];
const migrated = migrateHandleCovers(oldCat)!;
registerProductLife(migrated);
ok('migration adds front+rear and retires set',
  migrated.some((p) => p.name === HANDLE_COVER_FRONT && p.price === 10000 && p.since) &&
  migrated.some((p) => p.name === HANDLE_COVER_REAR && p.price === 10000 && p.since) &&
  migrated.find((p) => p.name === HANDLE_COVER_SET)!.retiredAt! > 0);
ok('half print/filament', (() => {
  const f = migrated.find((p) => p.name === HANDLE_COVER_FRONT)!;
  const r = migrated.find((p) => p.name === HANDLE_COVER_REAR)!;
  return f.grams === 195.5 && r.grams === 195.5 && (f.minutes || 0) + (r.minutes || 0) === 303;
})());
ok('idempotent migrate', migrateHandleCovers(migrated) === null);

const catNames = migrated.map((p) => p.name);
const oldAt = 1_700_000_000_000; // 분할 전
const newAt = Date.now();
const oldItems = `${HANDLE_COVER_SET} / 우체국 택배`;
const oldShort = '손잡이 커버 / 우체국 택배';
const oldOrder = { items: oldItems, createdAt: oldAt, status: '완료' as const, id: '1', name: '옛', address: '', phone: '', priority: false, updatedAt: oldAt };
const oldShortOrder = { ...oldOrder, items: oldShort };
ok('old set items still match set', parseOrderProducts(oldItems, catNames, oldAt).products.map((p) => p.name).join() === HANDLE_COVER_SET);
ok('old short name still matches set, not front/rear', parseOrderProducts(oldShort, catNames, oldAt).products.map((p) => p.name).join() === HANDLE_COVER_SET);
ok('old amount unchanged (20000+4500)', orderAmount(oldOrder, migrated) === 24500 && orderAmount(oldShortOrder, migrated) === 24500);
ok('old grams/minutes unchanged', orderGrams(oldOrder, migrated) === 391 && orderMinutes(oldOrder, migrated) === 303);
ok('raising set price does not change snapshotted old order', (() => {
  const snap = snapshotPrices(oldOrder, oldCat)!;
  const raised = migrated.map((p) => p.name === HANDLE_COVER_SET ? { ...p, price: 1 } : p);
  return autoOrderAmount({ ...oldOrder, prices: snap }, raised) === 24500;
})());
ok('new order can pick front/rear', (() => { const s = parseItemsAgainstCatalog('손잡이커버(앞자리) / 손잡이커버(뒷자리) / 우체국 택배', migrated, newAt).selected; return s.includes(HANDLE_COVER_FRONT) && s.includes(HANDLE_COVER_REAR) && !s.includes(HANDLE_COVER_SET); })());
ok('alias 손잡이 커버 1set → 앞자리 (새 주문)', parseItemsAgainstCatalog('손잡이 커버 1set', migrated, newAt).selected.join() === HANDLE_COVER_FRONT);
ok('new paste of set name does not become front/rear', !parseItemsAgainstCatalog(HANDLE_COVER_SET, migrated, newAt).selected.some((n) => n === HANDLE_COVER_FRONT || n === HANDLE_COVER_REAR));
ok('retired hidden from buyer catalog', !buildCatalog(migrated.map((p) => ({ name: p.name, price: p.price || 0, retired: !!p.retiredAt }))).groups.some((g) => g.options.some((o) => o.name === HANDLE_COVER_SET)));
ok('buyer shows front and rear', (() => {
  const buyerNames = buildCatalog(migrated.map((p) => ({ name: p.name, price: p.price || 0, retired: !!p.retiredAt }))).groups.flatMap((g) => g.options.map((o) => o.name));
  return buyerNames.includes(HANDLE_COVER_FRONT) && buyerNames.includes(HANDLE_COVER_REAR);
})());
ok('alias score', scoreCatalogMatch('손잡이 커버 1set', HANDLE_COVER_FRONT) === 99);
const { HANDLE_COVER_REAR_NOTE, migrateHandleCovers: mig2 } = await import('../src/products.ts');
ok('rear default note after migrate', migrated.find((p) => p.name === HANDLE_COVER_REAR)!.note === HANDLE_COVER_REAR_NOTE);
ok('note migrate idempotent if already set', mig2(migrated) === null);
const buyerRear = buildCatalog(migrated.map((p) => ({ name: p.name, price: p.price || 0, retired: !!p.retiredAt }))).groups.flatMap((g) => g.options).find((o) => o.name === HANDLE_COVER_REAR);
const buyerFront = buildCatalog(migrated.map((p) => ({ name: p.name, price: p.price || 0, retired: !!p.retiredAt }))).groups.flatMap((g) => g.options).find((o) => o.name === HANDLE_COVER_FRONT);
ok('buyer rear shows compatibility note', buyerRear?.note === HANDLE_COVER_REAR_NOTE);
ok('buyer front has no note', !buyerFront?.note);
ok('custom note wins over default', buildCatalog([{ name: HANDLE_COVER_REAR, price: 10000, note: '직접 수정한 안내' }]).groups.flatMap((g) => g.options).find((o) => o.name === HANDLE_COVER_REAR)?.note === '직접 수정한 안내');
console.log('handle-cover split tests ok');

const { normalizeGuideUrl, normalizeProducts } = await import('../src/products.ts');
ok('empty guide is undefined', normalizeGuideUrl('  ') === undefined);
ok('https guide kept', normalizeGuideUrl('https://youtu.be/abc') === 'https://youtu.be/abc');
ok('javascript rejected', normalizeGuideUrl('javascript:alert(1)') === false);
ok('normalize keeps guideUrl', !!normalizeProducts([{ name: 'A', color: { bg: '#000', border: '#000', text: '#fff' }, guideUrl: 'https://drive.google.com/file/d/x' }])?.[0].guideUrl);
ok('normalize drops bad guideUrl', !normalizeProducts([{ name: 'A', color: { bg: '#000', border: '#000', text: '#fff' }, guideUrl: 'not-a-url' }])?.[0].guideUrl);
ok('buildCatalog passes guide when set', buildCatalog([{ name: '견인고리 커버', price: 8000, guideUrl: 'https://youtu.be/abc' }]).groups.flatMap((g) => g.options).find((o) => o.name === '견인고리 커버')?.guideUrl === 'https://youtu.be/abc');
ok('buildCatalog hides empty guide', !buildCatalog([{ name: '견인고리 커버', price: 8000 }]).groups.flatMap((g) => g.options).find((o) => o.name === '견인고리 커버')?.guideUrl);
console.log('guide url tests ok');

const { migrateCatalogAdditions, REAR_PLATE_LOGO, REAR_CAMERA_VENT } = await import('../src/products.ts');
const front = {
  name: '전면 번호판 로고',
  color: { bg: '#881337', border: '#f43f5e', text: '#fecdd3' },
  price: 50000,
  grams: 262.15999999999997,
  minutes: 557,
  filaments: [{ typeId: 'default', grams: 239.19 }, { typeId: 'ft-mvbipy1f-pjhu', grams: 22.97 }],
};
const sample = [
  { name: '견인고리 커버', color: { bg: '#312e81', border: '#818cf8', text: '#c7d2fe' }, price: 8000 },
  front,
  { name: '비스트 앰블럼', color: { bg: '#134e4a', border: '#14b8a6', text: '#99f6e4' }, price: 5000 },
  { name: '기타', color: { bg: '#1e3a5f', border: '#3b82f6', text: '#bfdbfe' }, price: 1 },
  { name: '우체국 택배', color: { bg: '#1e293b', border: '#64748b', text: '#cbd5e1' }, price: 4500 },
];
const added = migrateCatalogAdditions(sample as typeof migrated)!;
ok('additions migrate returns a list', !!added);
const addedNames = added.map((p) => p.name);
ok('rear plate sits right after front plate', addedNames[addedNames.indexOf('전면 번호판 로고') + 1] === REAR_PLATE_LOGO);
ok('vent sits just before 기타', addedNames[addedNames.indexOf('기타') - 1] === REAR_CAMERA_VENT);
ok('front price untouched', added.find((p) => p.name === '전면 번호판 로고')!.price === 50000);
const plate = added.find((p) => p.name === REAR_PLATE_LOGO)!;
ok('rear plate copies price', plate.price === 50000);
ok('rear plate copies grams', plate.grams === 262.15999999999997);
ok('rear plate copies minutes', plate.minutes === 557);
ok('rear plate copies filaments', JSON.stringify(plate.filaments) === JSON.stringify(front.filaments));
ok('rear plate has since', typeof plate.since === 'number' && plate.since! > 0);
const vent = added.find((p) => p.name === REAR_CAMERA_VENT)!;
ok('vent placeholder price', vent.price === 10000);
ok('vent placeholder grams', vent.grams === 20);
ok('vent placeholder minutes', vent.minutes === 60);
ok('vent default filament', JSON.stringify(vent.filaments) === JSON.stringify([{ typeId: 'default', grams: 20 }]));
ok('vent has since', typeof vent.since === 'number' && vent.since! > 0);
ok('additions migrate idempotent', migrateCatalogAdditions(added) === null);
const buyerNames = buildCatalog(added.map((p) => ({ name: p.name, price: p.price || 0, retired: !!p.retiredAt }))).groups.flatMap((g) => g.options.map((o) => o.name));
ok('buyer shows rear plate', buyerNames.includes(REAR_PLATE_LOGO));
ok('buyer shows vent', buyerNames.includes(REAR_CAMERA_VENT));
ok('buyer hides 기타 and shipping', !buyerNames.includes('기타') && !buyerNames.includes('우체국 택배'));
console.log('catalog addition tests ok');

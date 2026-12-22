/**
 * 사이버트럭 액세서리 — 구매자 주문/조회 백엔드 (Google Apps Script 웹 앱)
 *
 * - doPost : 주문 페이지(order.html)에서 온 주문을 Orders 탭 맨 아래에 "추가"만 함 (기존 행은 절대 안 건드림)
 * - doGet  : ?action=lookup&name=..&last4=.. → 이름 + 전화 뒷4자리가 둘 다 맞는 주문의 안전한 값만 돌려줌
 *            ?action=catalog → 제품명·판매가 (설정 탭 products)
 * 주소·전화번호 전체·다른 사람 주문은 절대 돌려주지 않음.
 * 배포 방법: scripts/apps-script/README.md
 */

var SHEET_ID = '18kxOtN0qRsfExLJeYWRDJeO3w4WeloygIkjrJ6orCP0';
var ORDERS = 'Orders';
var SETTINGS = '설정';
var SOURCE = 'TKC';
var SHIPPING = '우체국 택배';
var MAX_QTY = 20;

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function setting_(key) {
  var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SETTINGS);
  if (!sh) return null;
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) === key) {
      try { return JSON.parse(String(vals[i][1] || 'null')); } catch (e) { return null; }
    }
  }
  return null;
}

function catalog_() {
  var list = setting_('products') || [];
  return list.filter(function (p) { return p && p.name && p.name !== '기타'; })
    .map(function (p) {
      var out = { name: String(p.name), price: Number(p.price) || 0, retired: !!(p.retiredAt && p.retiredAt <= Date.now()) };
      if (p.note) out.note = String(p.note);
      if (p.guideUrl) out.guideUrl = String(p.guideUrl);
      return out;
    });
}

function shopBank_() {
  var s = setting_('shop') || {};
  if (!s.bankNumber) return null;
  return { bank: String(s.bankName || '카카오뱅크'), number: String(s.bankNumber || ''), holder: String(s.bankHolder || '이대규') };
}

function digits_(s) { return String(s || '').replace(/\D/g, ''); }
function clip_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }

/** 유입 채널: UTM이 하나라도 있으면 UTM만, 없으면 referrer. 기존 열·필드는 건드리지 않음 */
function inbound_(body) {
  var source = clip_(body.utm_source, 80);
  var medium = clip_(body.utm_medium, 80);
  var campaign = clip_(body.utm_campaign, 80);
  var referrer = clip_(body.referrer, 300);
  var out = {};
  if (source || medium || campaign) {
    if (source) out.source = source;
    if (medium) out.medium = medium;
    if (campaign) out.campaign = campaign;
    return out;
  }
  if (referrer) out.referrer = referrer;
  return out.referrer ? out : null;
}
function normName_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }

function uid_() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

// ── 블랙리스트 (앱 「더보기 → 블랙리스트」 에서 관리, 설정 탭 'blacklist' 행) ──
// 앱의 src/blacklist.ts 와 같은 규칙이에요 — 고치면 둘 다 고치세요.
// 걸려도 구매자에게는 '블랙리스트'라는 말 없이 일반 안내만 보여요.
var BLACKLIST_MSG = '죄송합니다. 지금은 주문을 접수하기 어려워요. 문의는 카페 쪽지로 부탁드립니다.';

function normPhone_(raw) {
  var d = String(raw || '').replace(/\D/g, '');
  if (d.indexOf('82') === 0 && d.length >= 11) d = '0' + d.slice(2);
  return d;
}
function cleanAddr_(s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }
function normAddr_(raw) { return cleanAddr_(String(raw || '').normalize('NFC').replace(/\([^)]*\)/g, ' ')); }
var ROAD_RE_ = /[0-9a-z가-힣]+(?:대로|로|길)\s*\d+(?:-\d+)?(?:\s*번?길\s*\d+(?:-\d+)?)?/;
function splitAddr_(raw) {
  var s = String(raw || '').normalize('NFC').toLowerCase().replace(/\([^)]*\)/g, ' ');
  var m = ROAD_RE_.exec(s);
  if (!m) return null;
  var before = s.slice(0, m.index);
  var areaM = before.match(/[0-9a-z가-힣]+(?:구|군|시)(?=[^0-9a-z가-힣]|$)/g);
  var area = areaM ? cleanAddr_(areaM[areaM.length - 1]) : '';
  var rest = s.slice(m.index + m[0].length);
  var dd = rest.replace(/\D/g, '');
  return { area: area, core: cleanAddr_(m[0]), detail: dd || cleanAddr_(rest) };
}
function sameAddr_(blAddr, orderAddr) {
  var a = splitAddr_(blAddr), b = splitAddr_(orderAddr);
  if (a && b) {
    if (a.core !== b.core) return false;
    if (a.area && b.area && a.area !== b.area) return false;
    return !a.detail || a.detail === b.detail;
  }
  var x = normAddr_(blAddr), y = normAddr_(orderAddr);
  return x.length >= 6 && x === y;
}
function blacklisted_(phone, address) {
  try {
    var map = setting_('blacklist') || {};
    var p = normPhone_(phone);
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var e = map[keys[i]] || {};
      var ep = normPhone_(e.phone);
      if (p.length >= 9 && ep.length >= 9 && p === ep) return true;
      if (String(e.address || '').trim().length >= 5 && String(address || '').trim().length >= 5 && sameAddr_(String(e.address), address)) return true;
    }
  } catch (err) { /* 읽기 실패 시에는 주문을 막지 않음 */ }
  return false;
}

// ── 우체국 접수 알림 (앱 「접수 요청」 → Bot 루틴 웹훅) ──
// 웹훅 주소·키는 코드/저장소에 두지 않고 '스크립트 속성'에만: EPOST_WEBHOOK_URL, EPOST_WEBHOOK_KEY
// 아무나 이 주소를 불러도 루틴을 마구 깨우지 못하게: 설정 탭 epostRequest 가 pending 이고 id 가 같을 때만, 같은 요청은 1번만.
function notifyEpost_(body) {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('EPOST_WEBHOOK_URL');
  var key = props.getProperty('EPOST_WEBHOOK_KEY');
  if (!url || !key) return { ok: false, error: 'not-configured' };
  var r = setting_('epostRequest');
  var id = String(body.requestId || '');
  if (!r || r.status !== 'pending' || !id || r.id !== id) return { ok: false, error: 'not-pending' };
  var cache = CacheService.getScriptCache();
  var mark = 'ep-notified-' + id + '-' + (r.shipmentIds || []).length;
  if (cache.get(mark)) return { ok: true, dup: true };
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ event: 'epostRequest', requestId: id, mode: r.mode || 'counter', count: (r.shipmentIds || []).length }),
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  if (code >= 200 && code < 300) { cache.put(mark, '1', 21600); return { ok: true, code: code }; }
  return { ok: false, error: 'webhook-' + code };
}

/** 편집기에서 한 번 실행해서 권한(외부 요청) 허용 + 연결 확인용 */
function testEpostWebhook() {
  var props = PropertiesService.getScriptProperties();
  var res = UrlFetchApp.fetch(props.getProperty('EPOST_WEBHOOK_URL'), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + props.getProperty('EPOST_WEBHOOK_KEY') },
    payload: JSON.stringify({ event: 'test' }),
  });
  Logger.log(res.getResponseCode() + ' ' + res.getContentText());
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'notifyEpost') return json_(notifyEpost_(body));
    if (body.website) return json_({ ok: true }); // 봇용 숨은 칸
    var name = clip_(body.name, 30);
    var nick = clip_(body.nick, 30);
    var payer = clip_(body.payer, 30);
    var phone = digits_(body.phone).slice(0, 11);
    var address = clip_(body.address, 200);
    var memo = clip_(body.memo, 500);
    if (!name || !nick || phone.length < 10 || address.length < 5) return json_({ ok: false, error: '필수 항목을 확인해 주세요' });
    if (!body.agree) return json_({ ok: false, error: '개인정보 수집·이용에 동의해 주세요' });
    if (blacklisted_(body.phone, address)) return json_({ ok: false, error: BLACKLIST_MSG });

    var cat = catalog_();
    var names = {};
    cat.forEach(function (p) { names[p.name] = p.price; });
    var items = body.items || {};
    var parts = [];
    var total = 0;
    var snap = {}; // 주문 시점 단가 고정 (나중에 판매가를 바꿔도 이 주문 금액은 그대로)
    Object.keys(items).forEach(function (k) {
      var q = Math.floor(Number(items[k]) || 0);
      if (k === SHIPPING || !(k in names) || q < 1) return;
      q = Math.min(q, MAX_QTY);
      parts.push(q > 1 ? k + ' x' + q : k);
      total += names[k] * q;
      snap[k] = names[k];
    });
    if (!parts.length) return json_({ ok: false, error: '제품을 하나 이상 골라 주세요' });
    parts.push(SHIPPING);
    total += names[SHIPPING] || 0;
    if (names[SHIPPING]) snap[SHIPPING] = names[SHIPPING];
    var req = ['닉네임 ' + nick];
    if (payer && payer !== name) req.push('입금자명 ' + payer);
    if (memo) req.push(memo.replace(/\//g, '／'));
    parts.push('요청: ' + req.join(' · ').replace(/,/g, '，'));

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ORDERS);
      var now = Date.now();
      var id = uid_();
      var progress = { i: id, v: 2, p: snap, x: {} };
      var src = inbound_(body);
      if (src) progress.src = src;
      var row = [
        id, name, parts.join(' / '), address, phone, SOURCE, '대기', 'false',
        String(now), String(now), '', '', '', '', '', '', '',
        JSON.stringify(progress),
      ];
      var r = Math.max(sh.getLastRow(), 1) + 1;
      var rng = sh.getRange(r, 1, 1, row.length);
      rng.setNumberFormat('@'); // 010… 앞자리 0 지키기
      rng.setValues([row]);
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true, orderNo: id.slice(-4).toUpperCase(), total: total });
  } catch (err) {
    return json_({ ok: false, error: '잠시 후 다시 시도해 주세요' });
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'catalog') return json_({ ok: true, products: catalog_() });
  // 구매자 주문 페이지 꾸미기용 (추가 기능 — 기존 응답은 그대로)
  //  images: 설정 탭 'productImages' 행 {제품명: 작은 사진 dataURL}
  //  bank:   설정 탭 'shop' 행의 입금 계좌 (원가 같은 다른 값은 내보내지 않음)
  if (p.action === 'shop') return json_({ ok: true, images: setting_('productImages') || {}, bank: shopBank_() });
  if (p.action !== 'lookup') return json_({ ok: false, error: 'unknown action' });

  var name = normName_(p.name);
  var last4 = digits_(p.last4);
  if (!name || last4.length !== 4) return json_({ ok: false, error: '이름과 전화번호 뒷 4자리를 넣어 주세요' });

  // 여러 번 틀리는 조회 막기(아주 간단) — 같은 이름으로 1분에 10번 넘게 물으면 잠깐 거절
  var cache = CacheService.getScriptCache();
  var k = 'q:' + name;
  var n = Number(cache.get(k) || 0) + 1;
  cache.put(k, String(n), 60);
  if (n > 10) return json_({ ok: false, error: '잠시 후 다시 시도해 주세요' });

  var deleted = setting_('deletedOrders') || {};
  var prices = {};
  catalog_().forEach(function (c) { prices[c.name] = c.price; });
  var vals = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ORDERS).getRange('A2:R').getValues();
  var out = [];
  vals.forEach(function (r) {
    var id = String(r[0] || '');
    if (!id || deleted[id] || /^sample-/.test(id)) return;
    var nm = normName_(r[1]);
    // 이름이 같거나 '닉네임 성함' 형식이면 끝이 성함
    if (!(nm === name || (nm.length > name.length && nm.slice(-name.length) === name))) return;
    if (digits_(r[4]).slice(-4) !== last4) return;
    var x = {};
    try { x = JSON.parse(String(r[17] || '{}')) || {}; } catch (er) { x = {}; }
    if (x.i && x.i !== id) x = {};
    var items = String(r[2] || '').split(/\s*\/\s*/).filter(function (s) { return s && !/^\s*(요청|메모)\s*[:：]/.test(s); });
    var amount = r[11] !== '' && r[11] != null ? Number(r[11]) : null;
    out.push({
      no: id.slice(-4).toUpperCase(),
      createdAt: Number(r[9]) || null,
      items: items,
      // 주문 관리 앱 제작 체크(R 열 d: {제품명: 완료 개수}) — 품목별 진행률은 페이지가 앱과 같은 방식으로 계산
      itemsRaw: items.join(' / '),
      done: (x.d && typeof x.d === 'object') ? x.d : {},
      status: String(r[6] || '대기'),
      paid: String(r[12]) === 'true',
      amount: isNaN(amount) ? null : amount,
      // AS 무상 재제작·재발송 (R 열 ot) — 조회 페이지가 'AS 무상' 표시·입금 안내 숨김에 씀
      orderType: x.ot === 'as' ? 'as' : null,
      trackingNumber: String(r[10] || '') || null,
      shipments: (x.sh || []).filter(function (s) { return s && s.postStatus !== 'cancelled'; }).map(function (s) {
        return { no: s.no, items: s.items || {}, at: s.registeredAt || s.requestedAt || null, trackingNumber: s.trackingNumber || null, registered: s.postStatus === 'registered', delivered: s.delivered === true, deliveredAt: s.deliveredAt || null, carrier: s.carrier === 'kyungdong' ? 'kyungdong' : null };
      }),
    });
  });
  out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return json_({ ok: true, orders: out, prices: prices, names: Object.keys(prices) });
}

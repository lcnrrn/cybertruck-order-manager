// @ts-nocheck
/* 사이버트럭 가상 본사 캔버스 엔진 — 승인된 샘플의 아이소메트릭 HQ를 그대로 옮김 */
import type { HqModel, HqRoomId } from './hqModel';
import { emptyHqModel } from './hqModel';

export interface HqEngineHooks {
  onSelectRoom: (id: HqRoomId) => void;
  onClosePanel: () => void;
  isPanelOpen: () => boolean;
}

export interface HqEngine {
  setModel: (model: HqModel) => void;
  focus: (key: string, openPanel?: boolean) => void;
  setTour: (on: boolean) => void;
  zoomBy: (dir: 1 | -1) => void;
  closePanel: () => void;
  destroy: () => void;
}

export function createHqEngine(cv: HTMLCanvasElement, hooks: HqEngineHooks): HqEngine {
/* ======================= 데이터 ======================= */
let MODEL = emptyHqModel();
let ORDERS = MODEL.orders;
let S = MODEL.stats;
let makingList = MODEL.makingList;
let waitingList = MODEL.waitingList;
let doneRecent = MODEL.doneRecent;
let monthCount = MODEL.monthCount;
let topProducts = MODEL.topProducts;
let alerts = MODEL.alerts;
let HAS_DATA = ORDERS.length > 0;
const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/';
const IMAGES = {
  p_mat: BASE + 'product-photos/truck-mat-lg.jpg',
  p_phone: BASE + 'product-photos/phone-mount-lg.jpg',
  p_other: BASE + 'product-photos/dc-combo-j1772-lg.jpg',
  p_tablet: BASE + 'product-photos/tablet-mount-lg.jpg',
};
function applyModel(next) {
  MODEL = next || emptyHqModel();
  ORDERS = MODEL.orders || [];
  S = MODEL.stats;
  makingList = MODEL.makingList || [];
  waitingList = MODEL.waitingList || [];
  doneRecent = MODEL.doneRecent || [];
  monthCount = MODEL.monthCount || {};
  topProducts = MODEL.topProducts || [];
  alerts = MODEL.alerts || [];
  HAS_DATA = ORDERS.length > 0;
  spawnFlow();
}

/* ======================= 캔버스 ======================= */
const ctx = cv.getContext('2d');
if (!ctx) throw new Error('가상 본사 화면을 그릴 수 없습니다');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  const rect = cv.getBoundingClientRect();
  W = Math.max(1, Math.round(rect.width || window.innerWidth)); H = Math.max(1, Math.round(rect.height || window.innerHeight));
  cv.width = W * DPR; cv.height = H * DPR;
}
resize();

const TW = 34, TH = 17, ZH = 17;
const cam = { x: 0, y: 0, zoom: 1, tx: 0, ty: 0, tz: 1 };
let userCam = false;
function P(x, y, z = 0) {
  return [W/2 + cam.x + (x - y) * TW * cam.zoom, H/2 + cam.y + ((x + y) * TH - z * ZH) * cam.zoom];
}
function depth(x, y, z = 0) { return x + y + z * 0.001; }

/* ======================= 공간 배치 ======================= */
const ROOMS = {
  hub:    { id:'hub', name:'중앙 허브 · 비서 실장', x:13, y:13, w:8, d:8, accent:'#ffd166', floor:'#1d2742', wall:'#26345a' },
  prod:   { id:'prod', name:'생산·품질', x:1, y:1, w:10, d:10, accent:'#ff8a3d', floor:'#23202c', wall:'#3a3040' },
  logi:   { id:'logi', name:'고객·물류', x:23, y:1, w:10, d:10, accent:'#35d6ff', floor:'#16283a', wall:'#233a52' },
  fin:    { id:'fin', name:'재무·분석', x:1, y:23, w:10, d:10, accent:'#ffe066', floor:'#26241c', wall:'#3d3826' },
  mkt:    { id:'mkt', name:'홍보마케팅', x:12.5, y:23.5, w:9, d:9, accent:'#ff5cc8', floor:'#2a1a30', wall:'#43284a' },
  design: { id:'design', name:'디자인개발', x:23, y:23, w:10, d:10, accent:'#b58cff', floor:'#211c36', wall:'#352c52' },
};
const ROOM_LIST = [ROOMS.prod, ROOMS.logi, ROOMS.hub, ROOMS.fin, ROOMS.mkt, ROOMS.design];
let hoverRoom = null, selectedRoom = null;

/* ======================= 그리기 도우미 ======================= */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.max(0, Math.min(255, r + amt)); g = Math.max(0, Math.min(255, g + amt)); b = Math.max(0, Math.min(255, b + amt));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}
// 축 정렬 상자. opt: top,left,right 색, glow
function box(x, y, z, w, d, h, color, opt = {}) {
  const top = opt.top || shade(color, 28), left = opt.left || shade(color, -22), right = opt.right || shade(color, -48);
  const A = P(x, y, z + h), B = P(x + w, y, z + h), C = P(x + w, y + d, z + h), D = P(x, y + d, z + h);
  const B0 = P(x + w, y, z), C0 = P(x + w, y + d, z), D0 = P(x, y + d, z);
  poly([D, C, C0, D0], left, opt.edge, 1);
  poly([B, C, C0, B0], right, opt.edge, 1);
  if (opt.glow) { ctx.save(); ctx.shadowColor = opt.glow; ctx.shadowBlur = 16 * cam.zoom; }
  poly([A, B, C, D], top, opt.edge || alpha('#ffffff', .08), 1);
  if (opt.glow) ctx.restore();
  return { A, B, C, D };
}
function floorRect(x, y, w, d, fill, stroke, lw, z = 0) {
  poly([P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], fill, stroke, lw);
}
function line3(a, b, color, lw) {
  const p = P(...a), q = P(...b);
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = color; ctx.lineWidth = lw || 1; ctx.stroke();
}
function text3(x, y, z, str, opt = {}) {
  // 휴대폰 전체 보기에서는 방 안 작은 글자가 겹치므로 간판만 남긴다. 방을 누르면 다시 보인다.
  if (W < 720 && cam.zoom < .62) return;
  const p = P(x, y, z);
  ctx.save();
  ctx.font = (opt.weight || 700) + ' ' + ((opt.size || 12) * Math.max(.7, cam.zoom)) + 'px "Noto Sans CJK KR","Gothic A1",sans-serif';
  ctx.textAlign = opt.align || 'center'; ctx.textBaseline = 'middle';
  if (opt.bg) {
    const w = ctx.measureText(str).width + 14 * cam.zoom, h = ((opt.size || 12) + 9) * cam.zoom;
    ctx.fillStyle = opt.bg; roundRect(p[0] - w/2, p[1] - h/2, w, h, 6 * cam.zoom); ctx.fill();
    if (opt.border) { ctx.strokeStyle = opt.border; ctx.lineWidth = 1.2; ctx.stroke(); }
  }
  if (opt.shadow !== false) { ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 4; }
  ctx.fillStyle = opt.color || '#fff';
  ctx.fillText(str, p[0], p[1]);
  ctx.restore();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* 벽면 이미지 (오른쪽 벽: x 고정 / 왼쪽 벽: y 고정) */
const imgCache = {};
function getImg(key) {
  if (!IMAGES[key]) return null;
  if (!imgCache[key]) { const im = new Image(); im.src = IMAGES[key]; imgCache[key] = im; }
  return imgCache[key].complete && imgCache[key].naturalWidth ? imgCache[key] : null;
}
function wallImage(img, face, fixed, a0, a1, z0, z1, frame) {
  const pt = (a, z) => face === 'x' ? P(fixed, a, z) : P(a, fixed, z);
  const o = pt(a0, z1), ux = pt(a1, z1), vy = pt(a0, z0);
  ctx.save();
  if (frame) {
    const pad = 0.12;
    poly([pt(a0 - pad, z1 + pad), pt(a1 + pad, z1 + pad), pt(a1 + pad, z0 - pad), pt(a0 - pad, z0 - pad)], '#0b1020', frame, 2 * cam.zoom);
  }
  if (img) {
    ctx.transform((ux[0] - o[0]) / img.width, (ux[1] - o[1]) / img.width, (vy[0] - o[0]) / img.height, (vy[1] - o[1]) / img.height, o[0], o[1]);
    ctx.drawImage(img, 0, 0);
  } else {
    poly([pt(a0, z1), pt(a1, z1), pt(a1, z0), pt(a0, z0)], '#16213d');
  }
  ctx.restore();
}

/* ======================= 배경 ======================= */
const stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + .3, p: Math.random() * 6.28 }));
function drawBackground(t) {
  const g = ctx.createRadialGradient(W * .5, H * .45, 50, W * .5, H * .5, Math.max(W, H) * .75);
  g.addColorStop(0, '#16213f'); g.addColorStop(.55, '#0a1022'); g.addColorStop(1, '#04060d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.globalAlpha = .35 + .45 * Math.sin(t * 1.3 + s.p) ** 2;
    ctx.fillStyle = '#cfe0ff'; ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 먼 도시 실루엣
  ctx.save(); ctx.globalAlpha = .35;
  for (let i = 0; i < 40; i++) {
    const bw = 30 + (i * 37) % 50, bh = 40 + (i * 53) % 150, bx = (i * 97) % (W + 100) - 50;
    ctx.fillStyle = i % 2 ? '#0e1730' : '#111c3a';
    ctx.fillRect(bx, H * .62 - bh + 40, bw, bh + H);
    ctx.fillStyle = 'rgba(120,200,255,.25)';
    for (let k = 0; k < bh / 18; k++) if ((i + k) % 3 === 0) ctx.fillRect(bx + 6, H * .62 - bh + 48 + k * 18, 4, 6);
  }
  ctx.restore();
}

/* ======================= 건물 바닥 · 벽 ======================= */
const drones = [
  { c: [17, 17], r: 4.6, sp: .55, ph: 0, col: '#ffd166', z: 4.4 },
  { c: [6, 6], r: 4.2, sp: -.45, ph: 1.5, col: '#ff8a3d', z: 4.6 },
  { c: [28, 6], r: 4.2, sp: .5, ph: 3, col: '#35d6ff', z: 4.5 },
  { c: [6, 28], r: 4.0, sp: -.5, ph: 4.2, col: '#ffe066', z: 4.5 },
  { c: [28, 28], r: 4.0, sp: .42, ph: 2.1, col: '#b58cff', z: 4.6 },
  { c: [17, 28], r: 3.6, sp: -.6, ph: .7, col: '#ff5cc8', z: 4.4 },
];
function drawDrone(d, t) {
  const a = t * d.sp + d.ph;
  const x = d.c[0] + Math.cos(a) * d.r, y = d.c[1] + Math.sin(a) * d.r;
  const z = d.z + Math.sin(t * 2 + d.ph) * .18;
  const g = P(x, y, 0), p = P(x, y, z), s = cam.zoom;
  // 바닥 그림자
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(g[0], g[1], 9 * s, 4.5 * s, 0, 0, 6.29); ctx.fill();
  // 스캔 빛
  const lg = ctx.createLinearGradient(p[0], p[1], g[0], g[1]);
  lg.addColorStop(0, alpha(d.col, .28)); lg.addColorStop(1, alpha(d.col, 0));
  poly([[p[0] - 3 * s, p[1]], [p[0] + 3 * s, p[1]], [g[0] + 16 * s, g[1]], [g[0] - 16 * s, g[1]]], lg);
  ctx.save(); ctx.translate(p[0], p[1]);
  // 프로펠러 팔
  ctx.strokeStyle = '#8d99b8'; ctx.lineWidth = 1.6 * s;
  [[-11, -4], [11, -4], [-11, 4], [11, 4]].forEach(([ax, ay]) => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ax * s, ay * s); ctx.stroke(); });
  [[-11, -4], [11, -4], [-11, 4], [11, 4]].forEach(([ax, ay], i) => {
    ctx.fillStyle = 'rgba(220,235,255,.35)'; ctx.beginPath(); ctx.ellipse(ax * s, ay * s, 6 * s, 2 * s, (t * 30 + i) % 3.14, 0, 6.29); ctx.fill();
  });
  // 본체
  const bg = ctx.createRadialGradient(-2 * s, -2 * s, 1, 0, 0, 8 * s);
  bg.addColorStop(0, '#ffffff'); bg.addColorStop(.5, '#c5d0e6'); bg.addColorStop(1, '#5d6a88');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(0, 0, 7.5 * s, 5.5 * s, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = d.col; ctx.shadowColor = d.col; ctx.shadowBlur = 10 * s;
  ctx.beginPath(); ctx.arc(0, 2.2 * s, 2 * s, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawPlatform() {
  // 떠 있는 본사 플랫폼 (두께)
  const x0 = -1.2, y0 = -1.2, x1 = 35.2, y1 = 35.2, th = 1.6;
  poly([P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, -th), P(x0, y1, -th)], '#0c1224');
  poly([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, -th), P(x1, y0, -th)], '#080d1c');
  // 아래쪽 네온 라인
  line3([x0, y1, -th + .15], [x1, y1, -th + .15], 'rgba(79,227,255,.55)', 2);
  line3([x1, y0, -th + .15], [x1, y1, -th + .15], 'rgba(79,227,255,.35)', 2);
  floorRect(x0, y0, x1 - x0, y1 - y0, '#121a30');
  // 바닥 격자
  ctx.save(); ctx.globalAlpha = .5;
  for (let i = 0; i <= 34; i += 1) {
    line3([i, 0, .001], [i, 34, .001], 'rgba(120,160,230,.07)', 1);
    line3([0, i, .001], [34, i, .001], 'rgba(120,160,230,.07)', 1);
  }
  ctx.restore();
  // 통로 (허브 ↔ 부서)
  const corr = '#1a2440';
  floorRect(10.6, 5, 2.6, 2, corr); floorRect(11, 5, 2, 8.2, corr);
  floorRect(21, 5, 2.6, 2, corr); floorRect(21, 5, 2, 8.2, corr);
  floorRect(5, 21, 2, 2.6, corr); floorRect(5, 21, 8.2, 2, corr);
  floorRect(27, 21, 2, 2.6, corr); floorRect(21, 21, 8, 2, corr);
  floorRect(16, 21, 2, 2.6, corr);
  // 플랫폼 가장자리 네온
  ctx.save(); ctx.shadowColor = '#4fe3ff'; ctx.shadowBlur = 14;
  [[-1.2,-1.2,35.2,-1.2],[35.2,-1.2,35.2,35.2],[-1.2,35.2,35.2,35.2],[-1.2,-1.2,-1.2,35.2]].forEach(l => line3([l[0], l[1], .02], [l[2], l[3], .02], 'rgba(79,227,255,.55)', 2));
  ctx.restore();
  // 통로 유도등
}

function drawRoomFloor(r, t) {
  const hov = hoverRoom === r.id || selectedRoom === r.id;
  floorRect(r.x - .25, r.y - .25, r.w + .5, r.d + .5, shade(r.floor, -14));
  floorRect(r.x, r.y, r.w, r.d, r.floor);
  // 바닥 타일
  ctx.save(); ctx.globalAlpha = .35;
  for (let i = 1; i < r.w; i++) line3([r.x + i, r.y, .002], [r.x + i, r.y + r.d, .002], 'rgba(255,255,255,.06)', 1);
  for (let j = 1; j < r.d; j++) line3([r.x, r.y + j, .002], [r.x + r.w, r.y + j, .002], 'rgba(255,255,255,.06)', 1);
  ctx.restore();
  // 네온 테두리
  ctx.save(); ctx.shadowColor = r.accent; ctx.shadowBlur = (hov ? 26 : 12) * cam.zoom;
  const lw = (hov ? 3.4 : 2) * cam.zoom;
  line3([r.x, r.y + r.d, .01], [r.x + r.w, r.y + r.d, .01], r.accent, lw);
  line3([r.x + r.w, r.y, .01], [r.x + r.w, r.y + r.d, .01], r.accent, lw);
  line3([r.x, r.y, .01], [r.x + r.w, r.y, .01], alpha(r.accent, .7), lw * .7);
  line3([r.x, r.y, .01], [r.x, r.y + r.d, .01], alpha(r.accent, .7), lw * .7);
  ctx.restore();
}

function drawRoomWalls(r, t, h = 3.4) {
  // 뒤쪽 두 벽 (y = r.y 벽: 왼쪽 면, x = r.x 벽: 오른쪽 면)
  const th = .28;
  // 벽 y = r.y
  box(r.x - th, r.y - th, 0, r.w + th, th, h, r.wall, { top: shade(r.wall, 34) });
  // 벽 x = r.x
  box(r.x - th, r.y, 0, th, r.d, h, shade(r.wall, -8), { top: shade(r.wall, 26) });
  // 벽 상단 네온
  line3([r.x - th, r.y, h + .01], [r.x - th, r.y + r.d, h + .01], alpha(r.accent, .9), 2 * cam.zoom);
  line3([r.x, r.y - th, h + .01], [r.x + r.w, r.y - th, h + .01], alpha(r.accent, .9), 2 * cam.zoom);
  // 벽 패널 라인
  ctx.save(); ctx.globalAlpha = .35;
  for (let i = 1; i < r.w; i += 2) line3([r.x + i, r.y, .2], [r.x + i, r.y, h - .3], 'rgba(255,255,255,.12)', 1);
  for (let j = 1; j < r.d; j += 2) line3([r.x, r.y + j, .2], [r.x, r.y + j, h - .3], 'rgba(255,255,255,.12)', 1);
  ctx.restore();
  // 기둥
  box(r.x - th - .05, r.y - th - .05, 0, th + .1, th + .1, h + .3, shade(r.wall, 10));
}

/* ======================= 로봇 ======================= */
function drawRobot(rb, t) {
  const [sx, sy] = P(rb.x, rb.y, rb.z || 0);
  const z = cam.zoom, s = (rb.scale || 1) * 1.32 * z;
  const walk = rb.moving ? 1 : 0;
  const ph = t * 9 + (rb.phase || 0);
  const bob = walk ? Math.abs(Math.sin(ph)) * 2.2 * s : Math.sin(t * 2 + (rb.phase || 0)) * .8 * s;
  const c = rb.color;
  ctx.save();
  ctx.translate(sx, sy);
  // 그림자
  ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.beginPath(); ctx.ellipse(0, 1 * s, 11 * s, 5 * s, 0, 0, 6.29); ctx.fill();
  ctx.translate(0, -bob);
  // 다리
  const lp = walk ? Math.sin(ph) * 3.2 * s : 0;
  ctx.fillStyle = shade(c, -60);
  roundRect(-6 * s, -9 * s + lp * .3, 4.2 * s, 9 * s - lp * .3, 2 * s); ctx.fill();
  roundRect(1.8 * s, -9 * s - lp * .3, 4.2 * s, 9 * s + lp * .3, 2 * s); ctx.fill();
  // 발
  ctx.fillStyle = '#1a2033';
  ctx.beginPath(); ctx.ellipse(-3.9 * s, -0.5 * s + lp * .3, 3.2 * s, 1.6 * s, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3.9 * s, -0.5 * s - lp * .3, 3.2 * s, 1.6 * s, 0, 0, 6.29); ctx.fill();
  // 팔
  const ap = walk ? Math.sin(ph) * 2.5 * s : Math.sin(t * 3 + rb.phase) * (rb.working ? 1.6 * s : .4 * s);
  ctx.fillStyle = shade(c, -30);
  roundRect(-11.5 * s, -25 * s + ap, 3.6 * s, 11 * s, 1.8 * s); ctx.fill();
  roundRect(7.9 * s, -25 * s - ap, 3.6 * s, 11 * s, 1.8 * s); ctx.fill();
  // 몸통
  const bg = ctx.createLinearGradient(-8 * s, 0, 8 * s, 0);
  bg.addColorStop(0, shade(c, -35)); bg.addColorStop(.45, shade(c, 35)); bg.addColorStop(1, shade(c, -45));
  ctx.fillStyle = bg; roundRect(-8 * s, -27 * s, 16 * s, 19 * s, 5 * s); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1; ctx.stroke();
  // 가슴 패널
  ctx.fillStyle = 'rgba(5,10,20,.75)'; roundRect(-4.5 * s, -23 * s, 9 * s, 7 * s, 2 * s); ctx.fill();
  ctx.fillStyle = rb.chest || '#7fffd4'; ctx.shadowColor = rb.chest || '#7fffd4'; ctx.shadowBlur = 6 * s;
  ctx.fillRect(-3 * s, -20.5 * s, 6 * s, 1.6 * s); ctx.shadowBlur = 0;
  // 목
  ctx.fillStyle = '#2a3148'; ctx.fillRect(-2.2 * s, -30 * s, 4.4 * s, 3.5 * s);
  // 머리
  const hg = ctx.createLinearGradient(-9 * s, 0, 9 * s, 0);
  hg.addColorStop(0, '#c9d3e8'); hg.addColorStop(.4, '#f4f7ff'); hg.addColorStop(1, '#8e9bb8');
  ctx.fillStyle = hg; roundRect(-9 * s, -43 * s, 18 * s, 14 * s, 6 * s); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.stroke();
  // 바이저
  ctx.fillStyle = '#070b16'; roundRect(-7 * s, -40.5 * s, 14 * s, 8 * s, 3.5 * s); ctx.fill();
  const blink = (Math.sin(t * 1.7 + rb.phase * 3) > .96) ? .15 : 1;
  ctx.fillStyle = rb.eye || '#4fe3ff'; ctx.shadowColor = rb.eye || '#4fe3ff'; ctx.shadowBlur = 8 * s;
  ctx.beginPath(); ctx.ellipse(-3 * s, -36.5 * s, 1.7 * s, 2.1 * s * blink, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3 * s, -36.5 * s, 1.7 * s, 2.1 * s * blink, 0, 0, 6.29); ctx.fill();
  ctx.shadowBlur = 0;
  // 안테나
  ctx.strokeStyle = '#aab6d0'; ctx.lineWidth = 1.4 * s; ctx.beginPath(); ctx.moveTo(0, -43 * s); ctx.lineTo(0, -48 * s); ctx.stroke();
  ctx.fillStyle = rb.antenna || '#ffd166'; ctx.shadowColor = rb.antenna || '#ffd166'; ctx.shadowBlur = 8 * s;
  ctx.beginPath(); ctx.arc(0, -49 * s, 1.8 * s, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0;
  // 들고 있는 상자
  if (rb.carry) {
    const bx = -6 * s, by = -20 * s;
    ctx.fillStyle = rb.carry; ctx.fillRect(bx, by, 12 * s, 8 * s);
    ctx.fillStyle = shade(rb.carry, 30); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 3 * s, by - 2.5 * s); ctx.lineTo(bx + 15 * s, by - 2.5 * s); ctx.lineTo(bx + 12 * s, by); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeRect(bx, by, 12 * s, 8 * s);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(bx + 5 * s, by, 2 * s, 8 * s);
  }
  // 이름표
  if (rb.label && cam.zoom > .55 && !(W < 720 && cam.zoom < .62)) {
    ctx.font = '700 ' + (10.5 * Math.max(.75, z)) + 'px "Noto Sans CJK KR",sans-serif';
    const w = ctx.measureText(rb.label).width + 10;
    const tagY = -74 * s + (rb.labelDy || 0);
    const tagX = rb.labelDx || 0;
    ctx.fillStyle = 'rgba(6,10,22,.72)'; roundRect(tagX - w / 2, tagY, w, 15, 5); ctx.fill();
    ctx.fillStyle = rb.labelColor || '#dfe8ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(rb.label, tagX, tagY + 7.5);
  }
  // 확인 필요 표시
  if (rb.warn) {
    const wy = -76 * s + Math.sin(t * 5) * 2;
    ctx.fillStyle = '#ff4d6d'; ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(0, wy - 9); ctx.lineTo(8, wy + 5); ctx.lineTo(-8, wy + 5); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, wy);
  }
  ctx.restore();
  rb._screen = [sx, sy - 22 * s, 26 * s];
}

/* 이동 경로 */
function pathFollower(points, speed, offset = 0, loop = true) {
  const segs = []; let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push({ a, b, L }); total += L;
  }
  return (dist) => {
    let d = dist + offset;
    if (loop) d = ((d % total) + total) % total; else d = Math.max(0, Math.min(total, d));
    for (const s of segs) { if (d <= s.L) { const k = s.L ? d / s.L : 0; return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k, true]; } d -= s.L; }
    const last = points[points.length - 1]; return [last[0], last[1], false];
  };
}

/* ======================= 소품 ======================= */
const items = []; // {d, f}
function add(x, y, z, f, bias = 0) { items.push({ d: depth(x, y, z) + bias, f }); }

function printer(x, y, t, idx, active, label) {
  // 3D 프린터: 프레임 + 베드 + 움직이는 헤드
  box(x, y, 0, 2.2, 2.0, .35, '#2c3448');
  box(x + .15, y + .15, .35, 1.9, 1.7, .12, active ? '#3a2a22' : '#262c3c', { top: active ? '#4a3328' : '#2c3346' });
  // 출력물
  if (active) {
    const grow = .25 + .25 * ((t * .25 + idx * .3) % 1);
    box(x + .6, y + .55, .47, .9, .8, grow, '#e0762f', { top: '#ff9a55' });
  }
  // 기둥
  box(x, y, .35, .22, .22, 2.4, '#59657f');
  box(x + 1.98, y, .35, .22, .22, 2.4, '#59657f');
  box(x, y + 1.78, .35, .22, .22, 2.4, '#4a5570');
  box(x + 1.98, y + 1.78, .35, .22, .22, 2.4, '#4a5570');
  // 상단 프레임
  box(x, y, 2.7, 2.2, 2.0, .18, '#3b465e');
  // 갠트리와 헤드
  const gx = x + .35 + (active ? (Math.sin(t * 2.2 + idx) * .5 + .5) * 1.3 : .6);
  box(x + .2, y + .8, 2.25, 1.8, .18, .14, '#7b88a6');
  box(gx, y + .7, 1.85, .38, .4, .45, active ? '#ff8a3d' : '#6b7590', { glow: active ? '#ff8a3d' : null });
  if (active) {
    const p = P(gx + .19, y + .9, 1.85);
    ctx.save(); ctx.strokeStyle = 'rgba(255,170,90,.8)'; ctx.lineWidth = 1.5 * cam.zoom;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] + 10 * cam.zoom); ctx.stroke(); ctx.restore();
  }
  // 상태 램프
  const lp = P(x + 1.1, y + 2.0, 2.95);
  ctx.save(); ctx.fillStyle = active ? '#5cf0b0' : '#6b7590'; if (active) { ctx.shadowColor = '#5cf0b0'; ctx.shadowBlur = 10 + 6 * Math.sin(t * 4 + idx); }
  ctx.beginPath(); ctx.arc(lp[0], lp[1], 3.2 * cam.zoom, 0, 6.29); ctx.fill(); ctx.restore();
  if (label) text3(x + 1.1, y - 0.15, 3.15, label, { size: 10, color: '#c9d5f0', bg: 'rgba(6,10,22,.72)' });
}

function filamentSpools(x, y) {
  const cols = ['#1b1f2a', '#e8e8e8', '#c0392b', '#f1c40f', '#2e86de'];
  cols.forEach((c, i) => {
    const px = x + (i % 3) * .8, py = y + Math.floor(i / 3) * .8;
    box(px, py, 0, .62, .62, .5, c, { top: shade(c, 40) });
    const p = P(px + .31, py + .31, .5);
    ctx.fillStyle = '#0b0f1a'; ctx.beginPath(); ctx.ellipse(p[0], p[1], 3.5 * cam.zoom, 1.8 * cam.zoom, 0, 0, 6.29); ctx.fill();
  });
}

function parcel(x, y, z, color, s = .7) {
  box(x, y, z, s, s, s * .8, color, { top: shade(color, 26) });
  // 테이프
  line3([x + s * .5, y, z + s * .8 + .005], [x + s * .5, y + s, z + s * .8 + .005], 'rgba(255,255,255,.55)', 2 * cam.zoom);
}

function hologram(cx, cy, t, r = 1.6, color = '#4fe3ff') {
  // 바닥 투영 원
  const base = P(cx, cy, .02);
  ctx.save();
  ctx.strokeStyle = alpha(color, .8); ctx.lineWidth = 2 * cam.zoom; ctx.shadowColor = color; ctx.shadowBlur = 14 * cam.zoom;
  ctx.beginPath(); ctx.ellipse(base[0], base[1], r * TW * 1.414 * cam.zoom * .98, r * TH * 1.414 * cam.zoom * .98, 0, 0, 6.29); ctx.stroke();
  ctx.restore();
}

/* ======================= 장면 구성 ======================= */
const robots = [];
function mkRobot(o) { robots.push(o); return o; }

// 허브: 비서 실장
const chief = mkRobot({ id: 'chief', x: 17, y: 18.6, color: '#e8b23a', chest: '#fff3c4', eye: '#ffd166', antenna: '#fff', label: '비서 실장', labelColor: '#ffe08a', phase: 0, scale: 1.3, room: 'hub' });
// 생산 로봇 2
const pr1 = mkRobot({ id: 'pr1', color: '#ff8a3d', chest: '#ffd0b0', eye: '#ffd166', label: '생산 1', phase: 1, room: 'prod', labelDx: -26, labelDy: -10 });
const pr2 = mkRobot({ id: 'pr2', color: '#e06a2a', chest: '#ffd0b0', eye: '#ffe08a', phase: 2.2, room: 'prod', working: true });
const qc = mkRobot({ id: 'qc', x: 8.6, y: 8.8, color: '#f2f2f2', chest: '#9fffd0', eye: '#5cf0b0', label: '품질 검사', phase: 3, room: 'prod', working: true, labelDx: 30, labelDy: 8 });
// 물류
const lg1 = mkRobot({ id: 'lg1', color: '#2fb8e0', chest: '#c8f6ff', eye: '#4fe3ff', label: '물류', phase: .5, room: 'logi' });
const lg2 = mkRobot({ id: 'lg2', x: 29.6, y: 6.2, color: '#1f8fb8', chest: '#c8f6ff', eye: '#a0f0ff', label: '고객 응대', phase: 4, room: 'logi', working: true });
// 재무
const fn1 = mkRobot({ id: 'fn1', x: 4.2, y: 27.5, color: '#e0b83a', chest: '#fff2b0', eye: '#ffe066', label: '재무 분석', phase: 2, room: 'fin', working: true });
// 디자인
const ds1 = mkRobot({ id: 'ds1', color: '#9a6cf0', chest: '#e4d4ff', eye: '#d6b8ff', label: '디자인', phase: 1.3, room: 'design' });
// 홍보
const mk1 = mkRobot({ id: 'mk1', x: 15.2, y: 28.6, color: '#e04aa8', chest: '#ffd0ef', eye: '#ff9adf', label: '홍보', phase: 2.7, room: 'mkt', working: true });
// 허브 전달 로봇 (주문 상자 운반)
const pk1 = mkRobot({ id: 'pk1', x: 28.3, y: 9.9, color: '#39c0d8', chest: '#c8f6ff', eye: '#a0f0ff', label: '포장', phase: 1.9, room: 'logi', working: true });
const fa1 = mkRobot({ id: 'fa1', color: '#c9a233', chest: '#fff2b0', eye: '#fff0a0', label: '정산', phase: 3.6, room: 'fin' });
const md1 = mkRobot({ id: 'md1', color: '#8456d8', chest: '#e4d4ff', eye: '#d6b8ff', label: '모델링', phase: 4.4, room: 'design', working: true });
const shot = mkRobot({ id: 'shot', x: 15.6, y: 30.6, color: '#c23a8e', chest: '#ffd0ef', eye: '#ff9adf', label: '촬영', phase: .8, room: 'mkt', working: true });
const courier = mkRobot({ id: 'courier', color: '#5f7fd6', chest: '#d6e2ff', eye: '#bcd0ff', phase: 5, room: 'hub' });

const prodPath = pathFollower([[3.2, 7.2], [5.6, 7.2], [8.0, 7.2], [8.2, 9.4], [4.0, 9.6], [3.2, 7.2]], 1);
const logiPath = pathFollower([[25.2, 8.6], [27.4, 9.2], [30.6, 8.8], [31.2, 5.4], [28.5, 4.4], [25.6, 5.2], [25.2, 8.6]], 1);
const designPath = pathFollower([[25, 27], [27.5, 26.2], [30, 27.4], [29, 30.5], [25.6, 30.4], [25, 27]], 1);
pathFollower.fin = pathFollower([[3.4, 30.4], [6.2, 30.8], [7.6, 29.4], [6.4, 25.2], [3.2, 25.0], [2.6, 27.6], [3.4, 30.4]], 1);
pathFollower.design2 = pathFollower([[30.6, 25.6], [31.4, 28.4], [30.4, 31.2], [28.2, 31.6], [27.4, 30.2], [29.2, 26.4], [30.6, 25.6]], 1);
const courierPath = pathFollower([[17, 16.5], [14.2, 14.6], [12.2, 12.4], [12, 7], [11.2, 6], [8, 6], [11.2, 6], [12, 7], [12.2, 12.4], [14.2, 14.6], [17, 16.5], [19.8, 14.6], [22, 12.2], [22, 7], [23, 6], [25, 6], [23, 6], [22, 7], [22, 12.2], [19.8, 14.6], [17, 16.5]], 1);

function updateRobots(t) {
  let p = prodPath(t * .9); pr1.x = p[0]; pr1.y = p[1]; pr1.moving = true;
  pr2.x = 6.9; pr2.y = 4.6;
  p = logiPath(t * .8); lg1.x = p[0]; lg1.y = p[1]; lg1.moving = true;
  lg1.carry = (Math.floor(t * .8 / 6) % 2) ? '#d2a066' : null;
  p = designPath(t * .6); ds1.x = p[0]; ds1.y = p[1]; ds1.moving = true;
  let q = pathFollower.fin(t * .7); fa1.x = q[0]; fa1.y = q[1]; fa1.moving = true;
  q = pathFollower.design2(t * .5); md1.x = q[0]; md1.y = q[1]; md1.moving = true;
  p = courierPath(t * 1.25); courier.x = p[0]; courier.y = p[1]; courier.moving = true; courier.carry = '#d2a066';
  chief.moving = false;
}

/* 주문 흐름 애니메이션: 대기 → 생산 → 검사 → 포장 → 발송 */
const flow = [];
function spawnFlow() {
  flow.length = 0;
  waitingList.forEach((o, i) => flow.push({ o, stage: 'wait', i }));
  makingList.forEach((o, i) => flow.push({ o, stage: 'make', i }));
}
spawnFlow();

function drawConveyor(t) {
  // 생산 → 품질 검사 컨베이어
  box(3.0, 8.3, 0, 6.4, .9, .55, '#30384c', { top: '#3a4358' });
  ctx.save();
  for (let k = 0; k < 12; k++) {
    const xx = 3.05 + ((k * .55 + (t * .6) % .55));
    if (xx < 9.3) line3([xx, 8.32, .56], [xx, 9.18, .56], 'rgba(255,255,255,.18)', 1.5);
  }
  ctx.restore();
  // 물류 포장 컨베이어 → 출고 도크
  box(24.2, 8.2, 0, 6.8, .9, .55, '#26384c', { top: '#30465e' });
  ctx.save();
  for (let k = 0; k < 13; k++) {
    const xx = 24.25 + ((k * .55 + (t * .6) % .55));
    if (xx < 30.9) line3([xx, 8.22, .56], [xx, 9.08, .56], 'rgba(120,220,255,.22)', 1.5);
  }
  ctx.restore();
}

function drawOrderBoxes(t) {
  // 대기 주문: 생산실 앞 대기열에 상자 + 고객명
  waitingList.forEach((o, i) => {
    const x = 1.8 + (i % 3) * 1.15, y = 9.9 - Math.floor(i / 3) * 0 ; // 한 줄
    const yy = 9.55;
    const xx = 1.7 + i * 1.25;
    if (xx > 9.2) return;
  });
  // 대기열 선반
  box(1.5, 9.3, 0, 8.6, 1.3, .25, '#2a3044');
}

/* ======================= 부서별 장면 ======================= */
function sceneProd(t) {
  const r = ROOMS.prod;
  drawRoomWalls(r, t, 3.6);
  // 벽면 제품 사진
  wallImage(getImg('p_mat'), 'y', r.y, r.x + 5.6, r.x + 8.8, 1.2, 3.2, 'rgba(255,138,61,.8)');
  // 프린터 3대
  const active = S.making;
  for (let i = 0; i < 3; i++) {
    const x = 1.8 + i * 2.6, y = 2.0;
    const on = i < Math.min(3, active);
    add(x + 1.1, y + 1, 1, ((tt) => () => printer(x, y, tt, i, on, (i + 1) + '호기' + (on ? ' · 가동' : ' · 대기')))(t), 0);
  }
  add(9.2, 2.4, .3, () => filamentSpools(9.0, 1.8));
  add(6, 8.7, .3, () => drawConveyor(t));
  add(5, 10, .1, () => drawOrderBoxes(t));
  // 대기 주문 상자
  waitingList.forEach((o, i) => {
    const xx = 1.75 + i * 1.38, yy = 9.55;
    const warn = alerts.some(a => a.name === o.name);
    add(xx + .4, yy + .4, .5, () => {
      parcel(xx, yy, .25, warn ? '#e0762f' : '#c8924e', .8);
      text3(xx + .4, yy + .95, .1, o.name.length > 5 ? o.name.slice(-3) : o.name, { size: 9.5, color: warn ? '#ffd0a0' : '#e8dcc8', bg: 'rgba(6,10,22,.65)' });
    });
  });
  // 제작중 주문: 프린터 앞 작업대 위 상자
  makingList.forEach((o, i) => {
    const xx = 2.0 + i * 2.55, yy = 4.6;
    const ready = /출고 대기/.test(o.memo || '');
    add(xx + .4, yy + .4, .4, () => {
      box(xx - .25, yy - .2, 0, 1.4, 1.1, .7, '#34303a');
      parcel(xx, yy, .7, ready ? '#3fb6d8' : '#e0762f', .8);
      text3(xx + 1.15, yy + .15, .9, o.name + (ready ? ' · 출고대기' : ''), { size: 9.5, color: ready ? '#b8f0ff' : '#ffd0b0', bg: 'rgba(6,10,22,.68)' });
    });
  });
  // MAT 진행 표시 (공재갑)
  add(9.3, 5.6, 1, () => {
    box(9.1, 4.6, 0, 1.5, 2.4, 1.3, '#2c3142');
    const matNow = MODEL.matProgress;
    const pct = matNow && matNow.total ? Math.max(0.04, Math.min(1, matNow.done / matNow.total)) : 0.04;
    const a = P(9.1, 7.0, 1.05), b = P(9.1, 4.6, 1.05);
    text3(9.85, 7.02, 1.0, '', {});
    // 진행 막대 (앞면)
    const p0 = P(9.12, 7.01, .35), p1 = P(9.12, 4.62, .35), p2 = P(9.12, 4.62, .62), p3 = P(9.12, 7.01, .62);
    poly([p0, p1, p2, p3], '#151a28');
    const q1 = [p0[0] + (p1[0] - p0[0]) * pct, p0[1] + (p1[1] - p0[1]) * pct];
    const q2 = [p3[0] + (p2[0] - p3[0]) * pct, p3[1] + (p2[1] - p3[1]) * pct];
    poly([p0, q1, q2, p3], '#ffb020');
    const mat = MODEL.matProgress;
    const matLabel = mat ? ('MAT ' + mat.name + ' ' + mat.done + '/' + mat.total) : 'MAT 진행 없음';
    text3(9.85, 7.05, 1.9, matLabel, { size: 10, color: '#ffe0a0', bg: 'rgba(6,10,22,.7)' });
  });
}

function sceneLogi(t) {
  const r = ROOMS.logi;
  drawRoomWalls(r, t, 3.4);
  wallImage(getImg('p_phone'), 'y', r.y, r.x + .8, r.x + 4.2, 1.1, 3.1, 'rgba(53,214,255,.8)');
  wallImage(getImg('p_other'), 'x', r.x, r.y + 1.0, r.y + 4.4, 1.1, 3.1, 'rgba(53,214,255,.8)');
  add(27, 8.6, .3, () => drawConveyor(t));
  // 컨베이어 위 상자 이동 (완료 흐름 연출)
  for (let k = 0; k < 3; k++) {
    const xx = 24.3 + ((t * .55 + k * 2.2) % 6.2);
    add(xx + .3, 8.6, .9, () => parcel(xx, 8.32, .56, '#d2a066', .62));
  }
  // 출고 도크와 우체국 트럭
  add(31.6, 9.4, .2, () => {
    floorRect(31.2, 8.0, 3.4, 3.2, '#1a2236', 'rgba(53,214,255,.5)', 1.5);
    // 트럭
    box(31.6, 8.4, .25, 2.4, 1.5, 1.3, '#d8453a', { top: '#f0604f' });
    box(33.9, 8.55, .25, .8, 1.25, .9, '#e8ecf4', { top: '#ffffff' });
    // 바퀴
    [[32.1, 9.95], [33.5, 9.95], [34.3, 9.85]].forEach(([wx, wy]) => { const p = P(wx, wy, .25); ctx.fillStyle = '#0a0d16'; ctx.beginPath(); ctx.ellipse(p[0], p[1], 5 * cam.zoom, 5 * cam.zoom, 0, 0, 6.29); ctx.fill(); ctx.fillStyle = '#5a6478'; ctx.beginPath(); ctx.ellipse(p[0], p[1], 2 * cam.zoom, 2 * cam.zoom, 0, 0, 6.29); ctx.fill(); });
    text3(32.8, 8.3, 1.9, '우체국 택배', { size: 10, color: '#ffd0cc', bg: 'rgba(6,10,22,.7)' });
  });
  // 택배 상자 적재
  add(24.5, 3.2, .5, () => {
    for (let i = 0; i < 3; i++) parcel(24.0 + i * .85, 2.2, 0, '#c8924e', .75);
    parcel(24.4, 2.2, .6, '#d2a066', .75);
    text3(25.2, 3.3, .1, '발송 준비', { size: 10, color: '#c8f6ff', bg: 'rgba(6,10,22,.65)' });
  });
  // 고객 응대 데스크 + 모니터
  add(29.5, 4.8, .6, () => {
    box(28.4, 4.0, 0, 2.6, 1.2, .95, '#2b3c55');
    box(29.2, 4.2, .95, 1.1, .12, .8, '#0e1626', { top: '#16223a' });
    const a = P(29.2, 4.33, 1.65), b = P(30.3, 4.33, 1.65), c = P(30.3, 4.33, 1.02), d = P(29.2, 4.33, 1.02);
    poly([a, b, c, d], '#0a2a3a');
    ctx.save(); ctx.strokeStyle = '#4fe3ff'; ctx.lineWidth = 1.2 * cam.zoom;
    for (let k = 0; k < 3; k++) { const y0 = 1.5 - k * .16; const s0 = P(29.3, 4.34, y0), s1 = P(30.2 - k * .2, 4.34, y0); ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s1[0], s1[1]); ctx.stroke(); }
    ctx.restore();
  });
  // 출고 대기(제작 완료) 표시
  const readyList = makingList.filter(o => /출고 대기/.test(o.memo || ''));
  readyList.forEach((o, i) => {
    add(26.5, 6.6, .5, () => { parcel(26.2, 6.3, 0, '#3fb6d8', .85); text3(26.6, 7.3, .1, o.name + ' · 출고 대기', { size: 10, color: '#b8f0ff', bg: 'rgba(6,10,22,.7)' }); });
  });
}

function sceneFin(t) {
  const r = ROOMS.fin;
  drawRoomWalls(r, t, 3.4);
  // 홀로그램 막대 차트: 월별 주문 수
  add(5.5, 27, 1, () => {
    box(2.2, 25.2, 0, 6.4, 3.2, .35, '#2e2c22', { top: '#3a3728' });
    const months = Object.keys(monthCount).sort();
    const max = Math.max(...months.map(m => monthCount[m]), 1);
    months.forEach((m, i) => {
      const h = .4 + 2.6 * monthCount[m] / max * (0.92 + .08 * Math.sin(t * 2 + i));
      const x = 2.7 + i * 1.45;
      ctx.save(); ctx.globalAlpha = .88;
      box(x, 26.0, .35, .95, .95, h, '#e0b83a', { top: '#fff0a8', glow: '#ffe066' });
      ctx.restore();
      text3(x + .48, 27.2, .4, m.slice(5) + '월', { size: 9.5, color: '#fff2b0' });
      text3(x + .48, 26.45, .35 + h + .35, String(monthCount[m]), { size: 10.5, color: '#fff6cc' });
    });
    text3(5.4, 25.0, 3.9, '월별 주문 수', { size: 11, color: '#ffe9a0', bg: 'rgba(6,10,22,.7)' });
  });
  // 결제구분 기둥
  const pays = [['결제완료', S.paid, '#5cf0b0'], ['증정', S.gift, '#4fe3ff'], ['무상 AS', S.as, '#b58cff'], ['베타', S.beta, '#ff9adf'], ['미입금', S.unpaid, '#ff4d6d']];
  add(9.4, 29.5, .5, () => {
    pays.forEach((p, i) => {
      const x = 8.9, y = 24.2 + i * 1.55;
      const h = .25 + 2.2 * (p[1] / Math.max(S.total, 1));
      box(x, y, 0, .9, .9, h, p[2], { glow: p[2] });
      text3(x + .45, y + 1.1, .05, p[0] + ' ' + p[1], { size: 9.5, color: '#eef3ff', bg: 'rgba(6,10,22,.65)' });
    });
  });
  // 금고/데이터 서버
  add(2.6, 30.5, .8, () => { box(1.8, 29.8, 0, 1.6, 1.4, 2.0, '#3a3f52'); const p = P(1.8, 30.5, 1.0); ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(p[0], p[1], 4 * cam.zoom, 0, 6.29); ctx.fill(); });
  // 책상
  add(4.2, 29.3, .5, () => { box(3.2, 28.8, 0, 2.2, 1.1, .85, '#3b3626'); });
}

function sceneDesign(t) {
  const r = ROOMS.design;
  drawRoomWalls(r, t, 3.6);
  wallImage(getImg('p_tablet'), 'y', r.y, r.x + 1.0, r.x + 4.6, 1.1, 3.2, 'rgba(181,140,255,.85)');
  // 회전 홀로그램 모델 (와이어프레임 거치대 느낌)
  add(28, 28, 1.5, () => {
    box(26.8, 26.8, 0, 2.4, 2.4, .5, '#2e2850', { top: '#3a3266' });
    const c = P(28, 28, 1.9);
    ctx.save();
    ctx.translate(c[0], c[1]);
    ctx.shadowColor = '#b58cff'; ctx.shadowBlur = 14 * cam.zoom;
    ctx.strokeStyle = 'rgba(200,170,255,.95)'; ctx.lineWidth = 1.6 * cam.zoom;
    const a = t * .8, R = 26 * cam.zoom;
    // 회전하는 3D 상자 와이어프레임
    const verts = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([x,y,zz]) => {
      const xr = x * Math.cos(a) - y * Math.sin(a), yr = x * Math.sin(a) + y * Math.cos(a);
      return [(xr - yr) * R * .7, ((xr + yr) * R * .35) - zz * R * .6];
    });
    const E = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    ctx.beginPath(); E.forEach(([i, j]) => { ctx.moveTo(verts[i][0], verts[i][1]); ctx.lineTo(verts[j][0], verts[j][1]); }); ctx.stroke();
    ctx.restore();
    // 빛기둥
    const b = P(28, 28, .5);
    const g = ctx.createLinearGradient(b[0], b[1], b[0], b[1] - 70 * cam.zoom);
    g.addColorStop(0, 'rgba(181,140,255,.28)'); g.addColorStop(1, 'rgba(181,140,255,0)');
    poly([[b[0] - 30 * cam.zoom, b[1]], [b[0] + 30 * cam.zoom, b[1]], [b[0] + 16 * cam.zoom, b[1] - 75 * cam.zoom], [b[0] - 16 * cam.zoom, b[1] - 75 * cam.zoom]], g);
    text3(28, 29.6, .1, '3D 모델 검토', { size: 10, color: '#e4d4ff', bg: 'rgba(6,10,22,.65)' });
  });
  // 설계 책상
  add(25, 30.5, .5, () => {
    box(24.0, 30.0, 0, 2.4, 1.2, .85, '#332c52');
    // 기울어진 제도판 + 도면 선
    box(24.3, 30.1, .85, 1.8, .9, .08, '#1d3a66', { top: '#234a80' });
    for (let k = 0; k < 3; k++) line3([24.5, 30.25 + k * .22, .95], [25.3 + k * .2, 30.25 + k * .22, .95], 'rgba(150,220,255,.8)', 1.2);
    text3(25.2, 31.5, .1, '설계 제도판', { size: 9.5, color: '#e4d4ff', bg: 'rgba(6,10,22,.6)' });
  });
  // 시제품 진열 선반
  add(31.4, 30.8, 1, () => {
    box(30.6, 30.2, 0, 2.0, 1.0, .12, '#3a3266');
    box(30.6, 30.2, 1.0, 2.0, 1.0, .1, '#3a3266');
    box(30.6, 30.2, 2.0, 2.0, 1.0, .1, '#3a3266');
    box(30.6, 30.2, 0, .12, 1.0, 2.1, '#2a2450'); box(32.48, 30.2, 0, .12, 1.0, 2.1, '#2a2450');
    const cols = ['#ff8a3d', '#4fe3ff', '#ffd166', '#ff5cc8', '#5cf0b0', '#e8e8e8'];
    for (let lv = 0; lv < 2; lv++) for (let k = 0; k < 3; k++) {
      const x = 30.85 + k * .58, z = .12 + lv * 1.0;
      box(x, 30.4, z, .42, .5, .38 + ((k + lv) % 2) * .18, cols[lv * 3 + k]);
    }
    text3(31.6, 31.5, .1, '시제품 선반', { size: 9.5, color: '#e4d4ff', bg: 'rgba(6,10,22,.6)' });
  });
  //  compatibility check station
  add(25.2, 25.4, .8, () => {
    box(24.2, 24.6, 0, 1.8, 1.4, 1.0, '#332c52');
    const c = P(25.1, 25.3, 1.9 + Math.sin(t * 2) * .05);
    ctx.save(); ctx.strokeStyle = '#ff7a8a'; ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 10; ctx.lineWidth = 1.6 * cam.zoom;
    ctx.beginPath(); ctx.ellipse(c[0], c[1], 16 * cam.zoom, 9 * cam.zoom, 0, 0, 6.29); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c[0] - 10 * cam.zoom, c[1] + 5 * cam.zoom); ctx.lineTo(c[0] + 10 * cam.zoom, c[1] - 5 * cam.zoom); ctx.stroke();
    ctx.restore();
    text3(25.1, 26.3, .1, '뒷자리 커버 호환 검토', { size: 9.5, color: '#ffc0c8', bg: 'rgba(6,10,22,.65)' });
  });
  add(31, 25.5, .5, () => { box(30.2, 24.4, 0, 1.8, 1.8, .9, '#332c52'); box(30.6, 24.7, .9, .9, .9, .5, '#b58cff', { glow: '#b58cff' }); });
}

function sceneMkt(t) {
  const r = ROOMS.mkt;
  drawRoomWalls(r, t, 3.4);
  // 대형 전광판
  add(16, 24, 2, () => {
    wallImage(getImg('p_phone'), 'y', r.y, r.x + .6, r.x + 4.0, 1.0, 3.0, 'rgba(255,92,200,.85)');
    wallImage(getImg('p_mat'), 'x', r.x, r.y + .6, r.y + 4.0, 1.0, 3.0, 'rgba(255,92,200,.85)');
  });
  // SNS 게시 현황 타워
  add(19.5, 27.5, 1, () => {
    box(18.8, 26.4, 0, 1.6, 1.6, 2.6, '#3a2440', { top: '#4a2e52' });
    const days = [['Day1', true], ['Day2', true], ['Day3', false]];
    days.forEach((dd, i) => {
      const p = P(18.8, 27.2, .6 + i * .7);
      ctx.save(); ctx.fillStyle = dd[1] ? '#5cf0b0' : '#ffb020'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8 + 4 * Math.sin(t * 3 + i);
      ctx.beginPath(); ctx.arc(p[0] - 4 * cam.zoom, p[1], 3.5 * cam.zoom, 0, 6.29); ctx.fill(); ctx.restore();
    });
    text3(19.6, 28.3, .1, '게시 현황 미연결', { size: 9.5, color: '#ffd0ef', bg: 'rgba(6,10,22,.65)' });
    text3(19.6, 28.3, 3.2, '반응 수치 없음', { size: 9.5, color: '#ffd9a0', bg: 'rgba(6,10,22,.7)' });
  });
  // 제품 진열 단상
  add(19.6, 30.6, .6, () => {
    [[18.6, '#ff8a3d'], [19.8, '#4fe3ff']].forEach(([x, c], i) => {
      box(x, 30.0, 0, 1.0, 1.0, .7 + i * .25, '#3a2440', { top: '#4a2e52' });
      box(x + .22, 30.22, .7 + i * .25, .56, .56, .4, c, { glow: c });
    });
    text3(19.7, 31.4, .1, '제품 진열', { size: 9.5, color: '#ffd0ef', bg: 'rgba(6,10,22,.6)' });
  });
  // 반응 홀로그램: 반응 수치가 기록되지 않아 장식만 표시. 숫자를 실제 데이터처럼 보여 주지 않음.
  add(13.6, 26.4, 1.2, () => {
    const b = P(13.6, 26.4, .05);
    ctx.save(); ctx.globalAlpha = .55;
    for (let k = 0; k < 5; k++) {
      const h = 10 + 8 * (0.5 + 0.5 * Math.sin(t * 1.6 + k * .9));
      const x = b[0] + (k - 2) * 9 * cam.zoom;
      const g = ctx.createLinearGradient(0, b[1] - h * cam.zoom, 0, b[1]);
      g.addColorStop(0, 'rgba(255,120,210,.55)'); g.addColorStop(1, 'rgba(255,120,210,.12)');
      ctx.fillStyle = g; ctx.fillRect(x, b[1] - h * cam.zoom, 6 * cam.zoom, h * cam.zoom);
    }
    ctx.restore();
    text3(13.6, 26.4, 1.55, '반응 수치 미기록 · 장식', { size: 9.5, color: '#ffd0ef', bg: 'rgba(6,10,22,.7)' });
  });
  // 촬영 조명/카메라
  add(14, 30.5, .8, () => {
    box(13.4, 30.2, 0, .25, .25, 1.8, '#555');
    box(13.1, 30.0, 1.8, .9, .7, .55, '#222838');
    box(16.9, 30.9, 0, .18, .18, 2.4, '#666a78'); box(16.4, 30.6, 2.4, 1.2, .7, .25, '#fff4d0', { glow: '#ffe9a0' });
    const p = P(13.1, 30.35, 2.05); ctx.fillStyle = '#9fd0ff'; ctx.beginPath(); ctx.arc(p[0], p[1], 3 * cam.zoom, 0, 6.29); ctx.fill();
  });
}

function sceneHub(t) {
  const r = ROOMS.hub;
  // 허브는 낮은 유리 난간 느낌: 바닥 원형 단상
  floorRect(r.x - .3, r.y - .3, r.w + .6, r.d + .6, '#161f38');
  drawRoomFloor(r, t);
  // 중앙 단상
  add(17, 17, .3, () => {
    box(15.4, 15.4, 0, 3.2, 3.2, .45, '#243156', { top: '#2e3d6a' });
    box(15.9, 15.9, .45, 2.2, 2.2, .3, '#2c3a68', { top: '#3a4c84' });
    hologram(17, 17, t, 2.3, '#ffd166');
    // 홀로그램 구체
    const c = P(17, 17, 2.6 + Math.sin(t * 1.5) * .12);
    ctx.save();
    const g = ctx.createRadialGradient(c[0] - 6 * cam.zoom, c[1] - 6 * cam.zoom, 2, c[0], c[1], 26 * cam.zoom);
    g.addColorStop(0, 'rgba(255,245,210,.95)'); g.addColorStop(.4, 'rgba(255,209,102,.65)'); g.addColorStop(1, 'rgba(255,170,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c[0], c[1], 28 * cam.zoom, 0, 6.29); ctx.fill();
    // 궤도 링
    ctx.strokeStyle = 'rgba(255,224,138,.85)'; ctx.lineWidth = 1.6 * cam.zoom;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath(); ctx.ellipse(c[0], c[1], 36 * cam.zoom, 12 * cam.zoom, t * (.6 + k * .3) + k * 1.2, 0, 6.29); ctx.stroke();
    }
    ctx.restore();
    // 빛기둥
    const b = P(17, 17, .75);
    const gg = ctx.createLinearGradient(b[0], b[1], b[0], b[1] - 90 * cam.zoom);
    gg.addColorStop(0, 'rgba(255,209,102,.22)'); gg.addColorStop(1, 'rgba(255,209,102,0)');
    poly([[b[0] - 34 * cam.zoom, b[1]], [b[0] + 34 * cam.zoom, b[1]], [b[0] + 18 * cam.zoom, b[1] - 95 * cam.zoom], [b[0] - 18 * cam.zoom, b[1] - 95 * cam.zoom]], gg);
  });
  // 허브 주변 데이터 기둥 4개
  [[13.6, 13.6], [20.4, 13.6], [13.6, 20.4], [20.4, 20.4]].forEach(([x, y], i) => {
    add(x, y, 1, () => {
      box(x - .35, y - .35, 0, .7, .7, 1.9, '#26345a');
      const p = P(x, y, 2.1 + Math.sin(t * 2 + i) * .08);
      ctx.save(); ctx.fillStyle = ['#ff8a3d', '#35d6ff', '#ffe066', '#b58cff'][i]; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(p[0], p[1], 4.5 * cam.zoom, 0, 6.29); ctx.fill(); ctx.restore();
    });
  });
}

/* 경고 비콘: 확인 필요 주문 위치 */
function drawBeacons(t) {
  alerts.forEach((a, i) => {
    let pos = null;
    const wi = waitingList.findIndex(o => o.name === a.name);
    const mi = makingList.findIndex(o => o.name === a.name);
    if (wi >= 0) pos = [1.75 + wi * 1.38 + .4, 9.95, 1.3];
    else if (mi >= 0) pos = [2.0 + mi * 2.55 + .4, 5.0, 2.0];
    if (/출고 대기/.test(a.memo || '')) pos = [26.6, 6.7, 1.6];
    if (!pos) return;
    const p = P(pos[0], pos[1], pos[2]);
    const pulse = (t * 1.2 + i * .3) % 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,77,109,' + (1 - pulse) + ')'; ctx.lineWidth = 2 * cam.zoom;
    ctx.beginPath(); ctx.ellipse(p[0], p[1] + 14 * cam.zoom, (8 + pulse * 22) * cam.zoom, (4 + pulse * 11) * cam.zoom, 0, 0, 6.29); ctx.stroke();
    ctx.restore();
  });
}

/* 주문 캡슐: 대기 주문은 허브→생산, 완료 흐름은 생산→물류 느낌의 이동 표시 */
function drawCapsules(t) {
  const lanes = [
    { a: [17, 17], b: [6.5, 6.5], col: '#ffb020', n: Math.max(1, Math.min(4, S.waiting)), tag: '대기' },
    { a: [8.5, 6.5], b: [25.5, 6.5], col: '#4fe3ff', n: 2, tag: '출고' },
    { a: [25, 9], b: [31.5, 9.2], col: '#5cf0b0', n: 2, tag: '' },
  ];
  lanes.forEach((L, li) => {
    for (let k = 0; k < L.n; k++) {
      const u = (t * .12 + k / L.n + li * .2) % 1;
      const x = L.a[0] + (L.b[0] - L.a[0]) * u, y = L.a[1] + (L.b[1] - L.a[1]) * u;
      const p = P(x, y, 1.1 + Math.sin(t * 3 + k) * .1), s = cam.zoom;
      ctx.save();
      ctx.shadowColor = L.col; ctx.shadowBlur = 12 * s;
      ctx.fillStyle = L.col; roundRect(p[0] - 7 * s, p[1] - 5 * s, 14 * s, 10 * s, 3 * s); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(p[0] - 1 * s, p[1] - 5 * s, 2 * s, 10 * s);
      ctx.restore();
    }
  });
}
/* 부서 간 연결 빛줄기 (허브 → 부서) */
function drawLinks(t) {
  const hub = [17, 17];
  const targets = { prod: [6, 6, '#ff8a3d'], logi: [28, 6, '#35d6ff'], fin: [6, 28, '#ffe066'], design: [28, 28, '#b58cff'], mkt: [17, 28, '#ff5cc8'] };
  Object.entries(targets).forEach(([k, v], idx) => {
    const a = P(hub[0], hub[1], .1), b = P(v[0], v[1], .1);
    ctx.save();
    ctx.strokeStyle = alpha(v[2], .22); ctx.lineWidth = 3 * cam.zoom;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    for (let j = 0; j < 3; j++) {
      const u = ((t * .25 + j / 3 + idx * .13) % 1);
      const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
      ctx.fillStyle = v[2]; ctx.shadowColor = v[2]; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(x, y, 3.2 * cam.zoom, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  });
}

/* 공중 간판 */
function drawSigns(t) {
  const info = {
    hub: ['중앙 허브 · 비서 실장', '진행 중 ' + (S.making + S.waiting) + '건 조율'],
    prod: ['생산·품질', '제작중 ' + S.making + ' · 대기 ' + S.waiting + ' · 프린터 3대'],
    logi: ['고객·물류', '유효 주문 ' + S.total + ' · 완료 ' + S.done + ' · 우체국 ' + S.post],
    fin: ['재무·분석', '결제완료 ' + S.paid + ' · 증정 ' + S.gift + ' · 미입금 ' + S.unpaid],
    design: ['디자인개발', (topProducts[0] ? ('판매 1위 ' + topProducts[0][0]) : '제품 모델 검토') + ' · 뒷자리 커버 호환'],
    mkt: ['홍보마케팅', '반응 수치 미기록 · 장식 화면'],
  };
  const phone = W < 720;
  const placed = [];
  ROOM_LIST.forEach(r => {
    const cx = r.x + r.w / 2, cy = r.y + (r.id === 'hub' ? -0.2 : -0.6);
    const top = r.id === 'hub' ? 6.2 : 5.3;
    const bob = Math.sin(t * 1.4 + r.x) * .08;
    const p = P(cx, cy, top + bob);
    const [title, sub] = info[r.id];
    const compact = phone;
    const z = compact ? .82 : Math.max(.7, cam.zoom);
    ctx.font = '800 ' + (15 * z) + 'px "Noto Sans CJK KR",sans-serif';
    const w1 = ctx.measureText(title).width;
    ctx.font = '500 ' + (11.5 * z) + 'px "Noto Sans CJK KR",sans-serif';
    const w2 = compact ? 0 : ctx.measureText(sub).width;
    const w = Math.max(w1, w2) + 26 * z, h = (compact ? 28 : 44) * z;
    placed.push({ r, title, sub, compact, z, w, h, x: p[0], y: p[1], base: P(cx, cy, r.id === 'hub' ? 4.6 : 3.7) });
  });
  if (phone) separatePhoneSigns(placed);
  placed.forEach(s => {
    const { r, title, sub, compact, z, w, h } = s;
    if (phone && (s.base[0] < -30 || s.base[0] > W + 30)) { r._sign = null; return; }
    const p = [s.x, s.y];
    ctx.save();
    // 연결선
    ctx.strokeStyle = alpha(r.accent, .5); ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1] + h / 2); ctx.lineTo(s.base[0], s.base[1]); ctx.stroke(); ctx.setLineDash([]);
    const hov = hoverRoom === r.id || selectedRoom === r.id;
    ctx.shadowColor = r.accent; ctx.shadowBlur = (hov ? 24 : 12) * z;
    const g = ctx.createLinearGradient(0, p[1] - h / 2, 0, p[1] + h / 2);
    g.addColorStop(0, 'rgba(22,32,60,.95)'); g.addColorStop(1, 'rgba(8,12,26,.95)');
    ctx.fillStyle = g; roundRect(p[0] - w / 2, p[1] - h / 2, w, h, 10 * z); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = r.accent; ctx.lineWidth = (hov ? 2.4 : 1.5) * z; ctx.stroke();
    ctx.fillStyle = r.accent; ctx.fillRect(p[0] - w / 2 + 8 * z, p[1] + h / 2 - 3 * z, w - 16 * z, 2 * z);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 ' + (15 * z) + 'px "Noto Sans CJK KR",sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText(title, p[0], compact ? p[1] : p[1] - 8 * z);
    if (!compact) {
      ctx.font = '500 ' + (11.5 * z) + 'px "Noto Sans CJK KR",sans-serif'; ctx.fillStyle = '#c3d1ee';
      ctx.fillText(sub, p[0], p[1] + 10 * z);
    }
    ctx.restore();
    r._sign = [p[0], p[1], w, h];
  });
}
function separatePhoneSigns(signs) {
  const top = 208, bottom = H - 188, left = 8, right = W - 8;
  for (let n = 0; n < 16; n++) {
    for (let i = 0; i < signs.length; i++) {
      for (let j = i + 1; j < signs.length; j++) {
        const a = signs[i], b = signs[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const ox = (a.w + b.w) / 2 + 6 - Math.abs(dx);
        const oy = (a.h + b.h) / 2 + 6 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        if (ox < oy) {
          const push = ox / 2 + .5;
          const dir = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
          a.x -= dir * push; b.x += dir * push;
        } else {
          const push = oy / 2 + .5;
          const dir = dy === 0 ? (i % 2 ? 1 : -1) : Math.sign(dy);
          a.y -= dir * push; b.y += dir * push;
        }
      }
    }
    for (const s of signs) {
      s.x = Math.max(left + s.w / 2, Math.min(right - s.w / 2, s.x));
      s.y = Math.max(top + s.h / 2, Math.min(bottom - s.h / 2, s.y));
    }
  }
}

/* ======================= 카메라 · 순회 ======================= */
const focusPts = {
  all: { x: 17, y: 17, zoom: null },
  hub: { x: 17, y: 17, zoom: 1.12 },
  prod: { x: 6, y: 6.2, zoom: 1.28 },
  logi: { x: 28.5, y: 6, zoom: 1.4 },
  fin: { x: 6, y: 28, zoom: 1.4 },
  design: { x: 28, y: 28, zoom: 1.4 },
  mkt: { x: 17, y: 28, zoom: 1.4 },
};
function fitZoom() {
  if (W < 720) {
    // 휴대폰은 폭에 맞춰 축소하지 않고, 위아래 빈 공간을 줄이도록 높이에 맞춘다. 옆 부서는 밀어서 본다.
    const availH = Math.max(240, H - 210 - 196);
    return Math.max(.26, Math.min(.34, availH / 1280));
  }
  return Math.max(.34, Math.min((W - 60) / 2540, (H - 210) / 1340));
}
function focusOn(key, zoomOverride) {
  const f = focusPts[key] || focusPts.all;
  const zoom = zoomOverride || f.zoom || fitZoom();
  cam.tz = zoom;
  // 목표 지점이 화면 중앙에 오도록
  const sx = (f.x - f.y) * TW * zoom, sy = (f.x + f.y) * TH * zoom;
  const panelShift = (key !== 'all' && (hooks.isPanelOpen() || selectedRoom)) ? (W < 720 ? 0 : -230) : 0;
  cam.tx = -sx + panelShift;
  cam.ty = -sy + (key === 'all' ? (W < 720 ? -6 : 78) : key === 'hub' ? (W < 720 ? 28 : 96) : (W < 720 ? 24 : 78));
}
const tour = { on: false, idx: 0, last: -99, seq: ['all', 'hub', 'prod', 'logi', 'fin', 'design', 'mkt'] };
function tourStep(t) {
  if (t - tour.last > 6.5) {
    tour.last = t;
    const key = tour.seq[tour.idx % tour.seq.length];
    tour.idx++;
    focusOn(key);
    if (key === 'all') { selectedRoom = null; hooks.onClosePanel(); } else { selectedRoom = key; hooks.onSelectRoom(key); }
  }
}


/* ======================= 입력 ======================= */
function roomAt(mx, my) {
  for (const r of ROOM_LIST) {
    const s = r._sign; if (s && Math.abs(mx - s[0]) <= s[2] / 2 && Math.abs(my - s[1]) <= s[3] / 2) return r.id;
  }
  const px = (mx - W / 2 - cam.x) / cam.zoom, py = (my - H / 2 - cam.y) / cam.zoom;
  const x = (px / TW + py / TH) / 2, y = (py / TH - px / TW) / 2;
  for (const r of ROOM_LIST) if (x >= r.x - .3 && x <= r.x + r.w + .3 && y >= r.y - .3 && y <= r.y + r.d + .6) return r.id;
  return null;
}
function robotAt(mx, my) {
  for (const rb of robots) { const s = rb._screen; if (s && Math.hypot(mx - s[0], my - s[1]) < s[2]) return rb; }
  return null;
}
let drag = null, moved = false;
function pointerPos(e) {
  const r = cv.getBoundingClientRect();
  const src = e.touches && e.touches[0] ? e.touches[0] : (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e);
  return { x: src.clientX, y: src.clientY, lx: src.clientX - r.left, ly: src.clientY - r.top };
}
function onDown(e) {
  const p = pointerPos(e);
  drag = { x: p.x, y: p.y, cx: cam.tx, cy: cam.ty }; moved = false; cv.classList.add('drag');
}
function onMove(e) {
  const p = pointerPos(e);
  if (drag) {
    const dx = p.x - drag.x, dy = p.y - drag.y;
    if (Math.hypot(dx, dy) > 4) { moved = true; userCam = true; setTour(false); }
    cam.tx = drag.cx + dx; cam.ty = drag.cy + dy;
    if (e.cancelable) e.preventDefault();
  } else if (!e.touches) {
    hoverRoom = robotAt(p.x, p.y)?.room || roomAt(p.lx, p.ly);
    cv.style.cursor = hoverRoom ? 'pointer' : 'grab';
  }
}
function onUp(e) {
  cv.classList.remove('drag');
  if (drag && !moved) {
    const p = pointerPos(e);
    const rb = robotAt(p.x, p.y);
    const id = rb ? rb.room : roomAt(p.lx, p.ly);
    if (id) { setTour(false); userCam = true; selectedRoom = id; hooks.onSelectRoom(id); focusOn(id); cam.zoom = cam.tz; cam.x = cam.tx; cam.y = cam.ty; }
  }
  drag = null;
}
cv.addEventListener('mousedown', onDown);
window.addEventListener('mousemove', onMove);
window.addEventListener('mouseup', onUp);
cv.addEventListener('touchstart', onDown, { passive: true });
cv.addEventListener('touchmove', onMove, { passive: false });
cv.addEventListener('touchend', onUp);
function onWheel(e) {
  e.preventDefault();
  cam.tz = Math.max(.16, Math.min(2.6, cam.tz * (e.deltaY < 0 ? 1.1 : .9)));
  setTour(false); userCam = true;
}
cv.addEventListener('wheel', onWheel, { passive: false });

function setTour(on) {
  tour.on = on; tour.last = -99;
  if (on) userCam = false;
}
function closePanel() {
  selectedRoom = null;
}

let raf = 0;
let start = performance.now();
let fixedT = null;
function frame(now) {
  const t = fixedT != null ? fixedT : (now - start) / 1000;
  cam.x += (cam.tx - cam.x) * .06; cam.y += (cam.ty - cam.y) * .06; cam.zoom += (cam.tz - cam.zoom) * .06;
  if (tour.on && !userCam) tourStep(t);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground(t);
  drawPlatform();
  items.length = 0;
  ROOM_LIST.forEach(r => { if (r.id !== 'hub') drawRoomFloor(r, t); });
  drawLinks(t);
  sceneHub(t); sceneProd(t); sceneLogi(t); sceneFin(t); sceneDesign(t); sceneMkt(t);
  updateRobots(t);
  robots.forEach(rb => add(rb.x, rb.y, 0, () => drawRobot(rb, t), .3));
  drones.forEach(d => { const a = t * d.sp + d.ph; const x = d.c[0] + Math.cos(a) * d.r, y = d.c[1] + Math.sin(a) * d.r; add(x, y, 0, () => drawDrone(d, t), 20); });
  items.sort((a, b) => a.d - b.d);
  items.forEach(it => it.f());
  drawCapsules(t);
  drawBeacons(t);
  drawSigns(t);
  raf = requestAnimationFrame(frame);
}

function showOverview() {
  closePanel();
  selectedRoom = null;
  focusOn('all');
  cam.zoom = cam.tz; cam.x = cam.tx; cam.y = cam.ty;
}
function onResize() {
  const prevW = W, prevH = H;
  resize();
  if (!userCam && !selectedRoom && !tour.on && (W !== prevW || H !== prevH)) showOverview();
}
window.addEventListener('resize', onResize);
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
if (ro) ro.observe(cv);
resize();
showOverview();
raf = requestAnimationFrame(frame);
requestAnimationFrame(() => {
  resize();
  if (!userCam && !selectedRoom && !tour.on) showOverview();
});

window.__hq = {
  setTime(t) { fixedT = t; },
  focus(key, open) { setTour(false); userCam = true; if (open) { selectedRoom = key; hooks.onSelectRoom(key); } else { closePanel(); hooks.onClosePanel(); } focusOn(key); cam.zoom = cam.tz; cam.x = cam.tx; cam.y = cam.ty; },
  stopTour() { setTour(false); },
};

return {
  setModel(model) { applyModel(model); },
  focus(key, open) {
    setTour(false); userCam = true;
    if (open && key !== 'all') { selectedRoom = key; hooks.onSelectRoom(key); }
    if (!open) { closePanel(); }
    focusOn(key);
    cam.zoom = cam.tz; cam.x = cam.tx; cam.y = cam.ty;
  },
  setTour,
  zoomBy(dir) { cam.tz = dir > 0 ? Math.min(2.6, cam.tz * 1.15) : Math.max(.16, cam.tz / 1.15); setTour(false); },
  closePanel,
  destroy() {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    if (ro) ro.disconnect();
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    cv.removeEventListener('mousedown', onDown);
    cv.removeEventListener('touchstart', onDown);
    cv.removeEventListener('touchmove', onMove);
    cv.removeEventListener('touchend', onUp);
    cv.removeEventListener('wheel', onWheel);
    if (window.__hq) delete window.__hq;
  },
};
}

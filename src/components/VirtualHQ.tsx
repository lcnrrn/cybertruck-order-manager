import { useEffect, useMemo, useRef, useState } from 'react';
import type { Order } from '../types';
import type { Product } from '../products';
import type { SheetExtras } from '../google/sheetExtras';
import { buildHqModel, type HqOrderView, type HqRoomId } from '../hq/hqModel';
import { createHqEngine, type HqEngine } from '../hq/engine';
import '../hq/virtual-hq.css';

type Tab = 'orders' | 'make' | 'sales' | 'customers' | 'more';
type Sheet = 'epost' | 'shipsms' | 'tracking' | 'deposit' | 'filament' | 'products' | 'google';

interface Props {
  orders: Order[];
  products: Product[];
  extras: SheetExtras;
  lastSyncAt: number;
  connected: boolean;
  locked: boolean;
  onGo: (tab: Tab) => void;
  onOpen: (sheet: Sheet) => void;
  onNew: () => void;
  onEdit: (o: Order) => void;
  onJump: (id: string) => void;
  onFilter: (f: '미입금' | '제작중' | '작업중') => void;
  onRefresh: () => void;
}

const ROOM_META: Record<HqRoomId, { name: string; accent: string; role: string }> = {
  hub: { name: '중앙 허브 · 비서 실장', accent: '#ffd166', role: '전체 주문 흐름을 조율하고 대표님께 보고하는 중앙 허브입니다.' },
  prod: { name: '생산·품질', accent: '#ff8a3d', role: '3D 프린터로 주문 제품을 제작하고 출고 전 품질을 검사합니다.' },
  logi: { name: '고객·물류', accent: '#35d6ff', role: '고객 주문 접수, 포장, 우체국 발송과 배송 안내를 맡습니다.' },
  fin: { name: '재무·분석', accent: '#ffe066', role: '결제구분과 월별 주문, 원가 기록을 정리합니다.' },
  design: { name: '디자인개발', accent: '#b58cff', role: '제품 3D 모델과 다음 버전 개선점을 관리합니다.' },
  mkt: { name: '홍보마케팅', accent: '#ff5cc8', role: '홍보 게시와 주문페이지 안내를 맡습니다. 반응 수치는 아직 기록되지 않습니다.' },
};

const PAY_BG: Record<string, string> = {
  결제완료: 'rgba(92,240,176,.16)',
  증정: 'rgba(79,227,255,.16)',
  '무상 AS': 'rgba(181,140,255,.18)',
  베타테스트: 'rgba(255,154,223,.18)',
  미입금: 'rgba(255,77,109,.18)',
};

function payPill(pay: string) {
  return (
    <span className="hq-pill" style={{ background: PAY_BG[pay] || 'rgba(255,255,255,.08)' }}>
      {pay || '구분 없음'}
    </span>
  );
}

function Stat({ l, v, c }: { l: string; v: string | number; c?: string }) {
  return (
    <div className="hq-stat">
      <div className="l">{l}</div>
      <div className="v" style={{ color: c || '#fff' }}>{v}</div>
    </div>
  );
}

export function VirtualHQ({ orders, products, extras, lastSyncAt, connected, locked, onGo, onOpen, onNew, onEdit, onJump, onFilter, onRefresh }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<HqEngine | null>(null);
  const panelOpenRef = useRef(false);
  const [room, setRoom] = useState<HqRoomId | null>(null);
  const [tour, setTour] = useState(false);
  const [hint, setHint] = useState(true);
  const [clock, setClock] = useState(() => new Date());
  const [tick, setTick] = useState(0);
  const model = useMemo(() => buildHqModel(orders, products, extras, { lastSyncAt, connected }), [orders, products, extras, lastSyncAt, connected]);
  useEffect(() => {
    panelOpenRef.current = Boolean(room);
  }, [room]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const engine = createHqEngine(cv, {
      onSelectRoom: (id) => setRoom(id),
      onClosePanel: () => setRoom(null),
      isPanelOpen: () => panelOpenRef.current,
    });
    engineRef.current = engine;
    engine.setModel(model);
    engine.setTour(false);
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // engine is created once; model updates separately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setModel(model);
  }, [model]);

  useEffect(() => {
    engineRef.current?.setTour(tour);
  }, [tour]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    const t = window.setTimeout(() => setHint(false), 9000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(t);
    };
  }, []);

  const ticker = useMemo(() => {
    const msgs = [
      `중앙 허브 비서 실장: 진행 중 주문 ${model.stats.making + model.stats.waiting}건 (제작중 ${model.stats.making} · 대기 ${model.stats.waiting}) 조율 중`,
    ];
    for (const a of model.alerts) msgs.push(`확인 필요 · ${a.name} 님: ${a.short}`);
    for (const o of model.makingList) msgs.push(`생산·품질 · ${o.name} 님 주문 제작중 — ${o.items}`);
    msgs.push(`고객·물류 · 완료 ${model.stats.done}건 · 우체국 택배 ${model.stats.post}건`);
    msgs.push(`재무·분석 · 결제완료 ${model.stats.paid} · 증정 ${model.stats.gift} · 무상 AS ${model.stats.as} · 베타테스트 ${model.stats.beta} · 미입금 ${model.stats.unpaid}`);
    msgs.push('홍보마케팅 · 반응 수치는 기록되지 않아 장식으로만 표시합니다');
    return msgs;
  }, [model]);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 4500);
    return () => window.clearInterval(id);
  }, []);

  const openRoom = (id: HqRoomId) => {
    setTour(false);
    setRoom(id);
    engineRef.current?.focus(id, true);
  };

  const closeRoom = () => {
    setRoom(null);
    engineRef.current?.closePanel();
  };

  const findOrder = (id: string) => orders.find((o) => o.id === id);

  const orderTable = (list: HqOrderView[], showMemo = true, onRow?: (id: string) => void) => {
    if (!list.length) return <div className="role">해당 주문이 없습니다.</div>;
    return (
      <table className="hq-lst">
        <tbody>
          {list.map((o) => (
            <tr
              key={o.id}
              onClick={() => {
                if (onRow) {
                  onRow(o.id);
                  return;
                }
                const raw = findOrder(o.id);
                if (raw) onEdit(raw);
              }}
            >
              <td className="nm">{o.name}</td>
              <td>
                {o.items}
                <br />
                {payPill(o.pay)}
                {showMemo && o.memo ? <div className="hq-memo">{o.memo}</div> : null}
              </td>
              <td style={{ whiteSpace: 'nowrap', color: '#9fb3d9' }}>{o.date.slice(5)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const actions = (id: HqRoomId) => {
    const items: { label: string; run: () => void }[] = [];
    if (id === 'hub') {
      items.push(
        { label: '새 주문', run: onNew },
        { label: '입금 확인', run: () => onOpen('deposit') },
        { label: '우체국', run: () => onOpen('epost') },
        { label: '발송 문자', run: () => onOpen('shipsms') },
        { label: '주문 목록', run: () => onGo('orders') },
        { label: '시트 동기화', run: onRefresh },
      );
    } else if (id === 'prod') {
      items.push(
        { label: '제작 화면', run: () => onGo('make') },
        { label: '제작중 주문', run: () => onFilter('제작중') },
        { label: '작업중 주문', run: () => onFilter('작업중') },
        { label: '필라멘트 재고', run: () => onOpen('filament') },
      );
    } else if (id === 'logi') {
      items.push(
        { label: '입금 확인', run: () => onOpen('deposit') },
        { label: '우체국 송장', run: () => onOpen('tracking') },
        { label: '발송 문자', run: () => onOpen('shipsms') },
        { label: '주문 목록', run: () => onGo('orders') },
        { label: '고객', run: () => onGo('customers') },
      );
    } else if (id === 'fin') {
      items.push(
        { label: '매출 탭', run: () => onGo('sales') },
        { label: '미입금 주문', run: () => onFilter('미입금') },
        { label: '입금 확인', run: () => onOpen('deposit') },
      );
    } else if (id === 'design') {
      items.push(
        { label: '제품 관리', run: () => onOpen('products') },
        { label: '주문 목록', run: () => onGo('orders') },
      );
    } else {
      items.push(
        { label: '주문페이지 열기', run: () => { window.open(`${import.meta.env.BASE_URL}order.html`, '_blank', 'noopener'); } },
        { label: '더보기', run: () => onGo('more') },
      );
    }
    return items;
  };

  const meta = room ? ROOM_META[room] : null;
  const mat = model.matProgress;
  const matText = mat ? `${mat.done}/${mat.total} · ${Math.round((mat.done / Math.max(mat.total, 1)) * 100)}%` : '진행 없음';

  return (
    <div className={`hq-root${room ? ' panel-open' : ''}`}>
      <canvas ref={canvasRef} className="hq-scene" id="scene" />

      <div className="hq-hud hq-top">
        <div className="hq-panel hq-brand">
          <div className="hq-logo">HQ</div>
          <div>
            <h1>
              사이버트럭 가상 본사
              <span className={`hq-badge${model.live ? ' live' : ''}`}>{model.sourceLabel}</span>
            </h1>
            <div className="sub">중앙 허브 비서 실장 · 5개 관리부서 · 주문 관리는 부서 패널과 아래 버튼에서 합니다</div>
          </div>
        </div>
        <div className="hq-kpis">
          {[
            ['유효 주문', model.stats.total, '전체 기준', '#4fe3ff'],
            ['제작중', model.stats.making, '생산·품질', '#ff8a3d'],
            ['대기', model.stats.waiting, '생산 대기열', '#ffb020'],
            ['완료', model.stats.done, '발송 완료 포함', '#5cf0b0'],
            ['확인 필요', model.alerts.length, '허브 경고', '#ff4d6d'],
          ].map((c) => (
            <div key={String(c[0])} className="hq-panel hq-kpi" style={{ ['--c' as string]: c[3] }}>
              <div className="l">{c[0]}</div>
              <div className="v" style={{ color: String(c[3]) }}>{c[1]}</div>
              <div className="s">{c[2]}</div>
            </div>
          ))}
        </div>
        <div className="hq-panel hq-clock">
          <div className="t">{clock.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' })}</div>
          <div className="d">{clock.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })} · 한국 시간</div>
          <div className="d">{model.sourceDetail}</div>
        </div>
      </div>

      {locked ? (
        <button type="button" className="hq-lock hq-act" onClick={onRefresh}>읽기 전용 · 탭해서 최신 내용 받기</button>
      ) : null}

      <div className="hq-hud hq-panel hq-left">
        <h2>⚠️ 확인 필요 <span className="hq-badge">{model.alerts.length}건</span></h2>
        {model.alerts.length ? model.alerts.map((a) => (
          <div
            key={`${a.orderId}-${a.kind}`}
            className="hq-alert"
            onClick={() => openRoom(a.room)}
          >
            <div className="ic">!</div>
            <div>
              <div className="n">{a.name}<span className="hq-tag" style={{ background: 'rgba(255,77,109,.18)', color: '#ff9db0' }}>{a.kind}</span></div>
              <div className="m">{a.short}</div>
            </div>
          </div>
        )) : <div className="m">확인 필요 항목이 없습니다.</div>}
      </div>

      {!room ? (
        <div className="hq-hud hq-panel hq-legend">
          <div><span className="hq-dot" style={{ background: '#ffb020' }} />대기 주문 (생산 대기열)</div>
          <div><span className="hq-dot" style={{ background: '#ff7a3d' }} />제작중 (프린터 가동)</div>
          <div><span className="hq-dot" style={{ background: '#4fe3ff' }} />제작 완료 · 출고 대기</div>
          <div><span className="hq-dot" style={{ background: '#5cf0b0' }} />완료 · 발송</div>
          <div><span className="hq-dot" style={{ background: '#ff4d6d' }} />확인 필요 (경고등)</div>
        </div>
      ) : null}

      <div className={`hq-hud hq-panel hq-right${room ? ' open' : ''}`}>
        <button type="button" className="close" onClick={closeRoom} aria-label="닫기">×</button>
        {room && meta ? (
          <>
            <h2 style={{ color: meta.accent }}>{meta.name}</h2>
            <div className="role">{meta.role}</div>
            {room === 'hub' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="유효 주문" v={model.stats.total} />
                  <Stat l="진행 중" v={model.stats.making + model.stats.waiting} c="#ffd166" />
                  <Stat l="제작중" v={model.stats.making} c="#ff8a3d" />
                  <Stat l="대기" v={model.stats.waiting} c="#ffb020" />
                  <Stat l="완료" v={model.stats.done} c="#5cf0b0" />
                  <Stat l="환불" v={model.stats.refund} c="#ff4d6d" />
                </div>
                <h3>확인 필요 {model.alerts.length}건</h3>
                {model.alerts.length ? (
                  <table className="hq-lst"><tbody>
                    {model.alerts.map((a) => (
                      <tr key={`${a.orderId}-${a.kind}`} onClick={() => { const raw = findOrder(a.orderId); if (raw) onEdit(raw); }}>
                        <td className="nm">{a.name}</td>
                        <td><span className="hq-pill" style={{ background: 'rgba(255,77,109,.18)' }}>{a.kind}</span><div className="hq-memo">{a.short}</div></td>
                      </tr>
                    ))}
                  </tbody></table>
                ) : <div className="role">확인 필요 항목이 없습니다.</div>}
                <h3>최근 완료 주문</h3>
                {orderTable(model.doneRecent, false)}
              </>
            ) : null}
            {room === 'prod' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="제작중" v={model.stats.making} c="#ff8a3d" />
                  <Stat l="대기" v={model.stats.waiting} c="#ffb020" />
                  <Stat l="프린터" v="3대" />
                  <Stat l={mat ? `MAT ${mat.name}` : 'MAT'} v={matText} c="#ffd166" />
                </div>
                <h3>제작중 주문</h3>
                {orderTable(model.makingList)}
                <h3>대기 주문 (생산 대기열)</h3>
                {orderTable(model.waitingList)}
              </>
            ) : null}
            {room === 'logi' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="유효 주문" v={model.stats.total} />
                  <Stat l="완료" v={model.stats.done} c="#5cf0b0" />
                  <Stat l="우체국 택배" v={model.stats.post} c="#4fe3ff" />
                  <Stat l="출고 대기" v={model.makingList.filter((o) => o.ready).length} c="#4fe3ff" />
                </div>
                <h3>출고 전 진행 주문</h3>
                {orderTable([...model.makingList, ...model.waitingList], true, (id) => {
                  if (findOrder(id)) onJump(id);
                })}
                <h3>최근 발송 완료</h3>
                {orderTable(model.doneRecent, false, (id) => {
                  if (findOrder(id)) onJump(id);
                })}
              </>
            ) : null}
            {room === 'fin' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="결제완료" v={model.stats.paid} c="#5cf0b0" />
                  <Stat l="증정" v={model.stats.gift} c="#4fe3ff" />
                  <Stat l="무상 AS" v={model.stats.as} c="#b58cff" />
                  <Stat l="베타테스트" v={model.stats.beta} c="#ff9adf" />
                  <Stat l="미입금" v={model.stats.unpaid} c="#ff4d6d" />
                  <Stat l="환불" v={model.stats.refund} c="#ff4d6d" />
                </div>
                <h3>월별 주문 수 (주문일 기준)</h3>
                <table className="hq-lst"><tbody>
                  {Object.keys(model.monthCount).sort().map((m) => (
                    <tr key={m}><td className="nm">{m}</td><td>{model.monthCount[m]}건</td></tr>
                  ))}
                </tbody></table>
                <div className="role">결제구분은 시트 「결제구분」 탭을 읽고, 없으면 입금 표시로 나눕니다. 이 화면에서 시트를 바꾸지 않습니다.</div>
              </>
            ) : null}
            {room === 'design' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="판매 1위" v={model.topProducts[0]?.[0] || '없음'} c="#b58cff" />
                  <Stat l="포함 횟수" v={model.topProducts[0]?.[1] || 0} />
                </div>
                <h3>인기 제품 (주문에 포함된 수량)</h3>
                <table className="hq-lst"><tbody>
                  {model.topProducts.map((p, i) => (
                    <tr key={p[0]}><td className="nm">{i + 1}</td><td>{p[0]}</td><td>{p[1]}</td></tr>
                  ))}
                </tbody></table>
              </>
            ) : null}
            {room === 'mkt' ? (
              <>
                <div className="hq-statgrid">
                  <Stat l="반응 수치" v="미기록" c="#ffb020" />
                  <Stat l="표시" v="장식" />
                </div>
                <div className="role">SNS 반응 수는 시트에 기록되지 않아, 방 안의 그래프는 실제 수치가 아닌 장식입니다. 홍보 콘텐츠에는 가격·배송비 금액을 직접 쓰지 않고 주문페이지 링크로 안내합니다.</div>
              </>
            ) : null}
            <h3>주문 관리</h3>
            <div className="hq-acts">
              {actions(room).map((a) => (
                <button key={a.label} type="button" className="hq-act" onClick={a.run}>{a.label}</button>
              ))}
            </div>
            <div className="hq-note">
              {model.sourceDetail}. {room === 'logi' ? '출고 전 진행 주문과 최근 발송 완료 줄을 누르면 주문 메뉴의 해당 주문으로 이동합니다.' : '주문 줄을 누르면 기존 주문 수정 화면이 열립니다.'}
              {extras.payOk ? ' 결제구분 탭을 읽었습니다.' : ' 결제구분 탭은 아직 읽지 못했습니다.'}
              {extras.overviewOk ? ' 주문 한눈에 탭을 읽었습니다.' : ' 주문 한눈에 탭은 아직 읽지 못했습니다.'}
            </div>
          </>
        ) : null}
      </div>

      <div className="hq-hud hq-bottom">
        <div className="hq-panel hq-ticker"><span className="lab">상황판</span><span>{ticker[tick % ticker.length]}</span></div>
        <div className="hq-panel hq-manage">
          <button type="button" onClick={() => onGo('orders')}>주문</button>
          <button type="button" onClick={() => onGo('make')}>제작</button>
          <button type="button" onClick={() => onGo('sales')}>매출</button>
          <button type="button" onClick={() => onGo('customers')}>고객</button>
          <button type="button" onClick={() => onGo('more')}>더보기</button>
          <button type="button" onClick={onNew}>새 주문</button>
          <button type="button" onClick={onRefresh}>새로고침</button>
        </div>
        <div className="hq-panel hq-ctrls">
          <button type="button" className={tour ? 'on' : ''} onClick={() => setTour((v) => !v)}>자동 순회</button>
          <button type="button" onClick={() => { setTour(false); closeRoom(); engineRef.current?.focus('all', false); }}>전체 보기</button>
          <button type="button" onClick={() => openRoom('hub')}>중앙 허브</button>
          <button type="button" onClick={() => openRoom('prod')}>생산·품질</button>
          <button type="button" onClick={() => openRoom('logi')}>고객·물류</button>
          <button type="button" onClick={() => openRoom('fin')}>재무·분석</button>
          <button type="button" onClick={() => openRoom('design')}>디자인개발</button>
          <button type="button" onClick={() => openRoom('mkt')}>홍보마케팅</button>
          <button type="button" onClick={() => engineRef.current?.zoomBy(1)}>＋</button>
          <button type="button" onClick={() => engineRef.current?.zoomBy(-1)}>－</button>
        </div>
      </div>
      {hint ? <div className="hq-hint">드래그로 이동 · 휠로 확대 · 부서 공간이나 로봇을 누르면 상세 내용이 열립니다</div> : null}
    </div>
  );
}

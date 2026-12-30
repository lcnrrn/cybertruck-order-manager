import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BadgeCheck,
  Banknote,
  Check,
  ClipboardList,
  Copy,
  Hammer,
  House,
  Minus,
  PackageCheck,
  Camera,
  Images,
  Play,
  Plus,
  RotateCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from 'lucide-react';
import { BANK, buildCatalog, bankLabel, epostTrackUrl, kyungdongTrackUrl, noteForProduct, guideForProduct } from './config';
import { PhotoLightbox, photosOf, useLightbox, useMediaManifest, useSpinManifest, type LightboxPhoto, type LightboxTab } from './Lightbox';
import type { MediaManifest } from './mediaManifest';
import type { SpinManifest } from './spinManifest';
import { productImgProps, withRepoPhotos } from '../productPhotos';
import { apiReady, fetchCatalog, lookup, shopInfo, submitOrder, type LookupOrder, type ShopInfo } from './api';
import { captureInbound } from './inbound';
import { inboundToPost } from '../inboundRecord';
import { orderItemProgress, pctKey, progressTotals } from '../production';
import './buyer.css';

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const BASE = import.meta.env.BASE_URL;

/** 제품 사진 · 입금 계좌 — 앱 설정에서 바꾼 값 (없으면 기본값) */
function useShop(): { images: Record<string, string>; bank: { bank: string; number: string; holder: string } } {
  const [info, setInfo] = useState<ShopInfo | null>(null);
  useEffect(() => {
    if (apiReady()) void shopInfo().then(setInfo);
  }, []);
  return { images: withRepoPhotos(info?.images || {}), bank: info?.bank || BANK };
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`b-copy${ok ? ' ok' : ''}`}
      onClick={() => void copy(text).then((r) => { setOk(r); if (r) setTimeout(() => setOk(false), 1600); })}
    >
      {ok ? <Check size={14} /> : <Copy size={14} />}
      {ok ? '복사됨' : label}
    </button>
  );
}

function Header({ sub, page }: { sub: string; page: 'order' | 'lookup' }) {
  return (
    <header className="b-head">
      <div className="b-hero">
        <h1>Cybertruck 전용 액세서리</h1>
        <p>{sub}</p>
      </div>
      <nav className="b-nav">
        <a href={`${BASE}order.html`} className={page === 'order' ? 'on' : ''}><ShoppingBag size={16} />주문하기</a>
        <a href={`${BASE}lookup.html`} className={page === 'lookup' ? 'on' : ''}><Search size={16} />내 주문 조회</a>
      </nav>
    </header>
  );
}

function NotReady() {
  return <div className="b-card b-warn">주문 접수 준비 중이에요. 잠시 후 다시 열어 주세요.</div>;
}

function BankCard({ bank, amount }: { bank: { bank: string; number: string; holder: string }; amount?: number }) {
  return (
    <div className="b-bankcard">
      <div className="b-bank-top"><Banknote size={18} /><span>입금 계좌</span></div>
      <div className="b-bank-no">{bankLabel(bank)}</div>
      <div className="b-bank-meta">예금주 {bank.holder}</div>
      {amount ? <div className="b-bank-amt">입금하실 금액 <b>{won(amount)}</b></div> : null}
      <div className="b-bank-actions">
        <CopyBtn text={bank.number} label="계좌번호 복사" />
        {amount ? <CopyBtn text={String(amount)} label="금액 복사" /> : null}
      </div>
    </div>
  );
}

/** 사진 목록: 기존 사진 + 사진이 없고 360° 스핀만 있는 품목은 poster 로 채움 (순서는 names 순) */
function photosWithSpin(names: string[], images: Record<string, string>, alts: Record<string, string>, spin: SpinManifest, media: MediaManifest = {}): LightboxPhoto[] {
  const seen = new Set<string>();
  const out: LightboxPhoto[] = [];
  for (const n of names) {
    const base = photosOf([n], images, alts)[0];
    const src = media[n]?.photos[0]?.src || base?.src || spin[n]?.poster || '';
    if (seen.has(n)) continue;
    seen.add(n);
    if (!src && !spin[n]) continue;
    out.push({ src, alt: alts[n] || n, name: n });
  }
  return out;
}

function guidesOf(options: { name: string; guideUrl?: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const o of options) if (o.guideUrl?.trim()) out[o.name] = o.guideUrl.trim();
  return out;
}

function OrderPage() {
  const spin = useSpinManifest();
  const media = useMediaManifest();
  const shop = useShop();
  const lb = useLightbox();
  const [live, setLive] = useState<{ name: string; price: number }[] | null>(null);
  const [liveLoaded, setLiveLoaded] = useState(!apiReady());
  useEffect(() => {
    if (apiReady()) void fetchCatalog().then((c) => { setLive(c); setLiveLoaded(true); });
  }, []);
  const { groups: CATALOG, shipping: SHIPPING } = useMemo(() => buildCatalog(live), [live]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [f, setF] = useState({ nick: '', name: '', phone: '', address: '', payer: '', memo: '', website: '' });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ orderNo?: string; total: number; payer: string; items: [string, number][] } | null>(null);
  const inboundRef = useRef(captureInbound());

  const all = useMemo(() => CATALOG.flatMap((g) => g.options), [CATALOG]);
  const sub = all.reduce((s, o) => s + (qty[o.name] || 0) * o.price, 0);
  const count = all.reduce((s, o) => s + (qty[o.name] || 0), 0);
  const total = count ? sub + SHIPPING.price : 0;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const bump = (name: string, d: number) => setQty((q) => ({ ...q, [name]: Math.max(0, Math.min(20, (q[name] || 0) + d)) }));

  const submit = async () => {
    setErr('');
    const phone = f.phone.replace(/\D/g, '');
    if (!count) return setErr('제품을 하나 이상 골라 주세요');
    if (!f.nick.trim()) return setErr('카페 닉네임을 적어 주세요');
    if (!f.name.trim()) return setErr('성함을 적어 주세요');
    if (phone.length < 10) return setErr('연락처를 확인해 주세요');
    if (f.address.trim().length < 5) return setErr('주소를 적어 주세요');
    if (!agree) return setErr('개인정보 수집·이용에 동의해 주세요');
    setBusy(true);
    try {
      const items: Record<string, number> = {};
      for (const [k, v] of Object.entries(qty)) if (v > 0) items[k] = v;
      const payer = f.payer.trim() || f.name.trim();
      const r = await submitOrder({ ...f, phone, payer, items, agree, ...inboundToPost(inboundRef.current) });
      if (!r.ok) setErr(r.error || '접수에 실패했어요. 다시 시도해 주세요');
      else {
        setDone({ orderNo: r.orderNo, total: r.total || total, payer, items: Object.entries(items) });
        window.scrollTo({ top: 0 });
      }
    } catch {
      setErr('네트워크 오류예요. 다시 시도해 주세요');
    } finally {
      setBusy(false);
    }
  };

  const cartRef = useRef<HTMLElement | null>(null);
  const rows = useMemo(() => CATALOG.flatMap((g) => g.options.map((o) => ({ g, o }))), [CATALOG]);
  const cartRows = rows.filter(({ o }) => (qty[o.name] || 0) > 0);
  const toCart = () => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  if (done)
    return (
      <>
        <Header sub="주문이 접수됐어요" page="order" />
        <main className="b-wrap b-narrow">
          <section className="b-card b-ok">
            <div className="b-ok-icon"><BadgeCheck size={40} /></div>
            <h2>주문 완료! 감사합니다</h2>
            {done.orderNo ? <p className="b-ok-no"><span className="b-ok-label">주문번호</span><b>{done.orderNo}</b></p> : null}
            <ul className="b-ok-items">
              {done.items.map(([k, v]) => (
                <li key={k}><span>{all.find((o) => o.name === k)?.label || k}</span><b>{v}개</b></li>
              ))}
              <li><span>{SHIPPING.label}</span><b>{won(SHIPPING.price)}</b></li>
            </ul>
          </section>
          <BankCard bank={shop.bank} amount={done.total} />
          <section className="b-card">
            <h2 className="b-h">다음 순서</h2>
            <ol className="b-howto">
              <li><span className="b-dot"><Banknote size={15} /></span><div><b>입금해 주세요</b><small>입금자명 「{done.payer}」 으로 보내 주시면 확인이 빨라요.</small></div></li>
              <li><span className="b-dot"><Hammer size={15} /></span><div><b>입금 확인 후 제작 시작</b><small>주문받은 뒤 하나하나 출력해요.</small></div></li>
              <li><span className="b-dot"><Truck size={15} /></span><div><b>우체국 택배로 발송</b><small>송장번호는 「내 주문 조회」에서 바로 볼 수 있어요.</small></div></li>
            </ol>
            <a className="b-btn b-btn-wide" href={`${BASE}lookup.html`}><Search size={18} />내 주문 조회하기</a>
            <p className="b-muted b-small b-center">조회는 성함 + 전화번호 뒷 4자리로 해요.</p>
          </section>
        </main>
      </>
    );

  return (
    <>
      <Header sub="주문 후 하나하나 직접 출력해서 보내 드려요" page="order" />
      <main className="b-wrap b-wide">
        <div className="b-notice">
          <Sparkles size={16} />
          <span>모든 프린트 작업은 주문 후 작업에 들어가며, 기본 색상은 Black으로 합니다. 다른 색상을 요청하시면 가능은 합니다.</span>
        </div>
        {!apiReady() && <NotReady />}
        <section className="b-card">
          <h2 className="b-h">① 제품 선택</h2>
          <p className="b-media-hint">
            <Images size={16} aria-hidden />
            <span>제품별 <b>실차 사진</b> · <b>360° 회전</b> · <b>설치 영상</b> 버튼을 눌러 바로 확인해 보세요</span>
          </p>
          <div className="b-grid">
            {CATALOG.map((g, gi) => {
              const alts = Object.fromEntries(g.options.map((o) => [o.name, o.label]));
              const groupPhotos = photosWithSpin(g.options.map((o) => o.name), shop.images, alts, spin, media);
              const headMedia = g.options.find((o) => media[o.name]?.photos.length)?.name;
              const headName = headMedia ? undefined : g.options.find((o) => productImgProps(o.name, shop.images[o.name]))?.name;
              const headSpin = headName || headMedia ? undefined : g.options.find((o) => spin[o.name]);
              const headProps = headMedia
                ? { src: media[headMedia].photos[0].card }
                : headName
                  ? productImgProps(headName, shop.images[headName])
                  : headSpin
                    ? { src: spin[headSpin.name].poster }
                    : undefined;
              const groupVideoIdx = Math.max(0, groupPhotos.findIndex((p) => (media[p.name || '']?.videos.length ?? 0) > 0));
              const openGroup = (tab?: LightboxTab) => {
                const list = groupPhotos.length ? groupPhotos : headProps ? [{ src: headProps.src, alt: g.title, name: g.options[0]?.name }] : [];
                lb.open(list, tab === 'video' ? groupVideoIdx : 0, tab);
              };
              const multi = g.options.length > 1;
              const picked = g.options.some((o) => (qty[o.name] || 0) > 0);
              return (
                <article className={`b-product${picked ? ' on' : ''}`} key={g.title}>
                  {headProps ? (
                    <div className="b-prod-photo-wrap">
                      <button type="button" className="b-prod-photo" onClick={() => openGroup('photo')} aria-label={`${g.title} 실차 사진 보기`}>
                        <img className="b-prod-img" alt={g.title} loading="lazy" decoding="async" {...headProps} />
                      </button>
                    </div>
                  ) : (
                    <span className="b-prod-img b-prod-ph">{gi + 1}</span>
                  )}
                  <div className="b-pbody">
                    <div className="b-pnum">No.{gi + 1}</div>
                    <h3 className="b-pname">{g.title}</h3>
                    {g.desc && <p className="b-pdesc">{g.desc}</p>}
                    {g.options.map((o) => {
                      const n = qty[o.name] || 0;
                      const optMedia = media[o.name]?.photos[0]?.card;
                      const optProps = optMedia ? { src: optMedia } : productImgProps(o.name, shop.images[o.name]);
                      const optSpin = !!(spin[o.name] && spin[o.name].midCount > 0);
                      const optVideo = (media[o.name]?.videos.length ?? 0) > 0;
                      const optThumb = optProps || (spin[o.name] ? { src: spin[o.name].poster } : undefined);
                      const order = [o.name, ...g.options.map((x) => x.name)];
                      const optPhotos = optThumb ? photosWithSpin(order, shop.images, alts, spin, media) : [];
                      return (
                        <div className={`b-opt${n ? ' on' : ''}`} key={o.name}>
                          {multi ? (
                            <div className={`cardOptionChip${n ? ' selected' : ''}`}>
                              {optThumb ? (
                                <button type="button" className="b-chip-thumb" onClick={() => lb.open(optPhotos, 0, 'photo')} aria-label={`${o.label} 실차 사진 보기`}>
                                  <img alt="" loading="lazy" decoding="async" {...optThumb} />
                                </button>
                              ) : null}
                              <button type="button" className="b-chip-main" aria-pressed={n > 0} onClick={() => bump(o.name, n ? -n : 1)}>
                                <span className="b-chip-check" aria-hidden="true">{n ? <Check size={13} strokeWidth={3} /> : null}</span>
                                <span className="b-chip-text">
                                  <span className="b-chip-label">{o.label}</span>
                                  <span className="b-chip-price">{won(o.price)}</span>
                                </span>
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="b-price">{won(o.price)}</div>
                              <button type="button" className={`b-add${n ? ' on' : ''}`} aria-pressed={n > 0} onClick={() => bump(o.name, n ? -n : 1)}>
                                {n ? <><Check size={16} strokeWidth={3} /> 담김 · {n}개</> : <><Plus size={16} /> 담기</>}
                              </button>
                            </>
                          )}
                          {o.note ? <em className="b-opt-warn">{o.note}</em> : null}
                          {o.guideUrl ? (
                            <a className="b-guide" href={o.guideUrl} target="_blank" rel="noopener noreferrer"><span>▶ 설치 방법 보기</span><b>›</b></a>
                          ) : null}
                          {(() => {
                            const photoN = media[o.name]?.photos.length ?? 0;
                            const hasPhoto = photoN > 0 || !!optProps || !!spin[o.name];
                            if (!hasPhoto && !optSpin && !optVideo) return null;
                            const list = () => {
                              const l = photosWithSpin(multi ? order : [o.name], shop.images, alts, spin, media);
                              return l.length ? l : optThumb ? [{ src: optThumb.src, alt: o.label, name: o.name }] : [];
                            };
                            const vN = media[o.name]?.videos.length ?? 0;
                            return (
                              <div className="b-media-actions" role="group" aria-label={`${o.label} 사진·360°·영상 보기`}>
                                {multi ? <div className="b-media-opt">{o.label}</div> : null}
                                {hasPhoto ? (
                                  <button type="button" className="b-media-btn photo" onClick={() => lb.open(list(), 0, 'photo')}>
                                    {photoN > 1 ? <Images size={16} aria-hidden /> : <Camera size={16} aria-hidden />}
                                    <span>{photoN > 1 ? `실차 사진 (${photoN}장)` : '실차 사진'}</span>
                                  </button>
                                ) : null}
                                {optSpin ? (
                                  <button type="button" className="b-media-btn spin" onClick={() => lb.open(list(), 0, 'spin')}>
                                    <RotateCw size={16} aria-hidden />
                                    <span>360° 회전 보기</span>
                                  </button>
                                ) : null}
                                {optVideo ? (
                                  <button type="button" className="b-media-btn video" onClick={() => lb.open(list(), 0, 'video')}>
                                    <Play size={15} fill="currentColor" aria-hidden />
                                    <span>{vN > 1 ? `설치 영상 (${vN})` : '설치 영상 보기'}</span>
                                  </button>
                                ) : null}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="b-card" ref={cartRef} id="b-cart">
          <h2 className="b-h">② 장바구니 / 수량</h2>
          {cartRows.length ? (
            cartRows.map(({ g, o }) => {
              const n = qty[o.name] || 0;
              return (
                <div className="b-cartItem" key={o.name}>
                  <div className="b-cartTop">
                    <div>
                      {g.title !== o.label ? <div className="b-pnum">{g.title}</div> : null}
                      <div className="b-cartName">{o.label}</div>
                      <div className="b-muted b-small">개당 {won(o.price)}</div>
                    </div>
                    <button type="button" className="b-remove" onClick={() => bump(o.name, -n)}>삭제</button>
                  </div>
                  <div className="b-qtyBox">
                    <span className="b-qtyLabel">수량</span>
                    <div className="b-qty">
                      <button type="button" onClick={() => bump(o.name, -1)} aria-label="빼기"><Minus size={18} /></button>
                      <span>{n}개</span>
                      <button type="button" onClick={() => bump(o.name, 1)} aria-label="더하기"><Plus size={18} /></button>
                    </div>
                  </div>
                  <div className="b-subtotal">{won(n * o.price)}</div>
                </div>
              );
            })
          ) : (
            <div className="b-cartEmpty">아직 담은 제품이 없어요. 위에서 제품을 골라 주세요.</div>
          )}
          <div className="b-summary">
            <div className="b-sumRow"><span>제품 금액</span><b>{won(sub)}</b></div>
            <div className="b-sumRow"><span><Truck size={15} /> 택배비용 <em>필수</em> · {SHIPPING.label}</span><b>{won(SHIPPING.price)}</b></div>
            <div className="b-sumRow grand"><span>{count ? `제품 ${count}개 + 택배비` : '제품을 골라 주세요'}</span><b>{won(total)}</b></div>
          </div>
        </section>

        <section className="b-card b-fields">
          <h2 className="b-h"><ClipboardList size={18} /> ③ 주문자 · 배송 정보</h2>
          <div className="b-fgrid">
            <label>카페 닉네임 <em>필수</em><input value={f.nick} onChange={set('nick')} autoComplete="nickname" maxLength={30} /></label>
            <label>성함 <em>필수</em><input value={f.name} onChange={set('name')} autoComplete="name" maxLength={30} /></label>
            <label>연락처 <em>필수</em><input value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" maxLength={13} /></label>
            <label>입금자명 <span className="b-muted">(성함과 다를 때만)</span><input value={f.payer} onChange={set('payer')} maxLength={30} /></label>
            <label className="b-full">주소 <em>필수</em><textarea value={f.address} onChange={set('address')} autoComplete="street-address" rows={2} maxLength={200} placeholder="동·호수까지 적어 주세요" /></label>
            <label className="b-full">요청사항 <span className="b-muted">(색상 변경 등)</span><textarea value={f.memo} onChange={set('memo')} rows={2} maxLength={500} placeholder="예) 견인고리 커버 블랙 / 앰블럼 화이트" /></label>
          </div>
          <input className="b-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" />
        </section>

        <section className="b-card">
          <h2 className="b-h"><ShieldCheck size={18} /> ④ 동의 · 입금 안내</h2>
          <label className="b-agree">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>개인정보 수집·이용에 동의합니다 <em>필수</em></span>
          </label>
          <p className="b-notice-text">수집 항목: 카페 닉네임, 성함, 연락처, 주소, 입금자명 · 목적: 주문 제작, 입금 확인, 택배 발송 및 배송 안내 · 보관: 발송 완료 후 1년까지 보관 후 파기. 동의하지 않으면 주문할 수 없어요.</p>
          <div className="b-bankline"><Banknote size={16} /><span>입금 계좌: {bankLabel(shop.bank)} (예금주 {shop.bank.holder})</span></div>
          <button type="button" className="b-submit" disabled={busy || !apiReady() || !liveLoaded} onClick={submit}>{busy ? '보내는 중…' : '주문하기'}</button>
          {err && <div className="b-err" role="alert">{err}</div>}
        </section>
      </main>
      <div className="b-bar">
        <div className="b-bar-in">
          <div className="b-bar-info">
            <div className="b-bar-count">🛒 {count ? `제품 ${count}개 + 택배비` : '제품을 골라 주세요'}</div>
            <b>{won(total)}</b>
          </div>
          <button type="button" className="b-bar-btn" onClick={toCart}>주문내용 보기</button>
        </div>
      </div>
      {lb.lb ? <PhotoLightbox state={lb.lb} onClose={lb.close} onIndex={lb.setIndex} guides={guidesOf(all)} /> : null}
    </>
  );
}

function stepOf(o: LookupOrder): number {
  // AS 무상 주문은 입금이 없으니 입금 단계를 지난 것으로 봄 (ot 로만 판단 — 0원 무료 증정 주문과 구분)
  if (o.orderType === 'as' && o.status !== '완료' && o.status !== '제작중') return 1;
  const sent = Boolean(o.trackingNumber || o.shipments.some((s) => s.trackingNumber));
  if (o.status === '완료') return sent ? 4 : 3;
  if (o.status === '제작중') return 2;
  return o.paid ? 1 : 0;
}
const STEPS = [
  { label: '주문 접수', icon: ClipboardList },
  { label: '입금 확인', icon: Banknote },
  { label: '제작중', icon: Hammer },
  { label: '제작 완료', icon: PackageCheck },
  { label: '발송', icon: Truck },
];

function LookupPage() {
  const shop = useShop();
  const lb = useLightbox();
  const spin = useSpinManifest();
  const media = useMediaManifest();
  const [live, setLive] = useState<{ name: string; price: number; guideUrl?: string; note?: string }[] | null>(null);
  // 문자로 받은 링크(?n=성함&k=뒷4자리)면 칸을 채우고 바로 조회
  const preset = useMemo(() => {
    const q = new URLSearchParams(window.location.search);
    return { n: (q.get('n') || '').trim().slice(0, 30), k: (q.get('k') || '').replace(/\D/g, '').slice(0, 4) };
  }, []);
  const [name, setName] = useState(preset.n);
  const [last4, setLast4] = useState(preset.k);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [orders, setOrders] = useState<LookupOrder[] | null>(null);
  const [names, setNames] = useState<string[]>([]);

  const go = async (nm: string = name, l4: string = last4) => {
    setErr('');
    if (!nm.trim() || !/^\d{4}$/.test(l4)) return setErr('성함과 전화번호 뒷 4자리를 넣어 주세요');
    setBusy(true);
    try {
      const r = await lookup(nm.trim(), l4);
      if (!r.ok) setErr(r.error || '조회에 실패했어요');
      else {
        setOrders(r.orders || []);
        setNames(r.names || Object.keys(r.prices || {}));
      }
    } catch {
      setErr('네트워크 오류예요. 다시 시도해 주세요');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (apiReady()) void fetchCatalog().then(setLive);
  }, []);
  useEffect(() => {
    if (preset.n && /^\d{4}$/.test(preset.k) && apiReady()) void go(preset.n, preset.k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Header sub="성함과 전화번호 뒷 4자리로 내 주문만 볼 수 있어요" page="lookup" />
      <main className="b-wrap b-narrow">
      {!apiReady() && <NotReady />}
      <section className="b-card b-fields">
        <label>성함<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={30} /></label>
        <label>전화번호 뒷 4자리<input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" maxLength={4} onKeyDown={(e) => e.key === 'Enter' && void go()} /></label>
        <button type="button" className="b-btn b-btn-wide" disabled={busy || !apiReady()} onClick={() => void go()}><Search size={18} />{busy ? '찾는 중…' : '조회하기'}</button>
        {err && <div className="b-err" role="alert">{err}</div>}
      </section>
      {orders && !orders.length && <div className="b-card b-muted b-center">주문을 찾지 못했어요. 주문할 때 쓴 성함과 연락처인지 확인해 주세요.</div>}
      {orders?.map((o) => {
        const st = stepOf(o);
        const prog = o.done && names.length ? orderItemProgress({ items: o.itemsRaw ?? o.items.join(' / '), doneMap: o.done }, names) : null;
        const tot = progressTotals(prog || []);
        const shipped = o.shipments.filter((sh) => sh.registered || sh.trackingNumber);
        const extraTrack = o.trackingNumber && !o.shipments.some((sh) => sh.trackingNumber === o.trackingNumber) ? o.trackingNumber : null;
        const delivered = o.shipments.length > 0 && o.shipments.filter((sh) => sh.trackingNumber).every((sh) => sh.delivered) && o.shipments.some((sh) => sh.delivered);
        // 세트 제품: 앱이 R 열 d 에 함께 적는 구성품 진행률(「제품::%」)로 부분 진행까지 반영
        const partPct = (key: string, qty: number, done: number): number | null => {
          const v = o.done?.[pctKey(key)];
          return done < qty && typeof v === 'number' && v > 0 ? Math.min(99, v) : null;
        };
        const doneUnits = (prog || []).reduce((s2, p) => {
          const pp = partPct(p.key, p.qty, p.done);
          return s2 + (pp !== null ? Math.max(p.done, (pp / 100) * p.qty) : p.done);
        }, 0);
        const pct = tot.total ? Math.round((doneUnits / tot.total) * 100) : 0;
        return (
          <section className="b-card b-order" key={o.no + (o.createdAt || '')}>
            <div className="b-row">
              <b className="b-order-no">주문 {o.no}</b>
              <span className="b-muted b-small">{o.createdAt ? new Date(o.createdAt).toLocaleDateString('ko-KR') : ''}</span>
            </div>
            <div className="b-badges">
              {o.orderType === 'as' ? <span className="b-badge ok">AS 무상</span> : <span className={o.paid ? 'b-badge ok' : 'b-badge warn'}>{o.paid ? '입금 확인' : '입금 전'}</span>}
              <span className={`b-badge ${st >= 4 ? (delivered ? 'ok' : 'ship') : st >= 2 ? 'make' : ''}`}>
                {st >= 4 ? (delivered ? '배달완료' : '발송') : o.status}
                {st < 4 && o.shipments.some((sh) => sh.registered || sh.trackingNumber) ? ' · 일부 발송' : ''}
              </span>
            </div>
            <ol className="b-steps">
              {STEPS.map((s, i) => (
                <li key={s.label} className={i < st ? 'on' : i === st ? 'on cur' : ''}>
                  <span className="b-step-dot"><s.icon size={14} /></span>
                  <span className="b-step-label">{s.label}</span>
                </li>
              ))}
            </ol>
            {prog ? (
              <div className="b-prog">
                <div className="b-row"><b>제작 {tot.done}/{tot.total}</b><span className="b-muted b-small">{pct}%</span></div>
                <div className="b-bar-bg"><div className="b-bar-fg" style={{ width: `${pct}%` }} /></div>
                <ul className="b-pitems">
                  {prog.map((p) => (
                    <li key={p.key} className={p.done >= p.qty ? 'full' : ''}>
                      <span className="b-pitem-name">
                        {media[p.key]?.photos[0] || productImgProps(p.key, shop.images[p.key]) || spin[p.key] ? (
                          <button type="button" className="b-pitem-photo" onClick={() => lb.open(photosWithSpin([p.key], shop.images, { [p.key]: p.label }, spin, media), 0)} aria-label={`${p.label} 사진 크게 보기`}>
                            <img alt="" loading="lazy" decoding="async" {...(media[p.key]?.photos[0] ? { src: media[p.key].photos[0].card } : productImgProps(p.key, shop.images[p.key]) || { src: spin[p.key].poster })} />
                            {(media[p.key]?.videos.length ?? 0) > 0 ? <span className="b-video-badge sm" aria-label="설치 영상 있음"><Play size={7} fill="currentColor" aria-hidden />영상</span> : null}
                          </button>
                        ) : <i className={p.done >= p.qty ? 'b-pi done' : p.done > 0 || partPct(p.key, p.qty, p.done) !== null ? 'b-pi make' : 'b-pi'} />}
                        <span>
                          {p.label}
                          {noteForProduct(p.key, live) ? <em className="b-opt-warn">{noteForProduct(p.key, live)}</em> : null}
                          {guideForProduct(p.key, live) ? (
                            <a className="b-guide" href={guideForProduct(p.key, live)} target="_blank" rel="noopener noreferrer">▶ 설치 방법 보기</a>
                          ) : null}
                        </span>
                      </span>
                      <b>{p.done >= p.qty ? '완료' : partPct(p.key, p.qty, p.done) !== null ? `${p.qty > 1 ? `${p.done}/${p.qty} · ` : ''}${partPct(p.key, p.qty, p.done)}%` : `${p.done}/${p.qty}`}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ul className="b-items">{o.items.map((it) => <li key={it}>{it}</li>)}</ul>
            )}
            {shipped.map((sh) => (
              <div key={sh.no} className="b-ship">
                <div className="b-row"><b className="b-ship-title">{sh.delivered ? <House size={15} /> : <Truck size={15} />}{sh.no}차 발송{sh.delivered ? ' · 배달완료' : ''}</b>{sh.at ? <span className="b-muted b-small">{new Date(sh.at).toLocaleDateString('ko-KR')}</span> : null}</div>
                <div className="b-small">{Object.entries(sh.items).map(([k, v]) => `${k}${v > 1 ? ` ${v}개` : ''}`).join(' · ')}</div>
                {sh.trackingNumber ? (
                  sh.carrier === 'kyungdong'
                    ? <a className="b-track" href={kyungdongTrackUrl(sh.trackingNumber)} target="_blank" rel="noreferrer">경동화물 {sh.trackingNumber} <span>배송조회 ›</span></a>
                    : <a className="b-track" href={epostTrackUrl(sh.trackingNumber)} target="_blank" rel="noreferrer">우체국 {sh.trackingNumber} <span>배송조회 ›</span></a>
                ) : (
                  <div className="b-muted b-small">우체국 접수 완료 · 송장번호 곧 나와요</div>
                )}
              </div>
            ))}
            {extraTrack && (
              <a className="b-track" href={epostTrackUrl(extraTrack)} target="_blank" rel="noreferrer">발송 · 우체국 {extraTrack} <span>배송조회 ›</span></a>
            )}
            {!o.paid && o.orderType !== 'as' && <BankCard bank={shop.bank} amount={o.amount || undefined} />}
          </section>
        );
      })}
      </main>
      {lb.lb ? <PhotoLightbox state={lb.lb} onClose={lb.close} onIndex={lb.setIndex} guides={guidesOf(live || [])} /> : null}
    </>
  );
}

const mode = document.getElementById('buyer-root')?.dataset.page;
createRoot(document.getElementById('buyer-root')!).render(
  <StrictMode>{mode === 'lookup' ? <LookupPage /> : <OrderPage />}</StrictMode>,
);

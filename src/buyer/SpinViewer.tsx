import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { remapFrame, spinCount, spinFrameUrl, type SpinAngle, type SpinEntry } from './spinManifest';

interface Props {
  entry: SpinEntry;
  label?: string;
}

/** 드래그 몇 px 당 한 프레임 */
const PX_PER_FRAME = 8;

/**
 * 360° 드래그 스핀 (WebP 이미지 시퀀스, 기본 mid 36장 / 상단 high 24장).
 * - 처음엔 poster 만 보여 주고 mid 프레임을 비동기로 받음 (진행률 표시)
 * - high 는 「상단 각도」를 누를 때 처음 받음, 전환 시 회전 비율 유지
 * - pointer 이벤트로 마우스 드래그·터치 스와이프, 좌우 버튼, 키보드 ←/→
 * - 언마운트(모달 닫기·탭 전환) 때 이미지 참조를 비워 메모리 정리
 */
export function SpinViewer({ entry, label }: Props) {
  const [angle, setAngle] = useState<SpinAngle>(entry.midCount > 0 ? 'mid' : 'high');
  const [frame, setFrame] = useState(0);
  const [loaded, setLoaded] = useState<Record<SpinAngle, number>>({ mid: 0, high: 0 });
  const [ready, setReady] = useState<Record<SpinAngle, boolean>>({ mid: false, high: false });
  const [failed, setFailed] = useState<Record<SpinAngle, boolean>>({ mid: false, high: false });
  const [dragging, setDragging] = useState(false);
  const frames = useRef<Record<SpinAngle, (HTMLImageElement | null)[]>>({ mid: [], high: [] });
  const started = useRef<Record<SpinAngle, boolean>>({ mid: false, high: false });
  const alive = useRef(true);
  const drag = useRef<{ id: number; x: number; y: number; startFrame: number; axis: 'none' | 'x' | 'y' } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const count = spinCount(entry, angle);

  const preload = useCallback(
    (a: SpinAngle) => {
      if (started.current[a]) return;
      started.current[a] = true;
      const n = spinCount(entry, a);
      if (n <= 0) {
        setFailed((f) => ({ ...f, [a]: true }));
        return;
      }
      let done = 0;
      let bad = 0;
      frames.current[a] = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        const img = new Image();
        img.decoding = 'async';
        const finish = (ok: boolean) => {
          if (!alive.current) return;
          done += 1;
          if (ok) frames.current[a][i] = img;
          else bad += 1;
          setLoaded((l) => ({ ...l, [a]: done }));
          if (done === n) {
            // 절반 넘게 실패하면 스핀 불가 → poster 유지
            if (bad > n / 2) setFailed((f) => ({ ...f, [a]: true }));
            else setReady((r) => ({ ...r, [a]: true }));
          }
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        img.src = spinFrameUrl(entry, a, i);
      }
    },
    [entry],
  );

  useEffect(() => {
    alive.current = true;
    preload(angle);
    const store = frames.current;
    return () => {
      alive.current = false;
      // 메모리 정리: 받던 이미지 참조 해제
      for (const a of ['mid', 'high'] as SpinAngle[]) {
        for (const img of store[a]) {
          if (!img) continue;
          img.onload = null;
          img.onerror = null;
          img.src = '';
        }
        store[a] = [];
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.slug]);

  const step = useCallback(
    (d: number) => {
      if (count <= 0) return;
      setFrame((f) => (((f + d) % count) + count) % count);
    },
    [count],
  );

  // 키보드 ←/→ : 사진 넘김보다 먼저 가로챔 (capture)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        step(e.key === 'ArrowRight' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step]);

  const switchAngle = (a: SpinAngle) => {
    if (a === angle) return;
    const to = spinCount(entry, a);
    if (to <= 0) return;
    setFrame((f) => remapFrame(f, count, to));
    setAngle(a);
    preload(a);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, startFrame: frame, axis: 'none' };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.axis === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      // 세로 방향이 더 크면 페이지 스크롤에 양보
      d.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (d.axis === 'x') {
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        setDragging(true);
      }
    }
    if (d.axis !== 'x' || count <= 0) return;
    e.preventDefault();
    const delta = Math.round(-dx / PX_PER_FRAME);
    setFrame((((d.startFrame + delta) % count) + count) % count);
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const isReady = ready[angle] && !failed[angle];
  const list = frames.current[angle];
  // 현재 프레임이 없으면 가장 가까운 받은 프레임
  let shown: HTMLImageElement | null = null;
  if (isReady && count > 0) {
    for (let k = 0; k < count && !shown; k++) {
      shown = list[(frame + k) % count] || list[(frame - k + count) % count] || null;
    }
  }
  const total = spinCount(entry, angle);
  const pct = total > 0 ? Math.min(100, Math.round((loaded[angle] / total) * 100)) : 0;
  const name = label || entry.name;

  return (
    <div className="b-spin" onClick={(e) => e.stopPropagation()}>
      <div className="b-spin-angles" role="tablist" aria-label="보기 각도">
        {entry.midCount > 0 ? (
          <button type="button" role="tab" aria-selected={angle === 'mid'} className={angle === 'mid' ? 'on' : ''} onClick={() => switchAngle('mid')}>기본 각도</button>
        ) : null}
        {entry.highCount > 0 ? (
          <button type="button" role="tab" aria-selected={angle === 'high'} className={angle === 'high' ? 'on' : ''} onClick={() => switchAngle('high')}>상단 각도</button>
        ) : null}
      </div>
      <div
        ref={stageRef}
        className={`b-spin-stage${dragging ? ' dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="img"
        aria-label={`${name} 360도 보기${isReady ? ` · ${frame + 1}/${count}` : ''}`}
      >
        <img className={`b-spin-img poster${shown ? ' hide' : ''}`} src={entry.poster} alt={`${name} 대표 이미지`} draggable={false} />
        {shown ? <img className="b-spin-img" src={shown.src} alt="" draggable={false} /> : null}
        {!isReady && !failed[angle] ? (
          <div className="b-spin-progress" aria-live="polite">
            <div className="b-spin-bar"><i style={{ width: `${pct}%` }} /></div>
            <span>360° 불러오는 중 {pct}%</span>
          </div>
        ) : null}
        {failed[angle] ? <div className="b-spin-progress"><span>360° 이미지를 불러오지 못했어요</span></div> : null}
        {isReady ? (
          <>
            <button type="button" className="b-spin-nav prev" onPointerDown={(e) => e.stopPropagation()} onClick={() => step(-1)} aria-label="왼쪽으로 돌리기"><ChevronLeft size={24} /></button>
            <button type="button" className="b-spin-nav next" onPointerDown={(e) => e.stopPropagation()} onClick={() => step(1)} aria-label="오른쪽으로 돌리기"><ChevronRight size={24} /></button>
          </>
        ) : null}
      </div>
      <p className="b-spin-hint">좌우로 드래그하면 360° 돌아가요{isReady ? ` · ${Math.round((frame / Math.max(1, count)) * 360)}°` : ''}</p>
    </div>
  );
}

import { inboundFromLanding, parseInbound, type InboundRecord } from '../inboundRecord';

const KEY = 'cybertruck-order-inbound-v1';

function readStored(): InboundRecord | undefined {
  try {
    return parseInbound(JSON.parse(sessionStorage.getItem(KEY) || 'null'));
  } catch {
    return undefined;
  }
}

function writeStored(info: InboundRecord): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(info));
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * 주문 페이지에 처음 들어온 유입을 기억.
 * 주소에 UTM이 있으면 그걸 쓰고, 없으면 document.referrer.
 * 같은 탭에서 새로고침해도 처음 값을 유지 (UTM이 다시 보이면 그걸 우선).
 */
export function captureInbound(
  search = typeof window !== 'undefined' ? window.location.search : '',
  referrer = typeof document !== 'undefined' ? document.referrer : '',
): InboundRecord | undefined {
  const now = inboundFromLanding(search, referrer);
  if (now && (now.source || now.medium || now.campaign)) {
    writeStored(now);
    return now;
  }
  const stored = readStored();
  if (stored) return stored;
  if (now) writeStored(now);
  return now;
}

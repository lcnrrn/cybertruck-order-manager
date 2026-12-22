/** 주문 유입 채널 — UTM이 있으면 UTM, 없으면 referrer. 시트 R열 JSON `src` 에 저장 */
export interface InboundRecord {
  source?: string;
  medium?: string;
  campaign?: string;
  referrer?: string;
}

const MAX_UTM = 80;
const MAX_REF = 300;

function clip(raw: unknown, n: number): string {
  const src = String(raw ?? '');
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    out += c < 32 ? ' ' : src[i];
  }
  return out.trim().slice(0, n);
}

/** 알 수 없는 값은 버리고, 빈 객체면 undefined */
export function parseInbound(raw: unknown): InboundRecord | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const source = clip(o.source ?? o.utm_source, MAX_UTM);
  const medium = clip(o.medium ?? o.utm_medium, MAX_UTM);
  const campaign = clip(o.campaign ?? o.utm_campaign, MAX_UTM);
  const referrer = clip(o.referrer, MAX_REF);
  if (source || medium || campaign) {
    const out: InboundRecord = {};
    if (source) out.source = source;
    if (medium) out.medium = medium;
    if (campaign) out.campaign = campaign;
    return out;
  }
  if (referrer) return { referrer };
  return undefined;
}

export function inboundFromLanding(search: string, referrer: string): InboundRecord | undefined {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return parseInbound({
    utm_source: q.get('utm_source'),
    utm_medium: q.get('utm_medium'),
    utm_campaign: q.get('utm_campaign'),
    referrer,
  });
}

export function inboundToPost(info: InboundRecord | undefined): {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  referrer?: string;
} {
  if (!info) return {};
  if (info.source || info.medium || info.campaign) {
    return {
      ...(info.source ? { utm_source: info.source } : {}),
      ...(info.medium ? { utm_medium: info.medium } : {}),
      ...(info.campaign ? { utm_campaign: info.campaign } : {}),
    };
  }
  return info.referrer ? { referrer: info.referrer } : {};
}

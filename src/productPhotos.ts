/**
 * 저장소에 둔 고화질 제품 사진 (public/product-photos/).
 * 시트 productImages 썸네일(~88px)보다 우선한다. 여기에 없는 제품은 기존 썸네일·없음 그대로.
 *
 * 나중에 다른 제품 사진을 바꿀 때(T-6):
 * 1) 원본을 auto-orient, EXIF/GPS 제거, 가장 긴 변 lg≈1600px · card≈800px, JPEG 품질 ≈85 로 맞춘다.
 * 2) public/product-photos/{slug}-card.jpg, {slug}-lg.jpg 로 저장한다.
 * 3) 아래 REPO_PRODUCT_PHOTOS 에 제품명 → 파일명을 추가한다.
 * 기존 제품 사진·시트 썸네일은 이 맵에 넣을 때까지 그대로 둔다.
 */
export type RepoProductPhoto = { card: string; lg: string };

export const REPO_PRODUCT_PHOTOS: Record<string, RepoProductPhoto> = {
  '뒷자리 번호판 로고': { card: 'rear-plate-logo-card.jpg', lg: 'rear-plate-logo-lg.jpg' },
  '후면 카메라 밴틸': { card: 'rear-camera-vent-card.jpg', lg: 'rear-camera-vent-lg.jpg' },
};

function photoUrl(file: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}product-photos/${file}`;
}

export function repoPhoto(name: string): { card: string; lg: string } | undefined {
  const p = REPO_PRODUCT_PHOTOS[name];
  if (!p) return undefined;
  return { card: photoUrl(p.card), lg: photoUrl(p.lg) };
}

/** 시트 썸네일 맵에 저장소 사진을 덮어쓴다. 다른 제품 키는 그대로. */
export function withRepoPhotos(images: Record<string, string>): Record<string, string> {
  const out = { ...images };
  for (const name of Object.keys(REPO_PRODUCT_PHOTOS)) {
    const p = repoPhoto(name);
    if (p) out[name] = p.card;
  }
  return out;
}

export function productImgProps(
  name: string,
  fallback?: string,
): { src: string; srcSet?: string; sizes?: string } | undefined {
  const repo = repoPhoto(name);
  if (repo) {
    return {
      src: repo.card,
      srcSet: `${repo.card} 800w, ${repo.lg} 1600w`,
      sizes: '(max-width: 720px) 42vw, 200px',
    };
  }
  if (fallback) return { src: fallback };
  return undefined;
}

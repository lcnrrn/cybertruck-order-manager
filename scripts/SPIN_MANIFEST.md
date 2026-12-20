# 360° 스핀 에셋 표준 (구매자 주문 페이지)

## 폴더 구조
```
product-spin/
  manifest.json
  <slug>/poster.webp          대표 이미지 (권장: mid 04번 프레임, 720px)
  <slug>/mid/00.webp … 35.webp    기본 각도, 36장 (10° 간격)
  <slug>/high/00.webp … 23.webp   상단 각도, 24장 (15° 간격)
```
- 파일 이름은 **두 자리 숫자** `00.webp` 형식. 0번부터 한 바퀴 순서대로.
- `slug` 는 영문·숫자·`-`·`_`·`.` 만 (예: `01_dc_combo_j1772_card`).
- 렌더링 원본: `/workspace/cybertruck-3d-spin/` → 배포용: 저장소 `public/product-spin/`.
- 앱은 `${BASE_URL}product-spin/manifest.json` 을 읽음. 없으면 360° 기능만 빠지고 기존 화면 그대로.

## manifest.json 표준 형식 (권장)
```json
{
  "version": 1,
  "products": {
    "DC콤보+J1772 거치대": { "slug": "01_dc_combo_j1772_card", "poster": "poster.webp", "midCount": 36, "highCount": 24 },
    "트럭 MAT": { "slug": "14_truck_mat", "poster": "poster.webp", "midCount": 36, "highCount": 24, "defaultTab": "photo" }
  }
}
```
- 키 = **주문 관리 앱 제품명과 글자까지 똑같이** (예: `DC콤보+J1772 거치대`, `안전벨트 클립 (뒷자석 3개)`).
- `slug` 필수.
- `poster` 선택. 파일명만 쓰면 `<slug>/` 안에서, `/` 가 있으면 `product-spin/` 기준. 없으면 `<slug>/poster.webp`.
- `midCount` / `highCount` 선택. 없으면 36 / 24. `0` 이면 그 각도 없음. `midCount: 0` 이면 360° 탭 안 보임.
- `defaultTab` 선택: `"spin"` 또는 `"photo"`. 없으면 360° 보기, 단 `트럭 MAT` 는 실차 장착.

## 함께 받는 다른 형식
- `{ "<제품명>": { "slug": ... } }` — `products` 없이 바로 맵
- `{ "<제품명>": "<slug>" }` — 값으로 slug 문자열만
- `[ { "name": "<제품명>", "slug": ... } ]` 또는 `{ "products": [ ... ] }` — 배열 (`name` 대신 `product`/`key`/`title` 도 인식)
- `midCount`/`highCount` 대신 `mid`/`high`, 또는 `"frames": { "mid": 36, "high": 24 }`
- 형식이 틀린 항목은 건너뜀.

## 동기화·검증
```
node scripts/sync-spin-assets.mjs --check        # 원본만 검증
node scripts/sync-spin-assets.mjs --dry-run      # 복사 계획만
node scripts/sync-spin-assets.mjs                # 검증 통과 시 public/product-spin 으로 복사하고 표준 형식 manifest.json 작성
node scripts/sync-spin-assets.mjs --verify-dest  # public/product-spin 검증
```
- 원본에 manifest.json 이 없으면 폴더 이름으로 만들고, `_tools/jobs.txt` 가 있으면 slug → 제품명으로 바꿈.
- `_` 로 시작하는 폴더(`_bench`, `_tmp`, `_tools`)는 무시.
- 빠진 프레임·poster, WebP 가 아닌 파일이 있으면 오류(종료 코드 1)이고 복사하지 않음.

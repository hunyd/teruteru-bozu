/**
 * てるてるぼうず — 기상청 초단기실황(getUltraSrtNcst) 프록시 · Cloudflare Worker
 *
 * - 브라우저에는 인증키가 노출되지 않도록, 키는 Worker secret(KMA_SERVICE_KEY)으로만 붙입니다.
 * - CORS 는 아래 ALLOWED_ORIGINS(GitHub Pages 주소)에서 온 요청만 허용합니다.
 *
 * 요청: GET https://<worker>.workers.dev/?base_date=YYYYMMDD&base_time=HH00&nx=60&ny=127
 * 응답: 기상청 응답(JSON)을 그대로 전달
 *
 * 설정
 *   npx wrangler secret put KMA_SERVICE_KEY --name teru-proxy   ← 일반 인증키
 *   ALLOWED_ORIGINS 를 본인 Pages 주소로 수정 (경로 없이 https://아이디.github.io 형태)
 */
const ALLOWED_ORIGINS = ['https://hunyd.github.io'];

const UPSTREAM = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst';

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',') : ALLOWED_ORIGINS)
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = ok
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        }
      : { Vary: 'Origin' };

    if (request.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors });
    if (!ok) return json({ error: '허용되지 않은 출처입니다.' }, 403, cors);
    if (request.method !== 'GET') return json({ error: 'GET 요청만 허용됩니다.' }, 405, cors);
    if (!env.KMA_SERVICE_KEY) return json({ error: '서버에 인증키가 설정되지 않았습니다.' }, 500, cors);

    const q = new URL(request.url).searchParams;
    const baseDate = q.get('base_date') || '';
    const baseTime = q.get('base_time') || '';
    const nx = q.get('nx') || '';
    const ny = q.get('ny') || '';
    if (!/^\d{8}$/.test(baseDate) || !/^\d{2}00$/.test(baseTime) || !/^\d{1,3}$/.test(nx) || !/^\d{1,3}$/.test(ny)) {
      return json({ error: '요청 값이 올바르지 않습니다.' }, 400, cors);
    }

    const key = env.KMA_SERVICE_KEY.trim();
    const serviceKey = key.includes('%') ? key : encodeURIComponent(key);
    const url =
      `${UPSTREAM}?serviceKey=${serviceKey}&pageNo=1&numOfRows=10&dataType=JSON` +
      `&base_date=${baseDate}&base_time=${baseTime}&nx=${nx}&ny=${ny}`;

    try {
      // 같은 시각·격자 요청은 5분간 엣지 캐시 → 일일 호출 제한(10,000회) 보호
      const r = await fetch(url, { cf: { cacheTtl: 300, cacheEverything: true } });
      const body = await r.text();
      return new Response(body, {
        status: r.status,
        headers: {
          ...cors,
          'Content-Type': r.headers.get('Content-Type') || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    } catch (e) {
      return json({ error: '기상청 서버에 연결하지 못했습니다.' }, 502, cors);
    }
  },
};

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

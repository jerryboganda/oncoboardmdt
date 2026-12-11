const ORIGIN = 'bouncy-midnightblue-goldfish-05.hostingersite.com';
const PUBLIC_HOST = 'mdt.polytronx.com';
const VERSIONED_ASSET = /^\/app\/assets\/[\w-]+-[\w-]{8}\.(?:js|css)$/;

export default {
  async fetch(request, _env, context) {
    const url = new URL(request.url);
    const shell = url.pathname === '/app/';
    const cacheable = url.hostname === PUBLIC_HOST
      && request.method === 'GET'
      && !url.search
      && (shell || VERSIONED_ASSET.test(url.pathname))
      && !['Authorization', 'Cookie', 'Range', 'Upgrade'].some((name) => request.headers.has(name));

    const cacheKey = cacheable ? new Request(url.href) : null;
    if (cacheKey) {
      const cached = await caches.default.match(cacheKey);
      if (cached) return cached;
    }

    url.hostname = ORIGIN;
    const response = await fetch(new Request(url, request));
    const cacheControl = response.headers.get('Cache-Control') ?? '';
    if (!cacheKey || response.status !== 200 || response.headers.has('Set-Cookie')
      || /(?:^|,)\s*(?:private|no-store)\b/i.test(cacheControl)
      || (!shell && !cacheControl.includes('immutable'))) {
      return response;
    }
    if (shell && !response.headers.get('Content-Type')?.startsWith('text/html')) return response;

    const cached = new Response(response.clone().body, response);
    if (shell) cached.headers.set('Cache-Control', 'public, max-age=0, s-maxage=30');
    cached.headers.set('X-OncoBoard-Cache', 'HIT');
    context.waitUntil(caches.default.put(cacheKey, cached).catch(() => {}));
    return response;
  },
};

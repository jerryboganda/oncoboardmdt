// Live Cloudflare Worker `oncoboard-proxy` (from 2026-12-11). Deployed by hand in Cloudflare, not by git push or Hostinger.
// It redirects mdt.polytronx.com to the Hostinger app because Hostinger's CDN returns 429 to the Cloudflare proxy address.
// Redeploying the app never changes it. The earlier caching proxy is Worker version 8b819784 (rollback: Cloudflare ->
// Workers & Pages -> oncoboard-proxy -> Deployments). Keep the Worker and its `mdt` custom domain.
export default { fetch(request) { const url = new URL(request.url); url.hostname = 'bouncy-midnightblue-goldfish-05.hostingersite.com'; return Response.redirect(url.href, 302); } };

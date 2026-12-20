// Share-link page: checks the id, then opens the Vira app through its vira:// link.
// Uses only web-standard Request/Response, so the same code runs on Node and Cloudflare Workers.

const TYPES = {
  "/track": { name: "track", id: /^[A-Za-z0-9_-]{11}$/ }, // YouTube video id
  "/playlist": { name: "playlist", id: /^[a-z0-9]{20,40}$/ }, // Vira playlist id
};

const STYLE = `body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;text-align:center;background:#e4e4e6;color:#17171a;font:16px/1.5 system-ui,sans-serif;padding:24px;box-sizing:border-box}
svg{width:72px;height:72px}h1{margin:20px 0 4px;font-size:26px;letter-spacing:-.03em}p{margin:0;color:#5f5f68}
a{margin-top:24px;padding:11px 22px;border-radius:12px;background:#b5d6ff;color:#0c2142;font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #2a64e0;outline-offset:3px}
@media(prefers-color-scheme:dark){body{background:#101012;color:#f3f3f5}p{color:#9c9ca6}}`;
const LOGO = `<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" rx="21" fill="#b5d6ff"/><g fill="#0c2142" transform="translate(19.2 25.6) scale(1.28)"><path d="M4 0H11A4 4 0 0 1 15 4V19.6C15 21.5 17.3 22.4 18.6 21L37.4 1.3A4 4 0 0 1 40.3 0H41A4 4 0 0 1 45 4V8.5A4 4 0 0 1 43.9 11.3L23.4 33.6A4.5 4.5 0 0 1 20.1 35H4A4 4 0 0 1 0 31V4A4 4 0 0 1 4 0Z"/><circle cx="38.5" cy="28.5" r="6.5"/></g></svg>`;

function page(status, title, text, deeplink = "") {
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const action = deeplink
    ? `<a id="open" href="${deeplink}">Open Vira</a><script nonce="${nonce}">location.href=document.getElementById("open").href</script>`
    : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Vira</title><style nonce="${nonce}">${STYLE}</style></head><body>${LOGO}<h1>${title}</h1><p>${text}</p>${action}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

export function handle(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const response = route(new URL(request.url));
  return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
}

function route(url) {
  if (url.pathname === "/health") return Response.json({ ok: true });
  if (url.pathname === "/") return page(200, "Vira", "Open a shared link to play it in Vira.");
  const type = Object.hasOwn(TYPES, url.pathname) ? TYPES[url.pathname] : null;
  if (!type) return page(404, "Page not found", "This isn't a Vira link.");
  const ids = url.searchParams.getAll("id");
  // Only a checked id is ever put in the page. Everything else in the address is ignored.
  if (ids.length !== 1 || !type.id.test(ids[0])) return page(400, "This link doesn't work", "It may be incomplete. Ask for it again.");
  return page(200, "Opening in Vira", "If nothing happens, use the button below. You need Vira installed.", `vira://${type.name}?id=${ids[0]}`);
}

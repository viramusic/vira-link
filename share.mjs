// Share-link page: checks the id, then opens the Vira app through its vira:// link.
// Uses only web-standard Request/Response, so the same code runs on Node and Cloudflare Workers.

const TYPES = {
    "/track": {
        name: "track",
        id: /^(?:[A-Za-z0-9_-]{11}|mc\.[A-Za-z0-9_.-]{8,80})$/,
    }, // YouTube video id, or "mc." and a Monochrome id
    "/playlist": { name: "playlist", id: /^[a-z0-9]{20,40}$/ }, // Vira playlist id
    "/listen": { name: "listen", id: /^[a-z0-9]{16}$/ }, // Listen together room
};

const API = (
    globalThis.process?.env?.VIRA_API || "https://open.vira.wtf"
).replace(/\/+$/, "");

const esc = (v) =>
    String(v ?? "").replace(
        /[&<>"']/g,
        (c) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[c],
    );
const httpsUrl = (v) =>
    typeof v === "string" && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : "";
const time = (s) =>
    s > 0
        ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
        : "";

/** Song or playlist details for the preview, or null if the API doesn't answer quickly. */
async function details(type, id) {
    try {
        const path = {
            track: "tracks",
            playlist: "playlists",
            listen: "listen",
        }[type];
        const res = await fetch(`${API}/v1/share/${path}/${id}`, {
            signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (type === "track") {
            const t = json.item;
            // YouTube titles often repeat the artist: "Artist - Song (Official Video)".
            let artist = String(t.artist?.name || "")
                .replace(/VEVO$/i, "")
                .trim();
            let title = String(t.title || "");
            const dash = title.indexOf(" - ");
            if (
                dash > 0 &&
                artist &&
                title.slice(0, dash).toLowerCase().replace(/\s/g, "") ===
                    artist.toLowerCase().replace(/\s/g, "")
            ) {
                artist = title.slice(0, dash).trim(); // the title spells it with spaces
                title = title.slice(dash + 3);
            }
            title =
                title
                    .replace(
                        /\s*[([](official|lyric|audio|music)[^)\]]*[)\]]/gi,
                        "",
                    )
                    .trim() || t.title;
            return {
                kind: "music.song",
                title,
                by: artist,
                note: time(t.duration),
                sub: [artist, time(t.duration)].filter(Boolean).join(" · "),
                image: httpsUrl(t.artwork || t.album?.artwork),
            };
        }
        if (type === "listen") {
            return {
                kind: "website",
                title: `Listen together with ${json.host}`,
                sub: json.track
                    ? `Now playing: ${json.track.title} · ${json.track.artist}`
                    : "Join to hear the same music at the same time.",
                image: httpsUrl(json.track?.cover),
                live: true, // what's on changes, so it isn't cached
            };
        }
        const pl = json.playlist;
        const n = pl.items?.length || 0;
        return {
            kind: "music.playlist",
            title: pl.name,
            by: `Playlist by ${json.owner}`,
            note: `${n} song${n === 1 ? "" : "s"}`,
            sub: [
                `Playlist by ${json.owner}`,
                `${n} song${n === 1 ? "" : "s"}`,
            ].join(" · "),
            image:
                httpsUrl(pl.artwork) ||
                httpsUrl(pl.items?.find((i) => httpsUrl(i.artwork))?.artwork),
        };
    } catch {
        return null;
    }
}

const SELF = (
    globalThis.process?.env?.VIRA_LINK_BASE || "https://link.vira.wtf"
).replace(/\/+$/, "");
/** Vira's own share image, for when there's no picture of the song. */
const DEFAULT_IMAGE = "https://vira.wtf/opengraph-image.png";

const KEEP = 200;
const cards = new Map(); // "/track?id=…" to a promise of its picture
let drawing = Promise.resolve();

/** The picture for a song or playlist, drawn once and kept. One is drawn at a time, so a rush of links can't slow the server. */
function cardFor(type, id, draw) {
    const key = `${type}:${id}`;
    let card = cards.get(key);
    if (!card || Date.now() > card.until) {
        const made = (async () => {
            const info = await details(type, id);
            if (!info) return { info };
            const turn = drawing.then(() => draw(info)).catch(() => null);
            drawing = turn;
            return { info, png: await turn };
        })();
        card = { made, until: Date.now() + 3600_000 };
        cards.set(key, card);
        if (cards.size > KEEP) cards.delete(cards.keys().next().value);
        void made.then(({ png }) => {
            if (!png && cards.get(key) === card) cards.delete(key);
        });
    }
    return card.made;
}

const STYLE = `body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;text-align:center;background:#e4e4e6;color:#17171a;font:16px/1.5 system-ui,sans-serif;padding:24px;box-sizing:border-box}
svg{width:72px;height:72px}h1{margin:20px 0 4px;font-size:26px;letter-spacing:-.03em}p{margin:0;color:#5f5f68}
.actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:24px}a{padding:11px 22px;border-radius:12px;background:#b5d6ff;color:#0c2142;font-weight:600;text-decoration:none}a.alt{background:transparent;color:inherit;box-shadow:inset 0 0 0 1.5px #b5d6ff}a:focus-visible{outline:2px solid #2a64e0;outline-offset:3px}
.cover{width:220px;height:220px;object-fit:cover;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.25)}
@media(prefers-color-scheme:dark){body{background:#101012;color:#f3f3f5}p{color:#9c9ca6}}`;
const LOGO = `<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" rx="21" fill="#b5d6ff"/><g fill="#0c2142" transform="translate(19.2 25.6) scale(1.28)"><path d="M4 0H11A4 4 0 0 1 15 4V19.6C15 21.5 17.3 22.4 18.6 21L37.4 1.3A4 4 0 0 1 40.3 0H41A4 4 0 0 1 45 4V8.5A4 4 0 0 1 43.9 11.3L23.4 33.6A4.5 4.5 0 0 1 20.1 35H4A4 4 0 0 1 0 31V4A4 4 0 0 1 4 0Z"/><circle cx="38.5" cy="28.5" r="6.5"/></g></svg>`;

/** open.vira.wtf, the web player, which opens the same /track, /playlist and /listen addresses. */
const WEB = (process.env.VIRA_WEB_BASE || "https://open.vira.wtf").replace(
    /\/+$/,
    "",
);

function page(status, title, text, deeplink = "", info = null, web = "") {
    const nonce = crypto.randomUUID().replaceAll("-", "");
    // Phones have no desktop app, so they go straight to the web player. Computers try the app first.
    const action = deeplink
        ? `<div class="actions"><a id="open" href="${deeplink}">Open in the app</a>${web ? `<a id="web" class="alt" href="${web}">${info?.live ? "Join" : "Play"} in browser</a>` : ""}</div>` +
          `<script nonce="${nonce}">var w=document.getElementById("web");if(w&&/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))location.replace(w.href);else location.href=document.getElementById("open").href</script>`
        : "";
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${info ? `${esc(info.title)} · Vira` : "Vira"}</title>${meta(info)}<style nonce="${nonce}">${STYLE}</style></head><body>${info?.image ? `<img class="cover" src="${esc(info.image)}" alt="">` : LOGO}<h1>${info ? esc(info.title) : title}</h1><p>${info ? esc(info.sub) : text}</p>${action}</body></html>`;
    return new Response(html, {
        status,
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": `default-src 'none'; img-src https:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control":
                info && !info.live ? "public, max-age=3600" : "no-store",
        },
    });
}

/** Tags that chat apps (Discord, iMessage, X, WhatsApp) read to show a preview card. */
function meta(info) {
    if (!info) return "";
    // The card already says who it's by and how long it is, so the text around it is only the name.
    const about = info.card ? "" : info.sub;
    const image = info.card || info.image || DEFAULT_IMAGE;
    const tags = [
        ["og:site_name", "Vira"],
        ["og:type", info.kind],
        ["og:title", info.title],
        ["og:description", about],
        ["og:image", image],
        ...(info.card
            ? [
                  ["og:image:type", "image/png"],
                  ["og:image:width", "1200"],
                  ["og:image:height", "630"],
              ]
            : []),
        ["og:image:alt", `${info.title}, ${info.sub}`],
        ["twitter:card", "summary_large_image"],
        ["twitter:title", info.title],
        ["twitter:description", about],
        ["twitter:image", image],
    ];
    return (
        `${about ? `<meta name="description" content="${esc(about)}">` : ""}<meta name="theme-color" content="#b5d6ff">` +
        tags
            .filter(([, v]) => v)
            .map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`)
            .join("")
    );
}

/** `draw` makes the preview picture. Without it (on Cloudflare Workers) previews show the plain cover. */
export async function handle(request, draw = null) {
    if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", {
            status: 405,
            headers: { Allow: "GET, HEAD" },
        });
    }
    const response = await route(new URL(request.url), draw);
    return request.method === "HEAD"
        ? new Response(null, {
              status: response.status,
              headers: response.headers,
          })
        : response;
}

async function route(url, draw) {
    if (url.pathname === "/health") return Response.json({ ok: true });
    if (url.pathname === "/")
        return page(200, "Vira", "Open a shared link to play it in Vira.");
    const picture = draw && /^\/(track|playlist)\.png$/.test(url.pathname);
    const path = picture ? url.pathname.slice(0, -4) : url.pathname;
    const type = Object.hasOwn(TYPES, path) ? TYPES[path] : null;
    if (!type) return page(404, "Page not found", "This isn't a Vira link.");
    const ids = url.searchParams.getAll("id");
    // Only a checked id is ever put in the page. Everything else in the address is ignored.
    if (ids.length !== 1 || !type.id.test(ids[0]))
        return page(
            400,
            "This link doesn't work",
            "It may be incomplete. Ask for it again.",
        );
    const id = encodeURIComponent(ids[0]);
    if (picture) {
        const { info, png } = await cardFor(type.name, ids[0], draw);
        if (png)
            return new Response(png, {
                headers: {
                    "Content-Type": "image/png",
                    "X-Content-Type-Options": "nosniff",
                    "Cache-Control": "public, max-age=86400",
                },
            });
        return new Response(null, {
            status: 302,
            headers: {
                Location: info?.image || DEFAULT_IMAGE,
                "Cache-Control": "no-store",
            },
        });
    }
    const info = await details(type.name, ids[0]);
    if (info && draw && !info.live)
        info.card = `${SELF}/${type.name}.png?id=${id}`;
    return page(
        200,
        "Opening in Vira",
        "If the app doesn't open, play it in your browser instead.",
        `vira://${type.name}?id=${id}`,
        info,
        `${WEB}/${type.name}?id=${id}`,
    );
}

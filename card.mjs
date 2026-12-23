// Draws the 1200x630 picture that chat apps show for a shared song or playlist.
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const FONTS = ["Inter-Bold.ttf", "Inter-Medium.ttf"].map((f) => fileURLToPath(new URL(`./fonts/${f}`, import.meta.url)));
const FONT = { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Inter" };

// Covers are fetched by this server, so only from the places Vira's covers come from.
const COVER_HOSTS = /^(i\.ytimg\.com|i\d*\.sndcdn\.com|i\.scdn\.co|mosaic\.scdn\.co|image-cdn-[a-z]+\.spotifycdn\.com|api\.vira\.wtf|([a-z0-9-]+\.)*(monochrome\.st|mzstatic\.com|dzcdn\.net))$/;
const MAX_COVER = 8 * 1024 * 1024;

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
/** Letters the bundled font has: Latin, Greek and Cyrillic. */
const canDraw = (s) => !/[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]/u.test(s);
const tidy = (s) => String(s ?? "").replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, (c) => (/[©®™]/.test(c) ? c : "")).replace(/\s+/g, " ").trim();

function kind(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "\x89PNG") return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

async function fetchCover(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || !COVER_HOSTS.test(u.hostname)) return null;
    const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(4000) });
    if (!res.ok || Number(res.headers.get("content-length")) > MAX_COVER) return null;
    const chunks = [];
    let size = 0;
    for await (const c of res.body) {
      size += c.length;
      if (size > MAX_COVER) return null;
      chunks.push(c);
    }
    const bytes = Buffer.concat(chunks);
    const type = kind(bytes);
    return type && `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

async function cover(url) {
  if (!url) return null;
  // Not every video has the largest thumbnail.
  return (await fetchCover(url)) ?? (/maxresdefault/.test(url) ? await fetchCover(url.replace("maxresdefault", "hqdefault")) : null);
}

function width(text, size, weight) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200"><text x="0" y="120" font-family="Inter" font-size="${size}" font-weight="${weight}">${esc(text)}</text></svg>`;
  return new Resvg(svg, { font: FONT }).getBBox()?.width ?? 0;
}

function shorten(text, size, weight, max) {
  if (width(text, size, weight) <= max) return text;
  const chars = [...text];
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (width(`${chars.slice(0, mid).join("").trimEnd()}…`, size, weight) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join("").trimEnd()}…`;
}

function wrap(text, size, weight, max) {
  const lines = [];
  for (const word of text.split(" ")) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && width(joined, size, weight) <= max) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

/** The biggest size where the title fits in three lines. */
function fitTitle(title, max) {
  for (const size of [84, 72, 60, 52]) {
    const lines = wrap(title, size, 700, max);
    if (lines.length <= (size > 72 ? 2 : 3) && lines.every((l) => width(l, size, 700) <= max)) return { size, lines };
  }
  const all = wrap(title, 52, 700, max);
  return { size: 52, lines: [...all.slice(0, 2), all.slice(2).join(" ")].filter(Boolean).map((l) => shorten(l, 52, 700, max)) };
}

const MARK = `<path d="M4 0H11A4 4 0 0 1 15 4V19.6C15 21.5 17.3 22.4 18.6 21L37.4 1.3A4 4 0 0 1 40.3 0H41A4 4 0 0 1 45 4V8.5A4 4 0 0 1 43.9 11.3L23.4 33.6A4.5 4.5 0 0 1 20.1 35H4A4 4 0 0 1 0 31V4A4 4 0 0 1 4 0Z"/><circle cx="38.5" cy="28.5" r="6.5"/>`;

/** PNG bytes, or null when the name uses letters the font doesn't have: the plain cover is better then. */
export async function drawCard({ title, by, note, image }) {
  title = tidy(title).slice(0, 200);
  by = tidy(by).slice(0, 200);
  if (!title || !canDraw(title + by)) return null;
  const art = await cover(image);
  const X = 562, MAX = 1200 - X - 64;
  const t = fitTitle(title, MAX);
  const lead = t.size * 1.12;
  const block = t.lines.length * lead + (by ? 62 : 0);
  let y = 96 + (330 - block) / 2 + t.size * 0.82; // centred in the space above the play button
  const text = t.lines.map((l, i) => `<text x="${X}" y="${y + i * lead}" font-size="${t.size}" font-weight="700" letter-spacing="${-t.size * 0.025}" fill="#fff">${esc(l)}</text>`).join("");
  y += t.lines.length * lead - t.size * 0.82 + 50;
  const picture = (attrs) => `<image href="${art}" preserveAspectRatio="xMidYMid slice" ${attrs}/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Inter">
<defs><clipPath id="c"><rect x="72" y="100" width="430" height="430" rx="28"/></clipPath>
<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="70"/></filter>
<linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#050608" stop-opacity=".5"/><stop offset="1" stop-color="#050608" stop-opacity=".84"/></linearGradient>
<radialGradient id="r" cx=".25" cy=".5" r=".8"><stop offset="0" stop-color="#24506e"/><stop offset="1" stop-color="#050608"/></radialGradient></defs>
<rect width="1200" height="630" fill="#050608"/>
${art ? `${picture('x="-60" y="-345" width="1320" height="1320" filter="url(#b)"')}<rect width="1200" height="630" fill="url(#g)"/>` : `<rect width="1200" height="630" fill="url(#r)"/>`}
<g clip-path="url(#c)">${art ? picture('x="72" y="100" width="430" height="430"') : `<rect x="72" y="100" width="430" height="430" fill="#b5d6ff"/><g fill="#0c2142" transform="translate(174.5 235) scale(5)">${MARK}</g>`}</g>
<rect x="72.75" y="100.75" width="428.5" height="428.5" rx="27.25" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/>
${text}
${by ? `<text x="${X}" y="${y}" font-size="38" font-weight="500" fill="#fff" fill-opacity=".74">${esc(shorten(by, 38, 500, MAX))}</text>` : ""}
<circle cx="${X + 38}" cy="492" r="38" fill="#b5d6ff"/><path d="M${X + 29} 476.5v31a2.5 2.5 0 0 0 3.8 2.1l25-15.5a2.5 2.5 0 0 0 0-4.2l-25-15.5a2.5 2.5 0 0 0-3.8 2.1Z" fill="#0c2142"/>
${note ? `<text x="${X + 98}" y="503" font-size="30" font-weight="500" fill="#fff" fill-opacity=".74">${esc(note)}</text>` : ""}
<g fill="#b5d6ff" transform="translate(1022 477) scale(.88)">${MARK}</g><text x="1074" y="507" font-size="42" font-weight="700" letter-spacing="-1.6" fill="#fff">vira</text>
</svg>`;
  return (await import("@resvg/resvg-js")).renderAsync(svg, { font: FONT, fitTo: { mode: "original" } }).then((r) => r.asPng());
}

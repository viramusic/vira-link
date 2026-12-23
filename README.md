# Vira links

A small page for share links. `/track?id=…` and `/playlist?id=…` check the id, then open the app through `vira://`.

## Run

```bash
npm ci
node server.mjs                 # http://127.0.0.1:1193
node --test share.test.mjs
```

`PORT` and `HOST` change the address. `VIRA_LINK_BASE` is the public address used for preview pictures (https://link.vira.wtf by default). Cloudflare Workers can't draw them, so previews there show the plain cover.

The Inter font in `fonts/` is under the SIL Open Font License.

## Put it online (Cloudflare Workers)

```bash
npx wrangler login
npx wrangler deploy
```

vira.wtf already serves these pages from the Next.js site (`app/track`, `app/playlist`), so this folder is only needed to host them somewhere else. In that case set `VITE_VIRA_LINK_BASE` to the new address in Vira's main `.env` and rebuild the app.

## Routes

| Path | Id |
| --- | --- |
| `/track?id=` | YouTube video id, 11 characters |
| `/playlist?id=` | Vira playlist id, 20 to 40 lowercase letters and digits |
| `/listen?id=` | Listen together room code, 16 lowercase letters and digits |
| `/track.png?id=`, `/playlist.png?id=` | the same ids; the picture chat apps show, drawn by `card.mjs` |
| `/`, `/health` | none |

Anything else is a 404. A bad, missing or repeated id is a 400. Only `GET` and `HEAD` are allowed.

## Safety

Only an id that passes the check is put in the page. Other query parameters are dropped, and error pages never repeat what was sent. Request addresses aren't logged.
"# vira-link" 

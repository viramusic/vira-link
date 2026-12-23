import assert from "node:assert/strict";
import { test } from "node:test";
import { handle } from "./share.mjs";

const get = (path, method = "GET") => handle(new Request(`https://link.test${path}`, { method }));
const track = "m1a_GqJf02M";
const playlist = "cmb1x2y3z4a5b6c7d8e9f0g1h";

test("opens tracks and playlists in the app", async () => {
  for (const [type, id] of [["track", track], ["playlist", playlist], ["listen", "ab12cd34ef56gh78"]]) {
    const res = await get(`/${type}?id=${id}&next=https://evil.test`);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes(`href="vira://${type}?id=${id}"`));
    assert.ok(!html.includes("evil.test"));
  }
});

test("rejects bad, missing and repeated ids without showing them", async () => {
  for (const query of ["", "?id=", "?id=short", `?id=${track}&id=${track}`, "?id=%22%3E%3Cscript%3E", `?id=${track}%0A`, "?id=javascript:a"]) {
    const res = await get(`/track${query}`);
    assert.equal(res.status, 400, query);
    assert.ok(!(await res.text()).includes("vira://"));
  }
});

test("other pages and methods", async () => {
  assert.equal((await get("/")).status, 200);
  assert.equal((await get("/health")).status, 200);
  for (const path of ["/nope", "/constructor", "/track/"]) assert.equal((await get(`${path}?id=${track}`)).status, 404);
  assert.equal((await get(`/track?id=${track}`, "POST")).status, 405);
  assert.equal((await get(`/track?id=${track}`, "HEAD")).status, 200);
});

test("previews show a drawn card, with the plain cover as a fallback", async (t) => {
  const { drawCard } = await import("./card.mjs");
  const item = { title: 'Drake - "Song" <b> (Official Video)', artist: { name: "Drake" }, duration: 114, artwork: "https://i.ytimg.com/vi/x/hq.jpg" };
  let drawn = 0;
  t.mock.method(globalThis, "fetch", async (url) => (String(url).includes("/share/") ? Response.json({ item }) : new Response("", { status: 404 })));
  const draw = (info) => (drawn++, drawCard(info));
  const ask = (path, d = draw) => handle(new Request(`https://link.test${path}`), d);

  const html = await (await ask(`/track?id=${track}`)).text();
  assert.ok(html.includes(`property="og:image" content="https://link.vira.wtf/track.png?id=${track}"`));
  assert.ok(!html.includes("og:description"));
  assert.ok(!html.includes("<b>"));

  const [a, b] = await Promise.all([ask(`/track.png?id=${track}`), ask(`/track.png?id=${track}`)]);
  assert.equal(a.headers.get("content-type"), "image/png");
  const png = Buffer.from(await a.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.equal(b.status, 200);
  assert.equal(drawn, 1);

  item.title = "夜に駆ける";
  const other = await ask("/track.png?id=x8VYWazR5mE");
  assert.equal(other.status, 302);
  assert.equal(other.headers.get("location"), item.artwork);

  assert.equal((await ask("/track.png?id=nope")).status, 400);
  assert.equal((await ask("/listen.png?id=ab12cd34ef56gh78")).status, 404);
  assert.ok((await (await ask(`/track?id=${track}`, null)).text()).includes(`property="og:image" content="${item.artwork}"`));
});

test("covers only come from known places", async (t) => {
  const { drawCard } = await import("./card.mjs");
  const asked = t.mock.method(globalThis, "fetch", async () => new Response("", { status: 404 }));
  for (const image of ["https://127.0.0.1/a.png", "http://i.ytimg.com/a.jpg", "https://i.ytimg.com:8443/a", "https://i.ytimg.com.evil.test/a", "https://evil.test/?monochrome.st"]) {
    assert.ok(await drawCard({ title: "Song", by: "Artist", image }));
  }
  assert.equal(asked.mock.callCount(), 0);
});

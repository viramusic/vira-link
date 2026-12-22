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

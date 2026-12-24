import { test } from "node:test";
import assert from "node:assert/strict";
import { addEvents, addToDaily, dayOf, outsideView, probe } from "./check.mjs";

const answer = (status) => async () => new Response(null, { status });

test("a check passes on a 2xx and retries once before calling it down", async () => {
  assert.equal((await probe("https://x", answer(200))).ok, true);
  let calls = 0;
  const flaky = async () => (++calls === 1 ? new Response(null, { status: 503 }) : new Response(null, { status: 200 }));
  assert.equal((await probe("https://x", flaky)).ok, true);
  assert.equal(calls, 2);
  const down = await probe("https://x", answer(503));
  assert.deepEqual([down.ok, down.status], [false, 503]);
  const gone = await probe("https://x", async () => { throw new Error("no route"); });
  assert.deepEqual([gone.ok, gone.status], [false, 0]);
});

test("days are Jakarta days, and only 90 are kept", () => {
  assert.equal(dayOf(Date.parse("2026-12-23T18:00:00Z")), "2026-12-24");
  const at = Date.parse("2026-12-24T00:00:00Z");
  let daily = { days: { "2026-09-01": { api: { n: 1, up: 1, ms: 5 } } } };
  daily = addToDaily(daily, at, [{ id: "api", ok: true, ms: 100 }, { id: "storage", ok: false, ms: 9 }]);
  daily = addToDaily(daily, at, [{ id: "api", ok: false, ms: 0 }, { id: "storage", ok: true, ms: 50 }]);
  assert.deepEqual(daily.days["2026-12-24"], { api: { n: 2, up: 1, ms: 100 }, storage: { n: 2, up: 1, ms: 50 } });
  assert.equal(daily.days["2026-09-01"], undefined);
});

test("records a check going down and coming back, newest first", () => {
  const prev = { checks: [{ id: "api", ok: true }, { id: "storage", ok: true }] };
  let events = addEvents([], prev, Date.parse("2026-12-24T01:00:00Z"), [{ id: "api", ok: false }, { id: "storage", ok: true }]);
  events = addEvents(events, { checks: [{ id: "api", ok: false }] }, Date.parse("2026-12-24T01:05:00Z"), [{ id: "api", ok: true }]);
  assert.deepEqual(events.map((e) => [e.id, e.ok]), [["api", true], ["api", false]]);
  assert.deepEqual(addEvents([], null, Date.now(), [{ id: "api", ok: false }]), []);
});

test("UptimeRobot's view, and nothing when it isn't set up or fails", async () => {
  assert.equal(await outsideView(""), null);
  const ok = async () => Response.json({ stat: "ok", monitors: [
    { friendly_name: "API", url: "https://api.kiwikv.my.id/readyz", status: 2 },
    { friendly_name: "Site", url: "https://kiwikv.my.id/", status: 9 },
    { friendly_name: "Someone else's shop", url: "https://shop.example.com/", status: 2 },
    { friendly_name: "Look-alike", url: "https://kiwikv.my.id.example.com/", status: 2 },
    { friendly_name: "Keyword", url: "not a url", status: 2 },
  ] });
  // Only kiwikv's own monitors, named by address, never by their private names.
  assert.deepEqual(await outsideView("key", ok), [{ name: "api.kiwikv.my.id/readyz", status: "up" }, { name: "kiwikv.my.id", status: "down" }]);
  assert.equal(await outsideView("key", async () => Response.json({ stat: "fail" })), null);
  assert.equal(await outsideView("key", async () => { throw new Error("x"); }), null);
});

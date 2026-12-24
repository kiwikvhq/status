// One round of checks: each address in checks.json (and SIGNIN_URL, when the
// repository variable is set), plus UptimeRobot's own view when the
// UPTIMEROBOT_API_KEY secret is set. Results go to the data folder given as
// the first argument (the `data` branch), which the page reads.
//
//   latest.json  this round
//   daily.json   per day (Jakarta time), per check: rounds, rounds up, total ms; 90 days kept
//   events.json  the last 50 times a check went down or came back
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DATA = process.argv[2] ?? "data";
const KEEP_DAYS = 90;
const KEEP_EVENTS = 50;
const TIMEOUT_MS = 10_000;
/** Slower than this counts as slow, not down. */
export const SLOW_MS = 2_000;

const readJson = async (file, fallback) => {
  try {
    return JSON.parse(await readFile(join(DATA, file), "utf8"));
  } catch {
    return fallback;
  }
};
const writeJson = (file, value) => writeFile(join(DATA, file), JSON.stringify(value, null, 1) + "\n");

/** A check passes on a 2xx answer within the time limit; one retry, so a single dropped packet isn't an outage. */
export async function probe(url, fetcher = fetch) {
  let last = { ok: false, status: 0, ms: 0 };
  for (let attempt = 0; attempt < 2; attempt++) {
    const started = Date.now();
    try {
      const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "kiwikv-status" }, redirect: "follow" });
      await res.body?.cancel?.();
      last = { ok: res.ok, status: res.status, ms: Date.now() - started };
    } catch {
      last = { ok: false, status: 0, ms: Date.now() - started };
    }
    if (last.ok) return last;
  }
  return last;
}

const UR_STATUS = { 0: "paused", 1: "pending", 2: "up", 8: "down", 9: "down" };

/** Only monitors of these sites are shown; any others on the same UptimeRobot account stay private. */
export const OWN_DOMAIN = "kiwikv.my.id";

/** Whether a monitor's address is on OWN_DOMAIN or one of its subdomains. */
export function isOwnMonitor(url) {
  try {
    const host = new URL(String(url)).hostname.toLowerCase();
    return host === OWN_DOMAIN || host.endsWith(`.${OWN_DOMAIN}`);
  } catch {
    return false;
  }
}

/**
 * UptimeRobot's own view (read-only API key) of the monitors on OWN_DOMAIN,
 * by their names in UptimeRobot (or their address when they have none), or
 * null when it isn't set up or doesn't answer.
 */
export async function outsideView(key, fetcher = fetch) {
  if (!key) return null;
  try {
    const res = await fetcher("https://api.uptimerobot.com/v2/getMonitors", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "cache-control": "no-cache" },
      body: new URLSearchParams({ api_key: key, format: "json" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await res.json();
    if (body?.stat !== "ok" || !Array.isArray(body.monitors)) return null;
    return body.monitors
      .filter((m) => isOwnMonitor(m.url))
      .map((m) => {
        const u = new URL(String(m.url));
        const address = u.hostname + (u.pathname === "/" ? "" : u.pathname);
        const name = String(m.friendly_name ?? "").trim() || address;
        return { name: name.slice(0, 60), status: UR_STATUS[m.status] ?? "unknown" };
      });
  } catch {
    return null;
  }
}

/** The day in Jakarta (UTC+7) that a time falls on, as YYYY-MM-DD. */
export const dayOf = (ms) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

/** Adds one round to the daily totals and drops days past KEEP_DAYS. */
export function addToDaily(daily, at, results) {
  const days = { ...(daily.days ?? {}) };
  const day = dayOf(at);
  const today = { ...(days[day] ?? {}) };
  for (const r of results) {
    const d = today[r.id] ?? { n: 0, up: 0, ms: 0 };
    today[r.id] = { n: d.n + 1, up: d.up + (r.ok ? 1 : 0), ms: d.ms + (r.ok ? r.ms : 0) };
  }
  days[day] = today;
  const oldest = dayOf(at - (KEEP_DAYS - 1) * 86_400_000);
  for (const k of Object.keys(days)) if (k < oldest) delete days[k];
  return { days };
}

/** Records the checks that went down or came back since the last round. */
export function addEvents(events, previous, at, results) {
  const before = new Map((previous?.checks ?? []).map((c) => [c.id, c.ok]));
  const out = [...(events ?? [])];
  for (const r of results) if (before.has(r.id) && before.get(r.id) !== r.ok) out.unshift({ at: new Date(at).toISOString(), id: r.id, ok: r.ok });
  return out.slice(0, KEEP_EVENTS);
}

async function main() {
  const checks = JSON.parse(await readFile(new URL("../checks.json", import.meta.url), "utf8"));
  if (process.env.SIGNIN_URL) checks.push({ id: "signin", name: { en: "Sign-in", id: "Masuk" }, url: process.env.SIGNIN_URL });
  const at = Date.now();
  const results = await Promise.all(
    checks.map(async (c) => {
      const r = await probe(c.url);
      return { id: c.id, name: c.name, ok: r.ok, slow: r.ok && r.ms > SLOW_MS, ms: r.ms, status: r.status };
    }),
  );
  const outside = await outsideView(process.env.UPTIMEROBOT_API_KEY);
  const previous = await readJson("latest.json", null);
  const latest = { at: new Date(at).toISOString(), checks: results, outside };
  await writeJson("latest.json", latest);
  await writeJson("daily.json", addToDaily(await readJson("daily.json", {}), at, results));
  await writeJson("events.json", addEvents(await readJson("events.json", []), previous, at, results));
  for (const r of results) console.log(`${r.id}: ${r.ok ? (r.slow ? "slow" : "up") : "down"} (${r.status}, ${r.ms} ms)`);
  if (outside) console.log(`UptimeRobot: ${outside.length} monitor(s) on ${OWN_DOMAIN}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

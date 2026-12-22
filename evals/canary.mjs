// What a failed network case means, decided from how the upstream answered.
//
//   drift        it answered, twice, and the answer no longer has the shape this skill reads
//   refused      401 or 403: the access policy changed, or this address is blocked
//   unreachable  no answer: a timeout, a refused connection, 408, 425, 429, 5xx
//
// Only drift is a defect to fix here, and it is red at once. The other two are
// printed every time and turn red once they have lasted: a feed that moved
// behind a wall, or closed, must not stay green for ever.

/** Runs in a row a source may go without answering. The schedule is weekly. */
export const PATIENCE = { refused: 2, unreachable: 4 };

/** `ok`, `drift`, `refused` or `unreachable`, from one attempt: `{ ok, status?, error? }`. */
export function judge({ ok, status, error }) {
  if (ok) return "ok";
  if (status === 401 || status === 403) return "refused";
  if (error !== undefined || !status || status >= 500 || [408, 425, 429].includes(status)) return "unreachable";
  return "drift";
}

/** `intel` says why a page failed in words: the HTTP status it names, or no answer at all. */
export function outcomeOf(error) {
  if (!error) return {};
  const status = /\b(?:HTTP|status)\s*(\d{3})\b/i.exec(error)?.[1];
  return status ? { status: Number(status) } : { error };
}

/** What is wrong with a JSON feed, against what the skill reads from it; undefined when nothing is. */
export function feedProblem(c, data, now = Date.now()) {
  const list = c.list ? data?.[c.list] : data;
  if (!Array.isArray(list)) return `no "${c.list}" list in the answer`;
  if (list.length < c.min) return `${list.length} entries, expected at least ${c.min}`;
  const lacking = (c.fields ?? []).filter((f) => list[0]?.[f] === undefined);
  if (lacking.length) return `an entry has no ${lacking.join(", ")}`;
  if (c.contains && !list.some((x) => x?.[c.contains.field] === c.contains.value)) return `no entry named ${c.contains.value}`;
  if (c.updated) return staleness(data?.[c.updated.field], c.updated.days, now);
  return undefined;
}

export function staleness(date, days, now = Date.now()) {
  const age = Math.floor((now - Date.parse(date)) / 86_400_000);
  return age <= days ? undefined : `last updated ${date ?? "(no date)"}, expected within ${days} days`;
}

/** Fold this run's `{ id, verdict, detail }` into the runs a source has been silent for. */
export function fold(previous, results) {
  const missed = {};
  const findings = [];
  for (const { id, verdict, detail } of results) {
    if (verdict === "ok") continue;
    if (verdict === "drift") {
      findings.push(`${id}: ${detail}`);
      continue;
    }
    missed[id] = (previous?.missed?.[id] ?? 0) + 1;
    if (missed[id] >= PATIENCE[verdict]) findings.push(`${id}: ${verdict} for ${missed[id]} runs in a row (${detail})`);
  }
  return { missed, findings, red: findings.length > 0 };
}

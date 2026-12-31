// What the Releases view lists, from what hub.js read: a row for each release, newest first, the word
// of its mark, the commit its tag is at in this clone, and the sizes and counts of its assets. Nothing
// here touches the app, so it runs under `node` (releases.test.mjs).

// The notes drawn of one release, at most: GitHub takes 125,000 characters, and the view's Markdown is
// laid out again on every draw. What is cut is on GitHub, which the view says.
export const NOTES_MOST = 20000;

// The word of a release's mark, as the tags say it in Refs (main.js), or null: a release is one of
// these at most.
export function mark(r) {
  return r.draft ? "draft" : r.pre ? "pre-release" : r.latest ? "latest" : null;
}

// The rows, in the order GitHub lists them (newest first). `list`: hub.js's `releaseList`, each
// { tag, title, latest, pre, draft, time }. `tags`: the tags of this clone, { name, sha }.
// A row: { tag, title (its name, else its tag), named (a name that is not the tag), time, mark,
// draft, sha (the commit of its tag here, or null: the clone has no such tag) }.
export function rows(list, tags) {
  const here = new Map((tags ?? []).map((t) => [t.name, t.sha]));
  return (list ?? []).map((r) => {
    const title = String(r.title ?? "").trim();
    return { tag: r.tag, title: title || r.tag, named: Boolean(title) && title !== r.tag, time: r.time || 0, mark: mark(r), draft: Boolean(r.draft), sha: here.get(r.tag) ?? null };
  });
}

// A release's notes as they are drawn: { text, cut }. `cut`: there was more.
export function notes(body) {
  const text = String(body ?? "").trim();
  return text.length > NOTES_MOST ? { text: text.slice(0, NOTES_MOST), cut: true } : { text, cut: false };
}

// A size in bytes, as a person reads it: "980 B", "1.9 KB", "48 MB", "1.2 GB".
export function bytes(n) {
  const size = Math.max(0, Number(n) || 0);
  if (size < 1000) return `${size} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = size / 1000, unit = 0;
  // Not "1000 KB": what would round to 1000 is said in the next unit.
  while (value >= 999.5 && unit < units.length - 1) { value /= 1000; unit++; }
  return `${value < 10 ? value.toFixed(1).replace(/\.0$/, "") : Math.round(value)} ${units[unit]}`;
}

// A whole number with commas: 268,672.
export const grouped = (n) => String(Math.max(0, Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// A count in a few letters: 980, 9,999, 12k, 268k, 1.2M. The exact one is in a tooltip.
export function count(n) {
  const c = Math.max(0, Math.round(Number(n) || 0));
  if (c < 10000) return grouped(c);
  // Not "1000k": from there on in millions.
  if (c < 999500) return `${Math.round(c / 1000)}k`;
  const m = c / 1e6;
  return `${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m)}M`;
}

// A release's date as hub.js reads it from GitHub's ISO time: seconds, as git's dates are (git.ago()).
export const seconds = (iso) => Math.floor((Date.parse(iso ?? "") || 0) / 1000);

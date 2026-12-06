// A hivatalos heti megjelenések (filmforgalmazok.hu, Magyar Filmforgalmazók Szövetsége).
// Minden csütörtökön új "Megjelenés ÉÉÉÉ.HH.NN." bejegyzés jelenik meg, benne egy .xls link
// az összes tervezett megjelenéssel. Ezt töltjük le és dolgozzuk fel.
import * as XLSX from "xlsx";
import { createHash } from "node:crypto";
import { matchDistributor } from "./distributors.ts";
import { normTitle, parseWeek, splitTitle } from "./parse.ts";
import type { Film } from "./store.ts";

export interface Release {
  rid: string;
  week: string;
  titleOrig: string;
  titleHu: string | null;
  rating: string | null;
  note: string | null;
  distributorRaw: string | null;
  distributor: string | null;
  genres: string | null;
  imdb: string | null;
}

export interface ReleasesDoc {
  syncedAt: string;
  source: string; // a bejegyzés URL-je
  sourceTitle: string; // pl. "Megjelenés 2026.12.03."
  file: string; // az .xls URL-je
  rows: Release[];
}

const WP = "https://filmforgalmazok.hu/wp-json/wp/v2";
const CATEGORY_SLUG = "megjelenesek";

async function json(url: string) {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

const clean = (v: unknown) =>
  String(v ?? "")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function parseReleasesWorkbook(buf: ArrayBuffer | Buffer): Release[] {
  const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "" });
  // fejléc: week | premier | Title | Hungarian Title | Distributor – HUN | Genre (imDb) | IMDB link
  const head = (rows[0] ?? []).map((v) => clean(v).toLowerCase());
  const col = (re: RegExp, dflt: number) => {
    const i = head.findIndex((h) => re.test(h));
    return i >= 0 ? i : dflt;
  };
  const cPrem = col(/^premier/, 1);
  const cTitle = col(/^title$/, 2);
  const cHu = col(/hungarian/, 3);
  const cDist = col(/distributor/, 4);
  const cGenre = col(/genre/, 5);
  const cImdb = col(/imdb link|^imdb$/, 6);

  const out: Release[] = [];
  let week: string | null = null;
  for (const r of rows.slice(1)) {
    const p = r[cPrem];
    if (p instanceof Date || (typeof p === "string" && /\d{4}[.-]\d{1,2}[.-]\d{1,2}/.test(p))) week = parseWeek(p);
    const raw = clean(r[cTitle]);
    if (!raw || !week) continue;
    const t = splitTitle(raw);
    const hu = clean(r[cHu]);
    const imdb = clean(r[cImdb]);
    const distRaw = clean(r[cDist]) || null;
    out.push({
      rid: createHash("sha1").update(`${week}|${normTitle(t.title)}`).digest("hex").slice(0, 12),
      week,
      titleOrig: t.title,
      titleHu: hu ? splitTitle(hu).title : null,
      rating: t.rating,
      note: t.note,
      distributorRaw: distRaw,
      distributor: matchDistributor(distRaw),
      genres: clean(r[cGenre]) || null,
      imdb: /^https?:\/\/(www\.)?imdb\.com\/title\/tt\d+/.test(imdb) ? imdb : null,
    });
  }
  return out;
}

/** A legfrissebb "Megjelenés" bejegyzés .xls-ének letöltése és feldolgozása. */
export async function fetchLatestReleases(): Promise<ReleasesDoc> {
  const cats = await json(`${WP}/categories?slug=${CATEGORY_SLUG}`);
  const catId = cats?.[0]?.id;
  if (!catId) throw new Error("Nem található a 'megjelenések' kategória.");
  const posts = await json(`${WP}/posts?categories=${catId}&per_page=5&orderby=date&order=desc&_fields=link,title,content,date`);
  for (const post of posts) {
    const html: string = post?.content?.rendered ?? "";
    const file = html.match(/href="(https:\/\/filmforgalmazok\.hu\/wp-content\/uploads\/[^"]+\.xlsx?)"/i)?.[1];
    if (!file) continue;
    const res = await fetch(file);
    if (!res.ok) throw new Error(`Letöltési hiba: ${file} (HTTP ${res.status})`);
    const rows = parseReleasesWorkbook(Buffer.from(await res.arrayBuffer()));
    if (!rows.length) throw new Error("A letöltött táblázatban nem találtam filmet.");
    return {
      syncedAt: new Date().toISOString(),
      source: post.link,
      sourceTitle: clean(String(post.title?.rendered ?? "").replace(/<[^>]+>/g, "")),
      file,
      rows,
    };
  }
  throw new Error("A legutóbbi bejegyzésekben nem találtam letölthető táblázatot.");
}

// ---------- összefésülés a saját (ETELE) listával ----------

const DAY = 864e5;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

function filmKeys(f: Film, extra: (string | null | undefined)[] = []): string[] {
  return [...f.titles, f.titleHu, f.titleEn, f.manual?.titleHu, f.manual?.titleEn, ...extra]
    .filter((x): x is string => !!x)
    .map(normTitle)
    .filter((t) => t.length > 1);
}

function releaseKeys(r: Release): string[] {
  return [r.titleOrig, r.titleHu].filter((x): x is string => !!x).map(normTitle).filter((t) => t.length > 1);
}

/** Pontos címegyezés, vagy (azonos héten) az egyik cím a másik eleje, pl. "Zero A.D." ↔ "Zero A.D.: The Birth of the Christ". */
function score(f: Film, r: Release, extra: (string | null | undefined)[]): number {
  const d = days(f.week, r.week);
  if (d > 60) return 0;
  const fk = filmKeys(f, extra);
  const rk = releaseKeys(r);
  if (fk.some((a) => rk.includes(a))) return d <= 7 ? 3 : 2;
  if (d <= 7 && fk.some((a) => rk.some((b) => (a.length >= 5 && b.startsWith(a + " ")) || (b.length >= 5 && a.startsWith(b + " ")))))
    return 1;
  return 0;
}

/** filmId → a hozzá tartozó hivatalos megjelenés. Minden megjelenés legfeljebb egy filmhez tartozik. */
export function matchReleases(films: Film[], releases: Release[], aiTitles: Record<string, (string | null)[]> = {}): Map<string, Release> {
  const pairs: { f: Film; r: Release; s: number; d: number }[] = [];
  // a hivatalos listából felvett filmek a saját megjelenésükhöz tartoznak
  for (const f of films) {
    const r = f.rid ? releases.find((x) => x.rid === f.rid) : undefined;
    if (r) pairs.push({ f, r, s: 9, d: 0 });
  }
  for (const f of films)
    for (const r of releases) {
      const s = score(f, r, aiTitles[f.id] ?? []);
      if (s) pairs.push({ f, r, s, d: days(f.week, r.week) });
    }
  pairs.sort((a, b) => b.s - a.s || a.d - b.d);
  const out = new Map<string, Release>();
  const usedR = new Set<string>();
  for (const p of pairs) {
    if (out.has(p.f.id) || usedR.has(p.r.rid)) continue;
    out.set(p.f.id, p.r);
    usedR.add(p.r.rid);
  }
  return out;
}

export function imdbId(url: string | null | undefined): string | null {
  return url?.match(/tt\d+/)?.[0] ?? null;
}

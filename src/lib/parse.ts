// Az Excel ("Premierek és social megjelenések") feldolgozása és összefésülése a meglévő listával.
import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import type { Film } from "./store.ts";
import { matchDistributor, normalizeKey } from "./distributors.ts";

export interface RawRow {
  sheet: string;
  week: string | null; // YYYY-MM-DD csütörtök, vagy null ha érvénytelen
  b: string;
  c: string;
  d: string;
  e: string;
  f: string;
  red: boolean;
}

const RED = new Set(["FFFF0000", "FF0000", "FFE06666", "FFCC0000", "FFC00000"]);

function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as any;
    if (o.richText) return o.richText.map((r: any) => r.text).join("");
    if (o.text) return String(o.text);
    if (o.result != null) return String(o.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

function isRed(cell: ExcelJS.Cell): boolean {
  const argb = (cell.font?.color as any)?.argb;
  return typeof argb === "string" && RED.has(argb.toUpperCase());
}

export function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Dátum → a mozihét csütörtöke. Szerdai dátum (premier előtti vetítés) a másnapi csütörtökhöz tartozik. */
export function snapToThursday(d: Date): Date {
  const day = d.getUTCDay(); // 0=V ... 4=Cs
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (day === 3) out.setUTCDate(out.getUTCDate() + 1);
  else out.setUTCDate(out.getUTCDate() - ((day - 4 + 7) % 7));
  return out;
}

export function parseWeek(v: unknown): string | null {
  if (v == null || v === "") return null;
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else {
    const m = String(v).match(/(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);
    if (m) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }
  if (!d || isNaN(d.getTime()) || d.getUTCFullYear() < 2000) return null;
  return toYmd(snapToThursday(d));
}

const RATING_RE = /\(\s*(KN\s*E|KNE|\d{1,2}\s*E?|ART)\s*\)/i;

/** "Disclosure Day (16E) 06.10-től!" → { title, rating: "16E", note: "06.10-től!" } */
export function splitTitle(raw: string): { title: string; rating: string | null; note: string | null } {
  let s = raw.replace(/\s+/g, " ").trim();
  let rating: string | null = null;
  const notes: string[] = [];
  // minden korhatár/ART zárójel kivétele; az első korhatár után álló szöveg megjegyzés
  const m = s.match(RATING_RE);
  if (m && m.index != null) {
    const after = s.slice(m.index + m[0].length).trim();
    s = s.slice(0, m.index).trim();
    const r = m[1].toUpperCase().replace(/\s+/g, " ");
    if (r === "ART") notes.push("ART");
    else rating = r === "KNE" ? "KN E" : r.replace(/(\d)\s+E/, "$1E");
    let rest = after;
    let m2: RegExpMatchArray | null;
    while ((m2 = rest.match(RATING_RE))) {
      const r2 = m2[1].toUpperCase();
      if (r2 === "ART") notes.push("ART");
      else if (!rating) rating = r2;
      rest = (rest.slice(0, m2.index) + rest.slice((m2.index ?? 0) + m2[0].length)).trim();
    }
    rest = rest.replace(/^[()\s]+|[()\s]+$/g, "").trim();
    if (rest) notes.push(rest);
  }
  // pl. "Queen Budapest CSAK 10.09-10." – nagybetűs CSAK / dátum a cím végén
  const tail = s.match(/\s+(CSAK\b.*|\d{2}\.\d{2}\.?-?.*)$/);
  if (tail && tail.index && tail.index > 2) {
    notes.push(tail[1].trim());
    s = s.slice(0, tail.index).trim();
  }
  s = s.replace(/[\s*]+$/, "").trim();
  return { title: s, rating, note: notes.length ? notes.join(" · ") : null };
}

const HU_CHARS = /[áéíóöőúüű]/gi;
function huScore(s: string): number {
  if (!s) return 0;
  let n = (s.match(HU_CHARS) || []).length * 2;
  if (/^(az?|egy)\s/i.test(s)) n += 1;
  if (/\b(és|a|az|egy|nélküled|rész)\b/i.test(s)) n += 1;
  if (/\b(the|of|and|movie|part|in|to)\b/i.test(s)) n -= 2;
  return n;
}

export async function readWorkbook(buf: ArrayBuffer | Buffer): Promise<RawRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const rows: RawRow[] = [];
  wb.eachSheet((ws) => {
    // fejléc megkeresése az első 5 sorban
    let header = 1;
    const cols: Record<string, number> = { week: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
    for (let r = 1; r <= 5; r++) {
      const vals = (ws.getRow(r).values as unknown[]).map((v) => normalizeKey(cellText(v)));
      const idx = (re: RegExp) => vals.findIndex((v) => re.test(v));
      if (idx(/^musorhet/) > 0) {
        header = r;
        cols.week = idx(/^musorhet/);
        if (idx(/^cim$/) > 0) cols.b = idx(/^cim$/);
        if (idx(/^eredeti cim/) > 0) cols.c = idx(/^eredeti cim/);
        if (idx(/^forgalmazo/) > 0) cols.d = idx(/^forgalmazo/);
        if (idx(/^mufaj/) > 0) cols.e = idx(/^mufaj/);
        if (idx(/^megjegyzes/) > 0) cols.f = idx(/^megjegyzes/);
        break;
      }
    }
    let week: string | null = null;
    ws.eachRow((row, rn) => {
      if (rn <= header) return;
      const wv = row.getCell(cols.week).value;
      if (wv != null && cellText(wv) !== "") week = parseWeek(wv);
      const bCell = row.getCell(cols.b);
      const cCell = row.getCell(cols.c);
      const b = cellText(bCell.value);
      const c = cellText(cCell.value);
      if (!b && !c) return;
      rows.push({
        sheet: ws.name,
        week,
        b,
        c,
        d: cellText(row.getCell(cols.d).value),
        e: cellText(row.getCell(cols.e).value),
        f: cellText(row.getCell(cols.f).value),
        red: isRed(bCell) || isRed(cCell),
      });
    });
  });
  return rows;
}

export function normTitle(s: string): string {
  return normalizeKey(s)
    .replace(/[–—-]/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function filmId(week: string, title: string): string {
  return createHash("sha1").update(`${week}|${normTitle(title)}`).digest("hex").slice(0, 12);
}

export type Parsed = Omit<Film, "id" | "featuredOverride" | "manual" | "importedAt">;

export function rowsToFilms(rows: RawRow[]): Parsed[] {
  // lapszintű irány: melyik oszlop a magyar cím többnyire?
  const sheetDir: Record<string, number> = {};
  for (const r of rows) {
    const diff = huScore(r.b) - huScore(r.c);
    sheetDir[r.sheet] = (sheetDir[r.sheet] ?? 0) + Math.sign(diff);
  }
  const out: Parsed[] = [];
  for (const r of rows) {
    if (!r.week) continue;
    const B = splitTitle(r.b);
    const C = splitTitle(r.c);
    const tb = B.title;
    const tc = C.title;
    let hu = tb;
    let en = tc;
    const diff = huScore(tb) - huScore(tc);
    if (diff < 0 || (diff === 0 && (sheetDir[r.sheet] ?? 0) < 0)) {
      hu = tc;
      en = tb;
    }
    if (!hu) hu = en;
    if (!en) en = hu;
    const notes = [B.note, C.note].filter(Boolean) as string[];
    out.push({
      week: r.week,
      titles: [...new Set([tb, tc].filter(Boolean))],
      titleHu: hu,
      titleEn: en,
      rating: B.rating ?? C.rating,
      distributorRaw: r.d || null,
      distributor: matchDistributor(r.d),
      genresRaw: r.e || null,
      note: r.f || null,
      titleNote: notes.length ? [...new Set(notes)].join(" · ") : null,
      featuredExcel: r.red,
      sheet: r.sheet,
    });
  }
  return out;
}

const DAY = 864e5;
function weekDiff(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
}

function titleKeys(f: { titles: string[]; titleHu: string; titleEn: string }): Set<string> {
  return new Set([...f.titles, f.titleHu, f.titleEn].map(normTitle).filter((t) => t.length > 1));
}

function sameFilm(a: { titles: string[]; titleHu: string; titleEn: string; week: string }, b: typeof a, maxDays: number) {
  if (weekDiff(a.week, b.week) > maxDays) return false;
  const ka = titleKeys(a);
  for (const k of titleKeys(b)) if (ka.has(k)) return true;
  return false;
}

export interface MergeSummary {
  added: number;
  updated: number;
  removed: number;
  kept: number;
  total: number;
  range: [string, string] | null;
  removedTitles: string[];
  addedIds: string[];
}

/**
 * Az import eredményének összefésülése a meglévő listával.
 * - azonos (bármelyik) cím ±60 napon belül = ugyanaz a film (áthelyezett premier is) → AI és kézi adatok megmaradnak
 * - a fájl által lefedett időszakban (első–utolsó hét) a fájlból hiányzó filmek törlődnek
 * - a lefedett időszakon kívüli régi filmek megmaradnak
 */
export function mergeFilms(existing: Film[], parsed: Parsed[], now = new Date()): { films: Film[]; summary: MergeSummary } {
  // 1) duplikátumok az importon belül (pl. a 2025-ös lap végén szereplő 2026-os filmek)
  const uniq: Parsed[] = [];
  for (const p of parsed) {
    const dup = uniq.find((u) => sameFilm(u, p, 60));
    if (!dup) {
      uniq.push({ ...p });
      continue;
    }
    // a gazdagabb adat nyer; a frissebb lap (nagyobb évszám) hete az irányadó
    if (p.sheet > dup.sheet) dup.week = p.week;
    dup.titles = [...new Set([...dup.titles, ...p.titles])];
    dup.rating ??= p.rating;
    dup.distributorRaw ??= p.distributorRaw;
    dup.distributor ??= p.distributor;
    dup.genresRaw ??= p.genresRaw;
    dup.note ??= p.note;
    dup.titleNote ??= p.titleNote;
    dup.featuredExcel ||= p.featuredExcel;
  }

  const weeks = uniq.map((u) => u.week).sort();
  const range: [string, string] | null = weeks.length ? [weeks[0], weeks[weeks.length - 1]] : null;
  const importedAt = now.toISOString();
  const used = new Set<string>();
  const result: Film[] = [];
  const summary: MergeSummary = { added: 0, updated: 0, removed: 0, kept: 0, total: 0, range, removedTitles: [], addedIds: [] };

  for (const p of uniq) {
    const candidates = existing
      .filter((e) => !used.has(e.id) && sameFilm(e, p, 60))
      .sort((a, b) => weekDiff(a.week, p.week) - weekDiff(b.week, p.week));
    const ex = candidates[0];
    if (ex) {
      used.add(ex.id);
      result.push({ ...ex, ...p, id: ex.id, featuredOverride: ex.featuredOverride, manual: ex.manual ?? {}, importedAt });
      summary.updated++;
    } else {
      let id = filmId(p.week, p.titleEn || p.titleHu);
      while (result.some((r) => r.id === id) || existing.some((e) => e.id === id)) id = id.slice(1) + "x";
      result.push({ ...p, id, featuredOverride: null, manual: {}, importedAt });
      summary.added++;
      summary.addedIds.push(id);
    }
  }
  for (const e of existing) {
    if (used.has(e.id)) continue;
    // a hivatalos listából kézzel felvett filmeket az Excel-import nem törli
    if (range && e.week >= range[0] && e.week <= range[1] && !e.rid) {
      summary.removed++;
      summary.removedTitles.push(`${e.week} – ${e.titleHu}`);
    } else {
      result.push(e);
      summary.kept++;
    }
  }
  summary.total = result.length;
  return { films: result, summary };
}

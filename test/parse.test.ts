import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTitle, parseWeek, rowsToFilms, mergeFilms, type RawRow } from "../src/lib/parse.ts";
import { titleMatches } from "../src/lib/updates.ts";

test("splitTitle: korhatár és megjegyzés leválasztása", () => {
  assert.deepEqual(splitTitle("Disclosure Day (16E) 06.10-től!"), { title: "Disclosure Day", rating: "16E", note: "06.10-től!" });
  assert.deepEqual(splitTitle("Spider-Man: Brand New Day (12E) (29-én is premier előtt)"), {
    title: "Spider-Man: Brand New Day", rating: "12E", note: "29-én is premier előtt",
  });
  assert.deepEqual(splitTitle("Queen Budapest CSAK 10.09-10."), { title: "Queen Budapest", rating: null, note: "CSAK 10.09-10." });
  assert.equal(splitTitle("How to Make A Killing (AKA Huntington)").title, "How to Make A Killing (AKA Huntington)");
  assert.equal(splitTitle("Csongor és Tünde (KNE)").rating, "KN E");
});

test("parseWeek: csütörtökre igazít, szövegből is", () => {
  assert.equal(parseWeek(new Date(Date.UTC(2026, 11, 10))), "2026-12-10");
  assert.equal(parseWeek("2025.10.01-07."), "2025-10-02"); // szerda → másnapi csütörtök
  assert.equal(parseWeek("2026.0"), null);
});

const row = (p: Partial<RawRow>): RawRow => ({ sheet: "2026", week: "2026-12-17", b: "", c: "", d: "", e: "", f: "", red: false, ...p });

test("rowsToFilms: magyar/angol cím felismerése", () => {
  const [f] = rowsToFilms([row({ b: "Avengers: Doomsday (12E)", c: "Bosszúállók: Doctor Doom ébredése", d: "Forum" })]);
  assert.equal(f.titleHu, "Bosszúállók: Doctor Doom ébredése");
  assert.equal(f.titleEn, "Avengers: Doomsday");
  assert.equal(f.rating, "12E");
  assert.equal(f.distributor, "forum");
});

test("mergeFilms: újraimport megtartja az id-t és a kézi adatot, áthelyezett premier is", () => {
  const p1 = rowsToFilms([row({ b: "Dune: Part Three (12E)", c: "Dűne – Harmadik rész", d: "InterCom" })]);
  const first = mergeFilms([], p1).films;
  first[0].manual = { highlights: "x" };
  first[0].featuredOverride = true;
  const p2 = rowsToFilms([row({ week: "2026-12-24", b: "Dune: Part Three (12E)", c: "Dűne – Harmadik rész", d: "InterCom" })]);
  const { films, summary } = mergeFilms(first, p2);
  assert.equal(summary.updated, 1);
  assert.equal(films[0].id, first[0].id);
  assert.equal(films[0].week, "2026-12-24");
  assert.equal(films[0].manual.highlights, "x");
  assert.equal(films[0].featuredOverride, true);
});

test("titleMatches: egész szavas egyezés", () => {
  assert.ok(titleMatches("DŰNE – HARMADIK RÉSZ | Hivatalos előzetes", "Dűne – Harmadik rész"));
  assert.ok(!titleMatches("Tonya története", "Tony"));
});

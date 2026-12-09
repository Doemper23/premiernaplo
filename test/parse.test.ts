import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTitle, parseWeek, rowsToFilms, mergeFilms, type RawRow } from "../src/lib/parse.ts";
import { matchReleases, type Release } from "../src/lib/releases.ts";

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

const rel = (p: Partial<Release>): Release => ({
  rid: Math.random().toString(36).slice(2), week: "2026-12-10", titleOrig: "", titleHu: null, rating: null, note: null,
  distributorRaw: null, distributor: null, genres: null, imdb: null, ...p,
});

test("matchReleases: pontos cím, címkezdet azonos héten, és nem műsorra vett film", () => {
  const films = rowsToFilms([
    row({ week: "2026-12-10", b: "Zero A.D.", c: "Zero A.D.", d: "Forum" }),
    row({ week: "2026-12-17", b: "Dune: Part Three (12E)", c: "Dűne – Harmadik rész", d: "InterCom" }),
  ]);
  const { films: merged } = mergeFilms([], films);
  const releases = [
    rel({ titleOrig: "Zero A.D.: The Birth of the Christ", titleHu: "A nulladik év: Krisztus születése" }),
    rel({ titleOrig: "Dune (Re-Release)", titleHu: "Dűne" }),
    rel({ week: "2026-12-17", titleOrig: "Dune: Part Three", titleHu: "Dűne – Harmadik rész" }),
  ];
  const m = matchReleases(merged, releases);
  const zero = merged.find((f) => f.titleHu === "Zero A.D.")!;
  const dune = merged.find((f) => f.titleEn.startsWith("Dune"))!;
  assert.equal(m.get(zero.id)?.titleOrig, "Zero A.D.: The Birth of the Christ");
  assert.equal(m.get(dune.id)?.titleOrig, "Dune: Part Three");
  assert.equal(m.size, 2); // a "Dune (Re-Release)" nem a mi filmünk
});

test("hivatalos listából felvett film: rid szerinti párosítás, az Excel-import nem törli", () => {
  const rel: Release = { rid: "r1", week: "2026-12-24", titleOrig: "Family Quiz", titleHu: "Családi kvíz", rating: null, note: null, distributorRaw: "Cirko", distributor: null, genres: null, imdb: null };
  const manual = { id: "m1", week: "2026-12-24", titles: ["Más cím"], titleHu: "Más cím", titleEn: "Other", rating: null, distributorRaw: null, distributor: null, genresRaw: null, note: null, titleNote: null, featuredExcel: false, featuredOverride: null, manual: {}, sheet: "Hivatalos lista", importedAt: "", rid: "r1" };
  assert.equal(matchReleases([manual], [rel]).get("m1")?.rid, "r1");
  const { films } = mergeFilms([manual], rowsToFilms([row({ week: "2026-12-24", b: "Jumanji: Open World", d: "InterCom" })]));
  assert.ok(films.some((f) => f.id === "m1"));
});

test("findPoster: TMDB API, IMDb-azonosítóból, magyar plakát előnyben", async () => {
  const { findPoster } = await import("../src/lib/enrich.ts");
  const orig = globalThis.fetch;
  process.env.TMDB_API_KEY = "teszt";
  const calls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const u = String(input);
    calls.push(u);
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
    if (u.includes("/find/tt123")) return json({ movie_results: [{ id: 42 }] });
    if (u.includes("/movie/42/images")) return json({ posters: [{ iso_639_1: "en", file_path: "/en.jpg" }, { iso_639_1: "hu", file_path: "/hu.jpg" }] });
    if (u.startsWith("https://image.tmdb.org/")) return new Response("x", { headers: { "content-type": "image/jpeg" } });
    return new Response("", { status: 404 });
  }) as typeof fetch;
  try {
    const hit = await findPoster({ imdb: "https://www.imdb.com/title/tt123/", tmdbUrl: null, aiPoster: null, title: "X", year: "2026" });
    assert.deepEqual(hit, { url: "https://image.tmdb.org/t/p/w500/hu.jpg", source: "TMDB", hu: true });
    assert.ok(calls[0].includes("api_key=teszt"));
  } finally {
    globalThis.fetch = orig;
    delete process.env.TMDB_API_KEY;
  }
});

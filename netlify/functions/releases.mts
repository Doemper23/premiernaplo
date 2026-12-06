import type { Config, Context } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { getDistributor } from "../../src/lib/distributors.ts";
import { filmId } from "../../src/lib/parse.ts";
import { matchReleases, type Release } from "../../src/lib/releases.ts";
import { isFeatured, loadFilms, loadReleases, saveFilms, type Film } from "../../src/lib/store.ts";

// GET   /api/releases?from=…&to=… (admin) – a hivatalos lista sorai az ETELE-státusszal
// PATCH /api/releases/:rid (admin)        – { played?: boolean, featured?: boolean }
//   played=true  → ha még nincs a listánkon, felvesszük (és indul az AI); ha ki volt zárva, visszavesszük
//   played=false → az Excelből jött filmet kizárjuk; a hivatalos listából felvettet töröljük
//   featured     → a film kiemelése (csak műsorra vett filmnél)
function rowOf(r: Release, f: Film | undefined) {
  const played = !!f && !f.excluded;
  return {
    ...r,
    distributorName: getDistributor(r.distributor)?.name ?? r.distributorRaw,
    filmId: f?.id ?? null,
    played,
    featured: played && isFeatured(f!),
    origin: f ? (f.rid ? "manual" : "excel") : null,
  };
}

export default async (req: Request, context: Context) => {
  const deny = requireRole(req, "admin");
  if (deny) return deny;
  const doc = await loadReleases();
  if (!doc) return Response.json({ error: "A hivatalos lista még nincs szinkronizálva." }, { status: 409 });

  if (req.method === "PATCH") {
    const rid = context.params.rid;
    const r = doc.rows.find((x) => x.rid === rid);
    if (!r) return Response.json({ error: "Nincs ilyen megjelenés (szinkronizálj újra)." }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { played?: boolean; featured?: boolean };
    let films = await loadFilms();
    const byRelease = new Map([...matchReleases(films, doc.rows)].map(([fid, rel]) => [rel.rid, fid]));
    let f = films.find((x) => x.id === byRelease.get(rid));
    let startAi: string | null = null;

    if (body.played === true) {
      if (f) f.excluded = false;
      else {
        let id = filmId(r.week, r.titleOrig);
        while (films.some((x) => x.id === id)) id = id.slice(1) + "x";
        f = {
          id,
          week: r.week,
          titles: [...new Set([r.titleHu, r.titleOrig].filter((x): x is string => !!x))],
          titleHu: r.titleHu ?? r.titleOrig,
          titleEn: r.titleOrig,
          rating: r.rating,
          distributorRaw: r.distributorRaw,
          distributor: r.distributor,
          genresRaw: r.genres,
          note: null,
          titleNote: r.note,
          featuredExcel: false,
          featuredOverride: null,
          manual: {},
          sheet: "Hivatalos lista",
          importedAt: new Date().toISOString(),
          rid: r.rid,
        };
        films.push(f);
        startAi = id;
      }
    } else if (body.played === false && f) {
      if (f.rid) {
        films = films.filter((x) => x.id !== f!.id);
        f = undefined;
      } else f.excluded = true;
    }

    if (typeof body.featured === "boolean") {
      if (!f || f.excluded) return Response.json({ error: "Kiemelni csak műsorra vett filmet lehet." }, { status: 400 });
      f.featuredOverride = body.featured;
    }
    await saveFilms(films);

    if (startAi) {
      await fetch(new URL("/api/enrich", req.url), {
        method: "POST",
        headers: { cookie: req.headers.get("cookie") ?? "", "content-type": "application/json" },
        body: JSON.stringify({ ids: [startAi] }),
      }).catch(() => null);
    }
    return Response.json({ ok: true, row: rowOf(r, f), aiStarted: !!startAi });
  }

  const u = new URL(req.url);
  const from = u.searchParams.get("from") ?? "0000-00-00";
  const to = u.searchParams.get("to") ?? "9999-99-99";
  const films = await loadFilms();
  const matches = matchReleases(films, doc.rows);
  const byRelease = new Map([...matches].map(([fid, rel]) => [rel.rid, films.find((x) => x.id === fid)]));
  const rows = doc.rows.filter((r) => r.week >= from && r.week <= to).map((r) => rowOf(r, byRelease.get(r.rid)));
  // a saját listánk filmjei, amelyek a hivatalos listában nem szerepelnek
  const ownOnly = films
    .filter((f) => f.week >= from && f.week <= to && !matches.has(f.id))
    .map((f) => ({ id: f.id, week: f.week, titleHu: f.titleHu, titleEn: f.titleEn, excluded: !!f.excluded }));
  return Response.json({ rows, ownOnly, syncedAt: doc.syncedAt, sourceTitle: doc.sourceTitle, source: doc.source, count: doc.rows.length });
};

export const config: Config = { path: ["/api/releases", "/api/releases/:rid"], method: ["GET", "PATCH"] };

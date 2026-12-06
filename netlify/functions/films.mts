import type { Config, Context } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { loadAi, loadFilms, loadUpdates, saveFilms, type Film } from "../../src/lib/store.ts";
import { getDistributor } from "../../src/lib/distributors.ts";

// GET  /api/films?from=YYYY-MM-DD&to=YYYY-MM-DD[&ai=1]  – filmek egy időszakra (AI + frissítés adatokkal)
// PATCH /api/films/:id (admin) – kiemelés és kézi felülírások
export default async (req: Request, context: Context) => {
  if (req.method === "PATCH") {
    const deny = requireRole(req, "admin");
    if (deny) return deny;
    const id = context.params.id;
    const body = (await req.json().catch(() => ({}))) as Partial<Pick<Film, "featuredOverride" | "manual">>;
    const films = await loadFilms();
    const f = films.find((x) => x.id === id);
    if (!f) return Response.json({ error: "Nincs ilyen film" }, { status: 404 });
    if ("featuredOverride" in body) f.featuredOverride = body.featuredOverride === null ? null : !!body.featuredOverride;
    if (body.manual && typeof body.manual === "object") {
      const m: Record<string, string> = { ...(f.manual ?? {}) };
      for (const k of ["posterUrl", "plotHu", "highlights", "genresHu", "titleHu", "titleEn"] as const) {
        if (k in body.manual) {
          const v = String((body.manual as any)[k] ?? "").trim();
          if (v) m[k] = v;
          else delete m[k];
        }
      }
      f.manual = m;
    }
    await saveFilms(films);
    return Response.json({ ok: true, film: f });
  }

  const deny = requireRole(req, "user");
  if (deny) return deny;
  const u = new URL(req.url);
  const from = u.searchParams.get("from") ?? "0000-00-00";
  const to = u.searchParams.get("to") ?? "9999-99-99";
  const withAi = u.searchParams.get("ai") !== "0";
  const [films, updates] = await Promise.all([loadFilms(), loadUpdates()]);
  const sel = films.filter((f) => f.week >= from && f.week <= to);
  const ai = withAi ? await Promise.all(sel.map((f) => loadAi(f.id))) : [];
  return Response.json({
    films: sel.map((f, i) => ({
      ...f,
      distributorName: getDistributor(f.distributor)?.name ?? f.distributorRaw,
      ai: withAi ? ai[i] : undefined,
      update: updates.byFilm[f.id] ?? null,
    })),
    updatesCheckedAt: updates.checkedAt,
    updateErrors: updates.errors,
    total: films.length,
  });
};

export const config: Config = { path: ["/api/films", "/api/films/:id"] };

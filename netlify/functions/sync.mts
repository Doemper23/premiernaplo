import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { fetchLatestReleases, matchReleases } from "../../src/lib/releases.ts";
import { loadFilms, saveReleases } from "../../src/lib/store.ts";
import { addDays, todayBudapest } from "../../src/lib/dates.ts";
import { startEnrich } from "../../src/lib/jobs.ts";

// POST /api/sync-releases (admin) – a hivatalos megjelenési lista frissítése a filmforgalmazok.hu-ról
export default async (req: Request) => {
  const deny = await requireRole(req, "admin");
  if (deny) return deny;
  try {
    const doc = await fetchLatestReleases();
    await saveReleases(doc);
    const films = await loadFilms();
    const matched = matchReleases(films, doc.rows).size;
    // a műsorra vett filmek hiányzó plakátjai (ingyenes, AI nélkül)
    const today = todayBudapest();
    const postersStarted = await startEnrich(req, { mode: "posters", from: addDays(today, -7), to: addDays(today, 7 * 30) });
    return Response.json({
      ok: true,
      sourceTitle: doc.sourceTitle,
      source: doc.source,
      count: doc.rows.length,
      matched,
      syncedAt: doc.syncedAt,
      postersStarted,
    });
  } catch (e) {
    return Response.json({ error: `Szinkronizálási hiba: ${(e as Error).message}` }, { status: 502 });
  }
};

export const config: Config = { path: "/api/sync-releases", method: "POST" };

import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { mergeFilms, readWorkbook, rowsToFilms } from "../../src/lib/parse.ts";
import { loadFilms, saveFilms } from "../../src/lib/store.ts";
import { addDays, nextThursday, todayBudapest } from "../../src/lib/dates.ts";

// POST /api/import (admin) – a kérés törzse maga az .xlsx fájl.
// Import után automatikusan elindítja az AI-gazdagítást a következő hetek még fel nem dolgozott filmjeire.
export default async (req: Request) => {
  const deny = requireRole(req, "admin");
  if (deny) return deny;
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 100) return Response.json({ error: "Üres fájl" }, { status: 400 });
  let parsed;
  try {
    parsed = rowsToFilms(await readWorkbook(buf));
  } catch (e) {
    return Response.json({ error: `Nem sikerült beolvasni az Excelt: ${(e as Error).message}` }, { status: 400 });
  }
  if (!parsed.length) return Response.json({ error: "Nem találtam filmet a fájlban (Műsorhét / Cím oszlopok?)" }, { status: 400 });
  const { films, summary } = mergeFilms(await loadFilms(), parsed);
  await saveFilms(films);

  const autoAi = new URL(req.url).searchParams.get("ai") !== "0";
  let aiStarted = false;
  if (autoAi) {
    const from = nextThursday(addDays(todayBudapest(), -6)); // az aktuális hét is
    const to = addDays(nextThursday(todayBudapest()), 7 * 5);
    const r = await fetch(new URL("/api/enrich", req.url), {
      method: "POST",
      headers: { cookie: req.headers.get("cookie") ?? "", "content-type": "application/json" },
      body: JSON.stringify({ from, to, mode: "missing" }),
    }).catch(() => null);
    aiStarted = !!r && r.status === 202;
  }
  return Response.json({ ok: true, summary, aiStarted });
};

export const config: Config = { path: "/api/import", method: "POST" };

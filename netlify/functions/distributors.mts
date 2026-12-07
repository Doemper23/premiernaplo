import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { DISTRIBUTORS } from "../../src/lib/distributors.ts";
import { loadCredentials, saveCredentials, type Credentials } from "../../src/lib/store.ts";

// GET /api/distributors – nyilvános adatlapok + belépési adatok (csak bejelentkezve)
// PUT /api/distributors (admin) – belépési adatok mentése: { [key]: { lines: string[] } }
export default async (req: Request) => {
  if (req.method === "PUT") {
    const deny = await requireRole(req, "admin");
    if (deny) return deny;
    const body = (await req.json().catch(() => null)) as Credentials | null;
    if (!body || typeof body !== "object") return Response.json({ error: "Hibás adat" }, { status: 400 });
    const clean: Credentials = {};
    for (const d of DISTRIBUTORS) {
      const lines = body[d.key]?.lines;
      if (Array.isArray(lines)) clean[d.key] = { lines: lines.map((l) => String(l).trim()).filter(Boolean).slice(0, 30) };
    }
    await saveCredentials(clean);
    return Response.json({ ok: true });
  }
  const deny = await requireRole(req, "user");
  if (deny) return deny;
  const creds = await loadCredentials();
  return Response.json({
    distributors: DISTRIBUTORS.map((d) => ({ ...d, credentials: creds[d.key]?.lines ?? [] })),
  });
};

export const config: Config = { path: "/api/distributors", method: ["GET", "PUT"] };

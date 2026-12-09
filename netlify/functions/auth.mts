import type { Config } from "@netlify/functions";
import { checkPassword, clearCookie, getRole, sessionCookie } from "../../src/lib/auth.ts";

export default async (req: Request) => {
  const path = new URL(req.url).pathname;
  if (path === "/api/me") return Response.json({ role: await getRole(req) });
  if (path === "/api/logout") return Response.json({ ok: true }, { headers: { "set-cookie": clearCookie() } });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { password, scope } = (await req.json().catch(() => ({}))) as { password?: string; scope?: string };
  let result = await checkPassword(String(password ?? ""));
  if (result && "locked" in result)
    return Response.json({ error: "Túl sok hibás próbálkozás. Próbáld újra 15 perc múlva." }, { status: 429 });
  if (result && "unavailable" in result)
    return Response.json({ error: "A belépés most nem érhető el, próbáld újra később." }, { status: 503 });
  // az admin felület (/admin) külön belépése csak az admin jelszót fogadja el
  if (scope === "admin" && result?.role !== "admin") result = null;
  if (!result) {
    await new Promise((r) => setTimeout(r, 800)); // lassítja a próbálgatást
    return Response.json({ error: "Hibás jelszó" }, { status: 401 });
  }
  return Response.json({ role: result.role }, { headers: { "set-cookie": sessionCookie(result.role, result.version) } });
};

export const config: Config = {
  path: ["/api/login", "/api/logout", "/api/me"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

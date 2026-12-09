// Közös jelszavas belépés: aláírt (HMAC) süti, két szerepkör: "user" és "admin".
// - A kollégák közös jelszava a domapp.link jelszótárában van (Supabase public.app_gates, app = "premiernaplo",
//   bcrypt), és a https://domapp.link fogaskerekén cserélhető. Csere után a régi belépések ~1 percen belül kiesnek.
// - Az admin jelszó a Netlify ADMIN_PASSWORD környezeti változója.
// Szükséges környezeti változók (Netlify UI → Environment variables, scope: Functions):
//   ADMIN_PASSWORD – az admin jelszó (admin felület, import, AI futtatás)
//   SESSION_SECRET – hosszú véletlen szöveg a süti aláírásához
import { createHmac, timingSafeEqual } from "node:crypto";

export type Role = "user" | "admin";
const COOKIE = "pn_session";
const MAX_AGE_DAYS = 30;
const GATE_APP = "premiernaplo";
const SUPABASE_URL = "https://yykrimvaagjqqovkdjfo.supabase.co";
// Nyilvános, böngészőbe való kulcs; a jelszótár csak a függvényeken át érhető el.
const SUPABASE_KEY = "sb_publishable_K60mdX2e28vrwhjC7bgtDA_Dfn7NrY2";
const VERSION_CACHE_MS = 60_000;

function env(name: string): string {
  const v = (globalThis as any).Netlify?.env?.get(name) ?? process.env[name];
  if (!v) throw new Error(`Hiányzó környezeti változó: ${name}`);
  return v;
}

function sign(payload: string): string {
  return createHmac("sha256", env("SESSION_SECRET")).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  const base = process.env.PN_TEST_SUPABASE_URL || SUPABASE_URL;
  const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${name}: ${res.status}`);
  return res.json();
}

// A közös jelszó verziója (jelszócserénként nő), rövid ideig a függvénypéldány memóriájában tartva.
let cached: { v: number; at: number } | null = null;
async function currentVersion(fresh = false): Promise<number> {
  if (!fresh && cached && Date.now() - cached.at < VERSION_CACHE_MS) return cached.v;
  const v = Number(await rpc("app_gate_version", { p_app: GATE_APP }));
  cached = { v, at: Date.now() };
  return v;
}

export type PasswordResult = { role: Role; version: number } | { locked: true } | { unavailable: true } | null;

export async function checkPassword(password: string): Promise<PasswordResult> {
  if (!password) return null;
  if (safeEqual(password, env("ADMIN_PASSWORD"))) return { role: "admin", version: 0 };
  let v: unknown;
  try {
    v = await rpc("app_gate_check", { p_app: GATE_APP, p_password: password });
  } catch {
    return { unavailable: true };
  }
  if (v === -1) return { locked: true };
  if (typeof v === "number" && v > 0) {
    cached = { v, at: Date.now() };
    return { role: "user", version: v };
  }
  return null;
}

export function sessionCookie(role: Role, version: number): string {
  const exp = Date.now() + MAX_AGE_DAYS * 864e5;
  const payload = `${role}.${exp}.${version}`;
  const token = `${payload}.${sign(payload)}`;
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_DAYS * 86400}`;
}

export function clearCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function getRole(req: Request): Promise<Role | null> {
  const raw = req.headers.get("cookie") || "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const parts = m[1].split(".");
  if (parts.length !== 4) return null;
  const [role, exp, ver, sig] = parts;
  if (role !== "user" && role !== "admin") return null;
  if (!safeEqual(sig, sign(`${role}.${exp}.${ver}`))) return null;
  if (Number(exp) < Date.now()) return null;
  if (role === "admin") return role;
  // Kolléga-süti: csak az aktuális jelszóverzióval érvényes (jelszócsere után kiesik).
  const v = Number(ver);
  try {
    let current = await currentVersion();
    if (v > current) current = await currentVersion(true); // épp most cserélték: friss lekérés
    return v === current ? role : null;
  } catch {
    return role; // a jelszótár átmenetileg nem érhető el: az aláírt süti elég
  }
}

export async function requireRole(req: Request, needed: Role): Promise<Response | null> {
  const role = await getRole(req);
  if (!role) return Response.json({ error: "Bejelentkezés szükséges" }, { status: 401 });
  if (needed === "admin" && role !== "admin")
    return Response.json({ error: "Admin jogosultság szükséges" }, { status: 403 });
  return null;
}

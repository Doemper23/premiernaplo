import { getStore } from "@netlify/blobs";
import type { ReleasesDoc } from "./releases.ts";

// Tárolási szerkezet (Netlify Blobs, "premiernaplo" store):
//   films.json        – az importált filmlista + admin szerkesztések (egy író: admin)
//   ai/<filmId>       – a film AI-gazdagítása (egy író: enrich háttérfüggvény)
//   releases.json     – a hivatalos heti megjelenések (filmforgalmazok.hu szinkron, admin)
//   credentials.json  – forgalmazói belépési adatok (admin szerkeszti)
//   posters.json      – filmId → plakát (TMDB API / weboldalak), az AI-tól függetlenül
//   onboarding.json   – az admin által szerkesztett onboarding tartalom (HTML); ha nincs, a beépített alapváltozat látszik

export interface Film {
  id: string;
  week: string; // a premierhét csütörtöke, YYYY-MM-DD
  titles: string[]; // az Excel B és C oszlopa, korhatár nélkül
  titleHu: string;
  titleEn: string;
  rating: string | null; // pl. "12E", "16", "KN E"
  distributorRaw: string | null;
  distributor: string | null; // kulcs a DISTRIBUTORS listából
  genresRaw: string | null; // Excel "Műfaj" (többnyire angol)
  note: string | null; // Excel "Megjegyzés"
  titleNote: string | null; // címből leválasztott megjegyzés, pl. "06.10-től!"
  featuredExcel: boolean; // pirossal jelölt az Excelben
  featuredOverride: boolean | null; // admin felülírás
  manual: {
    posterUrl?: string;
    plotHu?: string;
    highlights?: string;
    genresHu?: string;
    titleHu?: string;
    titleEn?: string;
  };
  sheet: string;
  importedAt: string;
  rid?: string | null; // ha a hivatalos listából vettük fel (Admin → Játsszuk), a megjelenés azonosítója
  excluded?: boolean; // admin jelölte: az ETELE Cinema nem veszi műsorra
}

export interface AiResult {
  status: "pending" | "running" | "done" | "error";
  updatedAt: string;
  model?: string;
  error?: string;
  data?: {
    title_hu: string | null;
    title_en: string | null;
    year: number | null;
    genres_hu: string[];
    plot_hu: string | null;
    why_important: string | null;
    highlights: string[];
    talking_points: string[];
    audience: string | null;
    tmdb_url: string | null;
    imdb_url: string | null;
    trailer_url: string | null;
    poster_url: string | null;
    sources: string[];
  };
}

export function store() {
  return getStore({ name: "premiernaplo", consistency: "strong" });
}

export async function loadFilms(): Promise<Film[]> {
  const v = (await store().get("films.json", { type: "json" })) as Film[] | null;
  return v ?? [];
}

export async function saveFilms(films: Film[]): Promise<void> {
  films.sort((a, b) => a.week.localeCompare(b.week) || a.titleHu.localeCompare(b.titleHu, "hu"));
  await store().setJSON("films.json", films);
}

export async function loadAi(id: string): Promise<AiResult | null> {
  return (await store().get(`ai/${id}`, { type: "json" })) as AiResult | null;
}

export async function saveAi(id: string, v: AiResult): Promise<void> {
  await store().setJSON(`ai/${id}`, v);
}

export async function loadReleases(): Promise<ReleasesDoc | null> {
  return (await store().get("releases.json", { type: "json" })) as ReleasesDoc | null;
}

export async function saveReleases(v: ReleasesDoc): Promise<void> {
  await store().setJSON("releases.json", v);
}

export interface OnboardingDoc {
  html: string;
  updatedAt: string;
}

export async function loadOnboarding(): Promise<OnboardingDoc | null> {
  return (await store().get("onboarding.json", { type: "json" })) as OnboardingDoc | null;
}

export async function saveOnboarding(v: OnboardingDoc | null): Promise<void> {
  if (v) await store().setJSON("onboarding.json", v);
  else await store().delete("onboarding.json");
}

export type Posters = Record<string, { url: string; source: string; hu: boolean; at: string }>;

export async function loadPosters(): Promise<Posters> {
  return ((await store().get("posters.json", { type: "json" })) as Posters | null) ?? {};
}

export async function savePosters(v: Posters): Promise<void> {
  await store().setJSON("posters.json", v);
}

export type Credentials = Record<string, { lines: string[] }>;

export async function loadCredentials(): Promise<Credentials> {
  return ((await store().get("credentials.json", { type: "json" })) as Credentials | null) ?? {};
}

export async function saveCredentials(v: Credentials): Promise<void> {
  await store().setJSON("credentials.json", v);
}

export function isFeatured(f: Film): boolean {
  return f.featuredOverride ?? f.featuredExcel;
}

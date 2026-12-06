import type { Config } from "@netlify/functions";
import { aiTitles, checkUpdates, defaultRange } from "../../src/lib/updates.ts";

// Naponta kétszer automatikusan frissíti a forgalmazói YouTube-találatokat.
// 05:10 és 13:10 UTC = 06:10 és 14:10 budapesti téli időben (nyáron egy órával később).
export default async () => {
  const { from, to } = defaultRange();
  await checkUpdates({ fromWeek: from, toWeek: to, aiTitles: await aiTitles(from, to) });
};

export const config: Config = { schedule: "10 5,13 * * *" };

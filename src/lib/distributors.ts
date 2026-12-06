// Forgalmazók nyilvános adatai. A jelszó nélkül is hozzáférést adó megosztott mappalinkek (pl. MyAirBridge, mab.to)
// szintén a belépési adatok közé kerülnek. A belépési adatok (FTP/webes jelszavak) NEM itt vannak:
// azok a Blobs tárolóban élnek, és csak bejelentkezett felhasználók kapják meg (lásd store.ts).

export interface Distributor {
  key: string;
  name: string;
  profile: string;
  website?: string;
  youtube?: { handle: string; url: string };
  social?: { name: string; url: string; note?: string };
  materials?: { label: string; url: string }[]; // letöltési felület linkje(i), jelszó nélkül
}

export const DISTRIBUTORS: Distributor[] = [
  {
    key: "ads",
    name: "ADS Service",
    profile:
      "Kisebb költségvetésű független, európai és művészfilmek, valamint változatos animációs alkotások. Elsősorban a rétegfilmeket és az európai mozit kedvelő közönséget szólítják meg.",
    website: "https://www.adsentertainment.hu/",
    youtube: { handle: "adsfilm", url: "https://www.youtube.com/@adsfilm" },
  },
  {
    key: "forum",
    name: "Forum Hungary",
    profile:
      "A Disney, a 20th Century Studios és a Marvel szuperprodukcióinak forgalmazója. Kínálatuk gerincét a legnagyobb rajongói bázisú franchise-ok adják.",
    website: "https://www.forumhungary.hu/",
    youtube: { handle: "ForumHungaryFilmek", url: "https://www.youtube.com/@ForumHungaryFilmek" },
    social: { name: "Filmkockák", url: "https://www.facebook.com/filmkockak/", note: "Itt osztják meg a Forum Hungary közösségi tartalmait." },
    materials: [{ label: "Cineworld CBR (böngésző)", url: "https://cbr.cineworldgroup.com/login" }],
  },
  {
    key: "intercom",
    name: "InterCom",
    profile:
      "A Sony Pictures és a Warner Bros. (DC-univerzum is) hazai képviselője; a hollywoodi blockbusterek és hazai közönségfilmek egyik legmeghatározóbb forgalmazója.",
    website: "https://intercom.hu/",
    youtube: { handle: "InterComHun", url: "https://www.youtube.com/@InterComHun" },
    social: { name: "MoziCom", url: "https://www.facebook.com/MoziCom/", note: "Az InterCom hivatalos filmrajongói oldala." },
    materials: [{ label: "Webes FTP felület", url: "http://listserv.intercom.hu/ftp" }],
  },
  {
    key: "mozinet",
    name: "Mozinet",
    profile:
      "Minőségi, díjnyertes fesztiválfilmek (Cannes, Velence) és az artmozis közönség. A SzerdART vetítések legfontosabb alapanyagait ők biztosítják.",
    website: "https://www.mozinet.hu/",
    youtube: { handle: "mozinet", url: "https://www.youtube.com/@mozinet" },
  },
  {
    key: "prorom",
    name: "Prorom",
    profile:
      "Független amerikai és európai stúdiók filmjei: gyakran feszes thrillerek, horrorok és akciófilmek, amelyek a fiatalabb közönséggel rezonálnak.",
    website: "https://prorom.com/hu",
    youtube: { handle: "proromhu", url: "https://www.youtube.com/@proromhu" },
    materials: [{ label: "QuickConnect (Sajtó / Mozis FTP)", url: "https://quickconnect.to/proromhu" }],
  },
  {
    key: "uip",
    name: "UIP-Duna Film",
    profile:
      "A Universal Pictures és a Paramount Pictures hivatalos forgalmazója: Halálos iramban, Minyonok és más kasszasiker franchise-ok.",
    website: "https://uipduna.hu/",
    youtube: { handle: "UIPDunaFilmYTchannel", url: "https://www.youtube.com/@UIPDunaFilmYTchannel" },
    materials: [{ label: "Mozis webes felület", url: "https://mozik.uipduna.hu" }],
  },
  {
    key: "vertigo",
    name: "Vertigo Média",
    profile: "Magyar és európai közönségfilmek forgalmazója.",
  },
];

const ALIASES: Record<string, string> = {
  ads: "ads",
  "ads service": "ads",
  "ads entertainment": "ads",
  forum: "forum",
  "forum hungary": "forum",
  intercom: "intercom",
  mozinet: "mozinet",
  prorom: "prorom",
  uip: "uip",
  "uip duna": "uip",
  "uip-duna": "uip",
  "uip-duna film": "uip",
  "uip duna film": "uip",
  vertigo: "vertigo",
  "vertigo media": "vertigo",
};

export function normalizeKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Excel "Forgalmazó" cella → forgalmazó kulcs (vagy null, ha nincs adatlapja). */
export function matchDistributor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const k = normalizeKey(raw);
  return ALIASES[k] ?? null;
}

export function getDistributor(key: string | null | undefined): Distributor | undefined {
  return DISTRIBUTORS.find((d) => d.key === key);
}

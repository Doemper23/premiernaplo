# Premiernapló

Élő cím: https://premiernaplo.domapp.link (tartalék: https://premiernaplo.netlify.app)

Belső webapp a mozi heti premierjeinek előre tervezéséhez (social media és marketing csapat).

- **Premierek**: az épp futó mozihéttől minden elérhető premierhét (a lefutott hetek automatikusan eltűnnek; archív nézet az oldal alján: `#/archiv`). Plakát, magyar és eredeti cím, forgalmazó, magyar zsánerek, rövid plot, AI által javasolt kiemelések és posztötletek, forgalmazói anyagok gombjai. Egyforma magas, lenyitható sorok. A hivatalos listában szereplő, de nálunk nem műsorra vett filmek szürkén, „AZ ETELE CINEMA NEM VESZI MŰSORRA” jelöléssel.
- **Onboarding**: a social media onboarding barátságosabb, vizuális változata.
- **Forgalmazók**: adatlapok, csatornák, letöltési felületek és belépési adatok mezőnként, másolás gombbal (csak bejelentkezve).
- **Admin** (külön felület: `/admin`, csak az admin jelszóval): hivatalos megjelenések szinkronja (filmforgalmazok.hu, a legfrissebb .xls) és táblázata „Játsszuk” és „Kiemelt” pipákkal; filmek, kézi javítások és AI-futtatás (csak gombnyomásra); az Onboarding oldal szövegének szerkesztése; forgalmazói belépési adatok. Excel-import már nincs: a műsorlistát a pipák adják.

## Felépítés

- Statikus felület: `public/` (keretrendszer nélkül)
- Szerverfüggvények: `netlify/functions/` + közös kód `src/lib/`
- Adattárolás: Netlify Blobs (`premiernaplo` store)
- AI: Claude a Netlify AI Gateway-en keresztül (nincs külön API-kulcs), webkereséssel, háttérfüggvényben. Modell: `AI_MODEL` környezeti változó, alapértelmezés `claude-sonnet-5-5` (filmenként max. 3 webkeresés). Az AI a Netlify-kreditből fogy: import után nem indul automatikusan, csak az admin gombjaira, a következő 3 hét műsorra vett filmjeire.

## Környezeti változók (Netlify → Project configuration → Environment variables)

| Név | Leírás |
|---|---|
| `ADMIN_PASSWORD` | admin jelszó |
| `SESSION_SECRET` | hosszú véletlen szöveg (süti aláírás) |
| `AI_MODEL` | opcionális, pl. `claude-opus-5-5` drágább, alaposabb futáshoz |
| `TMDB_API_KEY` | **a plakátokhoz szükséges**: TMDB API-kulcs (v3 kulcs vagy v4 olvasási token). A szerverről a TMDB és az IMDb weboldala nem ad plakátot, az API igen; a magyar plakátot előnyben részesíti. A TMDB feltételei szerint üzleti célú használathoz külön megállapodás kellhet, és a forrást fel kell tüntetni (az app alján szerepel). |

Megjegyzés: a filmforgalmazok.hu .xls olvasásához az `xlsx@0.18.5` npm csomagot használjuk. Ennek ismert sebezhetőségei vannak rosszindulatú fájlokra (prototype pollution, ReDoS); itt csak az admin által indított, ismert forrásból jövő fájlt dolgozza fel.

A **kollégák közös jelszava** a domapp.link jelszótárában van (Supabase `app_gates`, app = `premiernaplo`), és a https://domapp.link fogaskerekén cserélhető (kikapcsolni nem lehet); csere után a régi belépések kb. 1 percen belül kiesnek, deploy nem kell. 10 hibás próbálkozás után 15 perc lezárás. Az admin jelszó cseréje után új deploy kell. A `SESSION_SECRET` cseréje mindenkit kiléptet.

A forgalmazói belépési adatok **nincsenek** a repóban: az admin felületen kell megadni őket, a Blobs tárolóban élnek.

## Fejlesztés

```bash
npm install
npm test
```

Telepítés: `netlify deploy --prod --dir public --functions netlify/functions --no-build`

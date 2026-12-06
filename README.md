# Premiernapló

Élő cím: https://premiernaplo.domapp.link (tartalék: https://premiernaplo.netlify.app)

Belső webapp a mozi heti premierjeinek előre tervezéséhez (social media és marketing csapat).

- **Premierek**: mindig a következő 3 premierhét (csütörtök). Plakát, magyar és eredeti cím, forgalmazó, magyar zsánerek, rövid plot, AI által javasolt kiemelések és posztötletek, forgalmazói anyagok gombjai, „utolsó forgalmazói frissítés” (YouTube RSS alapján, best effort).
- **Onboarding**: a social media onboarding barátságosabb, vizuális változata.
- **Forgalmazók**: adatlapok, csatornák, letöltési felületek és belépési adatok (csak bejelentkezve).
- **Admin**: Excel import, kiemelt filmek beállítása, kézi javítások, AI-futtatás, belépési adatok szerkesztése.

## Felépítés

- Statikus felület: `public/` (keretrendszer nélkül)
- Szerverfüggvények: `netlify/functions/` + közös kód `src/lib/`
- Adattárolás: Netlify Blobs (`premiernaplo` store)
- AI: Claude a Netlify AI Gateway-en keresztül (nincs külön API-kulcs), webkereséssel, háttérfüggvényben. Modell: `AI_MODEL` környezeti változó, alapértelmezés `claude-opus-5-5`.

## Környezeti változók (Netlify → Project configuration → Environment variables)

| Név | Leírás |
|---|---|
| `APP_PASSWORD` | a kollégák közös jelszava |
| `ADMIN_PASSWORD` | admin jelszó |
| `SESSION_SECRET` | hosszú véletlen szöveg (süti aláírás) |
| `AI_MODEL` | opcionális, pl. `claude-sonnet-5-5` olcsóbb futáshoz |

Jelszócsere után új deploy kell. A `SESSION_SECRET` cseréje mindenkit kiléptet.

A forgalmazói belépési adatok **nincsenek** a repóban: az admin felületen kell megadni őket, a Blobs tárolóban élnek.

## Fejlesztés

```bash
npm install
npm test
```

Telepítés: `netlify deploy --prod --dir public --functions netlify/functions --no-build`

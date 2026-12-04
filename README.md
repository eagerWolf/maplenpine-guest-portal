# Maple & Pine Guest Portal

Administracijski in gostinski portal za rezervacije, eKey kode, vsebine, WhatsApp obvestila osebju in zunanja priporočila za zajtrk ter najem koles. Portal je tudi vir uredniške vsebine za javno stran `maplenpine.com`.

Celoten postopek prve namestitve portala, javne strani in Windows Orchestratorja je v [INSTALLATION.md](INSTALLATION.md).

Izolirana testna objava in prevzemni seznam: [STAGING.md](STAGING.md).

## Zahteve

- Node.js 22.19 ali novejši LTS
- npm
- trajen disk za mapo `data/`
- HTTPS domena za produkcijo

## Lokalni razvoj

```bash
npm ci
cp .env.example .env
npm run dev
```

Portal je nato dostopen na `http://localhost:3000`. Skrivnosti v `.env` ne dodajaj v Git.

Pred oddajo sprememb vedno poženi:

```bash
npm run check
```

Ukaz izvede avtomatske teste, TypeScript preverjanje in produkcijski build.

## Konfiguracija

### Zaupanja vredni proxyji in prijava

Privzeto se za omejevanje prijav uporablja IP neposredne povezave; posredovane IP-glave se ignorirajo. `TRUSTED_PROXY_IPS` sprejme seznam točnih IP-naslovov proxyjev (brez CIDR), `TRUSTED_PROXY_HEADER` pa natanko `x-forwarded-for` ali `cf-connecting-ip`.

Za lokalni Nginx nastavite `TRUSTED_PROXY_IPS=127.0.0.1,::1` in `TRUSTED_PROXY_HEADER=x-forwarded-for`. Nginx mora prepisati glavo z `proxy_set_header X-Forwarded-For $remote_addr;`. Če je pred njim Cloudflare, najprej pravilno nastavite preverjanje njegovih zaupanja vrednih izvornih naslovov; brez tega ne uporabljajte klientove CF-glave. Pri Cloudflare Tunnel izberite CF-glavo le, če povezava res prihaja iz nadzorovanega lokalnega tunela in Cloudflare prepiše vrednost. Ne dodajajte javnih odjemalcev na seznam zaupanja.

PM2 konfiguracija veže Nitro na `127.0.0.1:3001`. Ob deploymentu preverite z `lsof -nP -iTCP:3001 -sTCP:LISTEN`, da ni poslušanja na `0.0.0.0` ali `::`, ter z zunanje naprave, da vrata 3001 niso dosegljiva. Požarni zid in proxy je treba preveriti v dejanskem okolju; lokalna sprememba konfiguracije ni potrditev deploymenta.

### Varno lokalno preverjanje vseh treh projektov

- Portal: `npm test`, `npm run typecheck`, `npm run build`. Testi uporabljajo SQLite v pomnilniku in nadomestne zunanje integracije. Gradnja ne zažene cron opravil.
- Javna stran: `CONTENT_EXPORT_URL= CONTENT_EXPORT_TOKEN= npm run check` v `maplenpine`; vključuje lokalni HTTP test izvoza, izpada in slikovnega predpomnilnika.
- eKey: `npm test` v `ekey-automation/orchestrator`; brez dostopa do Windows GUI ali produkcijskega portala.
- Ne uporabljajte `npm run dev` s produkcijskimi poverilnicami za izolirane teste: zagon portala aktivira strežniške vtičnike in cron.

Portal je lastnik rezervacij, vsebin, čakalnih vrst in obvestil; javna stran vsebino samo uvozi ob gradnji; Windows worker izvaja izključno naročene eKey operacije. Ob odpovedi se gostovi tokeni odstranijo, čakajoča obvestila se ne pošljejo, pozni uspešni rezultat ustvarjanja dostopa pa povzroči nalogo za izbris, ne objave PIN-a. Fizični izbris je asinhron: do uspešne izvedbe in sinhronizacije naprave lahko koda še obstaja. V nujnem primeru je potreben nadzorovan ročni preklic.

Za začetek kopiraj `.env.example` v `.env`. Najpomembnejše skupine nastavitev so:

- `NUXT_SESSION_PASSWORD`: naključna skrivnost dolžine vsaj 32 znakov;
- `NUXT_SETTINGS_ENCRYPTION_KEY`: ločena naključna skrivnost dolžine vsaj 32 znakov, s katero se občutljive nastavitve šifrirajo v bazi;
- Google OAuth client ID in secret ter produkcijski redirect URL;
- Bentral API ključ, property ID in ID enot Maple/Pine;
- Twilio nastavitve za WhatsApp obvestila čistilkam, sprejemu in administratorjem;
- Twilio ali webhook nastavitve za WhatsApp;
- `NUXT_PUBLIC_BASE_URL=https://guestportal.maplenpine.com`;
- po želji GA4 in prilagojeni cron intervali.

Token Orchestratorja in token izvoza spletne strani se nastavljata v adminu portala, ne v `.env`. Orchestrator mora uporabljati isti Bearer token, ki je prikazan v **Nastavitve → Platforma → Orchestrator**.

`NUXT_SETTINGS_ENCRYPTION_KEY` varno shrani tudi zunaj strežnika. Menjava ali izguba tega ključa brez predhodne rotacije onemogoči branje šifriranih API ključev iz baze.

## Podatki in varnostne kopije

SQLite baza je v `data/portal.db`, uploadi pa so prav tako vezani na lokalno trajno shrambo. Mape `data/` med deploymentom ne briši ali prepisuj. Portal dnevno izdeluje kopije baze v `data/backups` in ohrani zadnjih 14 kopij, vendar je priporočljiva še zunanja kopija celotne mape `data/`.

Pred večjo nadgradnjo naredi ročno kopijo baze. Ker SQLite uporablja tudi WAL datoteki, je najvarneje ustaviti proces in nato kopirati celotno mapo `data/`.

## Produkcijski deployment

Portal ni primeren za Cloudflare Pages ali drugo izključno statično gostovanje. Potrebuje stalno delujoč Node proces, trajen zapisljiv disk in en sam proces zaradi SQLite baze ter cron opravil.

Primer deploymenta na Linux VPS z PM2:

```bash
git pull --ff-only
npm ci
npm run check
npm run build
npx pm2 startOrReload ecosystem.config.cjs
npx pm2 save
```

`ecosystem.config.cjs` zažene `.output/server/index.mjs` na vratih `3001`. Pred proces postavi Caddy, Nginx ali Cloudflare Tunnel, ki zagotovi HTTPS in posreduje zahteve na `127.0.0.1:3001`.

Na strežniku morajo ostati:

- produkcijski `.env`;
- trajna mapa `data/` z dovoljenjem pisanja za uporabnika procesa;
- Node.js 22.19 ali novejši in PM2;
- samo ena instanca aplikacije (`instances: 1`).

Po prvem deploymentu omogoči samodejni zagon PM2:

```bash
npx pm2 startup
npx pm2 save
```

Izvedi ukaz, ki ga izpiše `pm2 startup`. Dejanskega `.env` nikoli ne kopiraj v javne artefakte ali repozitorij.

### Preverjanje po deploymentu

1. Odpri prijavo in preveri admin nadzorno ploščo.
2. Preveri zapisovanje v `data/` ter zadnjo varnostno kopijo.
3. V adminu ročno sproži Bentral sinhronizacijo.
4. Preveri stanje Orchestratorja in integracijskega outboxa.
5. Pokliči zaščiteni `/api/content/export` s pravilnim tokenom.
6. Preveri PM2 loge: `npx pm2 logs maplenpine-portal --lines 100`.

### Povrnitev prejšnje različice

Ustavi proces, obnovi prejšnjo Git različico in po potrebi pripadajočo kopijo celotne mape `data/`, nato ponovno izvedi `npm ci`, `npm run build` in `pm2 startOrReload`. Baze iz novejše različice ne vračaj delno ali med delovanjem procesa.

## Izvoz vsebine za maplenpine.com

Zaščiten izvoz je na `GET /api/content/export` in zahteva `Authorization: Bearer <token>`.

V adminu odpri **Nastavitve → Splošno → Spletna stran maplenpine.com** ter nastavi:

- javni HTTPS URL portala;
- generiran token za izvoz;
- Cloudflare Pages Deploy Hook;
- po želji nočno objavo.

Gumb **Shrani in objavi zdaj** sproži Cloudflare build. Portal izvaža samo aktivno in trenutno veljavno vsebino v jezikih `en`, `sl`, `de`, `hr` in `sr`; javna stran trenutno izdela angleške in slovenske poti.

## Trenutni način storitev in obvestil

- Zajtrk in najem koles sta priporočili za Bled Breakfast in A&B Bike. Opise in povezave v petih jezikih ureja administrator pod Nastavitve → Zajtrk / Najem koles. Naročilo, plačilo ter dostavo gost dogovori pri ponudniku. Stari API-ji za nova naročila in potrditve so umaknjeni (410); zgodovina podatkov ostane ohranjena.
- Sprejem ima eno številko za telefon in WhatsApp (`reception_whatsapp`). Dodatna kontaktna številka za klice gostov je prikazana zadnja.
- `PORTAL_WHATSAPP_ENABLED=true` ohrani obvestila osebju in administratorjem. Brez konfiguriranega ponudnika dostava odpove; izpis v log ni uspešna dostava. Osebje še vedno lahko aktivira račun s povezavo iz administracije.
- Po uspešnem eKey ustvarjanju se PIN zapiše v Bentral, nato trajni outbox pošlje lokalizirano sporočilo s PIN-om in povezavo do gostovega portala prek Bentrala. Gostov email v naši bazi ni pogoj: prejemnika in kanal izbere Bentral. `BENTRAL_GUEST_MESSAGES_ENABLED=false` začasno zadrži sporočila, PIN zapisi pa ostanejo aktivni.
- Pogodba pošiljanja izhaja iz navodil Bentral podpore z dne 18. 3. 2026, pogovor »Dostop API«: POST `https://api.bentral.com/v1/messages`, JSON `{type: "email", reservationId, message}`, glava `X-API-KEY`; polja `recipient` ne pošiljamo. Podpora opozarja, da endpoint ni uradno podprt.
- Ker API nima dokumentiranega idempotency ključa, se timeout, omrežna napaka, odgovor 5xx ali prekinitev procesa med pošiljanjem sporočila ne ponovijo samodejno. Opravilo zahteva pregled pogovora v Bentralu pred ročno ponovitvijo. To prepreči slepo ponovno pošiljanje po nejasnem izidu, ne zagotavlja točno enkratne dostave zunanjega sistema.
- Lokalni razvoj in staging naj uporabljata `PORTAL_DISABLE_BACKGROUND_TASKS=true`; to zaustavi ozadne naloge, ročni gumbi pa ostanejo dejanja. Za ločen preizkus Bentral sinhronizacije nastavi `PORTAL_BENTRAL_SYNC_ENABLED=true`; ostale naloge ostanejo zaustavljene. Test zaščiti z `PORTAL_TEST_ISOLATION=true`; preference pošiljanja urejaj v Nastavitve → Obveščanje.
Bentral samodejno prenaša vse trenutne in prihodnje rezervacije v intervalu `bentral_sync_interval_minutes` (1–1440 minut, privzeto 10), ki ga skrbnik vnese v nastavitvah Bentrala. Sprememba velja brez ponovnega zagona. Urnik vsako minuto preveri trajno shranjena časa `bentral_sync_last_attempt` in `bentral_sync_last_success` v `app_settings`; po rebootu zapadli prenos steče takoj, neuspešni poskusi se ponovijo po nastavljenem intervalu. Ročni popolni prenos prav tako posodobi čas uspeha. `auto_sync_bentral` in strežniški varnostni stikali ostanejo veljavni. Stare hot/warm/cold nastavitve niso več uporabljene.
- [Uradni Bentral seznam rezervacij](https://www.bentral.com/documentation/api-reservations#list) navaja največ 100 rezervacij na zahtevo, zato odjemalec uporablja strani z `limit=100` in `offset`. Ta stran in [splošna API dokumentacija](https://www.bentral.com/documentation/api) ob pregledu 27.11.2026 ne navajata kvote zahtev na minuto/dan; kvote ni dovoljeno sklepati iz omejitve velikosti strani.
- Namestitev 27.11.2026: test in produkcija imata intervale 10 min / 1 h / 24 h. Na testu je omogočen samo Bentral sync; produkcijske ozadne naloge in pošiljanje v obeh okoljih ostajajo izključeni. Pred namestitvijo so shranjene kopije baze/okolja v `backups/before-live-sync-20261127` in prejšnja izdaja v `.output-before-live-sync-20261127`.
- Test izbrisa Maple brez RDP 27.11.2026: Bentral je vrnil `canceled`, portal je rezervacijo 2 označil `cancelled` in ustvaril cancel #9. Worker je vrnil `sync_not_confirmed` (timeout brez svežih potrditev Hisa/Maple/Pine) ob 06:35:38 UTC. Odstranitev na napravah ni potrjena; PIN v bazi ostaja do uspešnega rezultata. RDP pri preverjanju ni bil odprt in opravilo ni bilo ročno ponovljeno.

### Analitika gostovega portala

`NUXT_PUBLIC_GA_ID` omogoči ločen GA4 tok samo na `guest.maplenpine.com` in gostovih rubrikah. Komponenta GuestAnalytics naloži Google šele po izrecni privolitvi; zavrnitev in ponovni izbor sta na voljo prek gumba Piškotki. Izbira se hrani lokalno v brskalniku. Administracija, prijava, čiščenje in testna domena so izključeni. V GA se pošiljajo samo dovoljene poti rubrik brez gostovega tokena, parametrov, izvorne povezave, PIN-a ali podatkov rezervacije. V GA toku mora enhanced measurement ostati izključen, da samodejni dogodki ne zajamejo polnih povezav.

### Interna evidenca odpiranj portala
Portal ob vidnem odprtju veljavne gostove povezave v brskalniku pošlje prvi lastni strežniški zapis (`portal_visits`). Zapis vsebuje rezervacijo, čas in naključni ID odprtja za preprečevanje ponovljenega zahtevka. Ne vsebuje tokena, URL-ja, IP-ja ali brskalnikovega podpisa; ni piškotkov ali trajne identifikacije naprave in podatki ne gredo v Google. Nov zavihek ali osvežitev šteje novo odprtje, navigacija med rubrikami ne. Prijavljeni uporabniki/skrbniški predogledi so izključeni, neveljavne in potekle povezave zavrnjene.
Administrator vidi v Pregledu rezervacije z bivanjem v izbranem mesecu: števec, prvo/zadnje odprtje, rezervacije brez obiska in paginirano zgodovino. Osebe ni mogoče dokazati: posredovana povezava ostaja pripisana prvotni rezervaciji. Zgodovinskih obiskov pred uvedbo ni mogoče obnoviti.

Testna izolacija: `PORTAL_TEST_ISOLATION=true` preglasi integracijske opt-in nastavitve, izključi vse cron integracije in pošiljanja ter blokira worker/webhook in zunanje ukazne API-je. Pregled odpiranj: `/admin/portal-visits` (Pregled → Odpiranja portala).

Aktivnost portala: samostojno šteje odpiranja dokumenta, oglede dovoljenih rubrik in izbrane klike (kontakt, navigacija, zunanje povezave, prikaz PIN-a). Ne shranjuje ciljnih URL-jev, številk, vsebine PIN-a, IP naslovov ali identifikatorjev med obiski. Skrbniški predogledi so izključeni. Zahteve se ob prehodni napaki ponovijo z istim UUID in se zato ne podvajajo.

Ponastavitev gesla uporablja ločeno Twilio Email povezavo (`PORTAL_AUTH_EMAIL_ENABLED`, `PORTAL_AUTH_EMAIL_FROM`). To ne vključi drugih e-poštnih obvestil. Na strogo izoliranem testu je dovoljen samo naslov `PORTAL_TEST_AUTH_EMAIL_TO`. Pregled nastavitev: `/admin/settings/integrations/email`. Ob neznanem izidu oddaje se ne pošilja znova; enkratna povezava ohrani svoj običajni 30-minutni rok.

Obveščanje: `/admin/settings/integrations/notifications` združuje e-pošto in WhatsApp. Stikala `notify_auth_email_enabled`, `notify_whatsapp_enabled`, `notify_worker_alerts_enabled`, `notify_bentral_messages_enabled` in `notify_test_email_to` so v `app_settings` in veljajo takoj. Ob prvi nadgradnji se vrednosti enkrat uvozijo iz starih okoljskih nastavitev; poznejše spremembe okolja jih ne prepišejo. `PORTAL_TEST_ISOLATION` ostane neodvisna strežniška zaščita testa.

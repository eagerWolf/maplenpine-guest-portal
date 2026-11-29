# Javna spletna vsebina

Produkcijski portal je vir za javno spletno stran Cloudflare Pages `maplenpine-v2`.
V Nastavitve → Splošno → Spletna stran so namenski izvozni token, javni URL portala,
Deploy Hook, samodejno objavljanje in dodatna nočna objava ob 01:15 po ljubljanskem času.
Token in hook sta šifrirana; ne zapisuj ju v Git ali dnevnike.

`PORTAL_WEBSITE_PUBLISH_ENABLED=true` omogoča samo opravila spletne vsebine tudi ko
`PORTAL_DISABLE_BACKGROUND_TASKS=true`. Ta nastavitev ne vklopi Bentrala, pošiljanja,
obdelave PIN-ov ali watchdog-a. Na testu naj ostane izklopljena, da testne spremembe
ne objavijo produkcijske spletne strani.

Vsako minuto se primerja stabilen hash javne vsebine; zaporedna urejanja se združijo
z najmanj 60-sekundnim opazovanjem, sprožitve pa so razmaknjene najmanj pet minut.
Neuspešen hook se poskusi ponovno; zadnji uspešno sproženi hash je v bazi in preživi restart.
Zaznajo se tudi izteki/začetki objav in ponavljajoča sezona čez novo leto.
Izvoz uporablja datum Europe/Ljubljana. Ne vključuje rezervacij ali PIN-ov.

`suggestionCatalog` vsebuje aktivne sezonske predloge tudi zunaj sezone (za obstoječe
podstrani in opozorilo); `suggestions`, `restaurants` in `news` so aktualni seznami.
Novice ohranijo lokalni vrstni red (Bled, nato okolica).

Pred povezavo so bile obstoječe javne spletne dopolnitve uvožene s skripto
`import-website-additions.mjs`; obstoječi zapisi z isto URL oznako se preskočijo.
`align-reviewed-website-content.mjs` povezuje pregledane podatke po izvirnem angleškem
naslovu, nikoli po ID-ju med različnima okoljema. Ohrani poznejše uredniške spremembe
besedila ter uskladi URL oznake in sezonske datume.
Zasebna kopija pred uvozom je na strežniku v `portal-backups/website-publish-20261129`.

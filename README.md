# Hub

Startpagina voor je eigen apps, in de stijl van glassOS.

## Installeren in glassOS
1. Werk glassOS bij naar 1.16.0 of nieuwer.
2. Nieuwe app, naam `hub`, plak de inhoud van `docker-compose.yml`.
3. Open de eerste keer `http://<ip-van-je-server>:7575` en kies je wachtwoord.
4. Stel daarna in je proxy het domein in naar poort 7575, met https.

## Werking
- Je apps komen vanzelf uit glassOS (naam, poort, link en logo). Hub heeft geen toegang tot Docker.
- Een tegel opent het adres met domein; het huisje opent het lokale adres.
- Na vijf foute pogingen is inloggen een kwartier geblokkeerd.
- Wachtwoord vergeten: verwijder `hub.json` in de appdata van hub en stel opnieuw in via het lokale adres.

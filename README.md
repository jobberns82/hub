# Hub

Startpagina voor je eigen apps, in de stijl van glassOS.

## Installeren
1. Start met `docker-compose.yml` (in glassOS: nieuwe app, naam `hub`, compose plakken).
2. Open de eerste keer `http://<ip-van-je-server>:7575` en kies je wachtwoord.
3. Stel in je proxy je domein in naar poort 7575, met https.

## Werking
- Je voegt zelf tegels toe: naam, adres met domein, poort voor thuis en eventueel een logo.
- Een tegel opent het adres met domein; het huisje opent het lokale adres.
- Na vijf foute pogingen is inloggen een kwartier geblokkeerd.
- Wachtwoord vergeten: verwijder `hub.json` in de datamap van Hub en stel opnieuw in via het lokale adres.

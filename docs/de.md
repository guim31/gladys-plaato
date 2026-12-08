# Plaato (Open Plaato Keg)

## Überblick

Diese Integration bringt deine **Plaato-Keg**-Waagen und deine
**Plaato-Airlock**-Gärsensoren in Gladys: Restbier, letzter Zapfvorgang,
Fasstemperatur, Leck, Blasen pro Minute und Gärtemperatur.

Plaato hat die Herstellung seiner Brau-Geräte eingestellt und **seine Cloud im
November 2025 abgeschaltet**: Die alte Plaato-App und ihre Tokens
funktionieren nicht mehr. Die Geräte laufen weiter mit **Open Plaato Keg**,
einem freien Server, den du in deinem Netzwerk betreibst und der das Protokoll
der Geräte spricht. Diese Integration liest diesen Server: Alles bleibt in
deinem lokalen Netzwerk.

> Ohne die Hardware entwickelt: Rückmeldungen sind willkommen. Die Integration
> wurde gegen die API von Open Plaato Keg getestet, wie sie dokumentiert und
> programmiert ist, nicht gegen ein echtes Fass oder Gärröhrchen.

## Voraussetzungen

- Gladys 5.2.0 oder neuer.
- Ein [Open-Plaato-Keg](https://github.com/DarkJaeger/open-plaato-keg)-Server
  (Version 0.1.9x oder neuer empfohlen), von Gladys aus erreichbar.
- Deine Fässer und Gärröhrchen auf diesen Server ausgerichtet (siehe unten).

## Den Server installieren

1. Starte den Server, zum Beispiel mit Docker:
   `docker run -d -p 1234:1234 -p 8085:8085 ghcr.io/darkjaeger/open-plaato-keg:latest`
   (füge ein Volume für seine Datenbank hinzu, siehe seine Dokumentation).
2. Setze jedes Fass oder Gärröhrchen zurück (der gelbe Reset-Schlüssel oder
   ein Magnet), verbinde dich mit seinem WLAN `PLAATO-XXXXX` und öffne
   `http://192.168.4.1`.
3. Gib dein WLAN ein (nur 2,4 GHz), ein **Auth-Token** aus 32 Zeichen
   (Ziffern und Buchstaben a-f, eines pro Gerät: Es wird seine Kennung), die
   Adresse des Servers als **Host** und `1234` als **Port**.
4. Öffne die Weboberfläche des Servers (`http://<server>:8085`): Das Gerät
   erscheint innerhalb einer Minute. Gib ihm dort eine Bezeichnung, wenn du
   möchtest.

## Konfiguration

Im Tab **Konfiguration** der Integration:

- **Serveradresse**: die Adresse der Weboberfläche des Servers, z. B.
  `http://192.168.1.20:8085`. Hinter einem Reverse-Proxy mit Passwort nutze
  `https://benutzer:passwort@host`.
- **Aktualisierungsintervall**: 30 Sekunden bis 5 Minuten (standardmäßig 1
  Minute).
- **Temperatureinheit in Gladys**: Celsius oder Fahrenheit; die Temperaturen
  werden umgerechnet.
- **Von den Gärröhrchen gesendete Einheit**: Das Gärröhrchen nennt seine
  Einheit nicht. Wähle die in der Plaato-App vor der Abschaltung der Cloud
  eingestellte (standardmäßig Celsius).
- **Fass fast leer unter**: die Schwelle der Funktion „Fass fast leer“.
- **Sprache der Namen und Meldungen**: die Namen der neuen Geräte und der
  Satz der Szenenaktion.

Drücke dann auf **Verbindung testen**: Die Version des Servers und die Zahl
seiner Fässer und Gärröhrchen werden angezeigt. Füge die Geräte im Tab
**Entdecken** hinzu.

## Geräte

**Plaato Keg** (ein Gerät pro Fass):

| Funktion            | Bedeutung                                                           |
| ------------------- | ------------------------------------------------------------------- |
| Restbier (%)        | Verbleibender Anteil des Fasses                                     |
| Restbier            | Verbleibende Liter                                                  |
| Letzter Zapfvorgang | Liter des letzten Zapfvorgangs                                      |
| Temperatur          | Fasstemperatur                                                      |
| Fass fast leer      | „Niedrig“, wenn das Restbier die Schwelle erreicht oder darunter    |
| Leck                | Vom Fass erkanntes Leck                                             |
| Bier                | Auf dem Server eingestellter Stil und Alkohol, z. B. „IPA · 5.25 %“ |

Gladys kennt den Liter, aber weder die Gallone noch das Kilogramm: Gallonen
und Unzen werden in Liter umgerechnet. Im **Gewichtsmodus** wiegt das Fass das
Bier, und ein Kilogramm wird als ein Liter angezeigt (ein Bier wiegt 1,00 bis
1,02 kg pro Liter).

**Plaato Airlock** (ein Gerät pro Gärröhrchen):

| Funktion          | Bedeutung                            |
| ----------------- | ------------------------------------ |
| Blasen pro Minute | Gäraktivität, vom Server berechnet   |
| Gezählte Blasen   | Seit der Einrichtung gezählte Blasen |
| Temperatur        | Vom Gärröhrchen gemessene Temperatur |

Ein Fass, das die Verbindung zum Server verliert, veröffentlicht nichts mehr,
bis es zurück ist, damit ein alter Wert nie aktuell wirkt.

## Widget

Das Widget **Plaato** listet die in Gladys hinzugefügten Fässer und
Gärröhrchen mit dem Namen auf, den du ihnen gegeben hast: Bier, verbleibende
Liter und Temperatur jedes Fasses, mit einem Abzeichen für den Restanteil
(orange an der Schwelle), ein Leck oder ein Fass offline; Blasen pro Minute
und Temperatur jedes Gärröhrchens, mit einem Abzeichen „Gärt“. In den
Widget-Einstellungen kannst du die Fässer oder die Gärröhrchen ausblenden.

## Szenen-Auslöser

- **Plaato: Fass fast leer**: einmal, wenn das Restbier des Fasses die gewählte
  Schwelle erreicht (5 bis 30 %); wieder aktiv, wenn das Fass 10 Punkte
  darüber befüllt wird. Variablen: Prozent und Liter übrig, das Bier.
- **Plaato: Gärung beendet**: Das Gärröhrchen blubberte mit der doppelten
  gewählten Schwelle oder mehr (1 bis 10 Blasen pro Minute) und blieb dann zwei
  Stunden darunter. Einmal pro Gärung. Variablen: Blasen pro Minute,
  Temperatur.

## Szenenaktion

**Plaato: Fass auslesen** liest ein Fass (höchstens 30 Sekunden alt) und gibt
seine Werte an die nächsten Schritte weiter: Prozent und Liter übrig, letzter
Zapfvorgang, Temperatur, Bier und einen fertigen Satz wie „Noch 3,8 L IPA übrig
(12 %).“ in der Sprache der Konfiguration. Die Aktion schlägt fehl, wenn das Fass
offline ist oder der Server nicht antwortet.

## Szenenbeispiele

- Bei **Plaato: Fass fast leer** auf 10 % schick dir eine Nachricht: „Zeit zum
  Brauen!“.
- Bei **Plaato: Gärung beendet** schick eine Nachricht zum Kaltstellen und
  Abfüllen.
- Jeden Freitag um 18 Uhr **Plaato: Fass auslesen**, dann den
  Zusammenfassungssatz senden.

## Fehlerbehebung

- **„Der Open-Plaato-Keg-Server antwortet nicht“**: Prüfe Adresse und Port
  (standardmäßig 8085, die Weboberfläche, nicht 1234) und ob der Server läuft.
  Gladys und der Server müssen im selben Netzwerk sein oder der Port
  erreichbar.
- **„Diese Adresse ist kein Open-Plaato-Keg-Server“**: Die Adresse antwortet,
  aber nicht mit der API des Servers (andere Anwendung, Anmeldeseite).
- **Ein Gerät fehlt**: Es muss zuerst in der Weboberfläche des Servers
  erscheinen. Drücke dann im Tab „Entdecken“ auf **Scannen**.
- **Keine Werte**: Ein Gerät veröffentlicht seine Werte, sobald es in Gladys
  hinzugefügt ist. Für mehr Details setze `LOG_LEVEL=debug` und lies die
  Protokolle der Integration.

## Grenzen

- Die geschätzte Dichte und der Alkoholgehalt des Gärröhrchens kamen aus der
  Plaato-Cloud: Das Gerät misst sie nicht, sie sind mit der Cloud verschwunden.
- Die Integration liest nur: Tarieren, Kalibrieren und das Ändern der
  Einheiten eines Fasses erledigst du in der Weboberfläche des Servers.
- Mit Open-Plaato-Keg-Versionen ohne Liste der verbundenen Fässer zeigt ein
  Fass offline weiter seine letzten Werte.
- Der Server meldet nicht, wenn ein Gärröhrchen nichts mehr sendet: Seine
  letzten Werte bleiben sichtbar, und eine Gärung, die während eines Neustarts
  der Integration endet, löst nichts aus.
- Nicht mit Plaato oder dem Projekt Open Plaato Keg verbunden.

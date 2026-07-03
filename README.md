# Cinemora

Cinemora ist eine moderne Multi-Page-Streaming-Oberfläche mit HTML, CSS,
JavaScript, Firebase Authentication und Cloud Firestore. Filme, Serien,
Episoden, Benutzerlisten und Wiedergabefortschritt werden zentral in Firebase
gespeichert und dadurch geräteübergreifend synchronisiert.

## Dateien

- `index.html`: Login und Registrierung
- `home.html`: Hero, Weiter schauen, Meine Liste und Filme
- `series.html`: Serienübersicht
- `series-detail.html`: Serien-Hero, Staffelwahl und horizontale Episoden
- `player.html`: HTML5-MP4-Player mit Wiedergabefortschritt
- `profile.html`: Profil, Benutzername und Logout
- `admin.html`: Filme, Serien, Episoden und Benutzer verwalten
- `assets/css/styles.css`: zentrale Gestaltung
- `assets/js/app.js`: zentraler Einstiegspunkt für alle Seiten
- `assets/js/firebase-config.js`: Firebase-Web-Konfiguration
- `assets/js/auth.js`: Authentifizierung und eindeutige Benutzernamen
- `assets/js/data.js`: gemeinsamer Firestore-Datenzugriff
- `assets/js/ui.js`: gemeinsame UI-Komponenten
- `assets/js/pages/`: Logik der einzelnen Seiten
- `firestore.rules`: Sicherheitsregeln
- `functions/`: optionale sichere Löschung fremder Auth-Konten

## Katalogsuche und Bearbeitung

Auf der Home-Seite können Filme und Serien gemeinsam nach Titel oder
Beschreibung durchsucht und nach Inhaltstyp gefiltert werden. Die
Serienübersicht besitzt zusätzlich eine eigene Suche und Sortierung.

Admins können vorhandene Filme, Serien und Episoden direkt im jeweiligen
Adminbereich bearbeiten. Die Änderungen werden in Firestore gespeichert und
dadurch auf allen Geräten synchronisiert.

## Bewertungen

Angemeldete Nutzer können Filme und Serien mit 1 bis 5 Sternen bewerten.
Filme werden im Player bewertet, Serien auf der Serien-Detailseite. Jeder
Nutzer hat pro Inhalt genau eine eigene Bewertung und kann diese später
ändern. Auf Karten, Hero-Bereichen und Detailseiten sehen alle Nutzer den
Durchschnitt und die Anzahl der Bewertungen.

## Firebase einrichten

1. Öffne die [Firebase Console](https://console.firebase.google.com/) und lege
   ein Projekt an.
2. Füge unter **Projekteinstellungen > Deine Apps** eine Web-App hinzu.
3. Kopiere das angezeigte `firebaseConfig`-Objekt nach
   `assets/js/firebase-config.js`.
4. Öffne **Authentication > Sign-in method** und aktiviere
   **E-Mail/Passwort**.
   Optional kannst du zusätzlich **Google** aktivieren. Neue Google-Konten
   erhalten automatisch ein Firestore-Profil mit der Rolle `user`.
5. Erstelle unter **Firestore Database** eine Datenbank. Für Produktion sollte
   sie nicht dauerhaft im Testmodus laufen.
6. Installiere die Firebase CLI mit `npm install -g firebase-tools`, melde dich
   mit `firebase login` an und verknüpfe das Projekt mit `firebase use --add`.
7. Stelle die Regeln bereit:

   ```bash
   firebase deploy --only firestore:rules
   ```

Für Netlify oder Vercel müssen deren Domains später in Firebase unter
**Authentication > Settings > Authorized domains** eingetragen werden.

## App Check

Die Web-App initialisiert Firebase App Check mit reCAPTCHA Enterprise in
`assets/js/firebase.js`. Tokens werden automatisch erneuert. Nach dem
Veröffentlichen sollte zuerst unter **App Check > Messwerte** geprüft werden,
ob legitime Netlify-Anfragen als gültig erkannt werden. Erst danach sollte die
Erzwingung für Authentication und Cloud Firestore aktiviert werden.

## Firestore-Sammlungen

- `users`: `uid`, `email`, `username`, `usernameLower`, `role`
- `usernames`: reservierte, eindeutige Benutzernamen
- `movies`: Titel, Beschreibung, Bild-URL und Video-URL
- `series`: Titel, Beschreibung und Bild-URL
- `episodes`: Serie, Staffel, Folgennummer, Beschreibung und Video-URL
- `myList`: persönliche Listen pro `uid`
- `continueWatching`: Wiedergabefortschritt pro `uid`
- `ratings`: Sternebewertung pro `uid`, Inhaltstyp und Inhalt
- `metadata`: einmaliger Initialisierungsmarker

Beim ersten Aufruf des Adminbereichs wird nur dann eine Beispielserie angelegt,
wenn noch kein Initialisierungsmarker und keinerlei Katalogdaten existieren.
Der Marker bleibt nach Löschungen erhalten. Gelöschte Filme oder Serien werden
daher nicht automatisch wiederhergestellt. Es werden keine Standardfilme
angelegt.

## Admin `moritz` anlegen

Das Demo-Passwort `demo123` ist nur für Entwicklung gedacht und sollte vor
einer Veröffentlichung geändert werden.

1. Öffne **Firebase Console > Authentication > Users > Add user**.
2. Lege den Nutzer mit E-Mail `moritz@streamflix.demo` und Passwort
   `demo123` an. Kopiere danach seine Firebase-UID.
3. Lege in Firestore das Dokument `users/DEINE_UID` mit diesen Feldern an:

   ```text
   uid: DEINE_UID
   email: moritz@streamflix.demo
   username: moritz
   usernameLower: moritz
   role: admin
   ```

4. Lege zusätzlich das Dokument `usernames/moritz` mit dem Feld
   `uid: DEINE_UID` an.
5. Melde dich auf der Website mit `moritz@streamflix.demo` und `demo123` an.

Die Rolle wird ausschließlich aus `users/{uid}.role` gelesen. Ein normaler
Nutzer sieht keinen Admin-Link und wird beim direkten Aufruf von `admin.html`
zur Home-Seite umgeleitet. Die Firestore-Regeln blockieren Admin-Schreibzugriffe
zusätzlich serverseitig.

## Vollständige Benutzerlöschung

Ein Browser darf aus Sicherheitsgründen keine fremden Firebase-Auth-Konten
löschen. Dafür liegt in `functions/index.js` eine prüfende Callable Function.
Für die Bereitstellung von Cloud Functions verlangt Firebase üblicherweise ein
Projekt mit aktivierter Abrechnung, auch wenn die kostenlose Nutzungsschwelle
ausreichen kann.

```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

Ohne diese Function bleiben Rollenverwaltung, Katalog und alle übrigen
Funktionen nutzbar; nur das vollständige Löschen fremder Auth-Konten ist dann
nicht möglich.

## Lokal und in StackBlitz testen

```bash
npm install
npm run dev
```

Öffne anschließend die von Vite ausgegebene lokale URL. In StackBlitz kann das
Projekt als Vite-Projekt importiert werden. Trage dort ebenfalls die
Firebase-Konfiguration ein und starte `npm run dev`.

## Netlify

1. Repository mit Netlify verbinden.
2. Build-Befehl: `npm run build`
3. Veröffentlichungsverzeichnis: `dist`

Die Datei `netlify.toml` enthält diese Werte bereits.

## Vercel

1. Repository in Vercel importieren.
2. Framework Preset: Vite
3. Build-Befehl: `npm run build`
4. Output Directory: `dist`

Die Datei `vercel.json` enthält diese Werte bereits.

## Unterstützte Videos

Der Player akzeptiert direkte HTTP(S)-MP4-Links sowie Cloudinary-Video-URLs
mit `/video/upload/` oder `f_mp4`. YouTube-Seiten und Google-Drive-Vorschauen
werden bewusst nicht als MP4 behandelt. Bei Serien erscheint die Schaltfläche
**Nächste Folge** erst in den letzten zehn Sekunden und bleibt nach dem Ende
sichtbar. Bei Filmen wird sie nie angezeigt.

# Essensplaner – Einrichtung ohne Claude-Konto

Alle Dateien in diesem Ordner gehören zusammen:

| Datei | Wofür |
|---|---|
| `index.html` | Die App selbst |
| `supabase.js` | Verbindung zur Datenbank (muss neben `index.html` liegen) |
| `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Symbol und Name, wenn die App auf den Startbildschirm gelegt wird |
| `einrichtung.sql` | Einmalige Einrichtung der Datenbank |
| `edge-function/rezept-auslesen/index.ts` | Liest Rezepte aus Fotos und PDFs aus (Schritt 6, optional) |

Die Zugangsdaten deines Supabase-Projekts (Project URL und Publishable Key) sind bereits in `index.html` eingetragen.

---

## Schritt 1: Datenbank einrichten (ca. 2 Minuten)

1. Öffne dein Projekt auf supabase.com.
2. Links in der Seitenleiste: **SQL Editor** → **New query**.
3. Den gesamten Inhalt von `einrichtung.sql` einfügen und auf **Run** tippen.
4. Erwartet wird die Meldung „Success. No rows returned“. Das Skript darf man gefahrlos mehrmals ausführen.

## Schritt 2: Registrierung ausschalten (wichtig!)

Die App prüft nicht selbst, wer sich anmelden darf. Das macht Supabase. Damit sich nicht jeder, der den Link kennt, ein eigenes Konto anlegen kann, schaltest du die Registrierung ab:

1. **Authentication** → **Sign In / Providers** (je nach Version auch **Settings**).
2. **„Allow new users to sign up“** ausschalten und speichern.

Wenn die Registrierung noch erlaubt ist, blendet die App nach der Anmeldung einen gelben Warnhinweis ein.

## Schritt 3: Familienmitglieder anlegen

1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. E-Mail-Adresse und ein Passwort eintragen.
3. **„Auto Confirm User“** anhaken, sonst kann sich die Person nicht anmelden.
4. Für jede Person wiederholen (z. B. Tamara, Irene, …) und ihnen E-Mail und Passwort mitteilen.

Passwort vergessen? In derselben Liste das Konto öffnen und ein neues Passwort setzen.

## Schritt 4: App ins Internet stellen

Die Dateien müssen unter einer Internetadresse erreichbar sein. Am einfachsten geht das mit **GitHub Pages** (kostenlos):

1. Kostenloses Konto auf github.com anlegen und ein neues Repository erstellen (z. B. `essensplaner`).
2. **Add file → Upload files**, alle Dateien aus diesem Ordner hineinziehen und **Commit** tippen.
3. **Settings → Pages → Branch: main, Ordner: / (root)** → **Save**.
4. Nach etwa einer Minute steht die Adresse da, z. B. `https://dein-name.github.io/essensplaner/`.

Alternative ohne GitHub: **Cloudflare Pages** oder **Netlify** (jeweils kostenlos): Ordner hochladen, fertig.

## Schritt 5: Auf Handy und Tablet nutzen

- Adresse im Browser öffnen und mit dem Familien-Konto anmelden. Die Anmeldung bleibt gespeichert.
- **iPhone/iPad (Safari):** Teilen-Symbol → **Zum Home-Bildschirm**.
- **Android (Chrome):** Menü (⋮) → **Zum Startbildschirm hinzufügen** bzw. **App installieren**.

---

## Schritt 6 (optional): Rezepte automatisch auslesen

Mit diesem Schritt füllt Claude beim Hochladen eines Fotos, Screenshots oder PDFs Name, Portionen, Zutaten und Zubereitung automatisch aus. Ohne diesen Schritt funktioniert alles andere weiter, du trägst dann nur die Rezepte selbst ein.

Der Anthropic-Schlüssel liegt dabei sicher in Supabase und taucht nie in der App auf.

**6a) Anthropic-Schlüssel besorgen** (das ist ein anderes Konto als dein Claude-Chat)
1. Auf **console.anthropic.com** ein Konto anlegen und unter **Billing** etwas Guthaben aufladen (der Mindestbetrag liegt bei wenigen Euro).
2. Unter **Settings → Limits** am besten ein **monatliches Ausgabenlimit** setzen, z. B. 5 €.
3. Unter **API Keys → Create Key** einen Schlüssel erstellen und kopieren. Er beginnt mit `sk-ant-…`. Den Schlüssel niemals in einen Chat, eine E-Mail oder in die App-Dateien einfügen.

**6b) Schlüssel in Supabase hinterlegen**
1. Im Supabase-Projekt: **Edge Functions → Secrets** (oder *Project Settings → Edge Functions*).
2. **Add new secret**: Name `ANTHROPIC_API_KEY`, als Wert den Schlüssel einfügen, speichern.

**6c) Funktion anlegen**
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Als Name genau `rezept-auslesen` eingeben.
3. Den vorhandenen Beispielcode ersetzen durch den Inhalt von `edge-function/rezept-auslesen/index.ts` und **Deploy** tippen.
4. In den Einstellungen der Funktion **„Verify JWT“** ausschalten. Die Funktion prüft die Anmeldung selbst, und die Gateway-Prüfung macht bei neuen Supabase-Schlüsseln manchmal Ärger.

**Test:** In der App ein Rezept anlegen, ein Foto oder PDF hochladen. Nach etwa 10 bis 40 Sekunden stehen die Felder da. Bitte immer kurz prüfen, bevor du speicherst.

**Kosten:** Mit dem eingestellten Modell (`claude-opus-5-5`) kostet ein Rezept etwa 1 bis 3 Cent. Wer es noch günstiger will, legt als weiteres Secret `ANTHROPIC_MODEL` mit dem Wert `claude-haiku-5-5` an. Das ist deutlich billiger, liest aber bei schwierigen Vorlagen (Handschrift, krumme Fotos) etwas schlechter.

## Gut zu wissen

- **Gemeinsame Daten:** Änderungen erscheinen auf allen Geräten sofort. Zusätzlich lädt die App alle 60 Sekunden nach.
- **Keine Verbindung:** Zuletzt geladene Daten bleiben sichtbar. Änderungen ohne Verbindung werden nicht gespeichert. Die App zeigt dann „Speichern fehlgeschlagen“.
- **Kostenloses Supabase-Projekt:** Wird es **eine Woche lang gar nicht benutzt**, pausiert Supabase es. Im Dashboard gibt es dann einen Knopf „Restore project“, die Daten bleiben erhalten. Bei täglicher Nutzung passiert das nicht.
- **Speicher:** Das Gratis-Kontingent (500 MB Datenbank, 1 GB Dateien) reicht für eine Familie sehr lange.
- **Bewertungen:** Irene und Tamara bewerten wie bisher. Die App prüft nicht, wer gerade angemeldet ist.
- **Rezepte auslesen:** Siehe Schritt 6. Eine Datei, die schon angehängt ist, liest du jederzeit mit dem Knopf **„Rezept auslesen“** erneut aus. Felder, die du schon ausgefüllt hast, überschreibt das Auslesen nicht (nur die Portionen).
- **Datenschutz beim Auslesen:** Beim Auslesen wird die Datei an Anthropic geschickt. Lade nur Rezepte hoch, keine anderen Dokumente.
- **Sicherheit:** Der Publishable Key darf öffentlich sein. Er wirkt nur zusammen mit der Anmeldung und den Regeln aus `einrichtung.sql`. Den **Secret Key** (service_role) und das Datenbankpasswort niemals in diese Dateien schreiben.

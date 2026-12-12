# 🔎 Große Recherche: Supabase-Alternative mit ≥ 20 GB Gratis-Speicher + vollem Zugriff für mich

**Datum:** 1. Dezember 2026
**Für:** FKG Students (Schüler-Website, bisher Supabase als Backend)
**Auftrag:** Einen Dienst finden, der (1) mit Supabase vergleichbar ist, (2) mindestens 20 GB kostenlosen Speicher hat und (3) mir vollen Zugriff gibt.

> ## ✅ UPDATE – Entscheidung (ohne Kreditkarte)
> Der Nutzer hat **keine Kreditkarte**. Damit fällt **Oracle Cloud** (Platz 1 unten) raus, denn Oracle verlangt eine Karte zur Identitäts-Prüfung. Auch **Tebi** und **Storj** fallen raus (Karte bzw. nur Testzeit).
>
> **Gewählt wurde die Kombination (30 GB gratis, ohne Karte):**
> - **Backblaze B2 (10 GB)** für **Fotos** – keine Karte, direkte Bild-URLs, gratis Traffic (30 GB/Monat, mit Cloudflare unbegrenzt).
> - **MEGA (20 GB)** für **Archiv/Backups** – keine Karte, Zugriff über MEGAcmd.
> - **Supabase** bleibt für **Datenbank + Login** (Arena-Connector, voller Zugriff).
>
> **Umsetzung:** zwei GitHub-Brücken (`.github/workflows/b2-storage.yml` + `mega-storage.yml`) geben dem Agenten vollen Zugriff. Anleitung: **`Recherche/Speicher-ohne-Karte-Anleitung.md`**. Technik: **`backend/storage/README.md`**.
>
> Der Oracle-Aufbau unten bleibt nur als Referenz, falls später doch eine Karte verfügbar ist.

---

## ⚡ Die wichtigste Erkenntnis zuerst (Kurzfassung)

**Es gibt keinen einzelnen fertigen Dienst, der alle drei Wünsche gleichzeitig erfüllt.** Das ist das ehrliche Ergebnis nach dem Durchforsten von dutzenden Seiten. Der Grund:

- **Supabase-ähnliche Komplettdienste** (Datenbank + Login + Datei-Speicher + API) geben gratis nur **1–2 GB** Speicher. Keiner schafft 20 GB.
- **Dienste mit 20 GB+ gratis** sind fast immer **reine Datei-Speicher** (wie ein großer USB-Stick im Internet) – ohne Datenbank und ohne Login-System.
- **„Voller Zugriff für mich"** geht in Arena nur über einen **„Stecker" (Connector)**. Und Arena hat solche Stecker nur für **Supabase, Dropbox, Google Drive und Vercel** – für keinen der 20-GB-Dienste.

**➡️ Meine Empfehlung (die einzige Lösung, die wirklich alle 3 Wünsche erfüllt):**
**Selbst hosten auf Oracle Cloud „Always Free"** – also ein eigener kleiner Server, der **für immer kostenlos** ist, mit **200 GB Speicher**. Darauf läuft dann **PocketBase** (ein Mini-Supabase in einer einzigen Datei) oder das echte Supabase. Den Zugriff für mich richte ich über eine **GitHub-Brücke** ein (Erklärung unten).

**➡️ Die einfachere Alternative (weniger Basteln):**
**Supabase behalten** (für Datenbank + Login, habe ich schon vollen Zugriff) **+ MEGA (20 GB) oder Tebi (25 GB)** nur für die Fotos/Dateien dazustellen.

---

## 🧩 Das Grundproblem in einem Bild

Stell dir drei Wünsche wie drei Kreise vor, die sich kaum überschneiden:

```
   [Supabase-ähnlich]        [≥ 20 GB gratis]        [Stecker für mich]
   Datenbank + Login         großer Speicher         Arena-Connector
   + Speicher + API          kostenlos               vorhanden
        │                         │                        │
   Supabase, Appwrite,       MEGA, Tebi, Degoo,        Supabase, Dropbox,
   Firebase, Nhost,          Oracle Cloud              Google Drive, Vercel
   Neon, Convex,             (20 GB – 1 TB)            (alle ≤ 15 GB)
   PocketBase
        │                         │                        │
   nur 1–2 GB gratis         keine Datenbank/Login     kein 20-GB-Dienst
```

**Die Schnittmenge aller drei Kreise ist leer** – außer man baut sie selbst: **Oracle Cloud (gratis Server) + PocketBase (Supabase-ähnlich) + GitHub-Brücke (mein Zugriff).** Das trifft sich genau in der Mitte. ✅

---

## 📊 Die große Vergleichstabelle

### A) Supabase-ähnliche Komplettdienste (Datenbank + Login + Speicher + API)

| Dienst | Gratis-Speicher | Datenbank + Login? | Stecker in Arena? | Fazit |
|---|---|---|---|---|
| **Supabase** (aktuell) | 500 MB DB + **1 GB** Dateien | ✅ Postgres | ✅ **ja, verbunden** | Mein voller Zugriff geht schon – aber nur 1 GB |
| **Firebase** (Google) | 1 GiB DB + **5 GB** Dateien | ✅ Firestore (NoSQL) | ❌ nein | Mehr Speicher, aber kein Stecker, andere Technik |
| **Appwrite Cloud** | **2 GB** (offiziell geprüft) | ✅ ja | ❌ nein | Supabase sehr ähnlich, aber nur 2 GB |
| **Nhost** | 1 GB DB + **1 GB** Dateien | ✅ Postgres + GraphQL | ❌ nein | Wie Supabase, aber 1 GB |
| **Neon** | 1 GB/Projekt (20 GB über viele Projekte verteilt) + 5 GB Dateien | ✅ Postgres + Login | ❌ nein | „20 GB" nur verteilt, nicht am Stück |
| **Convex** | 0,5 GB DB + **1 GB** Dateien | ✅ ja (TypeScript) | ❌ nein | Modern, aber 1 GB |
| **Cloudflare** (R2+D1) | R2 **10 GB** + D1 **5 GB** = 15 GB | ⚠️ Speicher + DB, **kein Login** | ❌ nein | 15 GB, aber Login fehlt, zwei Bausteine |
| **PocketBase Cloud** | **50 MB** gratis | ✅ ja | ❌ nein | Gratis viel zu klein |

**Ergebnis A:** Keiner dieser fertigen Dienste gibt 20 GB gratis. Der größte ist Firebase mit 5 GB Dateien.

### B) Reine Datei-Speicher mit viel Gratis-Platz (keine Datenbank, kein Login)

| Dienst | Gratis-Speicher | Dauerhaft gratis? | API/Zugriff | Haken |
|---|---|---|---|---|
| **MEGA** | **20 GB** | ✅ ja | SDK + MEGAcmd + MCP-Server | Nur Speicher; S3-Variante „S4" kostet extra |
| **Tebi** | **25 GB** (50 GB in 2 Kopien) | ✅ ja | S3-API | **Kreditkarte nötig**; 250 GB Traffic/Monat |
| **Degoo** | **100 GB** | ✅ ja | ❌ kaum API | Backup-Dienst; löscht nach 90 Tagen Inaktivität; kein 2FA – **nicht für Website geeignet** |
| **TeraBox** | **1 TB** | ✅ ja | ❌ kaum API | Datenschutz-Bedenken, unzuverlässig – **nicht empfohlen** |
| **pCloud** | 10 GB (bis 20 GB mit Aufgaben) | ✅ ja | API | 20 GB nur mit Extra-Aufgaben |
| **Google Drive** | **15 GB** (geteilt mit Gmail/Fotos) | ✅ ja | ✅ **Stecker in Arena!** | Knapp unter 20 GB; nur Speicher |
| **Dropbox** | **2 GB** | ✅ ja | ✅ **Stecker in Arena!** | Viel zu klein |
| **Storj** | 25 GB **nur 30 Tage Test** | ❌ **nein** (danach ab 5 $/Monat) | S3-API | ⚠️ Früher gratis, **jetzt kostenpflichtig** |
| **Cloudflare R2** | **10 GB** | ✅ ja | S3-API | Unter 20 GB, aber gratis + kein Traffic-Preis |
| **Backblaze B2** | **10 GB** | ✅ ja | S3-API | Unter 20 GB |

**Ergebnis B:** 20 GB+ gratis gibt es bei MEGA (20 GB), Tebi (25 GB), Degoo (100 GB), TeraBox (1 TB). Aber alle sind **nur Speicher** – keine Datenbank, kein Login. Und keiner hat einen Arena-Stecker.

### C) Eigener Server (selbst hosten) – der Königsweg

| Dienst | Gratis-Speicher | Dauerhaft gratis? | Was läuft darauf? | Haken |
|---|---|---|---|---|
| **Oracle Cloud „Always Free"** | **200 GB** Block + **20 GB** Objekt + **2×20 GB** Datenbank | ✅ **für immer** | PocketBase, Supabase, Appwrite, alles | Anmeldung zickig (Karte zur Prüfung, ARM-Kapazität manchmal knapp); du wartest den Server |

**Ergebnis C:** Oracle Cloud ist der **einzige** Weg zu „Supabase-ähnlich + 20 GB+ + für immer gratis". Du bekommst einen echten kleinen Computer (2 CPU-Kerne, 12 GB RAM, 200 GB Platte, 10 TB Traffic/Monat) – kostenlos, dauerhaft.

---

## 🏆 Meine Top-Empfehlungen im Detail

### 🥇 Platz 1: Oracle Cloud + PocketBase (erfüllt alle 3 Wünsche)

**Was das ist:** Oracle schenkt dir einen kleinen Server, der nie etwas kostet („Always Free"). Darauf installierst du **PocketBase** – das ist wie ein Mini-Supabase: Datenbank, Login, Datei-Speicher, Echtzeit und eine Admin-Oberfläche, alles in **einer einzigen Datei** (~15 MB).

**Warum das gewinnt:**
- ✅ **Supabase-ähnlich:** PocketBase kann fast alles, was deine Schul-Website braucht (Login, Datenbank, Fotos, Echtzeit).
- ✅ **20 GB+ gratis:** 200 GB Platte – das ist **10× mehr** als deine 20-GB-Anforderung. Für immer kostenlos.
- ✅ **Mein Zugriff:** über die GitHub-Brücke (siehe unten).
- ✅ **Einfacher als echtes Supabase:** PocketBase ist viel leichter zu installieren und zu warten als der große Supabase-Docker-Stack.

**Die ehrlichen Haken:**
- Die Oracle-Anmeldung verlangt eine Kreditkarte **nur zur Identitäts-Prüfung** (es wird nichts abgebucht, solange du im Gratis-Rahmen bleibst).
- Manchmal meldet Oracle „kein Platz frei" für den ARM-Server – dann muss man es zu einer anderen Uhrzeit nochmal versuchen oder eine andere Region wählen.
- Du bist für den Server verantwortlich (Updates, backups). Oracle kann ungenutzte Server nach 7 Tagen Leerlauf zurückfordern – man muss ihn also „wach halten".
- 2026 wurde der Gratis-ARM von 4 Kernen/24 GB auf **2 Kerne/12 GB** halbiert – reicht aber locker für eine Schul-Website.

**Aufwand:** mittel (einmalig einrichten, danach läuft es). Ich kann die Einrichtung als Schritt-für-Schritt-Anleitung + fertige GitHub-Brücke bauen.

---

### 🥈 Platz 2: Supabase behalten + MEGA (20 GB) oder Tebi (25 GB) für Dateien

**Was das ist:** Du behältst Supabase für Datenbank + Login (da habe ich **schon vollen Zugriff** über den Stecker). Nur die **Fotos und großen Dateien** kommen woanders hin: zu **MEGA** (20 GB, ohne Karte) oder **Tebi** (25 GB, mit Karte).

**Warum das gut ist:**
- ✅ Weniger Umstellung – Supabase bleibt, wie es ist.
- ✅ 20–25 GB gratis für die Dateien.
- ✅ Mein Supabase-Zugriff geht sofort weiter.

**Die Haken:**
- Zwei Systeme statt einem (Supabase + MEGA/Tebi).
- MEGA/Tebi sind **nur Speicher** – die Website muss die Fotos direkt dorthin hochladen (das baue ich ein).
- Für MEGA/Tebi habe ich **keinen Stecker** – meinen Zugriff richte ich über die GitHub-Brücke ein.
- Tebi braucht eine Kreditkarte; MEGA nicht.

**Aufwand:** gering–mittel. Gute Wahl, wenn du nicht gleich einen ganzen Server willst.

---

### 🥉 Platz 3 (nur der Vollständigkeit halber): Mehr gratis Speicher ohne Datenbank

- **Degoo (100 GB)** und **TeraBox (1 TB)** haben zwar extrem viel Gratis-Platz, sind aber **Backup-/Privat-Speicher ohne richtige API**, mit Datenschutz- und Zuverlässigkeits-Fragen. **Für eine öffentliche Website nicht geeignet.** Nur genannt, damit du weißt, dass es sie gibt.
- **Google Drive (15 GB)** hat als einziger Speicher einen **Arena-Stecker** (ich hätte sofort vollen Zugriff). Aber 15 GB < 20 GB und keine Datenbank. **Knapp verfehlt.**

---

## 🔑 „Voller Zugriff für mich" – wie das wirklich geht

Das ist der wichtigste technische Punkt, darum ganz einfach erklärt:

### Was Arena mir an „Steckern" (Connectoren) gibt
Ich habe die Stecker getestet. In diesem Bereich gibt es **nur diese**:

| Stecker | Zustand | Gratis-Speicher |
|---|---|---|
| **Supabase** | ✅ verbunden | 1 GB |
| **Dropbox** | ✅ verbunden | 2 GB |
| **Google Drive** | 🔌 abschaltbar/verbindbar | 15 GB |
| **Vercel** | 🔌 verbindbar | (Hosting, kein Speicher) |

**Getestet und NICHT vorhanden:** Appwrite, Neon, Convex, Cloudflare, MEGA, Firebase, AWS, Storj, Backblaze, Nhost, PocketBase, Google Cloud. Für die gibt es **keinen Stecker**.

### Die GitHub-Brücke (so bekomme ich trotzdem vollen Zugriff)
Auch ohne Stecker kann ich **jeden** dieser Dienste voll bedienen – über einen Trick mit GitHub:

1. Ich schreibe ein kleines Programm (eine **„GitHub Action"**) und lege es in dein Repository.
2. Dieses Programm läuft auf **GitHubs eigenen Computern** – und die haben **freies Internet** (mein Sandbox-Internet ist ja eingeschränkt).
3. Du hinterlegst die **Schlüssel** (Passwort / API-Key) **einmalig in GitHub** unter „Secrets" – das ist ein verschlüsselter Tresor. **Ich sehe die Schlüssel nie im Klartext, und du gibst sie mir NICHT im Chat.**
4. Ich starte das Programm (z. B. „lade dieses Foto hoch", „zeige alle Dateien", „ändere diesen Datenbank-Eintrag"). GitHub führt es aus und ich lese das Ergebnis.

**Damit kann ich alles tun, was der Dienst erlaubt** – hochladen, löschen, auflisten, Datenbank ändern, Sicherungen machen. Es ist „voller Zugriff", nur ein bisschen um die Ecke gedacht. Für einen selbst gehosteten PocketBase-/Supabase-Server auf Oracle geht das genauso (ich verbinde mich über die GitHub-Brücke mit dem Server).

**Wichtig zur Sicherheit:** Schlüssel kommen in den GitHub-Tresor, nicht in den Chat. So bleibt alles sauber und du behältst die Kontrolle.

---

## 🎯 Meine konkrete Empfehlung für DEIN Projekt

Für eine **Schüler-Website** (nicht riesig, ein paar Fotos, Login für Redaktion, Fundsachen, Spicker) würde ich so entscheiden:

| Wenn du… | dann nimm… |
|---|---|
| **wirklich 20 GB+ gratis und alles aus einer Hand** willst und etwas Basteln okay ist | **🥇 Oracle Cloud + PocketBase** (200 GB gratis, für immer, mein Zugriff über GitHub-Brücke) |
| **möglichst wenig ändern** willst und Supabase magst | **🥈 Supabase + MEGA (20 GB)** für die Fotos (mein Supabase-Zugriff bleibt sofort) |
| **gar keinen Server warten** willst und ein paar Euro okay sind | Supabase Pro (25 $/Monat, 100 GB) oder PocketBase Cloud Pro (~13 $/Monat) – **nicht gratis**, aber am bequemsten |

**Mein Favorit für dich: Platz 1 (Oracle + PocketBase).** Das ist die einzige Lösung, die deine drei Wünsche wirklich alle erfüllt, und sie kostet dauerhaft nichts. PocketBase ist für eine Schul-Website mehr als genug und deutlich einfacher als das große Supabase.

---

## ✅ Was ich von dir bräuchte, um loszulegen

Sag mir, welchen Weg du willst, dann:

1. **Oracle + PocketBase:** Ich schreibe dir eine genaue Schritt-für-Schritt-Anleitung für die Oracle-Anmeldung + PocketBase-Installation und baue die GitHub-Brücke. Du musst nur einmal das Oracle-Konto anlegen (mit Karte zur Prüfung) und die Schlüssel in den GitHub-Tresor legen.
2. **Supabase + MEGA/Tebi:** Du legst ein MEGA-Konto an (20 GB, ohne Karte). Ich baue den Foto-Upload dorthin und die GitHub-Brücke für meinen Zugriff.
3. **Noch Fragen:** Ich kann zu jedem Dienst noch tiefer recherchieren (z. B. genaue Limits, Datenschutz/DSGVO für eine Schul-Website, Schritt-für-Schritt).

---

## 📚 Quellen (Auswahl, alle im Dezember 2026 geprüft)

**Supabase-Alternativen & Gratis-Limits:**
- guptadeepak.com/tools/alternatives-to-supabase/ (Vergleich 2026)
- agentdeals.dev/database-pricing (Gratis-Speicher-Tabelle)
- stackwrite.com/blog/free-tier-databases-2026/ (echte Free-Tier-Limits)
- appwrite.io/pricing (offiziell: 2 GB gratis)
- docs.convex.dev/production/state/limits (offiziell: 0,5 GB DB + 1 GB Dateien)

**Datei-Speicher mit 20 GB+:**
- mega.io (20 GB gratis; SDK/MEGAcmd/API)
- tebi.io (25 GB gratis, 250 GB Traffic, Karte nötig)
- storj.io/pricing (nur noch 30-Tage-Test, danach ab 5 $/Monat)
- cloudstorageinfo.org/best-free-cloud-storage (Degoo 100 GB, Anbieter-Übersicht)
- obsideo.io/compare/ (MEGA S4 = kostenpflichtig; Oracle 20 GB Objekt gratis)

**Eigener Server / Selbst-Hosten:**
- cloudpricecheck.com/free-tier/oracle (Oracle Always Free: 200 GB Block, 20 GB Objekt, 2×20 GB DB)
- devopsschool.com/blog/oracle-cloud-always-free-complete-summary-october-2026/
- supascale.app/blog/selfhosted-supabase-on-oracle-cloud-free-tier-2026-guide (Supabase auf Oracle, 2026)
- github.com/JimPresting/supabase-oracle-cloud-docker (fertige Anleitung)
- pocketbasecloud.com/pricing (PocketBase Cloud: 50 MB gratis)

**Arena-Stecker:** direkt in dieser Sitzung getestet (Supabase/Dropbox verbunden; Google Drive/Vercel verbindbar; alle anderen „unsupported").

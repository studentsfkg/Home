# 🗂️ Anleitung: 30 GB Gratis-Speicher OHNE Kreditkarte (B2 + MEGA)

**Ziel:** Viel kostenloser Speicher für deine Schul-Website – **ganz ohne Kreditkarte**:
- **Backblaze B2 (10 GB)** → für **Fotos** (schnell, sichere Bild-Links)
- **MEGA (20 GB)** → für **Archiv & Backups** (großer Tresor)
- **Supabase** bleibt für **Datenbank + Login** (hast du schon, habe ich vollen Zugriff)

**Aufteilung:** DU legst 2 kostenlose Konten an und hinterlegst die Schlüssel im GitHub-Tresor. ICH richte den Rest ein und verwalte alles.

---

## 🗺️ Überblick

```
DU:  1. B2-Konto + Bucket + Schlüssel  →  2. MEGA-Konto  →  3. GitHub-Secrets  →  4. PR mergen
ICH: 5. Brücken testen  →  6. Foto-Speicher einrichten  →  7. Uploads + Verwaltung
```

---

## ✅ Teil 1 – Was DU tun musst

### Schritt 1: Backblaze B2 (für Fotos) – ohne Karte
1. Geh auf **https://www.backblaze.com/sign-up/cloud-storage** → E-Mail + Passwort → Konto anlegen. **Keine Kreditkarte nötig.** Bestätige die E-Mail.
2. Im B2-Dashboard: links **„Buckets" → „Create a Bucket"**:
   - **Bucket Unique Name:** **`fkg-students-fotos`** (muss weltweit einmalig sein – falls vergeben, häng eine Zahl an, z. B. `fkg-students-fotos-2`)
   - **Files in Bucket:** ⚠️ **Private** (NICHT Public! „Public" verlangt eine Karte/kleine Gebühr. „Private" ist gratis ohne Karte – ich zeige die Fotos später über sichere Links.)
   - **Object Lock:** **Disable** (aus)
   - **Default Encryption:** ruhig auf Standard lassen (oder Disable – egal)
   - → **„Create a Bucket"** klicken.
3. **Notier dir** (steht auf der Bucket-Seite):
   - den **Endpoint** (z. B. `s3.us-west-004.backblazeb2.com`)
   - den **„Friendly URL"-Host** (z. B. `f004.backblazeb2.com`)
4. Links **„Application Keys" → „Add a New Application Key"**:
   - **Name of Key:** `fkg-agent`
   - **Allow Access to Bucket(s):** deinen Bucket **`fkg-students-fotos`** auswählen (nicht „All")
   - **Allow List All Bucket Names:** ✅ ankreuzen (nötig, damit die Brücke den Bucket auflisten kann)
   - **Type of Access:** **Read and Write**
   - **File name prefix** und **Duration:** leer lassen
   - **„Create New Key"** → ⚠️ **notier `keyID` UND `applicationKey`** (der `applicationKey` wird **nur einmal** angezeigt – sofort kopieren!).
   - Falls vorher nach einem **„Master Application Key"** gefragt wird: einmal „Generate New Master Application Key" klicken, dann den normalen Key wie oben anlegen.
5. **CORS** (damit die Website die Bilder laden darf): Beim Bucket unter **„CORS Rules"** → „Share everything in this bucket with this one origin" → **`https://fkgstudents.dpdns.org`** eintragen.

### Schritt 2: MEGA (für Archiv/Backups) – ohne Karte
1. Geh auf **https://mega.io** und klick **„Sign up"** (oder „Sign up for 20 GB free storage").
2. Trag ein: **Vorname, Nachname, E-Mail, Passwort** (starkes Passwort wählen!).
3. Setz die **zwei Häkchen** („Ich verstehe, dass ich bei Passwort-Verlust meine Daten verliere" + „Ich akzeptiere die Nutzungsbedingungen").
4. Klick **„Sign up"**.
5. Öffne dein **E-Mail-Postfach** → Mail von MEGA → auf **„Activate account"** klicken.
6. Zurück bei MEGA: **E-Mail + Passwort nochmal eingeben** → **„Confirm your account"**.
7. ⚠️ Jetzt kommt die Plan-Auswahl: Wähl unten **„Free" / „Get started for free"** (NICHT einen bezahlten Plan!). **Keine Karte nötig.**
8. MEGA zeigt dir einen **Recovery Key** (Rettungs-Schlüssel) → **sicher speichern** (z. B. Notiz/Datei). Damit kannst du dein Konto wiederherstellen, falls du das Passwort vergisst.
9. Fertig – du hast **20 GB gratis**.
   - 💡 Für dieses Archiv-Konto am besten **keine Zwei-Faktor-Anmeldung (2FA)** einschalten, damit sich meine Brücke automatisch anmelden kann. Falls du doch 2FA willst: sag mir Bescheid, ich baue eine automatische Code-Erzeugung ein.
   - 🔑 **E-Mail + Passwort** gut merken – die kommen später in den GitHub-Tresor (nicht in den Chat!).

### Schritt 3: Schlüssel in den GitHub-Tresor 🔒
**Nur hier rein, NIEMALS in den Chat!**
1. Öffne direkt: **https://github.com/studentsfkg/Home/settings/secrets/actions**
   (oder im Repo: **Settings → Secrets and variables → Actions**).
2. Klick **„New repository secret"**.
3. Bei **Name** den Namen aus der Tabelle unten eintragen, bei **Secret** den Wert → **„Add secret"**.
4. Das für **alle 5** wiederholen (jedes Mal „New repository secret").

| Name | Wert |
|---|---|
| `B2_KEY_ID` | die `keyID` von Backblaze |
| `B2_APP_KEY` | der `applicationKey` von Backblaze |
| `B2_BUCKET` | dein Bucket-Name (z. B. `fkg-students-fotos`) |
| `MEGA_EMAIL` | deine MEGA-E-Mail |
| `MEGA_PASSWORD` | dein MEGA-Passwort |

*(Optional, nur falls du MEGA-2FA einschaltest: `MEGA_2FA` – sag mir dann Bescheid.)*

### Schritt 4: Diesen PR mergen (einmalig)
Damit ich die Brücken starten darf, müssen die Workflow-Dateien auf `main` liegen (GitHub-Regel):
- Öffne den Pull Request und klick **„Merge"**.

**Dann sag mir: „Konten sind fertig, Secrets drin, PR gemergt."** 🎉

---

## 🤖 Teil 2 – Was ICH dann mache

1. Ich teste beide Brücken: `ls` (B2) und `df` (MEGA) – und sage dir, ob alles verbunden ist und wie viel Platz frei ist.
2. Ich richte den **Foto-Speicher** ein und baue den **Upload-Weg** für die Website (Fundsachen-Fotos, Spicker-Bilder). Dafür nutze ich eine kleine Supabase-Funktion, damit die Schlüssel sicher auf dem Server bleiben.
3. Danach verwalte ich alles: Fotos hochladen/löschen, Backups nach MEGA, aufräumen, Updates.

---

## 🌐 Optional: Cloudflare für unbegrenzten Gratis-Traffic
- **Ohne Cloudflare:** B2 erlaubt **30 GB Downloads pro Monat gratis** (10 GB Speicher × 3). Für eine Schul-Website ist das locker genug. Du kannst also **sofort starten, ganz ohne Cloudflare**.
- **Mit Cloudflare (später):** unbegrenzt gratis Traffic + eine schönere Bild-Adresse wie `fotos.fkgstudents.dpdns.org`. Dafür müsste deine Domain-DNS zu Cloudflare umziehen. Das können wir später machen, wenn nötig.

## 💶 Kosten & Sicherheit
- **0 €**, dauerhaft. B2: 10 GB immer gratis, keine Karte. MEGA: 20 GB gratis, keine Karte. Supabase:免费-Rahmen.
- Schlüssel nur im **GitHub-Tresor** (verschlüsselt), nie im Chat, nie im Repo.
- Der B2-Schlüssel ist **nur auf den Foto-Bucket beschränkt** – mehr kann er nicht.

## 🆘 Wenn etwas hakt
Sag mir, wo es klemmt (z. B. „Bucket-Name vergeben", „finde den applicationKey nicht", „Secrets wo?"). Ich führe dich durch.

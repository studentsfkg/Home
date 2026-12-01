# 🛠️ Anleitung: Dein eigener Gratis-Server mit PocketBase (Oracle Cloud)

**Ziel:** Ein eigener kleiner Server, der **für immer 0 €** kostet, mit **200 GB Speicher** – darauf läuft PocketBase (dein neues „Supabase"). Danach habe ich vollen Zugriff und kann alles für dich verwalten.

**Die Aufteilung:** Ein paar Schritte musst **DU** machen (Konto anlegen, Server klicken, Schlüssel hinterlegen). Den ganzen Rest – Installation, Einrichtung, Verwaltung – mache **ICH** automatisch. Du musst nichts installieren und keine Befehle tippen.

---

## 🗺️ Der Überblick

```
DU:  1. Oracle-Konto → 2. Server → 3. Ports → 4. Domain → 5. GitHub-Secrets → 6. PR mergen
ICH: 7. Setup starten → 8. Prüfen ob alles läuft → 9. Verwalten (Backups, Updates, Dateien…)
```

Danach hast du: **https://api.fkgstudents.dpdns.org** = dein PocketBase (Admin-Oberfläche + API + Datei-Speicher).

---

## ✅ Teil 1 – Was DU tun musst

### Schritt 1: Oracle-Konto anlegen (einmalig)
1. Geh auf **https://www.oracle.com/cloud/free/** und klick **„Start for free"**.
2. Melde dich an (E-Mail, Name, Land). Du brauchst eine **Kreditkarte oder Debitkarte** – nur zur **Identitäts-Prüfung**. Es wird **nichts abgebucht**, solange du im „Always Free"-Rahmen bleibst (das tun wir).
3. Wähle als **Heimatregion** am besten **„Germany Central (Frankfurt)"** oder **„Netherlands Northwest (Amsterdam)"** – nah an dir, gut für Datenschutz.
4. Bestätige die E-Mail. Du landest in der **Oracle Cloud Console** (das Steuerpult).

> 💡 Keine Karte? Dann sag mir Bescheid – dann nehmen wir stattdessen **Nummer 2 (Supabase + MEGA)**, das geht ohne Karte.

### Schritt 2: Den Server (VM) erstellen
1. In der Console: Menü ☰ oben links → **Compute → Instances** → **„Create instance"**.
2. **Name:** `pocketbase`
3. **Image:** Klick „Change image" → **Canonical Ubuntu** → **Ubuntu 24.04** (oder 22.04) → übernehmen.
4. **Shape:** Klick „Change shape" → **Ampere** (ARM) → **VM.Standard.A1.Flex** → stell **2 OCPUs** und **12 GB RAM** ein. (Das ist der Gratis-Rahmen.)
   - ⚠️ Falls „Out of host capacity" erscheint: Versuch es später nochmal oder wähle oben eine andere „Availability domain". Das ist normal und kostenlos.
5. **Networking:** Lass „Create new virtual cloud network" + „Assign a public IPv4 address" **an** (Standard).
6. **SSH keys:** Wähl **„Generate a key pair for me"** → klick **„Save private key"** (lädt eine `.key`-Datei herunter) **und** „Save public key". **Bewahr die private `.key`-Datei gut auf** – die brauchen wir gleich.
7. **Boot volume:** Lass den Standard (47 GB) – das reicht locker für 20 GB+ Dateien. (Optional auf 100 GB erhöhen, bleibt gratis.)
8. Klick **„Create"**. Warte 1–2 Minuten, bis der Status **„Running"** (grün) ist.
9. **Notier die „Public IP address"** (z. B. `123.45.67.89`) – die steht auf der Server-Seite.

### Schritt 3: Ports öffnen (die Oracle-Firewall)
Oracle hat eine eigene Firewall. Wir müssen **Port 80 und 443** freigeben (Port 22 für SSH ist schon offen):
1. Auf der Server-Seite: Klick unter „Primary VNIC" auf das **Subnet** (z. B. `subnet-...`).
2. Klick auf die **Security List** (z. B. „Default Security List for …").
3. **„Add Ingress Rules"** → eintragen:
   - Source CIDR: `0.0.0.0/0` · IP Protocol: **TCP** · Destination Port Range: `80` → „Add"
   - Nochmal: Source `0.0.0.0/0` · TCP · Port `443` → „Add"
4. Fertig. (Die zweite Firewall im Server öffne ich automatisch.)

### Schritt 4: Domain einrichten (damit HTTPS geht)
Damit deine Website (https) mit dem Server reden darf, braucht er eine eigene Adresse mit HTTPS:
1. Geh zu dem Dienst, wo du **`fkgstudents.dpdns.org`** verwaltest (dpdns.org).
2. Leg einen neuen **A-Record** an: Name **`api`** → Ziel **deine Public IP** (aus Schritt 2).
   - Ergebnis: **`api.fkgstudents.dpdns.org`** zeigt auf deinen Server.
3. Warte ein paar Minuten, bis das weltweit aktiv ist.

> 💡 Falls du dort keine Unterdomain anlegen kannst: Nimm stattdessen **`DEINE-IP.sslip.io`** (also z. B. `123.45.67.89.sslip.io`). Das geht ohne DNS-Einrichtung und bekommt auch ein HTTPS-Zertifikat. Sag mir dann einfach diese Adresse.

### Schritt 5: Schlüssel in den GitHub-Tresor legen 🔒
**Wichtig:** Die Schlüssel kommen **NUR hier rein, niemals in den Chat!**
1. Geh in deinem GitHub-Repo auf **Settings → Secrets and variables → Actions**.
2. Klick **„New repository secret"** und leg diese **6 Geheimnisse** an (Name genau so schreiben):

| Name | Wert |
|---|---|
| `PB_SSH_HOST` | deine Public IP (z. B. `123.45.67.89`) |
| `PB_SSH_USER` | `ubuntu` |
| `PB_SSH_KEY` | der **ganze Inhalt** der privaten `.key`-Datei (mit `-----BEGIN…` bis `-----END…`) |
| `PB_DOMAIN` | `api.fkgstudents.dpdns.org` (oder deine sslip.io-Adresse) |
| `PB_ADMIN_EMAIL` | deine E-Mail, z. B. `kontakt@owner.fkgstudents.dpdns.org` |
| `PB_ADMIN_PASSWORD` | ein **starkes Passwort**, das du dir ausdenkst (damit loggst du dich später in PocketBase ein) |

3. Speichern.

### Schritt 6: Diesen PR mergen (einmalig)
Damit ich die Brücke starten darf, muss die Workflow-Datei einmal auf dem `main`-Zweig liegen (GitHub-Regel). Das ist ein **einmaliger** Klick:
1. Öffne den Pull Request zu diesem Branch und klick **„Merge"** (so wie du es immer machst).
2. Dadurch landet `.github/workflows/pocketbase.yml` auf `main` – danach ist die Brücke startbereit.

**Jetzt sag mir einfach: „Secrets sind drin und PR ist gemergt."** 🎉

---

## 🤖 Teil 2 – Was ICH dann automatisch mache

Sobald du „Secrets sind drin und PR ist gemergt" sagst:
1. Ich starte die **GitHub-Brücke** mit der Aktion **`setup`**. Das installiert Docker, öffnet die Server-Firewall, startet PocketBase + Caddy und legt deinen Admin-Account an.
2. Ich prüfe mit **`status`**, ob alles läuft und wie viel Speicher frei ist.
3. Ich gebe dir Bescheid: **„Dein PocketBase ist live unter https://api.fkgstudents.dpdns.org/_/"** – dort kannst du dich mit deiner Admin-E-Mail + Passwort einloggen.

Danach kann ich jederzeit für dich:
- **Dateien hochladen/verwalten** (Fotos für Fundsachen, Spicker-Bilder…)
- **Datenbank-Einträge** anlegen/ändern/löschen
- **Backups** machen (`backup`), **Updates** einspielen (`update`), **Logs** anschauen (`logs`)
- volle Kontrolle über den Server (`shell`)

---

## 💶 Kosten & Sicherheit

- **Kosten: 0 €**, dauerhaft. Oracle „Always Free" läuft ohne Ablaufdatum. Solange wir im Rahmen bleiben (2 ARM-Kerne, 12 GB RAM, 200 GB Platte, 10 TB Traffic/Monat), wird nichts abgebucht.
- **Deine Schlüssel** liegen verschlüsselt im GitHub-Tresor. Ich sehe sie nie im Klartext und du gibst sie mir nicht im Chat.
- **HTTPS** kommt automatisch (Caddy holt sich ein Let's-Encrypt-Zertifikat).
- **Datenschutz:** Server in Frankfurt/Amsterdam = EU. Gut für eine Schul-Website. (Wir behalten den „inoffizielles Schülerprojekt"-Hinweis.)

## ⚠️ Ehrliche Hinweise
- Oracle kann den Gratis-ARM-Server manchmal als „voll" melden – dann einfach später nochmal versuchen.
- Oracle fordert ungenutzte Server nach ~7 Tagen Leerlauf zurück. Da unsere Website regelmäßig Zugriffe hat, bleibt er wach. Zur Sicherheit kann ich einen kleinen „Weckruf" einrichten.
- Du bist offiziell der Eigentümer des Servers. Ich kümmere mich um die Technik, aber die Konto-Hoheit liegt bei dir.

---

## 🆘 Wenn etwas hakt
Sag mir einfach, wo es klemmt (z. B. „Oracle sagt out of capacity", „DNS geht nicht", „ich finde die Secrets nicht"). Ich führe dich durch – oder wir wechseln zu **Nummer 2 (Supabase + MEGA)**, ganz ohne Server.

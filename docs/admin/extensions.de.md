# Erweiterungen

Der **Extension Store** (Admin → Erweiterungen) installiert Erweiterungen, die Turbo EA Funktionen hinzufügen — zusätzliche Metamodell-Inhalte, Integrationen, Hintergrundjobs und sogar neue Seiten — ohne den Turbo-EA-Kern zu verändern („Clean Core“-Prinzip).

Erweiterungen lassen sich auf zwei Wegen installieren: **mit einem Klick aus dem integrierten Store** (sofern die Instanz Internetzugang hat) oder durch **direktes Hochladen der Datei**. Eine Erweiterung ist ein signiertes `.teax`-Paket. Der dateibasierte Weg benötigt weder Store-Konto noch ausgehende Verbindung, sodass der gesamte Ablauf identisch auf **abgeschotteten (air-gapped)** Instanzen funktioniert.

Die Seite hat zwei Tabs: **Store** durchsucht den Erweiterungskatalog des Anbieters mit Ein-Klick-Installation, gefolgt vom Abschnitt **Community**, und **Installiert** verwaltet das Installierte, installiert aus Dateien und enthält eine Lizenz, falls Sie eine haben. Im Tab Installiert trägt eine Erweiterung, die nicht aus dem Store stammt, einen Chip, der ihre Herkunft nennt: **Selbst gebaut**, **Drittanbieter · *Publisher*** oder **Community · *Publisher***.

Die Erweiterungen im Store werden **von Turbo EA erstellt und signiert und sind kostenlos**: Sie werden ohne Lizenz installiert und ausgeführt. Eine Lizenz, eine signierte Textdatei, wird nur für eine verkaufte Erweiterung benötigt. Für diesen Fall bleibt die Lizenzverwaltung im Produkt; die Seite zeigt Lizenzhinweise nur, wenn etwas auf Ihrer Instanz eine Lizenz braucht.

Sie können auch **eine eigene Erweiterung bauen**, signiert mit Ihrem eigenen Schlüssel, auf eigenes Risiko. Siehe [Selbst gebaute Erweiterungen](#self-built-extensions).

Andere Turbo-EA-Nutzer teilen selbst gebaute Erweiterungen in der **Community-Bibliothek**, die in einem Abschnitt **Community** des Store-Tabs aufgelistet ist. Turbo EA erstellt oder prüft sie nicht, und Sie installieren sie auf eigenes Risiko. Siehe [Community-Bibliothek](#community-library).

## Anleitungen zu den einzelnen Erweiterungen

Zu jeder im Store veröffentlichten Erweiterung gibt es eine eigene Anleitung — was sie leistet, wie sie eingerichtet wird und wie man sie im Alltag nutzt. Siehe [Erweiterungen](../extensions/index.md).

## So funktioniert das Vertrauensmodell

Zwei unabhängige Prüfungen schützen Ihre Instanz:

1. **Herkunft (Signatur).** Jedes Paket trägt eine Ed25519-Signatur. Turbo EA prüft sie beim Hochladen *und erneut bei jedem Backend-Start*. Jede Erweiterung stammt aus einer von vier Herkünften, und jede Herkunft hat ihren eigenen Signierer und ihre eigene Form des Erweiterungsschlüssels:

    | Herkunft | Signiert von | Erweiterungsschlüssel |
    |---|---|---|
    | **Store** | den in Turbo EA eingebauten Anbieter-Schlüsseln | keine der folgenden Formen |
    | **Selbst gebaut** | einem Betreiber-Schlüssel aus der Backend-Einstellung `EXTENSION_LOCAL_PUBLIC_KEYS` (leer, solange Sie sie nicht füllen) | beginnt mit `local-` und enthält kein `--` |
    | **Drittanbieter** (eine vollständige Erweiterung aus der [Community-Bibliothek](#community-library)) | dem Schlüssel ihres Autors, sobald Sie auf dieser Seite oder auf dem Server [diesem Publisher vertrauen](#trusting-a-publisher) | `local-<publisher>--<name>` |
    | **Community** (ein reines Datenpaket aus der Community-Bibliothek) | dem Schlüssel der Community-Bibliothek, der in die Turbo-EA-Versionen eingebaut ist, die reine Datenpakete anbieten | `community-<publisher>--<name>` |

    Der Schlüssel der Erweiterung muss in beide Richtungen zum Signierer passen: Ein Schlüssel einer Form wird von jedem anderen Signierer abgelehnt. Der Schlüssel eines Publishers signiert nur die Erweiterungen dieses Publishers, Ihre eigenen Betreiber-Schlüssel signieren nie eine davon, und der Schlüssel der Community-Bibliothek signiert ausschließlich reine Datenpakete. Unsignierte oder manipulierte Pakete, Pakete, die mit einem anderen Schlüssel signiert wurden, und Pakete, die diese Regel verletzen, werden abgelehnt. Eine installierte Erweiterung ist genau das, was ihr Signierer gebaut hat.
2. **Aktivierung (Lizenz), für eine kostenpflichtige Erweiterung.** Eine kostenlose Erweiterung, wozu jede selbst gebaute, jede Drittanbieter- und jede Community-Erweiterung zählt, läuft, sobald sie installiert ist. Eine verkaufte Erweiterung läuft nur, solange eine signierte Lizenzdatei eine gültige Berechtigung für sie enthält. Jede Berechtigung hat ein eigenes Ablaufdatum. Lizenzen sind **an Ihre Instanz-ID gebunden**: Eine für eine andere Instanz ausgestellte Lizenz wird abgelehnt. Nur die Anbieter-Schlüssel können eine Lizenz signieren: Betreiber-Schlüssel, Publisher-Schlüssel und der Schlüssel der Community-Bibliothek können das nie.

   Die eingefügte Lizenzdatei wird mit dem `SECRET_KEY` Ihrer Instanz verschlüsselt gespeichert. Wenn Sie `SECRET_KEY` rotieren oder eine Datenbanksicherung auf einem Host mit einem anderen Schlüssel wiederherstellen, zeigt jede kostenpflichtige Erweiterung *Die gespeicherte Lizenz konnte nicht entschlüsselt werden* und pausiert, bis Sie ihre Lizenzdatei erneut einfügen; Erweiterungsdaten werden dabei nicht angetastet.

Wo diese Seite sagt, dass eine Erweiterung *lizenziert* sein muss, ist gemeint, dass sie eine gültige Berechtigung hat. Eine kostenlose, selbst gebaute, Drittanbieter- oder Community-Erweiterung hat immer eine; eine kostenpflichtige hat eine, solange ihre Lizenz aktuell ist oder in der Kulanzfrist liegt.

## Kostenlose Erweiterungen

Eine **kostenlose** Erweiterung benötigt überhaupt keine Lizenz. Sie wird sofort installiert und ausgeführt: Es gibt keinen Kaufschritt und keine einzufügende Lizenzdatei. Die Aktionen **Kaufen** und **Erneuern** sind für sie ausgeblendet. Ein **Kostenlos**-Label kennzeichnet sie auf den Tabs „Store“ und „Installiert“ nur, solange etwas auf Ihrer Instanz oder im Store eine Lizenz benötigt; sind alle Erweiterungen kostenlos, würde ein Label an jeder nichts aussagen, daher wird keines angezeigt. Die Signaturprüfung gilt weiterhin genauso wie bei kostenpflichtigen Erweiterungen, sodass die Herkunft in jedem Fall garantiert ist. Da sie keine Berechtigung benötigen, laufen kostenlose Erweiterungen nie ab und treten nie in eine Kulanzfrist ein.

Die Erweiterungen im Store sind ab einer bestimmten Version kostenlos. Eine ältere Version, die Sie mit einer Lizenz installiert haben, benötigt diese Lizenz weiterhin, bis Sie auf eine kostenlose Version aktualisieren; die Seite jeder Erweiterung unter [Erweiterungen](../extensions/index.md) nennt die Version. Eine [selbst gebaute Erweiterung](#self-built-extensions) ist immer kostenlos.

## Selbst gebaute Erweiterungen {: #self-built-extensions }

Ihre Organisation kann eine Erweiterung für ihre eigene Turbo-EA-Instanz bauen und mit einem eigenen Schlüssel signieren. Turbo EA ist daran nicht beteiligt: Sie bauen, signieren und installieren sie selbst. Die Ingenieurin oder der Ingenieur, die sie baut, folgt dem [Leitfaden zur Erweiterungsentwicklung](extension-authoring.md); ein kleines funktionierendes Beispiel liegt im Repository unter [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello).

### Was sie kann und welches Risiko Sie eingehen {: #what-it-can-do-and-the-risk-you-take }

Eine selbst gebaute Erweiterung kann alles, was eine Store-Erweiterung kann: Felder und Subtypen zu Kartentypen hinzufügen, Inhalte ausliefern, Seiten, Kartenpanels und weitere Oberfläche ergänzen, Backend-Routen und geplante Jobs ausführen und beliebige Datenzugriffs-Grants deklarieren.

Das ist zugleich das Risiko. Lesen Sie dies, bevor Sie es aktivieren:

- **Backend-Code läuft innerhalb des Turbo-EA-Backends.** Er wird in den Backend-Prozess importiert und hat dieselbe Reichweite wie der eigene Code von Turbo EA: die Datenbank, die Geheimnisse der Instanz und das Netzwerk.
- **UI-Code läuft in der Browsersitzung jedes angemeldeten Benutzers**, mit dessen Zugriffsrechten.
- **Die Beschränkung einer Erweiterung auf das SDK ist eine Konvention, keine Sandbox.** `teax lint` meldet einen Backend-Import von Turbo-EA-Interna außerhalb des SDK, aber zur Laufzeit hindert nichts Code daran, es zu tun.
- **Turbo EA prüft, unterstützt und gewährleistet selbst gebaute Erweiterungen nicht.** Ein Turbo-EA-Upgrade kann eine Erweiterung beschädigen, die über das SDK hinausgreift.

Installieren Sie nur Code, den Sie auch als Teil von Turbo EA selbst ausführen würden.

### Aktivieren {: #enabling-it }

Das Registrieren eines Schlüssels ist eine Betreibereinstellung und bewusst nichts, was ein Administrator in der App einschalten kann: Wer den Schlüssel kontrolliert, kann Code auf dem Server ausführen.

1. Erzeugen Sie ein Schlüsselpaar mit `python scripts/extension-tools/teax.py keygen`. Halten Sie den ausgegebenen `TEAX_PRIVATE_KEY` geheim; er signiert Ihre Pakete.
2. Setzen Sie die Backend-Umgebungsvariable `EXTENSION_LOCAL_PUBLIC_KEYS` auf den ausgegebenen `TEAX_PUBLIC_KEY`. Mehrere Schlüssel trennen Sie mit Kommas oder Leerzeichen. Mit Docker Compose tragen Sie sie in Ihre `.env` ein (die Compose-Datei reicht sie ans Backend weiter); mit Helm setzen Sie sie unter `backend.extraEnv`.
3. Starten Sie das Backend neu.

Ein Eintrag, der kein gültiger öffentlicher Schlüssel ist oder einer der Anbieter-Schlüssel ist, wird ignoriert und einmal protokolliert.

### Die Regeln

- **Der Schlüssel der Erweiterung muss mit `local-` beginnen** (zum Beispiel `local-risk-sync`). Turbo EA verlangt dieses Präfix bei jedem Paket, das mit einem Schlüssel aus `EXTENSION_LOCAL_PUBLIC_KEYS` signiert ist, und verweigert es bei einem vom Anbieter signierten. Es prüft das bei der Installation und erneut bei jedem Backend-Start. Eine selbst gebaute Erweiterung kann also nie eine Store-Erweiterung ersetzen, aktualisieren oder sich als solche ausgeben. Ein Schlüssel mit `--`, etwa `local-alice--sync`, ist dem Publisher vorbehalten, den er benennt: Ihre eigenen Schlüssel signieren ihn nie, auch wenn Sie diesen Publisher nicht als vertrauenswürdig eingestuft haben.
- **Es ist keine Lizenz nötig.** Eine `local-`-Erweiterung läuft, sobald sie installiert ist.
- **Sie wird aus einer Datei installiert.** Laden Sie die `.teax` mit **Aus Datei installieren…** im Tab Installiert hoch. Sie erscheint nie im Store, und der Store kann keinen `local-`-Schlüssel installieren.
- **Ihre Schlüssel signieren nur Erweiterungen.** Sie werden nie zur Prüfung einer Lizenz verwendet.

Im Tab Installiert trägt eine selbst gebaute Erweiterung ein **Selbst gebaut**-Chip. Sein Tooltip lautet *Von Ihrer eigenen Organisation erstellt und signiert. Nicht von Turbo EA erstellt oder geprüft.*

### Einen Schlüssel entfernen {: #removing-a-key }

Wenn Sie einen Schlüssel aus `EXTENSION_LOCAL_PUBLIC_KEYS` entfernen, bestehen die von ihm signierten Erweiterungen beim nächsten Backend-Start die Signaturprüfung nicht mehr. Sie werden als fehlgeschlagen markiert und nicht geladen; der Fehler wird im Tab Installiert angezeigt. Ihre Daten, Tabellen und Kartenwerte bleiben erhalten. Tragen Sie den Schlüssel wieder ein und starten Sie das Backend neu, dann werden sie wieder geladen.

## Community-Bibliothek {: #community-library }

Die **Community-Bibliothek** ist der Ort, an dem Turbo-EA-Nutzer die Erweiterungen teilen, die sie gebaut haben. Sie ist ein öffentliches GitHub-Repository, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), und ihre Erweiterungen stehen im Abschnitt **Community** am Ende des **Store**-Tabs, unter dem Hinweis *Diese Erweiterungen werden von anderen Turbo-EA-Nutzern geteilt. Sie werden nicht von Turbo EA erstellt oder geprüft: Die Installation erfolgt auf eigenes Risiko.*

Was die Bibliothek ist und was nicht:

- **Sie ist ein Ort, an dem Autoren ihre eigene Arbeit veröffentlichen.** Bei jeder Einreichung laufen automatisierte Prüfungen. Niemand bei Turbo EA prüft, testet, unterstützt oder gewährleistet, was dort veröffentlicht wird.
- **Sie ist nicht der Store.** Store-Erweiterungen werden von Turbo EA erstellt und signiert. Der Store listet nie eine Community-Erweiterung, und der Abschnitt Community listet nie eine Store-Erweiterung.
- **Jede Erweiterung in ihr gehört dem GitHub-Konto, das sie zuerst veröffentlicht hat.** Nur dieses Konto kann eine neue Version davon veröffentlichen.

Wie Sie eine eigene Erweiterung teilen, steht unter [Veröffentlichen in der Community-Bibliothek](extension-authoring.md#publishing-to-the-community-library) im Leitfaden zur Erweiterungsentwicklung.

### Die zwei Arten von Community-Erweiterungen

Jeder Eintrag trägt einen von zwei Chips.

**Fügt nur Daten hinzu.** Ein Datenpaket ergänzt Ihr Metamodell und Ihr Inventar: Kartentypen, Beziehungstypen, Stakeholder-Rollen, Prinzipien, Compliance-Vorschriften, Ressourcentypen, Tag-Gruppen, Tags, Karten, Beziehungen sowie zusätzliche Felder und Untertypen für bestehende Kartentypen. Die Bibliothek prüft und veröffentlicht diese Pakete automatisch und signiert sie mit ihrem eigenen Schlüssel. Turbo EA verlässt sich nicht auf diese Prüfungen: Es wendet die folgenden Grenzen bei der Installation des Pakets selbst an und prüft die Dateien des Pakets bei jedem Backend-Start erneut.

- **Es kann keinen Code ausführen.** Ein Paket, das Backend- oder UI-Code enthält oder irgendeine Datei außer seinen Daten und einer Readme-, Changelog- oder Lizenzdatei, wird abgelehnt.
- **Es fügt nur hinzu.** Würde die Installation etwas verändern, das auf Ihrer Instanz bereits existiert, etwa einen Kartentyp, eine Karte oder ein Tag, wird die Installation abgelehnt und nichts geschrieben. Eine Zeile, die mit einer bereits vorhandenen identisch ist, wird akzeptiert, sodass die zweimalige Installation desselben Pakets nichts ändert.
- **Es kann nichts an Ihre eigenen Daten anhängen.** Seine Beziehungen und Tags dürfen nur Karten und Tag-Gruppen verbinden, die das Paket selbst mitbringt, und eine von ihm hinzugefügte Karte darf nur unter einer Elternkarte liegen, die das Paket selbst mitbringt.
- **Es liefert keine Berechnungen und keine Umfragen.** Eine Berechnung überschreibt Werte auf bestehenden Karten, und eine Umfrage richtet sich an Personen.
- **Felder, die es zu bestehenden Kartentypen hinzufügt, verwenden nur die eingebauten Feldtypen.**

Eine Turbo-EA-Version, die den Schlüssel der Community-Bibliothek nicht enthält, bietet keine Datenpakete an: Der Abschnitt Community listet dann nur vollständige Erweiterungen, und ein Datenpaket wird abgelehnt, wenn Sie es als Datei hochladen.

**Vollständige Erweiterung.** Eine vollständige Erweiterung kann alles, was eine Turbo-EA-Erweiterung kann: Backend-Code ausführen, Seiten und weitere UI hinzufügen, jeden [Datenzugriffs-Grant](#data-access-grants) nutzen und darüber Daten ändern. Sie hat genau die Reichweite einer [selbst gebauten Erweiterung](#self-built-extensions) und dieselben Risiken. Ihr Autor signiert sie mit seinem eigenen Schlüssel; die Bibliothek signiert nie eine solche. Ihre Instanz installiert eine vollständige Erweiterung erst, nachdem [ihrem Publisher vertraut](#trusting-a-publisher) wurde. Bis dahin bietet ihre Kachel **Publisher vertrauen…** statt **Installieren** an.

### Eine Community-Erweiterung installieren

Jeder, dessen Rolle `admin.manage_extensions` gewährt, kann aus dem Abschnitt Community installieren.

1. Öffnen Sie **Admin → Erweiterungen**, bleiben Sie im Tab **Store** und scrollen Sie zu **Community**. Klicken Sie auf eine Kachel, um die Beschreibung der Erweiterung, ihren **Publisher**, die **Version**, ihren Inhalt (**Enthält**), ihre **Größe**, das Datum der Veröffentlichung (**Veröffentlicht**) und die benötigte Turbo-EA-Version (**Voraussetzung**) zu sehen, dazu einen Link **Quelle** zu ihren Dateien in der Bibliothek und einen Link **Melden**, um ein Problem damit zu melden.
2. Klicken Sie auf **Installieren**. Eine Bestätigung nennt, wer die Erweiterung geteilt hat und was sie kann. Setzen Sie das Häkchen bei *Ich verstehe, dass diese Erweiterung nicht von Turbo EA erstellt oder geprüft wurde, und installiere sie auf eigenes Risiko.* und klicken Sie auf **Weiter zur Vorschau**.
3. Turbo EA lädt die Erweiterung herunter, prüft, dass die Datei genau die von der Bibliothek aufgeführte ist, verifiziert ihre Signatur und öffnet den Installationsdialog mit einer Vorschau von allem, was sie hinzufügen würde. Noch wird nichts geschrieben.
4. Prüfen Sie die Vorschau und klicken Sie auf **Erweiterung installieren**. Eine Store-Installation kann mit einem Klick angewendet werden; eine Community-Installation hält immer bei der Vorschau an.

Eine Kachel zeigt **Erfordert ein neueres Turbo EA**, wenn die Erweiterung eine neuere Version verlangt als Ihre, und **Schlüssel stimmt nicht überein** in dem Fall, der unter [Der Schlüssel-Fingerabdruck](#the-key-fingerprint) beschrieben ist.

Sie können eine Community-Erweiterung auch mit **Aus Datei installieren…** installieren, zum Beispiel auf einer Instanz ohne Internetzugang. Es gelten dieselbe Signaturprüfung und dieselben Grenzen, und dem Publisher einer vollständigen Erweiterung muss zuerst [vertraut werden](#trusting-a-publisher). Um auf der Seite zu vertrauen, ist Zugriff auf die Bibliothek nötig; eine Instanz ohne Internetzugang verwendet daher die [Servervariable](#trusting-a-publisher-on-the-server).

### Einem Publisher vertrauen {: #trusting-a-publisher }

Eine vollständige Erweiterung führt Code auf Ihrem Server aus. Ihrem Publisher zu vertrauen ist daher eine eigene Entscheidung mit einer eigenen Berechtigung: **Erweiterungs-Publishern vertrauen** (`admin.trust_extension_publishers`). Die Admin-Rolle hat sie. Eine benutzerdefinierte Rolle, die Erweiterungen verwalten kann, hat sie nur, wenn Sie sie erteilen; wer eine solche Rolle hat, sieht den Dialog ohne die Schaltfläche und muss einen Administrator bitten.

1. Klicken Sie auf der Kachel der vollständigen Erweiterung oder in ihren Details auf **Publisher vertrauen…**. Der Dialog zeigt den Publisher, den **Schlüssel-Fingerabdruck** und eine Warnung, was das Vertrauen bedeutet.
2. Prüfen Sie den Fingerabdruck (siehe [unten](#the-key-fingerprint)).
3. Klicken Sie auf **Vertrauen und installieren**. Turbo EA liest die Bibliothek erneut und vertraut dem Publisher nur, wenn der dort aufgeführte Schlüssel noch den Fingerabdruck hat, der Ihnen angezeigt wurde.
4. Die übliche Installationsvorschau öffnet sich. Prüfen Sie sie und klicken Sie auf **Erweiterung installieren**. Vorher wird nichts installiert.

Einem Publisher zu vertrauen erfordert keinen Neustart. Eine Erweiterung mit Backend-Code braucht nach der Installation weiterhin einen Neustart des Backends, wie jede Erweiterung mit Backend-Code. Benötigt die Erweiterung ein neueres Turbo EA als Ihres, heißt die Schaltfläche **Publisher vertrauen**, und es wird nichts installiert.

Sie vertrauen einem Schlüssel, nicht einer einzelnen Erweiterung. **Jede Erweiterung, die dieser Publisher signiert, und jede spätere Version davon kann danach auf Ihrer Instanz installiert werden**, mit dem in ihrer Installationsvorschau gezeigten Zugriff. Sie sehen weiterhin die Vorschau jeder Version, bevor sie angewendet wird, doch niemand bei Turbo EA hat sie geprüft. Der Schlüssel ist auf diesen Publisher beschränkt: Er signiert nur Erweiterungen mit dem Namen `local-<publisher>--<name>` und nie eine Store-Erweiterung, eine selbst gebaute, die Erweiterung eines anderen Publishers oder eine Lizenz.

Auf der Seite kann nur Publishern vertraut werden, die in der Community-Bibliothek aufgeführt sind, und zwar mit dem Schlüssel, den die Bibliothek für sie aufführt. Niemand kann dort einen Schlüssel eintippen oder einfügen. Schlüssel für Ihre eigenen [selbst gebauten Erweiterungen](#enabling-it) werden weiterhin auf dem Server gesetzt. Einem Publisher oder einer Erweiterung, den bzw. die die Bibliothek [zurückgezogen](#withdrawn-extensions) hat, kann auf der Seite nicht neu vertraut werden.

Jedes Mal, wenn auf der Seite einem Publisher vertraut oder ein Publisher entfernt wird, hält das [Sicherheits- und Verwaltungsprotokoll](audit-log.md) das fest, samt der Person, die es getan hat. Auch ein Versuch, der abgelehnt wurde, weil sich der Schlüssel geändert hat oder ihm nicht vertraut werden kann, wird festgehalten.

### Einem Publisher auf dem Server vertrauen {: #trusting-a-publisher-on-the-server }

Die Person, die Ihre Bereitstellung betreibt, kann einem Publisher auch in der Backend-Umgebungsvariable `EXTENSION_LOCAL_PUBLIC_KEYS` vertrauen, mit einem Eintrag der Form `<publisher>=<key>`. Nutzen Sie das, wenn die Instanz die Community-Bibliothek nicht erreichen kann oder wenn [das Vertrauen auf der Seite abgeschaltet ist](#switching-in-app-trust-off): Der Dialog **Publisher vertrauen…** zeigt dann den genauen Eintrag mit einer Schaltfläche **Kopieren**.

1. Fügen Sie den Eintrag der Variable hinzu. Trennen Sie mehrere Einträge mit Kommas; die dort bereits für Ihre selbst gebauten Erweiterungen aufgeführten Schlüssel bleiben unverändert. Bei Docker Compose bearbeiten Sie Ihre `.env`; bei Helm setzen Sie sie unter `backend.extraEnv`.
2. Starten Sie das Backend neu. Die Kachel bietet nun **Installieren** an.

Ein Eintrag, der kein gültiger Schlüssel ist, der einen bereits aufgeführten Schlüssel wiederholt oder der einen Publisher ein zweites Mal nennt, wird ignoriert, und das Backend-Log meldet das einmal. Beide Wege funktionieren nebeneinander.

Wird einem Publisher an beiden Stellen vertraut, zählt der Eintrag auf dem Server; der nächste Backend-Start verwirft das auf der Seite gegebene Vertrauen und hält das im [Sicherheits- und Verwaltungsprotokoll](audit-log.md) fest. Wird der Eintrag auf dem Server später entfernt, endet das Vertrauen in diesen Publisher daher wirklich. Solange dort ein Eintrag einen Publisher nennt, auch einer, der kein gültiger Schlüssel ist, kann diesem Publisher auf der Seite nicht vertraut werden.

### Einen vertrauenswürdigen Publisher entfernen {: #removing-a-trusted-publisher }

Der Tab **Installiert** führt unter **Vertrauenswürdige Publisher** jeden Publisher auf, dem vertraut wird, mit dem Schlüssel-Fingerabdruck und den von ihm installierten Erweiterungen. Bei einem Publisher, dem auf der Seite vertraut wurde, steht auch, wer ihm wann vertraut hat. Bei einem Publisher aus der Servervariable steht **Auf dem Server festgelegt**.

Um einem Publisher nicht mehr zu vertrauen, dem auf der Seite vertraut wurde, klicken Sie auf **Entfernen**. Dafür ist dieselbe Berechtigung nötig wie für das Vertrauen. Ein auf dem Server festgelegter Publisher kann nur dort entfernt werden: Nehmen Sie den Eintrag aus `EXTENSION_LOCAL_PUBLIC_KEYS` und starten Sie das Backend neu.

Ab dann kann von diesem Publisher nichts Neues installiert oder aktualisiert werden. **Bereits installierte Erweiterungen laufen bis zum nächsten Neustart des Backends weiter.** Danach scheitern sie an der Signaturprüfung: Sie werden als fehlgeschlagen markiert und nicht geladen, und ihre Daten bleiben erhalten, wie wenn Sie [einen eigenen Schlüssel entfernen](#removing-a-key). Um eine Erweiterung sofort zu stoppen, deinstallieren Sie sie.

Der Tab Installiert kennzeichnet jede installierte Erweiterung, deren Publisher nicht mehr vertraut wird. Wenn Sie es sich anders überlegen, klicken Sie auf der Kachel der Erweiterung im Abschnitt Community auf **Publisher vertrauen…**: Wird dem Publisher vor dem nächsten Neustart wieder vertraut, wird die Erweiterung weiterhin geladen. Nach einem Neustart, bei dem sie nicht geladen wurde, vertrauen Sie dem Publisher erneut und starten Sie das Backend noch einmal neu.

### Der Schlüssel-Fingerabdruck {: #the-key-fingerprint }

Der Fingerabdruck ist eine kurze Zusammenfassung des Schlüssels des Publishers (sein SHA-256-Hash, in Vierergruppen dargestellt). Er lässt Sie prüfen, dass der Schlüssel, dem Sie gleich vertrauen, der ist, den der Publisher wirklich verwendet, ohne den langen Schlüssel selbst zu vergleichen. Wenn Sie den Publisher kennen, bitten Sie ihn über einen anderen Kanal als die Bibliothek um seinen Fingerabdruck und vergleichen Sie beide.

Eine Kachel zeigt **Schlüssel stimmt nicht überein**, wenn die Bibliothek für einen Publisher einen anderen Schlüssel aufführt als den, dem Ihre Instanz vertraut: Der Publisher hat seinen Schlüssel gewechselt, oder der aufgeführte Schlüssel ist nicht seiner. Von diesem Publisher kann nichts aus der Bibliothek installiert oder aktualisiert werden, bis das geklärt ist. Turbo EA ersetzt den vertrauenswürdigen Schlüssel nie von selbst. Vergewissern Sie sich zuerst beim Publisher, dann:

- **Wurde dem Publisher auf der Seite vertraut**, klicken Sie im Tab Installiert unter **Vertrauenswürdige Publisher** auf **Entfernen** und vertrauen Sie dann dem neuen Schlüssel über die Kachel der Erweiterung.
- **Ist der Publisher auf dem Server festgelegt**, ersetzt der Betreiber den Eintrag in `EXTENSION_LOCAL_PUBLIC_KEYS` und startet das Backend neu.

Installierte Erweiterungen, die der alte Schlüssel signiert hat, scheitern beim nächsten Neustart an der Prüfung, bis Sie ihre mit dem neuen Schlüssel signierten Versionen installieren.

### Das Vertrauen in der App abschalten {: #switching-in-app-trust-off }

Die Backend-Umgebungsvariable `EXTENSION_IN_APP_PUBLISHER_TRUST` legt fest, ob Publishern auf der Seite vertraut werden kann. Standardmäßig ist sie `true`. Schalten Sie das auf gehosteten oder abgeschotteten Bereitstellungen ab, auf denen Administratoren nicht entscheiden dürfen, wessen Code auf dem Server läuft.

Zum Abschalten setzen Sie sie auf `false` (bei Docker Compose in Ihrer `.env`, bei Helm unter `backend.extraEnv`) und starten das Backend neu:

- Die Schaltfläche **Vertrauen und installieren** entfällt, und der Dialog zeigt stattdessen den [auf dem Server hinzuzufügenden Eintrag](#trusting-a-publisher-on-the-server).
- Publishern, denen auf der Seite vertraut wurde, wird nicht mehr vertraut. Ihre Erweiterungen scheitern bei diesem Start an der Signaturprüfung und werden nicht geladen; ihre Daten bleiben erhalten.
- In `EXTENSION_LOCAL_PUBLIC_KEYS` festgelegte Publisher sind nicht betroffen.

Setzen Sie sie wieder auf `true` und starten Sie das Backend neu, dann wird den Publishern, denen auf der Seite vertraut wurde, wieder vertraut.

### Wo die Liste der vertrauenswürdigen Publisher liegt {: #where-the-list-of-trusted-publishers-is-kept }

Die Publisher, denen auf der Seite vertraut wurde, stehen in einer Datei auf dem Daten-Volume des Backends, `data/extension_trust/publishers.json`, verschlüsselt mit einem Schlüssel, der aus dem `SECRET_KEY` Ihrer Instanz abgeleitet wird. Sie stehen nicht in der Datenbank. Das bedeutet:

- **Ein Workspace-Import oder eine Datenbank-Wiederherstellung vertraut nie einem Publisher.** Vertrauen Sie auf einem neuen Host jedem Publisher erneut.
- **Die Liste wird mit dem Daten-Volume gesichert**, wie die installierten Erweiterungen.
- **Eine Änderung von `SECRET_KEY` leert die Liste.** Vertrauen Sie den Publishern erneut; bis dahin scheitern ihre Erweiterungen beim Start des Backends an der Signaturprüfung.

### Updates

Veröffentlicht die Bibliothek eine neuere Version einer Erweiterung, die Sie installiert haben, zeigt ihre Kachel **Installiert *Version* · Update verfügbar**, und ihre Schaltfläche lautet **Auf *Version* aktualisieren**. Ein Update durchläuft dieselbe Bestätigung und dieselbe Vorschau wie eine Erstinstallation. Auch das Update eines Datenpakets darf nur hinzufügen, sodass es nie ändert, was eine frühere Version auf Ihrer Instanz abgelegt hat.

Nur das GitHub-Konto, das eine Erweiterung zuerst veröffentlicht hat, kann eine neue Version davon veröffentlichen. Die Bibliothek stellt eine neue Erweiterung oder eine neue Version 48 Stunden nach ihrer Annahme bereit. Turbo EA sendet keine Benachrichtigung, wenn eine Community-Erweiterung eine neuere Version hat: Öffnen Sie den Abschnitt Community, um sie zu sehen.

### Zurückgezogene Erweiterungen {: #withdrawn-extensions }

Die Bibliothek kann eine Erweiterung, einzelne Versionen davon oder alles, was ein Publisher veröffentlicht hat, zurückziehen und nennt dabei einen Grund. Eine zurückgezogene Erweiterung verschwindet aus dem Abschnitt Community und kann darüber nicht mehr installiert oder aktualisiert werden. Sobald Ihre Instanz die Liste der Bibliothek gelesen hat, wird auch ein zurückgezogenes Datenpaket aus einer Datei abgelehnt; eine als Datei hochgeladene vollständige Erweiterung dagegen nicht, weil Sie entscheiden, welchen Publishern Sie vertrauen.

Ist eine zurückgezogene Erweiterung installiert, zeigt ihre Zeile im Tab Installiert *Aus der Community-Bibliothek zurückgezogen. Sie läuft hier weiter; erwägen Sie, sie zu deaktivieren oder zu deinstallieren.*, gefolgt vom Grund. **Turbo EA deaktiviert sie nie für Sie**: Sie entscheiden, ob Sie sie behalten, deaktivieren oder deinstallieren.

Einmal täglich, solange eine Community- oder Drittanbieter-Erweiterung installiert ist, liest die Instanz die Liste der Rückzüge der Bibliothek. Wurde eine von Ihnen betriebene Erweiterung zurückgezogen, erhält jeder, dessen Rolle `admin.manage_extensions` gewährt, für diese Version eine Benachrichtigung in der Glocke unter der Art **Erweiterungs-Update verfügbar**. Diese Prüfung läuft mit der täglichen Prüfung des Stores und wird mit ihr abgeschaltet, unter [Admin → Einstellungen → Update-Benachrichtigungen](settings.md#update-notifications).

### Community-Erweiterungen im Tab Installiert

Ein Datenpaket trägt einen Chip **Community · *Publisher***, eine vollständige Erweiterung einen Chip **Drittanbieter · *Publisher***. Fahren Sie mit der Maus über den Chip, um zu lesen, woher die Erweiterung stammt und dass sie nicht von Turbo EA erstellt oder geprüft wurde. Keine der beiden Arten braucht eine Lizenz.

Das Deaktivieren oder Deinstallieren eines Datenpakets entfernt die Felder, die es zu bestehenden Kartentypen hinzugefügt hat (ihre Werte bleiben wie bei jeder Erweiterung auf den Karten). Anders als andere Erweiterungen blendet es die von seinem Inhalt mitgebrachten Kartentypen **nicht** aus: Diese Kartentypen sowie die von ihm hinzugefügten Karten, Tags und Beziehungen bleiben, wie sie sind. Löschen Sie sie selbst, wenn Sie sie nicht mehr wollen.

### Den Abschnitt abschalten

Die Backend-Umgebungsvariable `EXTENSION_COMMUNITY_URL` legt fest, woher der Index der Bibliothek gelesen wird. Standardmäßig zeigt sie auf die öffentliche Bibliothek.

- **Um den Abschnitt abzuschalten**, setzen Sie sie auf einen leeren Wert (`EXTENSION_COMMUNITY_URL=` in Ihrer `.env` bei Docker Compose, ein leerer Wert unter `backend.extraEnv` bei Helm) und starten das Backend neu. Der Abschnitt Community verschwindet, die tägliche Prüfung auf zurückgezogene Erweiterungen endet, und die Instanz kontaktiert die Bibliothek nicht mehr. Von Ihnen installierte Erweiterungen laufen weiter.
- **Um eine Kopie der Bibliothek zu verwenden**, setzen Sie sie auf die Adresse der `index.json` dieser Kopie. Die Links **Quelle** und **Melden** werden dann nicht angezeigt.

Eine Instanz ohne Internetzugang, die den Standard beibehält, zeigt im Abschnitt *Die Community-Bibliothek ist derzeit nicht erreichbar.*; schalten Sie den Abschnitt ab, um ihn auszublenden.

### Was auf eigenes Risiko bleibt

- **Automatisierte Prüfungen beweisen nicht, dass eine Erweiterung sicher ist.** Die Prüfungen der Bibliothek und die eigenen Grenzen von Turbo EA fangen bekannte Probleme ab. Sie können Ihnen nicht sagen, was der Code einer vollständigen Erweiterung tun wird oder ob die von einem Paket hinzugefügten Daten korrekt sind.
- **Einem Publisher zu vertrauen heißt auch, seinen künftigen Versionen zu vertrauen**, solange er unter **Vertrauenswürdige Publisher** aufgeführt bleibt.
- **Eine vollständige Erweiterung trägt jedes Risiko einer [selbst gebauten Erweiterung](#what-it-can-do-and-the-risk-you-take)**, geschrieben von jemandem außerhalb Ihrer Organisation.
- **Ein Datenpaket kann keinen Code ausführen und Ihre vorhandenen Daten nicht ändern, aber es kann Dinge hinzufügen, die Sie nicht wollen.** Lesen Sie die Vorschau, bevor Sie auf **Erweiterung installieren** klicken.
- **Das Deinstallieren eines Datenpakets entfernt nicht, was es hinzugefügt hat.**

## Ihre Instanz-ID

Jede Installation erzeugt einmalig eine eindeutige **Instanz-ID** (`TEA-XXXX-XXXX-XXXX`), die oben auf Admin → Erweiterungen mit einem Kopier-Button angezeigt wird. Sie benötigen sie nur für eine kostenpflichtige Erweiterung oder eine Ihnen ausgestellte Lizenz. Sie ist Ihre Lizenzidentität: Geben Sie sie beim Kauf an (der In-App-Store sendet sie automatisch; die Storefront-Kasse fragt danach), damit jede für diese Instanz gekaufte Erweiterung — von jedem Administrator, unter jeder E-Mail-Adresse — in einer gemeinsamen Lizenz landet. Sie identifiziert nur Ihre Instanz; sie ist niemals ein Zugangsschlüssel und kann daher bedenkenlos an Ihren Anbieter weitergegeben werden.

![Erweiterungen – Registerkarte Installiert mit der Instanz-ID](../assets/img/de/93a_admin_erweiterungen_installiert.png)

Die ID wandert mit einem Workspace-Transfer mit, sodass ein Umzug auf einen neuen Host die Lizenz gültig lässt. Die installierten Erweiterungen wandern nicht mit: Ein Workspace-Bundle enthält die Felder, Werte und Berechnungen, die eine Erweiterung hinzugefügt hat, aber nicht die Erweiterung selbst; auf dem neuen Host wirken ihre Karten daher vollständig, während der Store **Installieren** anbietet. Installieren Sie dort jede Erweiterung erneut (und fügen Sie bei einer kostenpflichtigen die Lizenz erneut ein; laden Sie eine selbst gebaute erneut hoch und registrieren Sie ihren Schlüssel auf dem neuen Host in `EXTENSION_LOCAL_PUBLIC_KEYS`; [vertrauen Sie bei einer Drittanbieter-Erweiterung ihrem Publisher](#trusting-a-publisher) erneut) — der Workspace-Import listet die gefundenen Erweiterungen auf, die der neue Host nicht installiert hat. Nach einer **Neuinstallation** erhält die Instanz eine neue ID — bitten Sie Ihren Anbieter, die Lizenz dafür neu auszustellen (ein schnelles „Re-Key" auf dessen Seite).

## Der Store-Tab

Der Tab **Store** funktioniert ohne jede Konfiguration und listet die veröffentlichten Erweiterungen des Anbieters als Raster kompakter Kacheln auf – Logo, Name, Status (installierte Version, Lizenzstatus oder **Kostenlos**, wenn das Label zutrifft) und Preis. Der Preis eines kostenlosen Angebots folgt dem Label **Kostenlos**: Er wird nur angezeigt, solange etwas auf Ihrer Instanz oder im Store eine Lizenz benötigt. Ein Klick auf eine Kachel öffnet ein großes Detailfenster: auf der einen Seite eine Screenshot-Galerie – blättern Sie mit den Pfeilen oder den Vorschaubildern, ein Klick auf einen Screenshot zeigt ihn in voller Größe – und daneben die vollständige Beschreibung, Kategorie-Tags, Quellen- und Lizenzangaben sowie die Aktionen. Veröffentlicht der Store Versionshinweise zur Erweiterung, erscheinen die zwei neuesten Versionen unter **Neuigkeiten**, mit einem Link **Vollständiges Änderungsprotokoll** zur Seite der Erweiterung im Store. Erweiterungen ohne eigenes Logo erhalten eine generierte Kachel mit ihren Initialen.

![Erweiterungen – Registerkarte Store](../assets/img/de/93_admin_erweiterungen_store.png)

Ein kostenloses Angebot bietet nur **Installieren**. Die unten beschriebenen Aktionen Kaufen, Tarif und Testphase erscheinen nur bei einem Angebot, das verkauft wird.

- **Kaufen** öffnet die Zahlungsseite in einem neuen Browser-Tab. Sobald die Zahlung bestätigt ist, wird Ihre Lizenz automatisch angewendet (eine Kopie kommt zusätzlich per E-Mail).
- **Kaufen** wird angeboten, sobald kein Abonnement die Erweiterung für Sie verlängert: wenn Sie keine Lizenz dafür besitzen, während und nach einer Testphase sowie auch bei einer Lizenz mit Enddatum, die direkt an Sie ausgestellt wurde (eine Evaluierungs- oder Offline-Lizenz) — vor diesem Datum, während der Kulanzfrist und danach. So können Sie schon vor dem Enddatum abonnieren und haben nie eine Lücke. Nicht angeboten wird es, solange ein Abonnement die Erweiterung verlängert, oder bei einer Lizenz ohne Enddatum.
- Manche Angebote werden in **zwei Varianten** verkauft: monatlich und jährlich, wobei die jährliche meist günstiger ist. Ihr Detailfenster bietet dann **Monatlich kaufen** und **Jährlich kaufen** statt einer einzelnen Schaltfläche; beide führen zur selben Kasse.
- **Installieren** (bzw. **Aktualisieren**, wenn eine neuere Version veröffentlicht ist) lädt das Paket herunter. Bei einer kostenpflichtigen Erweiterung prüft es zuerst Ihre Lizenz — fehlt sie, bietet ein Dialog Kauf oder Einfügen einer Lizenz an und fährt danach automatisch fort. Der Download durchläuft exakt dieselbe Signaturprüfung und Dry-Run-Vorschau wie ein manueller Upload. Erweiterungen mit Demo zeigen einen **In Aktion ansehen**-Link. **Aktualisieren** steht nur bei einer bereits installierten Erweiterung auf der Schaltfläche; sonst ist es ein einfaches **Installieren**, das die veröffentlichte Version lädt.

Der Katalog ist in fünf Bereiche gegliedert — **Strategie, Planung & Transformation**, **Governance & Automatisierung**, **Integrationen**, **Regulierung** und **Services** — jeweils mit eigener Überschrift, sodass Sie auf einen Blick sehen, um welche Art von Angebot es sich handelt; alles, was der Katalog nicht eingeordnet hat, erscheint am Ende unter **Sonstige**. Innerhalb der Bereiche dienen die Tag-Pillen (kommerziell, Themen wie Integration und kostenlos, solange etwas im Store oder auf Ihrer Instanz eine Lizenz benötigt) als Filter: Über der Liste erscheint eine Filterleiste, ein Klick auf Pillen grenzt sie ein (mehrere Pillen kombinieren sich), Bereiche ohne Treffer verschwinden, und **Alle** setzt die Ansicht zurück.

Ein **Service-Angebot** — etwas, das nicht installiert wird, etwa ein Support-Abonnement — wird wie eine Erweiterung verkauft und lizenziert, enthält aber kein Bundle. Kachel und Detailfenster bieten nur **Kaufen** an, zeigen keine Version und sagen das auch; nach Bestätigung des Kaufs erscheint derselbe Lizenz-Chip (*Verlängert sich am …*) auf der Kachel, und Ihre Bestätigungs-E-Mail erklärt, wie Sie das Gekaufte nutzen.

Der Store listet oder installiert nie eine selbst gebaute oder Community-Erweiterung: Ein mit `local-` oder `community-` beginnender Erweiterungsschlüssel wird vom Store abgelehnt, ebenso ein heruntergeladenes Paket, dessen Erweiterungsschlüssel vom installierten Angebot abweicht. Selbst gebaute Erweiterungen werden im Tab Installiert hochgeladen, und Community-Erweiterungen werden im Abschnitt Community unterhalb der Store-eigenen Angebote installiert.

Der Store-Tab ist schreibgeschützt und anonym: kein Konto, kein Token, und es werden keinerlei Informationen über Ihre Instanz übertragen — es wird nur der öffentliche Katalog des Anbieters gelesen. Abgeschottete Instanzen brauchen keine Konfiguration — der Tab zeigt dann einfach einen freundlichen Hinweis — und nutzen den dateibasierten Ablauf unten; die Storefront-Website des Anbieters bietet dieselben Käufe und Downloads von jedem Browser mit Internetzugang. Wenn etwas zwischen Ihrer Instanz und dem Store die Anfrage blockiert — ein Proxy, eine Firewall oder ein Bot-Schutz vor dem Store —, sagt der Tab dies und nennt den zurückgegebenen HTTP-Status, sodass eine blockierte Instanz nie mit einer abgeschotteten verwechselt wird.

Die Instanz **prüft den Katalog außerdem einmal täglich** und meldet Änderungen, damit eine neue Erweiterung — oder ein Sicherheitsfix für eine bereits genutzte — nicht darauf warten muss, dass jemand zufällig diese Seite öffnet. Administratoren (alle, deren Rolle `admin.manage_extensions` gewährt) erhalten eine Benachrichtigung in der Glocke, wenn eine neue Erweiterung im Store veröffentlicht wird, und eine weitere, wenn für eine installierte Erweiterung eine neuere Version vorliegt. Jede Änderung wird einmal angekündigt, und ein ereignisreicher Release-Tag kommt als eine Benachrichtigung pro Art an, nicht als eine pro Erweiterung. Es wird nichts heruntergeladen oder installiert — die Benachrichtigung führt Sie lediglich hierher. Die tägliche Prüfung lässt sich unter [Admin → Einstellungen → Update-Benachrichtigungen](settings.md#update-notifications) vollständig deaktivieren.

Der Tab zeigt außerdem, wann der Store zuletzt gelesen wurde, sowie eine Schaltfläche **Jetzt prüfen**, die die Prüfung sofort ausführt und das Ergebnis meldet – so lässt sich die tägliche Prüfung bestätigen, ohne einen Tag zu warten. Ist eine Prüfung fehlgeschlagen, wird der Grund hier angezeigt statt stillschweigend verworfen.

## Testphasen

Testphasen gelten nur für eine verkaufte Erweiterung. Eine solche Erweiterung bietet möglicherweise eine **kostenlose 30-Tage-Testphase** — achten Sie auf die Schaltfläche **30-Tage-Test starten** im Store-Tab (oder auf die Testoption auf der Store-Website). Eine Testphase zu starten funktioniert wie ein Kauf ohne Bezahlung: Es wird keine Kreditkarte benötigt, Ihre Lizenz aktualisiert sich automatisch (für Air-Gapped-Installationen kommt zusätzlich eine Kopie per E-Mail), und die Erweiterung läuft 30 Tage lang mit vollem Funktionsumfang.

- Jede Turbo-EA-Instanz kann eine bestimmte Erweiterung **einmal** testen.
- Eine Testphase endet exakt am Enddatum — es gibt keine Kulanzfrist. Die Erweiterung stellt dann den Betrieb ein, bis Sie abonnieren; **Ihre Daten werden niemals gelöscht**, und alles ist sofort wieder da, sobald eine Abonnementlizenz angewendet wird.
- Der Tab «Installiert» zeigt Test-Berechtigungen als **Testphase bis …** an.
- Testphasen enden von selbst — es gibt nichts zu kündigen, und es wird niemals etwas berechnet.

## Eine Erweiterung installieren

1. Bei einer kostenpflichtigen Erweiterung wenden Sie zuerst Ihre Lizenz an, falls noch nicht geschehen (siehe unten). Eine kostenlose oder selbst gebaute Erweiterung benötigt keine.
2. Öffnen Sie **Admin → Erweiterungen**, klicken Sie oben auf der Seite auf **Aus Datei installieren…** über dem Katalog im Tab Store bzw. über der Liste im Tab Installiert (und im Hinweis, der erscheint, wenn der Store nicht erreichbar ist) und laden Sie die erhaltene oder selbst gebaute `.teax`-Datei hoch.
3. Turbo EA prüft die Signatur und öffnet einen **Installationsdialog** mit einer **Vorschau**: Bei Erweiterungen mit Inhalten ist das ein Probelauf aller Kartentypen, Tag-Gruppen, Karten und Beziehungen, die die Erweiterung anlegen oder aktualisieren würde — es wird noch nichts geschrieben.
4. Prüfen Sie die Vorschau — sie scrollt innerhalb des Dialogs — und klicken Sie unten im Dialog auf **Erweiterung installieren**; die Schaltfläche bleibt dort, egal wie lang die Vorschau ist.
5. Enthält die Erweiterung Backend-Code, fordert ein Banner zum Neustart des Backend-Containers auf (`docker compose restart backend`). Inhalts- und UI-Erweiterungen sind sofort aktiv — Benutzer erhalten neue Oberflächen beim nächsten Laden der Seite.

Das erneute Hochladen desselben Pakets ist unbedenklich — die Vorschau zeigt alles als „übersprungen“ und das Anwenden ändert nichts.

## Eine Erweiterung aktualisieren

Veröffentlicht der Store eine neuere Version einer installierten Erweiterung, zeigt der Tab «Installiert» neben der Version einen Chip **Auf X aktualisieren** (und die Schaltfläche im Store-Tab wird zu **Aktualisieren**). Im Store-Tab nennt die Kachel der Erweiterung beides in einem Chip — die vorhandene Version und dass ein Update verfügbar ist, zum Beispiel **Installiert 1.0.0 · Update verfügbar** —, sodass eine installierte Erweiterung nie wie eine wirkt, die Sie noch installieren müssen. Ein Klick auf **Auf X aktualisieren** oder **Aktualisieren** prüft die Signatur und lädt das Bundle herunter und zeigt Ihnen dann **den Inhalt der Version** — die Versionshinweise der Erweiterung, mit einem Link **Vollständiges Änderungsprotokoll** zum Rest — mit **Installieren** und **Abbrechen**. Es wird nichts geschrieben, bevor Sie **Installieren** drücken; **Abbrechen** verwirft den Download. Eine Erstinstallation hat keine Vorgängerversion zum Vergleich und wird weiterhin mit einem Klick angewendet. Während Installation oder Aktualisierung zeigt die Schaltfläche (bzw. der Chip) einen Ladekreis und bleibt deaktiviert, bis der Vorgang abgeschlossen ist; der Installationsdialog zeigt den Vorgang unabhängig davon, wo Sie ihn gestartet haben. Zwei Schutzmechanismen greifen:

- Die Aktualisierung einer bewusst **deaktivierten** Erweiterung lässt sie deaktiviert — die neue Version landet auf der Festplatte, aber ihre Inhalte bleiben verborgen und nichts läuft, bis Sie sie wieder aktivieren.
- Die Installation eines Bundles, das **älter** ist als die installierte Version, verlangt zuerst eine ausdrückliche Bestätigung: Ein Downgrade versteht möglicherweise Daten nicht, die die neuere Version geschrieben hat. Gelöscht wird in keinem Fall etwas.

Wenn Aktualisierungen aus dem Store anstehen, erscheint in beiden Tabs neben **Aus Datei installieren…** die Schaltfläche **Alle aktualisieren (N)**. Sie öffnet eine gemeinsame Übersicht über alle: jede Erweiterung mit installierter und neuer Version sowie ihren Versionshinweisen, wenn Sie die Zeile öffnen. Drücken Sie **N Erweiterungen aktualisieren**, und Turbo EA aktualisiert sie nacheinander, ohne erneut nachzufragen. Schlägt eine fehl, werden die übrigen trotzdem aktualisiert. **Stoppen** beendet den Durchlauf, sobald die aktuelle Erweiterung abgeschlossen ist. Lassen Sie die Seite geöffnet, bis die Zusammenfassung erscheint: Auch das Verlassen der Seite beendet den Durchlauf. Der Durchlauf endet ebenfalls, wenn eine Aktualisierung weder abgeschlossen wird noch fehlschlägt, damit nie zwei Aktualisierungen gleichzeitig laufen; die nachfolgenden wurden nicht angerührt, und Sie können erneut **Alle aktualisieren** drücken, sobald diese Aktualisierung zu einem Ende gekommen ist. Die Zusammenfassung am Schluss führt auf, was aktualisiert wurde, was fehlgeschlagen ist und warum, was übersprungen wurde und ob das Backend neu gestartet werden muss. Eine Aktualisierung, die zuerst eine Lizenz benötigt, wird aufgeführt, ist aber nicht enthalten: Aktualisieren Sie diese Erweiterung einzeln. Erweiterungen aus der [Community-Bibliothek](#community-library) sind nie Teil von **Alle aktualisieren**, weil jede ihrer Aktualisierungen bei einer eigenen Vorschau anhält.

Sobald die Aktualisierung abgeschlossen ist, erhalten alle, die die Erweiterung nutzen können, im Glockensymbol eine Benachrichtigung **Erweiterung aktualisiert** und können daraus dieselben Versionshinweise öffnen. Eine Ausnahme ist ein Community-Datenpaket: Seine Aktualisierung löst keine Benachrichtigung aus, und nur Administratoren können seine Versionshinweise lesen. Sie ist standardmäßig aktiviert und wird nie per E-Mail versendet; jede Person kann sie in ihren Benachrichtigungseinstellungen stummschalten.

## Lizenzen und Verlängerung

Dieser Abschnitt gilt für eine kostenpflichtige Erweiterung oder eine Ihnen direkt ausgestellte Lizenz. Kostenlose und selbst gebaute Erweiterungen brauchen davon nichts.

Wenn auf Ihrer Instanz nichts eine Lizenz braucht (keine installiert ist, jede installierte Erweiterung kostenlos ist und der Store nichts verkauft), zeigt der Tab Installiert keinen Lizenzhinweis, sondern nur eine schlichte Schaltfläche **Lizenz eingeben…**. Braucht etwas eine Lizenz und ist noch keine installiert, zeigt der Tab den Hinweis *Keine Lizenz installiert* mit derselben Schaltfläche. Die Kaufhinweise im Tab Store und bei der Instanz-ID folgen derselben Regel.

Wenden Sie eine Lizenz über **Lizenz eingeben…** im Tab Installiert an (Text einfügen oder Datei hochladen) — die Schaltfläche erscheint auch an jeder Erweiterungszeile, der eine Lizenz fehlt. Die Seite zeigt dann den Lizenznehmer sowie einen Chip pro Berechtigung mit Ablaufdatum.

Ihre Instanz hält **jeweils nur eine Lizenz** — das Anwenden einer neuen ersetzt die vorherige. Über den Store ausgestellte Lizenzen enthalten immer alle Käufe Ihrer Instanz, das Ersetzen ist also sicher. Wenn Sie zusätzlich manuell ausgestellte Lizenzen besitzen, bitten Sie Ihren Anbieter um eine kombinierte Lizenz, statt Dateien pro Erweiterung anzuwenden; würde eine angewendete Lizenz Berechtigungen entfernen, die die aktuelle noch abdeckt, listet Turbo EA sie auf und fragt zuerst nach einer Bestätigung (Daten werden in keinem Fall gelöscht).

Überschreitet eine Berechtigung ihr Ablaufdatum, beginnt eine **Kulanzfrist** (standardmäßig 30 Tage): Alles funktioniert weiter, Administratoren sehen einen Warnhinweis. Danach wird die Erweiterung **weich deaktiviert** — ihre Seiten verschwinden, ihre API lehnt Anfragen ab, ihre Hintergrundjobs pausieren. **Es werden niemals Daten gelöscht.** Das Anwenden einer erneuerten Lizenzdatei stellt sofort alles wieder her, ohne Neustart.

Über den Store gekaufte Lizenzen verlängern sich auf verbundenen Instanzen von selbst: Nach jeder erfolgreichen Zahlung holt Ihre Instanz die verlängerte Lizenz automatisch — nichts einzufügen. Auf einer abgeschotteten Instanz gilt: die aktualisierte Lizenzdatei aus der Verlängerungs-E-Mail einfügen (oder beim Anbieter anfordern) — fertig.

### Wechsel von einer direkt ausgestellten Lizenz zu einem Abonnement

Eine direkt an Sie ausgestellte Lizenz — etwa für eine Evaluierung — hat ein Enddatum und verlängert sich nicht. Damit die Erweiterung weiterläuft, schließen Sie im Tab **Store** jederzeit vor oder nach diesem Datum ein Abonnement ab (**Kaufen** auf der Kachel der Erweiterung oder in ihrem Detailfenster). **Erneuern** im Tab Installiert führt an dieselbe Stelle: Hat der Store keine neuere Lizenz für Sie, bietet der sich öffnende Dialog **Kaufen** für diese Erweiterung neben dem Feld zum Einfügen einer Lizenz an.

Die mit Ihrem Kauf gelieferte Lizenz ersetzt die vorhandene. Deckt Ihre vorhandene Lizenz auch andere Erweiterungen ab, die die gekaufte Lizenz nicht enthält, hält Turbo EA vor dem Anwenden an, listet diese Erweiterungen auf und bittet um Bestätigung — dieselbe Bestätigung wie bei einer eingefügten Lizenz. Wenn Sie abbrechen, ändert sich nichts und Ihr Kauf geht nicht verloren: Die Lizenz steht in Ihrer Bestätigungs-E-Mail und kann jederzeit eingefügt werden. Um alles unter einer Lizenz zu halten, bitten Sie Ihren Anbieter zuerst, die weiteren Berechtigungen zu Ihrer Store-Lizenz hinzuzufügen.

### Auto-Verlängerungsstatus und Kündigung

Jeder Berechtigungs-Chip sagt, was am jeweiligen Datum passiert: **Verlängert sich am {Datum}** bei einem aktiven Abonnement oder **Läuft am {Datum} ab — wird nicht verlängert** nach einer Kündigung. Diese Angabe stammt aus der signierten Lizenz selbst und stimmt daher auch auf abgeschotteten Instanzen — die nach jeder Abonnementänderung per E-Mail verschickte Lizenzdatei trägt den aktuellen Status; nach dem Einfügen ist der Chip aktuell.

Um das Verlängerungsdatum zu sehen, die automatische Verlängerung zu kündigen oder wiederherzustellen, die Zahlungsmethode zu ändern oder Rechnungen herunterzuladen, nutzen Sie **Abonnement verwalten** neben dem Lizenznehmernamen (bei über den Store gekauften Lizenzen sichtbar). Es öffnet Ihr Abrechnungsportal in einem neuen Tab — kein Konto nötig. Auf einer abgeschotteten Instanz erreicht der Button den Store nicht; verwenden Sie stattdessen den Link **Abonnement verwalten** in jeder Lizenz-E-Mail (nur Ihr Browser braucht Internetzugang, Ihre Turbo-EA-Instanz nicht).

Eine Kündigung schaltet nie sofort etwas ab: Die Erweiterung funktioniert bis zum Ende des bezahlten Zeitraums weiter, danach greift der normale Kulanz- und Soft-Disable-Ablauf. **Ihre Daten werden nie gelöscht**, und ein erneutes Abonnement stellt alles wieder her.

## Aktivieren, Deaktivieren und Deinstallieren

- Der Schalter **Aktiviert** deaktiviert eine Erweiterung sofort weich (ohne Neustart) und lässt sich jederzeit zurückschalten. Bei Inhaltspaketen werden dabei ihre Kartentypen im Metamodell ausgeblendet — Karten bleiben, wo sie sind.
- **Deinstallieren** entfernt die Dateien der Erweiterung und blendet ihre Kartentypen im Metamodell aus. Karten und die eigenen Tabellen der Erweiterung bleiben bewusst erhalten, und bei einer Neuinstallation erscheint alles — Typen eingeschlossen — wieder.

## Berechtigungen

Die gesamte Seite und alle zugehörigen API-Routen sind durch die dedizierte Berechtigung `admin.manage_extensions` geschützt (der eingebauten Admin-Rolle zugewiesen). Einem Community-Publisher zu vertrauen und einen zu entfernen erfordert eine zweite Berechtigung, `admin.trust_extension_publishers`, die standardmäßig nur die Admin-Rolle hat (siehe [Einem Publisher vertrauen](#trusting-a-publisher)). Erweiterungen können eigene Berechtigungsschlüssel definieren (`ext.<name>.…`), die nach dem Laden der Erweiterung unter **Admin → Benutzer & Rollen** erscheinen.

## Erweiterte Feldfunktionen

Manche Erweiterungen schalten **benutzerdefinierte Feldtypen** frei — neue Feldarten über den eingebauten Satz hinaus (zum Beispiel eine konfigurierbare Bewertung von 1–5 oder 0–10). Sie erscheinen im Feldeditor des Metamodells **nur, solange die bereitstellende Erweiterung installiert und lizenziert ist**. Wird eine solche Erweiterung später deaktiviert oder läuft ihre Lizenz ab, werden bereits erfasste Werte weiterhin als einfacher, schreibgeschützter Text angezeigt — nichts wird geleert oder gelöscht — und die benutzerdefinierten Typen verschwinden einfach aus dem Feldeditor, bis die Erweiterung wieder aktiv ist.

### Felder, die eine Erweiterung Ihren Kartentypen hinzufügt

Eine Erweiterung kann einem bestehenden Kartentyp einen Abschnitt mit Feldern hinzufügen (zum Beispiel einen Block regulatorischer Attribute bei Anwendungen). Diese Felder lassen sich **nur ändern, solange die Erweiterung aktiviert und lizenziert ist** (aktives Abonnement, dessen Kulanzfrist oder eine kostenlose Erweiterung). Wird die Erweiterung deaktiviert oder läuft ihre Lizenz ab:

- bleiben die Werte auf jeder Karte erhalten und sichtbar — nichts wird geleert oder gelöscht;
- werden die Felder überall **schreibgeschützt**: auf der Karte (mit einem Schloss und einem Chip **schreibgeschützt** markiert), in der Rasterbearbeitung und Massenbearbeitung des Inventars, bei Tabellenimporten, über die REST-API, den MCP-Server und andere Erweiterungen. Eine Änderung eines dieser Felder wird mit dem Fehler `extension_fields_locked` abgelehnt; wird eine Karte gespeichert, ohne sie anzufassen, bleiben ihre Werte unverändert;
- lassen Importe aus ServiceNow oder einer anderen Plattform sowie das Zurücksetzen eines Batches im Audit-Log ein solches Feld auf seinem aktuellen Wert und vermerken, dass es übersprungen wurde, während der Rest des Datensatzes angewendet wird.

Das Einspielen einer erneuerten Lizenz oder das erneute Aktivieren der Erweiterung macht die Felder sofort wieder bearbeitbar, ohne Neustart. Im Metamodell-Editor bleiben diese Felder ihrer Erweiterung zugeordnet: Diese Zuordnung kann weder entfernt noch hinzugefügt werden. Solange die Erweiterung installiert und aktiviert ist, entfernt weder das Speichern des Kartentyps im Metamodell-Editor noch der Import eines Workspace-Pakets den Abschnitt, die Felder oder die Untertypen, die sie hinzugefügt hat: Der Editor bietet dafür kein Löschen an (ein eigener Abschnitt, der eines ihrer Felder enthält, kann gelöscht werden, sobald Sie das Feld herausverschoben haben), und die einzige Möglichkeit, sie zu entfernen, ist das Deaktivieren oder Deinstallieren der Erweiterung. Sie können den Abschnitt weiterhin umbenennen, ihre Felder in eigene Abschnitte verschieben und die Bezeichnung eines Felds ändern: Beim Speichern des Kartentyps und bei einem Neustart bleiben diese Änderungen erhalten. Verschobene Felder bleiben, wo Sie sie abgelegt haben; wird die Erweiterung aktualisiert oder erneut aktiviert, werden jedoch der Abschnittsname und die Feldbezeichnungen wiederhergestellt, die die Erweiterung vorgibt. Ging ein solches Feld auf andere Weise verloren, wird es beim nächsten Start automatisch wiederhergestellt. Was eine deaktivierte oder deinstallierte Erweiterung hinterlassen hat (zum Beispiel ein Abschnitt, der erhalten bleibt, weil er ein eigenes Feld enthält), kann wie jeder andere Abschnitt gelöscht werden.

### Von einer Erweiterung gesetzte Lebenszyklus-Daten {: #lifecycle-dates-set-by-an-extension }

Eine Erweiterung kann ausgewählte Lebenszyklus-Phasen bestimmter Karten selbstständig aktuell halten — zum Beispiel eine Regel, die die Daten **Aktiv** und **Lebensende** einer Anwendung aus den Daten ihrer Beziehungen ableitet. Solange sie das tut, werden diese Daten **automatisch** gesetzt: Der Lebenszyklusabschnitt der Karte kennzeichnet sie mit einem Chip **Automatisch**, der die Erweiterung nennt, und niemand kann sie von Hand ändern — weder in der Karte noch über einen Tabellenimport (der sie überspringt und meldet, wie viele), noch über die REST-API oder den MCP-Server (beide lehnen mit dem Fehler `lifecycle_maintained` ab). Die übrigen Phasen der Karte bleiben bearbeitbar und werden in chronologischer Reihenfolge zu den automatischen gehalten. Dafür benötigt eine Erweiterung den Grant `core.cards.maintain_lifecycle` (siehe unten).

Die Sperre gilt **nur, solange die Erweiterung aktiviert und lizenziert ist**. Wird sie deaktiviert oder deinstalliert oder läuft ihre Lizenz ab, sind alle Daten sofort wieder bearbeitbar — ohne Neustart — und es wird **nie ein Wert gelöscht**: Die von der Erweiterung gesetzten Daten bleiben an der Karte, bis jemand sie ändert. Automatische Daten sind für alles Weitere gewöhnliche Lebenszyklus-Daten: Sie erscheinen im **Verlauf** der Karte unter der Erweiterung, können die Genehmigung einer genehmigten Karte wie jede andere Änderung brechen, und Berichte, die den Lebenszyklus auswerten — der [Kostenbericht](../guide/reports.md#cost-report), der [Lebenszyklus-Bericht](../guide/reports.md#lifecycle-report) und die Berichte mit [Zeitreise](../guide/reports.md#time-travel) — folgen ihnen.

Der **Feld-Hilfetext** — ein aufklappbarer Hinweis unter einem Feld, der bei der Dateneingabe angezeigt wird — braucht keine Erweiterung: Seit Version 2.174.0 verfasst ihn jeder Metamodell-Administrator im Feldeditor (siehe [Metamodell](metamodel.md)). Eine Erweiterung kann weiterhin Hilfetexte mit den Feldern liefern, die sie beisteuert; dieser Hilfetext wird im Feldeditor schreibgeschützt angezeigt.

## Datenzugriffs-Grants {: #data-access-grants }

Die meisten Erweiterungen arbeiten nur mit ihren eigenen Daten. Eine Erweiterung, die Kerndaten integriert — zum Beispiel ein Konnektor, der Todos mit einem externen Task-Tracker wie Jira oder MS Planner synchronisiert ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — muss in ihrem signierten Manifest **Grants** deklarieren:

- `core.todos.read` / `core.todos.write` — Todos über das Erweiterungs-SDK lesen oder ändern. Schreiben schließt Lesen ein. Bei System-Todos (etwa Signaturanfragen) kann eine Sync-Erweiterung nur die als Chip angezeigte externe Referenz setzen — sie kann sie niemals erledigen, bearbeiten, neu zuweisen oder löschen, und Todos einer anderen Erweiterung bleiben ebenfalls tabu.
- `core.events.todo` — Todo-Änderungsereignisse empfangen, damit ein Konnektor sofort reagiert statt erst beim nächsten Abfragezyklus.
- `core.users.read` — Benutzer nachschlagen (nur Name, E-Mail und Aktiv-Status), damit ein Konnektor Zuständige mit Konten im externen Tool abgleichen kann. Rollen-, Anmelde- oder Einstellungsdaten werden nicht offengelegt, und Erweiterungen können Benutzer niemals ändern.
- `core.cards.read` — Karten, Relationen und das Metamodell lesen, z. B. damit ein Konnektor Ihre Applikationen mit Einträgen in einem externen System abgleichen kann. Archivierte Karten bleiben ausgeblendet.
- `core.cards.write` — Karten anlegen, ändern oder archivieren und Relationen hinzufügen, mit exakt derselben Validierung wie im Editor der App. Änderungen führen Feldwerte zusammen statt sie zu ersetzen, sodass eine Erweiterung niemals Daten löschen kann, die sie nicht verwaltet, und es gibt **kein endgültiges Löschen** — Archivieren mit Wiederherstellungsfenster ist die einzige Entfernung, die einer Erweiterung möglich ist.
- `core.events.card` — Änderungsereignisse zu Karten und Relationen empfangen, damit ein Konnektor sofort auf Inventaränderungen reagiert statt erst beim nächsten Abfragezyklus.
- `core.notifications.channel` — Benachrichtigungen, für die Sie sich entschieden haben, über einen eigenen Kanal der Erweiterung zustellen, etwa als Chat-Nachricht. Die Erweiterung erhält Titel, Text und Link einer Benachrichtigung sowie Ihre Benutzer-ID; Ihre E-Mail-Adresse erhält sie nur, wenn sie zusätzlich `core.users.read` deklariert, und sie erhält nie einen Typ, den Sie für sie nicht aktiviert haben. Benachrichtigungen, die nur in der Glocke bleiben, werden nie an einen Erweiterungskanal gesendet. Jeder Erweiterungskanal ist zunächst für jeden Benachrichtigungstyp **ausgeschaltet** — auch für die administrativen Hinweise (neue Erweiterung, Erweiterungs-Update, Turbo-EA-Update): Öffnen Sie über die Glocke Ihre Benachrichtigungseinstellungen und schalten Sie die Spalte des Kanals für die gewünschten Typen ein. Ein Hinweis, der bereits in der Glocke erschienen ist, bevor der Kanal eingeschaltet wurde, wird nicht erneut gesendet.
- `core.adr.read` — Architekturentscheidungen lesen (Referenz, Titel, Status, verknüpfte Karten und die eigenen Daten der Erweiterung darauf).
- `core.adr.write` — eine Architekturentscheidung als **Entwurf** anlegen und mit aktiven Karten verknüpfen, etwa eine Erweiterung, die das Ergebnis einer Analyse als Entscheidung zur Prüfung festhält. Schreiben schließt Lesen ein. Eine Erweiterung kann eine Entscheidung niemals unterzeichnen, zur Prüfung senden oder ihren Status ändern — das bleibt bei Ihren Benutzern — und darf auf dem Datensatz nur Daten unter ihren eigenen Schlüsseln `ext.<key>.*` ablegen. Jede Ablage wird in Admin → Audit-Log als `ext:<key>`-Batch festgehalten.
- `core.risks.read` — das Risikoregister lesen (Referenz, Titel, Kategorie, Stufe, Status, Verantwortlicher, verknüpfte Karten).
- `core.risks.write` — ein Risiko anlegen und mit Karten verknüpfen, etwa eine Regel, die ein Risiko erfasst, wenn eine Applikation ohne Verantwortlichen eine Kostenschwelle überschreitet. Schreiben schließt Lesen ein. Ein so erfasstes Risiko zeigt im Register **Erweiterung** als Quelle, erhält seine Referenz aus derselben Sequenz wie alle anderen, und sein Verantwortlicher bekommt das übliche Todo und die übliche Benachrichtigung. Eine Erweiterung darf später Titel, Beschreibung, Verantwortlichen und Zieldatum der Risiken ändern, die **sie** erfasst hat — nie die anderer und nie den Status eines Risikos: Bearbeiten, Akzeptieren und Schließen bleiben bei Ihren Benutzern.
- `core.notifications.send` — eine Benachrichtigung an benannte Personen senden, etwa „eine von Ihnen eingerichtete Regel wurde gerade ausgelöst“. Sie kommt als Typ **Erweiterungshinweis** an oder als ein Typ, den die Erweiterung selbst deklariert und der dann eine eigene Zeile in den Benachrichtigungseinstellungen jeder Person erhält (In-App an, E-Mail standardmäßig aus) — in beiden Fällen entscheidet jede Person, ob sie die Glocke, das Postfach oder einen Erweiterungskanal erreicht, und kann sie abschalten. Manche dieser Benachrichtigungen öffnen beim Klick ihre Details in der App und bieten die zugehörige Karte und die eigene Seite der Erweiterung nur den Personen an, die sie öffnen dürfen. Der Link in einer solchen Benachrichtigung kann nur innerhalb von Turbo EA zeigen.
- `core.cards.maintain_lifecycle` — ausgewählte Lebenszyklus-Phasen von Karten automatisch setzen und sie gegen manuelle Änderungen sperren, solange die Erweiterung aktiv ist (siehe [Von einer Erweiterung gesetzte Lebenszyklus-Daten](#lifecycle-dates-set-by-an-extension)). Das Deaktivieren der Erweiterung oder eine abgelaufene Lizenz hebt die Sperre auf und behält die Werte.
- `core.stakeholders.write` — Stakeholder-Rollen auf Karten zuweisen oder entfernen, und zwar genau die Rollen, die der Kartentyp definiert. Dies ist ein von `core.cards.write` getrennter Grant, weil eine Stakeholder-Rolle der Person Berechtigungen auf der Karte verleiht.
- `core.surveys.read` — Name, Status und Rücklauf einer Umfrage lesen.
- `core.surveys.write` — eine Datenpflege-Umfrage an die Stakeholder einer Gruppe von Karten senden, etwa eine geplante Regel, die die Verantwortlichen aller geschäftskritischen Applikationen unter dem Datenqualitätsziel bittet, ihre Karten zu vervollständigen — eine Anfrage pro Person statt eines Todos pro Karte. Schreiben schließt Lesen ein. Die Umfrage erscheint in **Admin → Umfragen** ohne Autor, ihre Felder sind genau die des Kartentyps, und jede Person erhält die übliche Umfrage-Benachrichtigung. Eine Erweiterung kann eine Umfrage niemals schließen oder ihre Antworten übernehmen — das bleibt bei Ihnen — und das Zurückrollen des Laufs, der sie gesendet hat (Admin → Audit-Log), schließt die Umfrage und zieht die noch unbeantworteten Anfragen zurück.
- `core.agent.tools` — einige der eigenen Operationen der Erweiterung KI-Assistenten über den [MCP-Server](mcp.md#extension-operations) anbieten, etwa das Auflisten oder Anlegen der Datensätze der Erweiterung. Ein Assistent sieht sie nur, solange die Erweiterung installiert, aktiviert und lizenziert ist, und nur die, die die Berechtigungen seines Benutzers erlauben; er ruft sie mit der eigenen Anmeldung dieses Benutzers auf, sodass die Berechtigungsprüfungen der Erweiterung wie in der Web-App greifen. Die Konfiguration der Erweiterung — Einstellungen, Zugangsdaten, Verbindungstests, Demodaten — wird nie angeboten, ebenso wenig Dateidownloads.

Grants sind Teil des signierten Bundles, stehen also beim Paketieren fest und sind vor der Installation sichtbar. Sie gelten nur, solange die Erweiterung installiert, aktiviert und lizenziert ist — Deaktivieren oder ein Lizenzablauf entzieht den Zugriff sofort, ohne Neustart. Jede Änderung einer Erweiterung wird in **Admin → Audit-Log** unter der Herkunft **Erweiterung** aufgezeichnet, und ein aus einem externen Tracker gespiegeltes Todo zeigt einen Chip mit Link auf das externe Element.

Jede Änderung einer Erweiterung erscheint unter **Admin → Audit-Log** als `ext:<key>`-Batch mit Feld-Diffs und kann dort wie jeder andere Batch zurückgerollt werden. Betreiber behalten das letzte Wort: Die Umgebungsvariable `EXTENSION_WRITES_ENABLED=false` pausiert alle Schreibzugriffe von Erweiterungen (Lesezugriffe laufen weiter), sobald das Backend neu gestartet wurde – mit Docker Compose setzen Sie sie in `.env` und führen `docker compose up -d` aus –, und `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` begrenzen, wie viel eine einzelne Erweiterung pro Batch und pro Minute ändern darf.

## Wo Erweiterungsseiten erscheinen

Erweiterungsseiten erscheinen in der Navigation, sobald die Erweiterung installiert und lizenziert ist — in der Regel als eigener Menüpunkt der obersten Ebene, wobei einige innerhalb eines Kernmenüs neben den eingebauten Einträgen platziert werden: Berichte unter **Berichte**, Seiten zu Governance, Risiko oder Compliance unter **GRC**. Eine gruppierte Seite fällt auf einen Eintrag der obersten Ebene zurück, wenn ihr Menü nicht verfügbar ist — das Modul ist deaktiviert oder Ihnen fehlt die Berechtigung — und verschwindet damit nie aus der Navigation.

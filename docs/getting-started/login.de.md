# Zugang zur Plattform

## Anmelden

![Anmeldebildschirm](../assets/img/de/24_anmeldung.png)

Beim Zugriff auf die Plattform wird der Anmeldebildschirm angezeigt, in dem Sie Ihre E-Mail-Adresse und Ihr Passwort eingeben müssen.

**Schritte zur Anmeldung:**

1. Öffnen Sie Ihren Webbrowser und geben Sie die Plattform-URL ein
2. Geben Sie im Feld **E-Mail** Ihre registrierte E-Mail-Adresse ein
3. Geben Sie im Feld **Passwort** Ihr Passwort ein
4. Klicken Sie auf die Schaltfläche **Anmelden**

**Wichtiger Hinweis:** Der erste Benutzer, der sich auf der Plattform registriert, erhält automatisch die **Administrator**-Rolle, die ihm die Konfiguration des gesamten Systems ermöglicht.

## Anmeldung mit SSO (Single Sign-On)

Wenn Ihre Organisation SSO konfiguriert hat, erscheint unterhalb des Passwortformulars auf der Anmeldeseite eine Schaltfläche **Anmelden mit [Anbieter]**. Die Beschriftung der Schaltfläche zeigt den konfigurierten Anbieternamen an (z.B. «Anmelden mit Microsoft», «Anmelden mit Okta», «Anmelden mit SSO»).

**Schritte zur Anmeldung mit SSO:**

1. Öffnen Sie Ihren Webbrowser und geben Sie die Plattform-URL ein
2. Klicken Sie auf die Schaltfläche **Anmelden mit [Anbieter]**
3. Sie werden zur Anmeldeseite Ihres Identitätsanbieters weitergeleitet (z.B. Microsoft Entra ID, Google Workspace, Okta oder der OIDC-Anbieter Ihrer Organisation)
4. Authentifizieren Sie sich mit Ihren Unternehmensanmeldedaten
5. Nach erfolgreicher Authentifizierung werden Sie zurück zu Turbo EA weitergeleitet und automatisch angemeldet

**Hinweise:**

- Wenn Ihr Konto noch nicht in Turbo EA existiert, wird es bei der ersten SSO-Anmeldung automatisch erstellt (sofern die Selbstregistrierung aktiviert ist) oder mit einer zuvor erstellten Einladung verknüpft
- Wenn ein Administrator Sie bereits per E-Mail eingeladen hat, wird Ihre SSO-Anmeldung mit diesem Konto verknüpft und Sie erhalten die zugewiesene Rolle
- Meldet die Anmeldung, dass das Konto bereits mit einer anderen Identität verknüpft ist, bitten Sie die Administration, [die Verknüpfung zurückzusetzen](../admin/sso.md#sso-account-link)
- Ein SSO-Konto meldet sich ausschließlich über SSO an: Es hat in Turbo EA kein Passwort, und **Passwort vergessen?** sendet ihm keine E-Mail. Bei Bedarf kann die Administration das Konto auf ein lokales Passwort umstellen

## Neue Benutzer registrieren

Wenn Sie die Plattform zum ersten Mal nutzen, können Sie sich registrieren, indem Sie auf «Registrieren» klicken. Administratoren können Benutzer auch über die Administrationsoberfläche einladen (siehe [Benutzer & Rollen](../admin/users.md)).

## Sprache ändern

Die Plattform unterstützt acht Sprachen. Um die Sprache zu ändern:

1. Klicken Sie auf Ihr Profilsymbol (rechte obere Ecke)
2. Wählen Sie **Sprache**
3. Wählen Sie die gewünschte Sprache:
   - English
   - Español
   - Français
   - Deutsch
   - Italiano
   - Português
   - 中文 (Chinese)
   - Русский (Russian)

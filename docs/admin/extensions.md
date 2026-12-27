# Extensions

The **Extension Store** (Admin → Extensions) installs extensions that add capabilities to Turbo EA — extra metamodel content, integrations, background jobs, and even new pages — without changing the Turbo EA core ("clean core" principle).

Extensions can be installed two ways: **one click from the built-in Store** (when your instance has internet access), or by **uploading the file directly**. An extension is a signed `.teax` bundle. The file-based flow needs no store account or outbound connection, so the whole workflow works identically on **air-gapped** instances.

The page has two tabs: **Store** browses the vendor's extension catalogue with one-click install, followed by the **Community** section, and **Installed** manages what is installed, installs from files and holds a license if you have one. On the Installed tab, an extension that does not come from the Store carries a chip naming where it comes from: **Self-built**, **Third-party · *publisher*** or **Community · *publisher***.

The extensions in the Store are **built and signed by Turbo EA, and free**: they install and run without a license. A license, a signed text file, is only needed for an extension that is sold. Licensing stays in the product for that case, and the page only shows license prompts when something on your instance needs one.

You can also **build your own extension** for your instance, signed with your own key, at your own risk. See [Self-built extensions](#self-built-extensions).

Other Turbo EA users share extensions they built in the **community library**, listed in a **Community** section of the Store tab. Turbo EA does not build or review them, and you install them at your own risk. See [Community library](#community-library).

## Guides for each extension

Every extension published in the store has its own user guide — what it does, how to set it up, and how to use it day to day. See [Extensions](../extensions/index.md).

## How trust works

Two independent checks protect your instance:

1. **Provenance (signature).** Every bundle carries an Ed25519 signature. Turbo EA verifies it on upload *and again at every backend start*. Each extension comes from one of four origins, and each origin has its own signer and its own shape of extension key:

    | Origin | Signed by | Extension key |
    |---|---|---|
    | **Store** | the vendor keys built into Turbo EA | none of the shapes below |
    | **Self-built** | an operator key listed in the backend setting `EXTENSION_LOCAL_PUBLIC_KEYS` (empty unless you fill it) | starts with `local-` and holds no `--` |
    | **Third-party** (a full extension from the [community library](#community-library)) | its author's key, once you [trust that publisher](#trusting-a-publisher) on this page or on the server | `local-<publisher>--<name>` |
    | **Community** (a data-only pack from the community library) | the community library's key, built into the Turbo EA releases that offer data-only packs | `community-<publisher>--<name>` |

    The extension's key must match the signer, in both directions: a key of one shape is refused from any other signer. A publisher's key signs only that publisher's extensions, your own operator keys never sign one of them, and the community library's key signs nothing but data-only packs. Unsigned or tampered bundles, bundles signed by any other key, and bundles that break this rule are rejected. An extension that installs is exactly what its signer built.
2. **Activation (license), for a paid extension.** A free extension, which includes every self-built, third-party and community extension, runs as soon as it is installed. An extension that is sold runs only while a signed license file lists a usable entitlement for it. Each entitlement has its own expiry. Licenses are **bound to your instance ID**: a license issued for a different instance is refused. Only the vendor keys can sign a license: operator keys, publisher keys and the community library's key never can.

   The pasted license file is stored encrypted with your instance's `SECRET_KEY`. If you rotate `SECRET_KEY`, or restore a database backup onto a host configured with a different one, each paid extension shows *The stored license could not be decrypted* and pauses until you paste its license file again; no extension data is touched.

Where this page says an extension must be *licensed*, it means it has a usable entitlement. A free, self-built, third-party or community extension always has one; a paid extension has one while its license is current or in its grace window.

## Free extensions

A **free** extension requires no license at all. It installs and runs straight away: there is no purchase step and no license file to paste. The **Buy** and **Renew** actions are hidden for them. A **Free** label marks them on the Store and Installed tabs only while something on your instance or in the Store needs a license; when every extension is free, a label on every one would say nothing, so none is shown. The signature check still applies exactly as for paid extensions, so provenance is guaranteed either way. Because they need no entitlement, free extensions never lapse or enter a grace window.

The extensions in the Store are free from a given release of each one. An older version you installed under a license keeps needing that license until you update it to a free release; the page of each extension under [Extensions](../extensions/index.md) names the release. A [self-built extension](#self-built-extensions) is always free.

## Self-built extensions

Your organisation can build an extension for its own Turbo EA instance and sign it with its own key. Turbo EA is not involved: you build it, sign it and install it yourself. The engineer who builds it follows the [extension authoring guide](extension-authoring.md); a small working sample is in [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello) in the repository.

### What it can do, and the risk you take

A self-built extension can do everything a Store extension can: add fields and subtypes to card types, ship content, add pages, card panels and other UI, run backend routes and scheduled jobs, and declare any data access grant.

That is also the risk. Read it before you enable this:

- **Backend code runs inside the Turbo EA backend.** It is imported into the backend process and has the same reach as Turbo EA's own code: the database, the instance's secrets and the network.
- **UI code runs in every signed-in user's browser session**, with that user's access.
- **Limiting an extension to the SDK is a convention, not a sandbox.** `teax lint` reports a backend import of Turbo EA internals other than the SDK, but nothing at runtime stops code that does it.
- **Turbo EA does not review, support or warrant self-built extensions.** A Turbo EA upgrade can break one that reaches outside the SDK.

Install only code you would be prepared to run as part of Turbo EA itself.

### Enabling it

Registering a key is an operator setting, deliberately not something an administrator can switch on in the app: whoever controls the key can run code on the server.

1. Generate a key pair with `python scripts/extension-tools/teax.py keygen`. Keep the printed `TEAX_PRIVATE_KEY` secret; it signs your bundles.
2. Set the backend environment variable `EXTENSION_LOCAL_PUBLIC_KEYS` to the printed `TEAX_PUBLIC_KEY`. Separate several keys with commas or spaces. With Docker Compose, add it to your `.env` (the compose file passes it to the backend); with Helm, set it under `backend.extraEnv`.
3. Restart the backend.

An entry that is not a valid public key, or that is one of the vendor's keys, is ignored and logged once.

### The rules

- **The extension key must start with `local-`** (for example `local-risk-sync`). Turbo EA requires that prefix on every bundle signed with a key from `EXTENSION_LOCAL_PUBLIC_KEYS`, and refuses it on a vendor-signed one. It checks this at install and again at every backend start. So a self-built extension can never replace, update or pose as a Store extension. A key containing `--`, such as `local-alice--sync`, is reserved for the publisher it names: your own keys never sign it, even if you have not trusted that publisher.
- **No license is needed.** A `local-` extension runs as soon as it is installed.
- **It is installed from a file.** Upload the `.teax` with **Install from file…** on the Installed tab. It never appears in the Store, and the Store cannot install a `local-` key.
- **Your keys sign extensions only.** They are never used to check a license.

On the Installed tab a self-built extension carries a **Self-built** chip. Its tooltip reads *Built and signed by your own organization. Not built or reviewed by Turbo EA.*

### Removing a key

If you take a key out of `EXTENSION_LOCAL_PUBLIC_KEYS`, the extensions it signed fail their signature check at the next backend start. They are marked as failed and are not loaded; the error is shown on the Installed tab. Their data, tables and card values are kept. Put the key back and restart the backend, and they load again.

## Community library

The **community library** is where Turbo EA users share the extensions they build. It is a public GitHub repository, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), and its extensions are listed in the **Community** section at the foot of the **Store** tab, under the notice *These extensions are shared by other Turbo EA users. They are not built or reviewed by Turbo EA: install them at your own risk.*

What the library is, and what it is not:

- **It is a place where authors publish their own work.** Automated checks run on every submission. Nobody at Turbo EA reviews, tests, supports or warrants what is published there.
- **It is not the Store.** Store extensions are built and signed by Turbo EA. The Store never lists a community extension, and the Community section never lists a Store extension.
- **Every extension in it belongs to the GitHub account that first published it.** Only that account can publish a new version of it.

To share an extension of your own, see [Publishing to the community library](extension-authoring.md#publishing-to-the-community-library) in the authoring guide.

### The two kinds of community extension

Every entry carries one of two chips.

**Adds data only.** A data pack adds to your metamodel and inventory: card types, relation types, stakeholder roles, principles, compliance regulations, resource types, tag groups, tags, cards, relations, and extra fields and subtypes on existing card types. The library checks and publishes these packs automatically and signs them with its own key. Turbo EA does not rely on those checks: it applies the following limits itself when the pack is installed, and checks the pack's files again at every backend start.

- **It cannot run code.** A pack that carries backend or UI code, or any file besides its data and a readme, changelog or license, is refused.
- **It only adds.** If installing it would change anything that already exists on your instance, such as a card type, a card or a tag, the install is refused and nothing is written. A row identical to one you already have is accepted, so installing the same pack twice changes nothing.
- **It cannot attach anything to your own data.** Its relations and tags may only link cards and tag groups the pack itself brings, and a card it adds may only sit under a parent card the pack itself brings.
- **It ships no calculations and no surveys.** A calculation rewrites values on existing cards, and a survey addresses people.
- **Fields it adds to existing card types use the built-in field types only.**

A Turbo EA release that does not carry the community library's key offers no data packs: the Community section then lists full extensions only, and a data pack is refused if you upload it as a file.

**Full extension.** A full extension can do everything a Turbo EA extension can: run backend code, add pages and other UI, use every [data access grant](#data-access-grants) and change data through it. It has exactly the reach of a [self-built extension](#self-built-extensions), and the same risks. Its author signs it with their own key; the library never signs one. Your instance installs a full extension only after its publisher has been [trusted](#trusting-a-publisher). Until then, its tile offers **Trust publisher…** instead of **Install**.

### Installing a community extension

Anyone whose role grants `admin.manage_extensions` can install from the Community section.

1. Open **Admin → Extensions**, stay on the **Store** tab and scroll to **Community**. Click a tile to see the extension's description, its **Publisher**, **Version**, what it **Contains**, its **Size**, when it was **Published** and which Turbo EA version it **Requires**, with a **Source** link to its files in the library and a **Report** link to report a problem with it.
2. Press **Install**. A confirmation says who shared the extension and what it can do. Tick *I understand this extension is not built or reviewed by Turbo EA and I install it at my own risk.* and press **Continue to preview**.
3. Turbo EA downloads the extension, checks that the file is exactly the one the library lists, verifies its signature and opens the install dialog with a preview of everything it would add. Nothing is written yet.
4. Review the preview and press **Install extension**. A Store install can apply in one click; a community install always stops on the preview.

A tile shows **Needs a newer Turbo EA** when the extension requires a newer version than yours, and **Key does not match** in the case described under [The key fingerprint](#the-key-fingerprint).

You can also install a community extension with **Install from file…**, for example on an instance without internet access. The same signature check and the same limits apply, and the publisher of a full extension must be [trusted](#trusting-a-publisher) first. Trusting on the page needs access to the library, so an instance without internet access uses the [server variable](#trusting-a-publisher-on-the-server).

### Trusting a publisher

A full extension runs code on your server, so trusting its publisher is a decision of its own, with its own permission: **Trust extension publishers** (`admin.trust_extension_publishers`). The Admin role has it. A custom role that can manage extensions does not have it unless you grant it; someone in such a role sees the dialog without the button and has to ask an administrator.

1. On the full extension's tile or in its details, press **Trust publisher…**. The dialog shows the publisher, the **Key fingerprint** and a warning about what trusting means.
2. Check the fingerprint (see [below](#the-key-fingerprint)).
3. Press **Trust and install**. Turbo EA reads the library again and trusts the publisher only if the key listed there still has the fingerprint you were shown.
4. The usual install preview opens. Review it and press **Install extension**. Nothing is installed before that.

Trusting a publisher needs no restart. An extension that carries backend code still needs one backend restart after it is installed, like any extension with backend code. When the extension needs a newer Turbo EA than yours, the button reads **Trust publisher** and nothing is installed.

You trust a key, not one extension. **Every extension that publisher signs, and every later version of it, can then be installed on your instance**, with the access shown in its install preview. You still see each version's preview before it is applied, but nobody at Turbo EA has reviewed it. The key is limited to that publisher: it signs only extensions named `local-<publisher>--<name>`, and never a Store extension, a self-built one, another publisher's extension or a license.

Only publishers listed in the community library can be trusted on the page, with the key the library lists for them. Nobody can type or paste a key there. Keys for your own [self-built extensions](#enabling-it) are still set on the server. A publisher or an extension that the library has [withdrawn](#withdrawn-extensions) cannot be newly trusted from the page.

Each time a publisher is trusted or removed on the page, the [Security & admin log](audit-log.md) records it with who did it. An attempt that was refused because the key had changed or cannot be trusted is recorded too.

### Trusting a publisher on the server

The person who operates your deployment can also trust a publisher in the backend environment variable `EXTENSION_LOCAL_PUBLIC_KEYS`, with an entry of the form `<publisher>=<key>`. Use this when the instance cannot reach the community library, or when [trusting on the page is switched off](#switching-in-app-trust-off): the **Trust publisher…** dialog then shows the exact entry, with a **Copy** button.

1. Add the entry to the variable. Separate several entries with commas; keys already listed there for your self-built extensions stay as they are. With Docker Compose, edit your `.env`; with Helm, set it under `backend.extraEnv`.
2. Restart the backend. The tile now offers **Install**.

An entry that is not a valid key, that repeats a key already listed, or that names a publisher a second time is ignored, and the backend log says so once. Both ways work side by side.

For a publisher trusted in both places, the server's entry is the one that counts, and the next backend start drops the trust given on the page and records that in the [Security & admin log](audit-log.md). Removing the server's entry later therefore really stops trusting that publisher. As long as an entry names a publisher there, even one that is not a valid key, that publisher cannot be trusted on the page.

### Removing a trusted publisher

The **Installed** tab lists every trusted publisher under **Trusted publishers**, with the key fingerprint and the extensions installed from that publisher. A publisher trusted on the page also shows who trusted it and when. One trusted in the server variable reads **Set on the server**.

To stop trusting a publisher that was trusted on the page, press **Remove**. This needs the same permission as trusting one. A publisher set on the server can only be removed there: take the entry out of `EXTENSION_LOCAL_PUBLIC_KEYS` and restart the backend.

From then on, nothing new from that publisher can be installed or updated. **Extensions already installed keep running until the next backend restart.** They then fail their signature check: they are marked as failed and not loaded, and their data is kept, as when you [remove a key](#removing-a-key) of your own. To stop an extension right away, uninstall it.

The Installed tab marks each installed extension whose publisher is no longer trusted. If you change your mind, press **Trust publisher…** on the extension's tile in the Community section: trusted again before the next restart, the extension keeps loading. After a restart that did not load it, trust the publisher again and restart the backend once more.

### The key fingerprint

The fingerprint is a short summary of the publisher's key (its SHA-256 hash, shown in groups of four characters). It lets you check that the key you are about to trust is the one the publisher really uses, without comparing the long key itself. If you know the publisher, ask them for their fingerprint through a channel other than the library and compare the two.

A tile shows **Key does not match** when the library lists a different key for a publisher than the one trusted on your instance: the publisher changed their key, or the key listed is not theirs. Nothing from that publisher can be installed or updated from the library until this is settled. Turbo EA never replaces the trusted key by itself. First check with the publisher, then:

- **If the publisher was trusted on the page**, press **Remove** under **Trusted publishers** on the Installed tab, then trust the new key from the extension's tile.
- **If the publisher is set on the server**, the operator replaces the entry in `EXTENSION_LOCAL_PUBLIC_KEYS` and restarts the backend.

Installed extensions that the old key signed fail their check at the next restart, until you install their versions signed with the new key.

### Switching in-app trust off

The backend environment variable `EXTENSION_IN_APP_PUBLISHER_TRUST` says whether publishers can be trusted on the page. It is `true` by default. Switch it off on hosted or locked-down deployments, where administrators must not be able to decide whose code runs on the server.

To switch it off, set it to `false` (in your `.env` with Docker Compose, under `backend.extraEnv` with Helm) and restart the backend:

- The **Trust and install** button is gone, and the dialog shows the [entry to add on the server](#trusting-a-publisher-on-the-server) instead.
- Publishers that were trusted on the page are no longer trusted. Their extensions fail the signature check at that start and are not loaded; their data is kept.
- Publishers set in `EXTENSION_LOCAL_PUBLIC_KEYS` are not affected.

Set it back to `true` and restart the backend, and the publishers trusted on the page are trusted again.

### Where the list of trusted publishers is kept

The publishers trusted on the page are kept in a file on the backend's data volume, `data/extension_trust/publishers.json`, encrypted with a key derived from your instance's `SECRET_KEY`. They are not in the database. This means:

- **A workspace import or a database restore never trusts a publisher.** On a new host, trust each publisher again.
- **The list is backed up with the data volume**, like the installed extensions.
- **Changing `SECRET_KEY` empties the list.** Trust the publishers again; until you do, their extensions fail the signature check when the backend starts.

### Updates

When the library publishes a newer version of an extension you installed, its tile shows **Installed *version* · update available** and its button reads **Update to *version***. An update goes through the same confirmation and preview as a first install. A data pack's update may only add as well, so it never changes what an earlier version put on your instance.

Only the GitHub account that first published an extension can publish a new version of it. The library makes a new extension or a new version available 48 hours after it is accepted. Turbo EA does not send a notification when a community extension has a newer version: open the Community section to see it.

### Withdrawn extensions

The library can withdraw an extension, some versions of it, or everything a publisher has published, and gives a reason. A withdrawn extension disappears from the Community section and can no longer be installed or updated from it. Once your instance has read the library's list, a withdrawn data pack is also refused from a file; a full extension uploaded as a file is not, because you decide which publishers you trust.

Where a withdrawn extension is installed, its row on the Installed tab shows *Withdrawn from the community library. It keeps running here; consider disabling or uninstalling it.* followed by the reason. **Turbo EA never disables it for you**: you decide whether to keep, disable or uninstall it.

Once a day, while a community or third-party extension is installed, the instance reads the library's list of withdrawals. When an extension you run has been withdrawn, everyone whose role grants `admin.manage_extensions` gets one notification in the bell for that version, under the **Extension Update Available** type. This check runs with the Store's daily check and is switched off with it, under [Admin → Settings → Update notifications](settings.md#update-notifications).

### Community extensions on the Installed tab

A data pack carries a **Community · *publisher*** chip, and a full extension a **Third-party · *publisher*** chip. Hover over the chip to read where the extension comes from and that it was not built or reviewed by Turbo EA. Neither kind needs a license.

Disabling or uninstalling a data pack removes the fields it added to existing card types (their values stay on the cards, as with any extension). Unlike other extensions, it does **not** hide the card types its content brought: those card types, and the cards, tags and relations it added, stay as they are. Delete them yourself if you no longer want them.

### Switching the section off

The backend environment variable `EXTENSION_COMMUNITY_URL` says where the library's index is read from. By default it points at the public library.

- **To switch the section off**, set it to an empty value (`EXTENSION_COMMUNITY_URL=` in your `.env` with Docker Compose, an empty value under `backend.extraEnv` with Helm) and restart the backend. The Community section disappears, the daily check for withdrawn extensions stops and the instance no longer contacts the library. Extensions you installed keep running.
- **To use a copy of the library**, set it to the address of that copy's `index.json`. The **Source** and **Report** links are then not shown.

An instance without internet access that keeps the default shows *The community library could not be reached right now.* in the section; switch the section off to hide it.

### What stays at your own risk

- **Automated checks do not prove an extension is safe.** The library's checks and Turbo EA's own limits catch known problems. They cannot tell you what a full extension's code will do, or whether the data a pack adds is correct.
- **Trusting a publisher trusts their future versions too**, for as long as they stay under **Trusted publishers**.
- **A full extension carries every risk of a [self-built extension](#what-it-can-do-and-the-risk-you-take)**, written by someone outside your organisation.
- **A data pack cannot run code or change your existing data, but it can add things you do not want.** Read the preview before you press **Install extension**.
- **Uninstalling a data pack does not remove what it added.**

## Your instance ID

Every installation generates a unique **instance ID** (`TEA-XXXX-XXXX-XXXX`) once, shown at the top of Admin → Extensions with a copy button. You only need it for a paid extension or a license issued to you. It is your licensing identity: quote it when purchasing (the in-app Store sends it automatically; the storefront checkout asks for it) so that every extension bought for this instance — by any administrator, under any email — lands in one combined license. It identifies your instance only; it is never a credential, so it is safe to share with your vendor.

![Extensions — Installed tab with the instance ID](../assets/img/en/93a_admin_extensions_installed.png)

The ID travels with a workspace transfer, so moving to a new host keeps your license working. The installed extensions do not travel: a workspace bundle carries the fields, values and calculations an extension added, but not the extension itself, so on the new host its cards look complete while the Store offers **Install**. Install each extension again there (and paste the license again for a paid one; upload a self-built one again and register its key in `EXTENSION_LOCAL_PUBLIC_KEYS` on the new host; for a third-party one, [trust its publisher](#trusting-a-publisher) again) — the workspace import lists the extensions it found that the new host has not installed. After a **full reinstall** the instance gets a new ID — ask your vendor to re-issue your license for it (a quick "re-key" on their side).

## The Store tab

The **Store** tab works out of the box and lists the vendor's published extensions as a grid of compact tiles — logo, name, state (installed version, license state, or **Free** when the label applies) and price. A free listing's price follows the **Free** label: it is shown only while something on your instance or in the Store needs a license. Click any tile to open a large details window: a screenshot gallery on one side — step through it with the arrows or the thumbnails, click a screenshot to view it full size — and, beside it, the full description, category tags, source/licence credits and the actions. When the store publishes release notes for the extension, the two most recent releases appear under **What's new**, with a **Full changelog** link to the extension's page on the store. Extensions that ship no artwork show a generated tile carrying their initials.

![Extensions — Store tab](../assets/img/en/93_admin_extensions_store.png)

A free listing offers **Install** only. The **Buy**, plan and trial actions below appear only on a listing that is sold.

- **Buy** opens the payment page in a new browser tab. Once the payment is confirmed, your license applies automatically (a copy also arrives by email).
- **Buy** is offered whenever no subscription renews the extension for you: when you hold no license for it, during and after a trial, and also when you hold a license with an end date that was issued to you directly (an evaluation or an offline license) — before that date, during its grace window and after it. So you can subscribe ahead of the end date and never have a gap. It is not offered while a subscription is renewing the extension, or for a license with no end date.
- Some listings are sold on **two plans**: a monthly one and a yearly one, the yearly usually at a discount. Their details window then offers **Buy monthly** and **Buy yearly** instead of a single Buy, and either one takes you to the same checkout.
- **Install** (or **Update** when a newer version is published) downloads the bundle. For a paid extension it checks your license first — if the extension isn't licensed yet, a dialog offers to buy it or paste a license, then continues automatically. The download goes through the exact same signature verification and dry-run preview as a manual upload. Extensions with a demo show a **See it in action** link. The button reads **Update** only for an extension you already have installed; on anything else it is a plain **Install** that fetches the published version.

The catalogue is arranged in five sections — **Strategy, Planning & Transformation**, **Governance & Automation**, **Integrations**, **Regulations** and **Services** — each with its own heading, so you can see at a glance what kind of listing each one is; anything the catalogue has not classified appears under **Other** at the end. Within the sections, tag pills (commercial, topics such as integration, and free while something in the Store or on your instance needs a license) work as a filter: a filter bar appears above the list, clicking pills narrows it (several pills combine), sections with no match disappear, and **All** resets the view.

A **service listing** — an offering with nothing to install, such as a support subscription — is sold and licensed like an extension but carries no bundle. Its tile and details window offer **Buy** only, show no version, and say so plainly; once the purchase is confirmed the same entitlement chip (*Renews on …*) appears on the tile, and your confirmation email explains how to use what you bought.

The Store never lists or installs a self-built or community extension: an extension key starting with `local-` or `community-` is refused from the Store, and so is a downloaded bundle whose extension key differs from the listing you installed. Self-built extensions are uploaded on the Installed tab, and community extensions are installed from the Community section below the Store's own listings.

The Store tab is read-only and anonymous: no account, no token, and nothing about your instance is sent anywhere — it only reads the vendor's public catalogue. Air-gapped instances need no configuration — the tab simply shows a friendly hint — and use the file-based flow below; the vendor's storefront website offers the same purchases and downloads from any internet-connected browser. If something between your instance and the store blocks the request — a proxy, a firewall, or bot protection in front of the store — the tab says so and names the HTTP status it got back, so a blocked instance is never mistaken for an air-gapped one.

The instance also **checks the catalogue once a day** and tells you what changed, so a new extension — or a security fix to one you already run — does not wait until somebody happens to open this page. Administrators (anyone whose role grants `admin.manage_extensions`) get a notification in the bell when a new extension is published to the store, and another when an extension they have installed has a newer version. Each change is announced once, and a busy release day arrives as one notification per kind rather than one per extension. Nothing is downloaded or installed — the notification simply brings you here. The daily check can be switched off entirely under [Admin → Settings → Update notifications](settings.md#update-notifications).

The tab also shows when the store was last read, and a **Check now** button that runs the check immediately and reports what it found — so you can confirm the daily check is working without waiting a day. If a check failed, the reason is shown here rather than staying silent.

## Trials

Trials apply only to an extension that is sold. Such an extension may offer a **free 30-day trial** — look for the **Start 30-day trial** button on the Store tab (or the trial option on the store website). Starting a trial works like a purchase without the payment: no credit card is needed, your license updates automatically (a copy also arrives by email for air-gapped installs), and the extension runs with full functionality for 30 days.

- Each Turbo EA instance can trial a given extension **once**.
- A trial ends exactly on its end date — there is no grace period. The extension then stops running until you subscribe; **your data is never deleted**, and everything comes back the moment a subscription license is applied.
- The Installed tab shows trial entitlements as **Trial until …**.
- Trials end by themselves — there is nothing to cancel and nothing is ever billed.

## Installing an extension

1. For a paid extension, apply your license first if you have not done so yet (see below). A free or self-built extension needs none.
2. Open **Admin → Extensions** and press **Install from file…** above the catalogue on the Store tab or above the list on the Installed tab (and inside the notice shown when the store cannot be reached), then upload the `.teax` file you received or built.
3. Turbo EA verifies the signature and opens an **install dialog** with a **preview**: for content-carrying extensions this is a dry-run of every card type, tag group, card, and relation the extension would create or update — nothing is written yet.
4. Review the preview — it scrolls inside the dialog — and press **Install extension** at the foot of the dialog, where the action stays put however long the preview is.
5. If the extension carries backend code, a banner asks you to restart the backend container (`docker compose restart backend`). Content and UI extensions are active immediately — users pick up new UI on their next page load.

Uploading the same bundle again is safe — the preview shows everything as "skipped" and applying changes nothing.

## Updating an extension

When the store publishes a newer version of an installed extension, the Installed tab shows an **Update to X** chip next to the extension's version (and the Store tab's button turns into **Update**). On the Store tab the extension's tile names both facts in one chip — the version you have and that an update is available, for example **Installed 1.0.0 · update available** — so an installed extension never reads as one you still have to install. Clicking **Update to X** or **Update** verifies the signature and downloads the bundle, then shows you **what is in the release** — the extension's own release notes, with a **Full changelog** link to the rest — with **Install** and **Cancel**. Nothing is written until you press **Install**, and **Cancel** discards the download. A first installation has no previous version to compare against, so it still applies in one click. While an install or update runs, the button (or chip) shows a spinner and stays disabled until it finishes, and the install dialog shows the run wherever you started it from. Two safeguards apply:

- Updating an extension you have deliberately **disabled** keeps it disabled — the new version lands on disk, but its content stays hidden and nothing runs until you enable it again.
- Installing a bundle **older** than the installed version asks for an explicit confirmation first: a downgrade may not understand data written by the newer version. Nothing is deleted either way.

When Store updates are waiting, an **Update all (N)** button appears beside **Install from file…**, on both tabs. It opens one review of all of them: each extension with its installed and new version, and its release notes when you open its row. Press **Update N extensions** and Turbo EA updates them one after another without asking again. If one fails, the others are still updated. **Stop** ends the run once the current extension has finished. Keep the page open until the summary appears: leaving it ends the run as well. The run also ends when an update neither finishes nor fails, so that two updates never run at the same time; the ones after it have not been touched, and you can press **Update all** again once that update has settled. The summary at the end lists what was updated, what failed and why, what was skipped, and whether the backend needs a restart. An update that needs a license first is listed but not included: update that extension on its own. Extensions from the [community library](#community-library) are never part of **Update all**, because each of their updates stops on its own preview.

When the update lands, everyone who can use the extension gets an **Extension Updated** notification in the bell, and can open the same release notes from it. A community data pack is the exception: its update sends no notification, and only administrators can read its release notes. It is on by default and never sent by email; each person can mute it under their notification preferences.

## Licenses and renewal

This section applies to a paid extension, or to a license issued to you directly. Free and self-built extensions need none of it.

When nothing on your instance needs a license (none is installed, every installed extension is free and the Store sells nothing), the Installed tab shows no license notice, only a plain **Enter license…** button. When something does need one and no license is installed yet, the tab shows the notice *No license installed* with the same button. The purchase hints on the Store tab and on the instance ID follow the same rule.

Apply a license via **Enter license…** on the Installed tab (paste the text or upload the file) — the button also appears on each extension row that needs one. The page then shows the licensee and one chip per entitlement with its expiry date.

Your instance holds **one license at a time** — applying a new one replaces the previous one. Store-issued licenses always contain every purchase made for your instance, so replacing is safe. If you also hold manually issued licenses, ask your vendor for one combined license instead of installing per-extension files; should a license you apply drop entitlements the current one still covers, Turbo EA lists them and asks for confirmation first (no data is deleted either way).

When an entitlement passes its expiry it enters a **grace window** (30 days by default): everything keeps working and administrators see a warning banner. After grace the extension is **soft-disabled** — its pages disappear, its API refuses requests, and its background jobs pause. **No data is ever deleted.** Applying a renewed license file restores everything instantly, without a restart.

Licenses bought through the Store renew themselves on connected instances: after each successful payment, your instance fetches the extended license automatically — nothing to paste. Renewal on an air-gapped instance is: paste the updated license file from the renewal email (or request one from your vendor) — nothing else.

### Moving from a directly issued license to a subscription

A license issued to you directly — for an evaluation, for example — has an end date and does not renew. To keep the extension running, subscribe from the **Store** tab (**Buy** on the extension's tile or in its details window) at any time before or after that date. **Renew** on the Installed tab leads to the same place: when the store has no newer license for you, the dialog that opens offers **Buy** for that extension next to the box for pasting a license.

The license your purchase brings replaces the one you hold. If the one you hold also covers other extensions that the purchased license does not include, Turbo EA stops before applying it, lists those extensions and asks you to confirm — the same confirmation as for a pasted license. If you cancel, nothing changes and your purchase is not lost: its license is in your confirmation email, to paste whenever you are ready. To keep everything under one license, ask your vendor to add the other entitlements to your store license first.

### Auto-renew status and cancelling

Each entitlement chip states what happens on its date: **Renews on {date}** for an active subscription, or **Expires {date} — will not renew** after a cancellation. This comes from the signed license itself, so it is accurate on air-gapped instances too — the license file emailed after any subscription change carries the updated status; paste it and the chip is current.

To see the renewal date, cancel or restore auto-renew, change the payment method, or download invoices, use **Manage subscription** next to the licensee name (shown for store-bought licenses). It opens your billing portal in a new tab — no account needed. On an air-gapped instance the button cannot reach the store; use the **Manage subscription** link included in every license email instead (your browser only needs internet access, your Turbo EA instance does not).

Cancelling never switches anything off immediately: the extension keeps working until the end of the paid period, then the normal grace + soft-disable flow applies. **Your data is never deleted**, and resubscribing restores everything.

## Enabling, disabling, and uninstalling

- The **Enabled** switch soft-disables an extension immediately (no restart) and can be flipped back at any time. For content packs this hides their card types from the metamodel — cards stay where they are.
- **Uninstall** removes the extension's files and hides its card types from the metamodel. Cards and the extension's own tables are deliberately kept, and everything — types included — reappears if you reinstall.

## Permissions

The whole page and all its API routes are gated by the dedicated `admin.manage_extensions` permission (granted to the built-in Admin role). Trusting a community publisher, and removing one, needs a second permission, `admin.trust_extension_publishers`, which only the Admin role has by default (see [Trusting a publisher](#trusting-a-publisher)). Extensions can define their own permission keys (`ext.<name>.…`), which appear in **Admin → Users & Roles** once the extension is loaded.

## Advanced field capabilities

Some extensions unlock **custom field types** — new kinds of field beyond the built-in set (for example a configurable rating from 1–5 or 0–10). They appear in the metamodel field editor **only while the extension that provides them is installed and licensed**. If such an extension is later disabled or its license lapses, the values you already captured keep displaying as plain read-only text — nothing is blanked or deleted — and the custom types simply disappear from the field editor until the extension is active again.

### Fields an extension adds to your card types

An extension can add a section of fields to an existing card type (for example a block of regulatory attributes on Applications). Those fields can be **changed only while the extension is enabled and licensed** (an active subscription, its grace window, or a free extension). When the extension is disabled or its license lapses:

- the values stay on every card and remain visible — nothing is blanked or deleted;
- the fields become **read-only** everywhere: on the card (marked with a lock and a **read-only** chip), in the inventory's grid edit and mass edit, in spreadsheet imports, through the REST API, the MCP server and other extensions. A change to one of them is refused with the error `extension_fields_locked`; saving a card without touching them keeps their values as they are;
- imports from ServiceNow or another platform, and rolling back a batch in the Audit log, leave such a field at its current value and note that it was skipped, while the rest of the record is applied.

Applying a renewed license or enabling the extension again makes the fields editable at once, no restart needed. In the metamodel editor these fields stay attributed to their extension: removing or adding that attribution is not possible. While the extension is installed and enabled, saving the card type in the metamodel editor or importing a workspace bundle never removes the section, fields or subtypes it added: the editor offers no delete for them (a section of your own that holds one of its fields can be deleted once you move that field out), and the only way to remove them is to disable or uninstall the extension. You can still rename the section, move its fields into sections of your own and change a field's label: saving the card type and restarting keep those changes. Fields you moved stay where you put them, but updating the extension or enabling it again restores the section name and field labels the extension defines. If such a field was lost some other way, it is restored automatically at the next startup. What a disabled or uninstalled extension left behind (for example a section kept because it holds a field of your own) can be deleted like any other section.

### Lifecycle dates set by an extension

An extension can keep chosen lifecycle phases of some cards up to date by itself — for example a rule that derives an application's **Active** and **End of Life** dates from the dates of its relations. While it does, those dates are set **automatically**: the card's Lifecycle section marks them with an **Automatic** chip naming the extension, and nobody can change them by hand — not in the card, a spreadsheet import (which skips them and reports how many), the REST API or the MCP server (both refuse with the error `lifecycle_maintained`). The card's other phases stay editable, kept in chronological order with the automatic ones. An extension needs the `core.cards.maintain_lifecycle` grant (below) to do this.

The lock holds **only while the extension is enabled and licensed**. Disabling or uninstalling it, or letting its license lapse, makes every date editable again at once — no restart needed — and **never deletes a value**: the dates the extension set stay on the card until someone changes them. Automatic dates are ordinary lifecycle dates for everything else: they appear in the card's **History** under the extension, they can break an approved card's approval like any other change, and reports that read the lifecycle — the [Cost Report](../guide/reports.md#cost-report), the [Lifecycle Report](../guide/reports.md#lifecycle-report) and the reports with [time travel](../guide/reports.md#time-travel) — follow them.

**Field help text** — collapsible guidance shown under a field while people enter data — needs no extension: since version 2.174.0 any metamodel admin writes it in the field editor (see [Metamodel](metamodel.md)). An extension can still ship help text with the fields it contributes; that help is shown read-only in the field editor.

## Data access grants

Most extensions only work with their own data. An extension that integrates with core data — for example a connector that syncs todos with an external task tracker such as Jira or MS Planner ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — must declare **grants** in its signed manifest:

- `core.todos.read` / `core.todos.write` — read or change todos through the extension SDK. Write implies read. On system todos (such as sign-off requests) a sync extension can only set the external reference shown as a chip — it can never complete, edit, reassign or delete them, and it can never touch todos owned by another extension.
- `core.events.todo` — receive todo change events, so a connector reacts to a completed todo immediately instead of on its next polling cycle.
- `core.users.read` — look up users (name, email, active flag only) so a connector can match assignees with accounts in the external tool. No role, login or preference data is exposed, and extensions can never change users.
- `core.cards.read` — read cards, relations and the metamodel, e.g. so a connector can match your applications against records in an external system. Archived cards stay out of view.
- `core.cards.write` — create, update or archive cards, add relations and set tags, with exactly the validation the app's own editor applies. Updates merge field values rather than replacing them, so an extension can never wipe data it does not manage, and there is **no permanent delete** — archiving, with its restore window, is the only removal an extension can perform.
- `core.events.card` — receive card and relation change events, so a connector reacts to inventory changes immediately instead of on its next polling cycle.
- `core.notifications.channel` — deliver the notifications you opt in to on a channel of the extension's own, such as a chat message. The extension receives a notification's title, message and link plus your user id; it does not receive your email address unless it also declares `core.users.read`, and it never receives a type you have not switched on for it. Notifications that stay in the bell only are never sent to an extension channel. Every extension channel starts switched **off** for every notification type — the administrative notices included (new extension, extension update, Turbo EA update): open your notification preferences from the bell and switch the channel's column on for the types you want there. A notice that was already shown in the bell before the channel was switched on is not sent again.
- `core.adr.read` — read architecture decision records (reference, title, status, linked cards and the extension's own data on them).
- `core.adr.write` — file a **draft** architecture decision and link it to active cards, for example an extension that records the outcome of an analysis as a decision for people to review. Write implies read. An extension can never sign a decision, send it for review or change its status — those stay with your users — and it can only store data under its own `ext.<key>.*` keys on the record. Each filing is recorded in Admin → Audit log as an `ext:<key>` batch.
- `core.risks.read` — read the risk register (reference, title, category, level, status, owner, linked cards).
- `core.risks.write` — raise a risk and link it to cards, for example a rule that files a risk when an application crosses a cost threshold without an owner. Write implies read. A risk raised this way shows **Extension** as its source in the register, gets its reference from the same sequence as everyone else's, and its owner receives the usual todo and notification. An extension may later update the title, description, owner and target date of the risks **it** raised — never anyone else's, and never a risk's status: moving a risk through its workflow, accepting it and closing it stay with your users.
- `core.notifications.send` — send a notification to named people, for example "a rule you set up just fired". It arrives as the **Extension notice** type, or as a type the extension declares for itself, which then gets a row of its own in each person's notification preferences (in-app on, email off by default) — either way each person decides whether it reaches their bell, their inbox or an extension channel, and can switch it off. Some of these notifications open their details in the app when clicked, offering the related card and the extension's own page only to people who may open them. The link in such a notification can only point inside Turbo EA.
- `core.cards.maintain_lifecycle` — set chosen lifecycle phases of cards automatically and lock them against manual edits while the extension is active (see [Lifecycle dates set by an extension](#lifecycle-dates-set-by-an-extension)). Disabling the extension or a lapsed license releases the lock and keeps the values.
- `core.stakeholders.write` — assign or remove stakeholder roles on cards, using exactly the roles the card type defines. This is a separate grant from `core.cards.write` because a stakeholder role gives the person permissions on the card.
- `core.surveys.read` — read a survey's name, status and how many of its requests were answered.
- `core.surveys.write` — send a data-maintenance survey to the stakeholders of a set of cards, for example a scheduled rule that asks the owners of every mission-critical application below the data-quality target to complete their cards — one request per person instead of one todo per card. Write implies read. The survey appears in **Admin → Surveys** with no author, its fields are exactly those the card type defines, and each person gets the usual survey notification. An extension can never close a survey or apply its answers — those stay with you — and rolling back the run that sent it (Admin → Audit log) closes the survey and withdraws the requests nobody had answered yet.
- `core.agent.tools` — offer some of the extension's own operations to AI assistants through the [MCP server](mcp.md#extension-operations), such as listing or creating the extension's records. An assistant sees them only while the extension is installed, enabled and licensed, and only those its user's permissions allow; it calls them with that user's own sign-in, so the extension's permission checks apply as in the web app. Extension configuration — settings, credentials, connection tests, demo data — is never offered, and neither are file downloads.

Grants ride inside the signed bundle, so they are fixed at packaging time and visible before you install. They only apply while the extension is installed, enabled and licensed — disabling it or letting the license lapse revokes access immediately, no restart needed. Every change an extension makes is recorded in **Admin → Audit log** under the **Extension** origin as an `ext:<key>` batch with per-field diffs, and can be rolled back from there like any other batch. A todo mirrored from an external tracker shows a chip linking to the external item.

Operators keep the last word on inventory writes: setting the environment variable `EXTENSION_WRITES_ENABLED=false` pauses every extension write (reads keep working) once the backend has started again — with Docker Compose, set it in `.env` and run `docker compose up -d` — and `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` cap how much a single extension can change per batch and per minute.

## Where extension pages appear

Extension pages appear in the navigation once the extension is installed and licensed — usually as their own top-level menu item, though some are placed inside a core menu alongside the built-in entries: reports under **Reports**, and governance, risk or compliance pages under **GRC**. A grouped page falls back to a top-level entry when its menu is unavailable — the module is switched off, or you lack its permission — so it never disappears from the navigation.

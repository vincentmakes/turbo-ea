# local-hello — a self-built extension sample

The smallest extension that uses every kind of code an extension can ship:

| Part | Where | What it does |
|---|---|---|
| Metamodel | `extension.json` → `metamodel.field_sections` | Adds a "Hello note" text field to Application cards, in its own section. |
| Backend | `backend/` (a Python package built into a wheel) | One permission, `ext.local-hello.view`, and one route, `GET /api/v1/ext/local-hello/hello`, gated by it. |
| Frontend | `frontend/entry.js` (plain ES module, no build step) | One page at `/ext/local-hello/hello` that calls the route. |

It is a starting point, not a product: copy the folder, rename the key
(keep the `local-` prefix), and replace the contents. The full guide is
[`docs/admin/extension-authoring.md`](../../../docs/admin/extension-authoring.md).

## Build and install

From the repository root, with Python 3.11+ and the `cryptography` package:

```bash
TEAX=scripts/extension-tools/teax.py
SRC=examples/extensions/local-hello

# 1. Once: a signing key. Keep TEAX_PRIVATE_KEY secret; put TEAX_PUBLIC_KEY in
#    the backend's EXTENSION_LOCAL_PUBLIC_KEYS and restart the backend.
python $TEAX keygen

# 2. The backend wheel (the bundle installs wheels, not source).
pip wheel --no-deps -w $SRC/wheels $SRC/backend

# 3. Check, then pack and sign.
python $TEAX lint $SRC
python $TEAX pack $SRC --key-file my-signing.key --out local-hello-1.0.0.teax
```

Upload `local-hello-1.0.0.teax` on **Admin → Extensions → Installed**, apply
it, and restart the backend so the route is mounted. Then grant
`ext.local-hello.view` to a role to see the **Hello** page.

## Rules the sample follows

- The key starts with `local-`. Core requires that on every bundle signed with
  a key from `EXTENSION_LOCAL_PUBLIC_KEYS`, and refuses it on any other.
- The backend imports core only through `app.services.extensions.sdk`;
  `teax lint` reports anything else.
- The page gets React, MUI and the API client from `window.TurboEA.sdk`
  instead of bundling its own.
- Self-built extensions run inside your Turbo EA instance with the same reach
  as core code. Build only what you would run as part of core, at your own risk.

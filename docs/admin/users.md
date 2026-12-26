# Users & Roles

![User and Role Management](../assets/img/en/21_admin_users.png)

The **Users & Roles** page has two tabs: **Users** (manage accounts) and **Roles** (manage permissions).

#### User Table

The user list is an **AG Grid** (the same Quartz layout used on the [Inventory](../guide/inventory.md) page) with a resizable filter sidebar on the left. The displayed columns are:

| Column | Description |
|--------|-------------|
| **Name** | User's display name |
| **Email** | Email address (used for login) |
| **Role** | Assigned role (selectable inline via dropdown) |
| **Auth** | Authentication method: "Local", "SSO", "SSO + Password", or "Pending Setup" |
| **Last Login** | Date and time the user last signed in or used a signed-in session (a session left open in the browser renews itself every few minutes). Shows "—" if the user has never signed in. |
| **Status** | Active or Disabled |
| **Actions** | Edit, activate/deactivate, or delete the user |

#### Filter Sidebar

A two-tab sidebar (**Filters** and **Columns**) sits on the left of the grid:

- **Search** — substring match across name and email.
- **Role** — multi-select chips with the role's colour, so you can scope to e.g. "all members + viewers".
- **Status** — Active / Disabled.
- **Auth method** — Local / SSO / SSO + Password / Pending Setup.
- **Pending password setup only** — quick toggle for finding invited users who haven't completed onboarding yet.
- **Columns** tab — show/hide individual columns.

Filter state, visible columns, column widths, the sidebar width and its collapsed state are persisted **per user** in `localStorage` under the `turboea_usersAdmin` key — they survive logouts and page reloads. **Reset** → **Reset widths** in the **Columns** tab returns every column to its default width, and a cell whose text is cut off shows all of it when you hover it.

#### Creating a User

1. Click the **Create user** button (top right). Sending an invitation email is just one option on the dialog — the primary action is creating the account.
2. Fill in the form:
   - **Display Name** (required): The user's full name
   - **Email** (required): The email address they will use to log in
   - **Password** (optional): Leave it blank to let the user choose their own password on first login. If SSO is enabled, a password-less user can sign in via their SSO provider instead
   - **Role**: Select the role to assign (Admin, Member, Viewer, or any custom role). The role marked as **Default** on the **Roles** tab is pre-selected
   - **Send invitation email**: Check this to email the user their set-password link. When left unchecked, no email is sent — the account is still created, and the user sets their password on first login via the **Forgot password** link on the login page
3. Click **Create user** to create the account.

**What happens behind the scenes:**
- A user account is created in the system
- If no password is set (a "Pending Setup" account), a single-use set-password link is generated. It is valid for **7 days**. When you tick **Send invitation email** it is delivered as a set-password link; otherwise the user sets their password on first login via the login page's **Forgot password** option — which works even though they never had a password
- When SSO is enabled, an SSO invitation record is also created, so if the user logs in via SSO they automatically receive the pre-assigned role

**How long an invitation link works:** seven days. It stops working earlier when the account's email address is changed, or when the account is switched to SSO, deactivated or past its access end date. Sending the invitation again from the user's row, or **Forgot password** on the login page, creates a new link and ends the previous one. **Forgot password** sends nothing to an SSO account, which has no password to reset.

#### Editing a User

Click the **edit icon** on any user row to open the Edit User dialog. You can change:

- **Display Name** and **Email**
- **Authentication Method** (visible only when SSO is enabled): Switch between "Local" and "SSO". This allows administrators to convert an existing local account to SSO, or vice versa. When switching to SSO, the account will be automatically linked when the user next logs in via their SSO provider
- **Password** (only for Local users): Set a new password. Leave blank to keep the current password. A new password signs the user out everywhere, and so does a change of the authentication method (see [How long a session lasts](operations.md#how-long-a-session-lasts))
- **Role**: Change the user's application-level role

!!! note "You cannot demote or deactivate yourself"
    On your own row the **Role** dropdown and the **Deactivate** button are disabled, and the API refuses both changes as well. An administrator who drops their own role loses the administration screens in the same click, and only another administrator can hand them back. To step down, ask a second administrator to change your role for you. If nobody can sign in as an administrator any more, follow [Recovering administrator access](operations.md#recovering-administrator-access).

#### Linking an Existing Local Account to SSO

If a user already has a local account and your organization enables SSO, the user will see the error "A local account with this email already exists" when they try to log in via SSO. To resolve this:

1. Go to **Admin > Users**
2. Click the **edit icon** next to the user
3. Change the **Authentication Method** from "Local" to "SSO"
4. Click **Save Changes**
5. The user can now log in via SSO. Their account will be automatically linked on first SSO login

An account that is already linked to another identity at the provider is refused as well. See [Accounts are linked to one identity](sso.md#sso-account-link) for how to reset the link.

#### Bulk Operations

Use the row checkboxes in the user grid to select multiple users at once. A bulk action toolbar appears above the grid with these options:

- **Change role** — assign a single role to every selected user
- **Activate** / **Deactivate** — flip `is_active` for the selection
- **Delete** — permanently delete the selected users (only deactivated users are removed; active users in the selection are skipped with an explanation)

The "last admin" guard applies: bulk role changes that would leave zero active admins are refused, and the same applies to deactivating or deleting the final admin. Your own account is skipped by bulk role changes and bulk deactivation for the same reason.

Deleting a user, alone or in bulk, also removes them from every card they hold a stakeholder role on. Each removal is recorded on that card's **History** tab, and the card's data quality score is recalculated straight away — a card whose only holder of a [required stakeholder role](metamodel.md#required-stakeholder-roles) was deleted is then missing that role.

#### Importing Users from a Spreadsheet

1. Click the **Import** button (top right). The wizard opens with a drag-and-drop area for `.xlsx` files.
2. Drop or browse an Excel file. The expected columns are:

   | Column | Required | Description |
   |--------|----------|-------------|
   | `email` | Yes | Used as the user's identity (case-insensitive). |
   | `display_name` | Yes | The user's full name shown across the app. |
   | `role` | No | Role key (e.g. `admin`, `member`, `viewer`). Defaults to `viewer` when blank. |
   | `password` | No | Local accounts only. Leave blank to let invitees set their own password via the invitation link. |
   | `locale` | No | UI locale (e.g. `en`, `de`, `fr`). |
   | `is_active` | No | `TRUE` / `FALSE` — overrides the active flag on existing users. |

3. The wizard validates the file and shows a report: rows to create, rows to update (with a per-field diff), errors that block the import, and warnings that don't.
4. If there are new rows, toggle **Send invite emails to new users**. When on, every new user receives an invitation email with a sign-in or password-setup link.
5. Click **Import** to apply. A progress bar shows the per-row status; the final screen lists creates, updates, and failures.

The fastest way to start is to click **Export** first, edit the resulting `.xlsx`, and re-import the same file — the wizard will detect existing emails as updates rather than creates.

#### Exporting the User List

Click the **Export** button (top right) to download the currently filtered user list as an Excel file (`users_export_YYYY-MM-DD_HHMM.xlsx`). The export honors any filters and search terms set in the sidebar, so you can scope the export to a subset (e.g. only invited users, or only one role).

#### Pending Invitations

Below the user table, a **Pending Invitations** section shows all invitations that have not yet been accepted. Each invitation shows the email, pre-assigned role, and invitation date. You can revoke an invitation by clicking the delete icon.

#### Roles

![Roles and Permissions Management](../assets/img/en/39_admin_roles.png)

The **Roles** tab allows managing application-level roles. Each role defines a set of permissions that control what users with that role can do. Default roles:

| Role | Description |
|------|-------------|
| **Admin** | Full access to all features and administration |
| **BPM Admin** | Full BPM permissions plus inventory access, no admin settings |
| **Member** | Create, edit, and manage cards, relations, and comments. No admin access |
| **Viewer** | Read-only access across all areas |

Custom roles can be created with granular permission control over inventory, relations, stakeholders, comments, documents, diagrams, BPM, reports, and more.

One role can be marked as the **Default** role. Every new account starts on it: users who register or first sign in through SSO, users invited from a card's **Stakeholders** tab, and the pre-selected role in the **Create user** dialog. A role with full administrative access cannot be the default.

**Comment on architecture decisions** (`adr.comment`) and **Comment on SoAW documents** (`soaw.comment`) let a role post, reply, resolve and reopen threads in the discussion of a decision or a Statement of Architecture Work. Both are on for the Admin, BPM Admin and Member roles and off for Viewer; on an upgraded install, every existing role that could already edit or sign those documents received them. A document's signatories can always comment on it, whatever their role. See [Discussion](../guide/grc.md#decision-discussion).

Some permissions work together, because the change they allow decides who can sign in, what a role may do, or what a card says:

- **Settings** (`admin.settings`): mail delivery (everything except the From address), the identity provider and self-registration also need **Manage users** (`admin.users`).
- **Workspace import** (`admin.import_workspace`): roles are imported only with `admin.roles`, permissions on card types and stakeholder roles only with `admin.metamodel`, and new users only with `admin.users`; stakeholder assignments and web portals need their own permissions too. See [Workspace Transfer](workspace-transfer.md#permissions).
- **Surveys** (`surveys.manage`): applying an answer also needs the right to make that change on the card.
- **PPM** (`ppm.view`, `ppm.manage`): a project's budget and costs also need the right to see the costs of its card (`costs.view`, or a stakeholder role that shows them).
- **Other users' to-dos** (`admin.todos`): needed to list the to-dos of everyone, in the app and through the API.

**View as role…** in the user menu (`admin.impersonate`) shows the app as another role sees it. A user with full administrative access can pick any role except Admin; anyone else only a role that holds no permission their own role lacks. It ends as soon as the user's own role changes or loses the permission.

The **Manage homepage dashboards** permission (`admin.dashboards`, granted to the Admin role by default) lets a role customize the homepage: edit the widgets and layout of every dashboard, create, duplicate, hide, reorder, reset and delete dashboards, and choose which roles see each one. Seeing a dashboard needs no special permission — each widget on it still requires its own (for example `reports.ea_dashboard` for the Overview charts). See [Customizing dashboards](../guide/dashboard.md#customizing-dashboards).

Permissions apply to the address bar as well as the menu. A page a role cannot open shows an **Access denied** notice with a link back to the dashboard, whether it is reached from the navigation, a bookmark, or a link someone shared — so hiding a menu entry and blocking the page are always the same decision.
A role's permissions apply to every card type by default. An administrator can narrow that per card type — allowing or denying **View**, **Create**, **Edit**, **Archive** and **Delete** for one type at a time — on the **Permissions** tab of the card type in [Metamodel](metamodel.md#permissions). That is how you let everyone create Applications while reserving Organizations and Initiatives for a central team. Denying **View** goes further: cards of that type disappear for the role everywhere, except the cards its users hold a stakeholder role on (see [Hiding a card type from a role](metamodel.md#hiding-a-card-type-from-a-role)).

#### Deactivating a User

Click the **toggle icon** in the Actions column to activate or deactivate a user. Deactivated users:

- Cannot log in, and are signed out at once, AI tools included
- Retain their data (cards, comments, history) for audit purposes
- Can be reactivated at any time

#### Account Lockout

Five failed password sign-ins in a row lock a local account for **15 minutes**; until then even the right password is refused. The lock lifts on its own when the 15 minutes are up, and a successful sign-in resets the count.

While an account is locked, its row in the user table shows a **Locked** chip — hover it to see when the lock ends — and the Actions column offers **Unlock**. Unlock clears the lock and the failure count at once, so the user can sign in straight away. Each lockout is recorded in the [Audit log](audit-log.md) as `auth.login.locked`, and each unlock as `admin.user.unlocked`.

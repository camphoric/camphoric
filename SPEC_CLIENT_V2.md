# Camphoric Client (Frontend) — Specification

**Status:** Living specification for the client (`client/`), which the V2 rebuild became when the
v1 client was retired (§15, DR-115) — see §15 (Decision Records) for the decision history.
**Last updated:** 2026-12-17

> **Note:** this spec was written for the V2 rebuild, which has now replaced the v1 client. It
> still carries the migration rationale (the "the current implementation used …" notes, which
> describe v1) and the full Decision Records; those are trimmed when it is renamed and rewritten
> as a plain spec of the client.

## Contents

- §1 — Goals and Scope
- §2 — Technology Stack and Build
- §3 — Application Bootstrap
- §4 — Routing
- §5 — State Management and API Contract
- §6 — Authentication
- §7 — Registration Flow (Public)
- §8 — Admin Application
- §9 — Shared Systems
- §10 — Cross-Cutting Concerns
- §11 — Non-Functional Requirements
- §12 — Behaviors to Preserve (and Pitfalls to Improve in V2)
- §13 — Open Questions and Decisions to Resolve
- §14 — Future Feature: Plugin System
- §15 — Decision Records (DR-1…DR-189)
- Appendix A — Backend / API Dependencies
- Appendix B — Suggested Build Order

---

This document specifies the behavior and architecture of the Camphoric web client
(`client/`). It is written as a build specification for a fresh implementation of the
frontend (a "V2"), reconstructed from the v1 implementation, since removed (§15, DR-115). It
describes *what the client must do* and the contracts it depends on, rather than
prescribing the exact code structure or UI presentation, so a new version is free to choose
its own internal organization and interface design while preserving behavior.

Camphoric is a camp registration and administration system. The frontend is a single-page
application with two distinct user-facing surfaces that share a common foundation:

1. **Registration** — a public, multi-step flow where a registrant signs up campers for an
   event and pays.
2. **Admin** — an authenticated back-office for organizers to configure events, manage
   registrations/campers/payments, assign lodging, send invitations, and generate reports.

**On UI prescription.** This spec states required *functionality and behavior*. How the UI
realizes it — overall layout, navigation pattern, and whether a given capability is a tab,
modal, drawer, inline panel, or separate page — is deliberately left to the implementer, who
should favor clarity, consistency, and accessibility using the toolkit in §2. Where this
document names a specific widget (a "tab", "modal", "list", "table", "button"), read it as one
acceptable realization, not a mandate. What is **not** a UI choice and **is** binding: API
request/response shapes, URL routes and which state is URL-addressable, pricing and validation
rules, and the data written to each endpoint — these are called out as requirements throughout.
Two placements are also house conventions rather than free choices: where a screen's way back
goes (§9.6, *Way back*), and the light/dark choice at the top right of every page (§9.6, *Light
or dark mode*).

---

## 1. Goals and Scope

- Render fully data-driven registration forms from server-provided JSON Schema, with custom
  field types specific to camp registration (multiple campers, addresses, lodging requests).
- Compute registration pricing **client-side in real time** as the user edits the form, using
  server-provided pricing logic, while keeping the result identical to the server's
  authoritative calculation.
- Support multiple payment methods (pay-by-check and PayPal/credit card) with optional
  deposit options and electronic-payment handling fees, keeping every payment on an invoice
  (§9.7).
- Provide a complete admin back-office driven by the same JSON Schema engine, where event
  configuration (schemas, pricing, templates, email) is itself editable as data.
- Let organizers define **reports** as templates (Jinja-on-server or Handlebars-on-client)
  over the event's data, with CSV/Markdown/Text/HTML output.
- Manage hierarchical **lodging** with drag-and-drop, date-range stays, and capacity tracking.

Out of scope for the client: authoritative pricing, persistence, email sending, PDF/Jinja
rendering — these are server responsibilities. The client mirrors pricing for UX only.
**Non-goals (V2):** internationalization and multi-currency — the client is English/USD only
(see §15, DR-18).

---

## 2. Technology Stack and Build

This is the **V2 stack chosen during this spec**. It deliberately differs from the current
implementation (which used Redux Toolkit + RTK Query, React-Bootstrap, `moment`, React Router
v5, and `react-grid-layout`). A V2 may still substitute equivalents, but must preserve the
behaviors specified throughout this document.

- **Language/Framework:** React (function components + hooks) in TypeScript.
- **Build tool:** Vite. Dev server on port 3000; build output to `build/` with hashed assets
  under `static/`.
- **Server-state / data fetching:** TanStack Query (React Query) for all API reads and
  mutations, with query-key invalidation (see §5).
- **Client state:** Zustand for the small amount of genuine client state (the in-progress
  registration in the public flow); component state + URL query params for everything else.
- **Routing:** TanStack Router — nested routes, route guards, lazy/code-split routes, and
  typed, validated search params (see §4).
- **Forms:** React JSON Schema Form (**rjsf v6**, the latest major) with the official
  **`@rjsf/mantine`** theme, plus the custom fields/widgets/templates (see §9.1).
- **Phone input:** `react-phone-number-input` (on `libphonenumber-js`, Google's phone-number
  metadata) for the international phone widget, with a Mantine `TextInput` as its input and a
  Mantine country picker; `libphonenumber-js` also checks a phone number's length (see §15,
  DR-174, DR-175).
- **Pricing logic:** `json-logic-js` to evaluate server-provided pricing expressions.
- **Templating:** `handlebars` for variable substitution + a `unified`/`remark`/`rehype`
  markdown→HTML pipeline with sanitization.
- **UI kit:** Mantine **v9** (core + `@mantine/hooks`; `@mantine/dates` for date inputs,
  `@mantine/modals` for dialogs; `@mantine/form` for non-schema forms like login), with
  `@tabler/icons-react` for icons. The official `@rjsf/mantine` v6 theme needs Mantine 8 or
  later (§15, DR-4); the theme keeps Mantine 8's default radius (`sm`) and light-variant colours
  (§15, DR-135), and the CSS-Modules/PostCSS styling model is unchanged (DR-24).
- **Payments:** PayPal JS SDK (`@paypal/react-paypal-js`).
- **Search:** `match-sorter` for lightweight client-side filtering/ranking of smaller admin
  lists (predictable starts-with → contains → acronym → fuzzy ranking). See §15, DR-20.
- **Data tables:** headless `@tanstack/react-table` rendered with Mantine `Table` primitives for
  sortable, filterable, paginated admin tables; fuzzy column/global filtering uses
  `match-sorter`. Sort/filter/pagination run **client-side** over the full
  per-event dataset (which tops out around 500–700 campers — DR-25), with table state held in
  TanStack Router search params. (Headless TanStack Table is the lean alternative; see §15,
  DR-19.)
- **Editors:** Monaco (`@monaco-editor/react`) for editing JSON schemas and report templates in
  admin (single editor; see §15, DR-8). Monaco is bundled with the app (`monaco-editor`), not
  fetched from a CDN (§15, DR-58).
- **Dates:** Luxon (`DateTime`) for parsing/formatting with explicit timezone handling
  (immutable values; use `setZone`/`toISODate`/`toFormat` rather than mutation).
- **CSV:** `d3-dsv` (`csvParseRows`) to parse server-produced CSV report output into rows for a
  table preview (see §15, DR-21).
- **Address autocomplete:** Google Maps **Places API (New)** — the `PlaceAutocompleteElement`
  (with `@types/google.maps`) — injected at runtime when an API key is configured, for the
  Address field; the ShortAddress field's town suggestions use the same API's autocomplete
  predictions (`AutocompleteSuggestion`) (§9.1; see §15, DR-23, DR-188).
- **Drag and drop:** `dnd-kit` (`@dnd-kit/core` + `@dnd-kit/sortable`) for the unassigned-
  camper → lodging-grid drops and the camper reorder lists. See §8.6 for the timeline/resize
  consideration.
- **Linting & formatting:** ESLint v10 (flat config) + `typescript-eslint` (type-checked) +
  Prettier, with `eslint-plugin-react-hooks` (its `recommended` rules, the React Compiler's
  included), `eslint-plugin-jsx-a11y-x` (its `recommended` rules; §15, DR-134),
  `@tanstack/eslint-plugin-query`, import sorting, and `eslint-config-prettier`. Surface it in
  the dev server (`vite-plugin-checker`) and enforce in CI and a pre-commit hook
  (`husky` + `lint-staged`). See §15 (Decision Records) for rationale and alternatives.
- **Styling:** Mantine CSS Modules + PostCSS (`postcss-preset-mantine`) — not Sass (see §15,
  DR-24).
- **Utilities:** no `lodash` — optional chaining for property access, and `@mantine/hooks`
  (`useDebouncedValue`/`useDebouncedCallback` for debouncing, `useDocumentTitle` for the document
  title) in place of `lodash` and `react-helmet`. Reach for `es-toolkit` only if a utility belt
  is genuinely needed (see §15, DR-22).

### Dev/proxy

- API calls go to `/api/*`. In development the dev server proxies `/api` to the Django
  backend (default `http://localhost:8000/`, configurable via env). In production the client
  is served as static assets and `/api` is served by the same origin.
- Module path aliases exist for `components`, `hooks`, `navigation`, `pages`, `store`,
  `utils`. A V2 should provide equivalent import ergonomics.

---

## 3. Application Bootstrap

Before rendering any route, the app performs a two-step initialization and shows a spinner
until both complete:

1. **CSRF cookie:** `GET /api/set-csrf-cookie`. The response must contain
   `{ detail: "CSRF cookie set" }`. On any failure the app retries from scratch. All
   subsequent mutating requests send the CSRF token (read from cookie) in the `X-CSRFToken`
   header. Requests send credentials (cookies).
2. **Current user:** `GET /api/user`. The result (`ApiUser` or anonymous user) is stored and
   provided to the app via context.

Only after CSRF is set **and** the user is fetched does the app mount the router. The
registration flow works for anonymous users; the admin flow requires an authenticated user
(see §6, §10).

---

## 4. Routing

Routing uses TanStack Router. Each route declares and validates its own search-param schema, so
admin selection state in the query string (`?registrationId`, `?camperId`, `?reportId`,
`?registrationsTab`, the record editors' `?regTab` and `?camperTab`, an invoice action's
`?invoiceAction`, `?invoiceId` and `?paymentId`, Payments' `?paymentsTab` and ledger filters,
Lodging's `?lodgingView` and
`?lodgingFilter`,
Settings' `?settingsTab`, Email's `?emailTab`, `?templateId`, `?messageId` and history
filters, and
Template Help's `?context`, `?helpTab`, `?topic`, `?q`) is typed and
centrally defined. (Rationale: §15, DR-2.)

Search-param values are plain strings in the URL: `?reportId=71`, never a JSON-quoted
`?reportId=%2271%22`, and a value is read as the string it is (`71` is the string `"71"`, not a
number), so a typed or pasted link selects what it names. Empty values are left out. Links whose
values were written JSON-quoted still read the same (§15, DR-83).

The router defines two top-level branches. A trailing-slash normalizer redirects any URL
ending in `/` to the non-slash form.

### Public / registration routes (registration client store)

- `/` — splash/default page listing public events (open/closed status, and when registration
  closes, in the event's time zone), with a link to admin.
- `/events/:eventId/register` — redirects to `…/register/registration` (preserving query
  string, which may carry an invitation code).
- `/events/:eventId/register/registration` — Step 1, the registration form.
- `/events/:eventId/register/payment` — Step 2, payment.
- `/events/:eventId/register/finished` — Step 3, confirmation.
- Moving between the registration steps keeps the query string's params, so an invitation code
  in it stays in the address bar on every step. The register config (§5) is requested with the
  query string as the router reads it (plain strings, a JSON-quoted value unquoted; §15, DR-83),
  re-written in the router's form, so it's the same request on every step however the URL
  spelled it (`@` or `%40`, say).
- `/invoices/:token` — an invoice's public pay page, reached by its unguessable link (§9.7;
  §15, DR-95). No sign-in.
- `/unsubscribe/:token` — the page a group email's unsubscribe link opens, by the link's signed
  token (§8.9; §15, DR-48, DR-154). No sign-in. Opening it changes nothing: it shows the event
  and the address and asks to confirm, or says the address is already unsubscribed, or why the
  link can't be used (changed or incomplete, or its event no longer exists). The emailed link,
  `/api/unsubscribe/{token}/`, redirects a browser here.
- `/account/set-password/:uid/:token` — choose a password from an emailed set-password link
  (§6; §15, DR-52). Reached before signing in, so it isn't behind the admin guard.
- `/organizations/:organizationId/privacy-policy` — the organization's public terms, its privacy
  policy among them: its latest contract version, with the version and its effective date (§6;
  §15, DR-145, DR-153). No sign-in; a page saying there's none when nothing is published.
- `/o/authorize` — the OAuth authorization endpoint apps send people to, with their
  authorization request as the query string (§6; §15, DR-152). It signs the person in itself,
  so it isn't behind the admin guard. The request is passed to the API exactly as it was in the
  address the page was loaded with (with or without a trailing slash), not as the router reads
  and rewrites search params (DR-83), which would change some values; the page puts it back in
  the address bar after the router rewrites it, so reloading sends the same request.

The `eventId` is parsed from the URL by the registration API layer; the registration store's
queries derive it from `window.location` rather than props, through the routing library.

### Admin routes (behind auth guard)

- `/admin` and `/admin/organization/` — organization chooser.
- `/admin/organization/:organizationId/event` — event chooser for the org.
- `/admin/organization/:organizationId/multi-event/*` — the organization's multi-event reports
  (§8.12), with the sections `events`, `people`, `stats`, `reports` and `email`; a bare or unknown subpath redirects
  to `…/events`. On `people`: `?peopleTab` — `suggestions`, or people (the default, left out of
  the URL); `?personId` — the person whose record is open, or `?camperId` for a camper record
  linked to no one; the people table's `?pplq`, `?pplsort`, `?pplpage`; and the suggested
  matches' `?matchLevel` (`strong`, `likely` or `possible`; none for all) and `?matchpage`. On
  `stats`: `?series` — the series shown (none for all the included events); `?statsTab` —
  `people` (attendance), or events (the default); the attendance table's `?attq`, `?attsort`,
  `?attpage`. On `reports`: `?reportId` — the report
  shown; `?series` — the series it renders for (none for every included event). On `email`:
  `?emailTab` — `history` or `unsubscribed`, or the emails (the default); `?templateId` — the
  email being edited (`new` for a new one); `?messageId` — the open message; and the history's
  `?mstatus`, `?mkind`, `?mq`, `?mpage` and `?mbatch`, as the event's Email section (§8.9).
- **Users** (§8.10), for Admins only, opens over whatever admin page is showing, as search
  params on that page's URL: `?overlay=users` — Users is open; `?userId` — the user being
  edited: an id, or `new` for a new one; `?historyUserId` — the user whose change history is
  shown. For anyone else the overlay doesn't open. `/admin/users` (earlier links) redirects to
  `/admin` with the overlay open, keeping its `?userId` and `?historyUserId` (§15, DR-84).
- **Apps** (§8.10), for Admins only, opens over whatever admin page is showing in the same way:
  `?overlay=apps` — Apps is open; `?appId` — the app being edited: an id, or `new` for a new one.
  For anyone else the overlay doesn't open.
- `/admin/organization/:organizationId/event/:eventId/*` — the Event Admin container, which
  hosts the admin sections (see §10). Unmatched admin subpaths redirect to `…/home`.
- `/admin/organization/:organizationId/event/:eventId/registrations` and `…/campers` — search
  params `?registrationsTab` (the Registrations section's tab), `?registrationId` / `?camperId`
  (the selected record), and `?regTab` / `?camperTab` — the open section of the record's editor
  (`attributes` by default, `admin`, `fees`, `campers` for a registration, `lodging` for a
  camper, `history`, `raw`). `?invoiceAction` (`refund`, `new-invoice`, `send` or
  `check-paypal`) on `?invoiceId`, refunding from `?paymentId` (or, with `?refundBy=hand`, a
  refund made another way and recorded), opens that action on the registration's invoices,
  ready to confirm (§8.4); it leaves the URL once opened.
- `/admin/organization/:organizationId/event/:eventId/payments` — Payments (§8.11). Search params:
  `?paymentsTab` — `invoices`, `payments`, `totals`, or needs attention (the default, left out of
  the URL);
  the invoices ledger's `?invstatus`, `?invorigin`, `?invtype`, `?invfrom`, `?invto` (status,
  origin, how it's to be paid, due from and to) and table state `?invq`, `?invsort`, `?invpage`;
  the payments ledger's `?paykind` (`payment` or `refund`), `?paytype`, `?payfrom`, `?payto` and
  table state `?payq`, `?paysort`, `?paypage`; and `?registrationId`, `?regTab`,
  `?invoiceAction`, `?invoiceId`, `?paymentId`, `?refundBy` for the registration open over it, as on
  Registrations.
- `/admin/organization/:organizationId/event/:eventId/lodging` — `?lodgingView`: `hierarchy`
  (default; the view labelled Layout) or `timeline` (labelled Assignments; §15, DR-74); `?camperId` and `?lodgingId` — the camper and the lodging node
  selected on the hierarchy, and `?timelineCamperId` and `?timelineLodgingId` — those selected on
  the timeline, whose details show beside that view only (§8.6; §15, DR-71); `?lodgingFilter` —
  the lodging nodes the timeline is narrowed to, as comma-separated ids (none: everything).
- `/admin/organization/:organizationId/event/:eventId/settings` — `?settingsTab`: the open
  settings section (`registration_types` by default, `validation_messages`, `email`, the event
  field being edited, e.g. `camper_schema`, or, for Registrars and Admins, `data_export`).
- `/admin/organization/:organizationId/event/:eventId/email` — email (§8.9). Search params:
  `?emailTab` — `history`, `unsubscribed`, or templates (the default, left out of the URL);
  `?templateId` —
  the group email template being edited (`new` for a new one); `?messageId` — the email open in
  the history; `?mstatus`, `?mkind`,
  `?mq`, `?mpage`, `?mbatch` — the history's status and kind filters (comma-separated lists),
  search text, page, and the group email send whose copies it shows.
- `/admin/organization/:organizationId/event/:eventId/template-help` — Template Help (§9.3).
  Search params: `?context` — the kind of template (`report`, `confirmation_email`,
  `confirmation_page`, `invitation_email`, `invoice_email`, `bulk_email_registration`,
  `bulk_email_camper`, `bulk_email_manual`; default `report`); `?helpTab` — `variables` (default), `syntax` (filters, tests and tags),
  `markdown` or `guide`; `?topic` — the guide topic id; `?q` — the search text. Defaults are left out of the
  URL.

All admin routes are wrapped by a guard that fetches the current user and renders a login
form if the user is not authenticated; otherwise it renders the requested route. Inside it,
every admin route is behind the **contract gate**: someone who has yet to agree to organizations'
latest contract versions is asked for each in turn first, at the URL asked for, which then shows
(§6; §15, DR-145, DR-151). Heavy route
components are code-split/lazy-loaded with a spinner fallback.

---

## 5. State Management and API Contract

V2 **separates server-cache state from client state** (rationale: §15, DR-1):

- **Server state → TanStack Query (React Query).** All API reads and writes go through query
  and mutation hooks; caching, background refetch, and **query-key** invalidation (described
  below) handle freshness. Two logical API roots are used (admin: `baseUrl: /api`; public
  registration: `baseUrl: /api/events`); a single `QueryClient` can serve both.
- **Client state → Zustand.** The only genuine client state is the in-progress registration in
  the public flow (form data, computed totals, payment-step data, payment info,
  confirmation-step data, and an `updating` flag). A single small Zustand store holds it. The
  admin surface needs no global client store — component state and URL query params carry
  transient UI state.

Derived/augmented view models (AugmentedRegistration, AugmentedLodging — see below) are
**domain logic, not a state-library concern**: compute them with memoized selectors/hooks over
the cached query data, independent of the chosen libraries.

### REST conventions (admin API)

The admin API is a conventional REST API over Django. **Trailing slashes are required.**
Generate the standard hook set for each entity (e.g. a `createEntityHooks(name)` helper
producing `useList`/`useById`/`useCreate`/`useUpdate`/`useDelete`) so all entities behave
consistently:

- **List:** `GET /api/{entity}s/?<sorted query params>` → array. Query params are used for
  server-side filtering (e.g. `?event=<id>`, `?registration_type=<id>`).
  Every list of an event's records filters by `event`, however the record reaches its event
  (campers, invoices and payments through their registration, invitations through their
  registration type); the longer names (`registration__event`, `registration_type__event`,
  `custom_charge_type__event`) filter the same way. A list answers 400, keyed by the parameter,
  to a query parameter it doesn't filter by — besides `format`, its paging parameters and any
  the endpoint reads itself (e.g. the email history's `q`) — to a filter given no value
  (`?event=`), and to an `event` that doesn't exist (§15, DR-136). Invitations and
  registrations also filter by `registration_type`, campers by `lodging`, and custom charges by
  `registration`, `camper`, `cancelled_camper` and `custom_charge_type`. Each entity's hook set names the filters its list takes, as a type, so
  naming a filter the list doesn't have fails type-checking; the server's 400 still catches one
  the type can't see, such as a key computed at run time (§15, DR-136). Getting one record
  ignores parameters that aren't filters; a filter given there narrows which record is found
  (404 when the record doesn't match it).
- **Get by id:** `GET /api/{entity}s/{id}/` → object.
- **Create:** `POST /api/{entity}s/` (body without `id`/timestamps/`version`).
- **Update:** `PATCH /api/{entity}s/{id}/` (partial body: the fields that changed), with
  `If-Match` (below).
- **Delete:** `DELETE /api/{entity}s/{id}/` → 204, or 409 `{ detail }` when something keeps it
  (§15, DR-54), with `If-Match` (below).
- **Versions (§9.8; §15, DR-109):** every record has a read-only `version: number` that counts
  its saves (a save that only refreshes computed pricing doesn't count), and a detail response
  carries it as `ETag: "<version>"`. An update or delete — and an invoice's `cancel`/`reopen` —
  sends the version the user's edit started from as `If-Match: "<version>"` (`W/"<n>"`, a bare
  number, a comma-separated list and `*` are accepted too). When the record has moved on, nothing
  is written and the answer is:
  ```
  412 { detail: string, code: 'version_conflict', current: <the record as it is now> }
  ```
  with `ETag` naming `current.version`. A request without `If-Match` is written as before.
- **Edit leases (§9.8; §15, DR-110):** who is editing a record. A lease is
  ```
  { id, model, object_id, event, holder: { id, name }, client_id, acquired_at, expires_at }
  ```
  where `model` names the record's kind (`registration`, `camper`, `event`, `invoice`, …) and
  `client_id` the page holding it (new each time a page loads, so a duplicated tab is another
  editor). A lease is held by a user on a page: someone else signed in on that page is another
  holder, and only the holder gives it up.
  - `GET /api/leases/?event=<id>` or `?model=<kind>&object_id=<id>` → the leases that haven't
    lapsed (any role).
  - `POST /api/leases/ { model, object_id, client_id, takeover? }` → the lease, taken or renewed
    for 90 seconds (Registrars and Admins). When another tab holds it, `409 { detail,
    code: 'lease_held', lease }` — unless `takeover`, which gives it to this tab.
  - `DELETE /api/leases/{id}/?client_id=<tab>` → 204; gives it up if that tab still holds it.
- **Live change feed (§9.8; §15, DR-112):** `GET /api/events/{id}/stream/` → a Server-Sent Events
  stream for any role (401 signed out, 403 without a role or while the user must change their
  password, 404 for no such event, 503 when the server isn't the ASGI one). It sends `retry: 5000` and `event: hello` once the server is
  listening for notices (or ends, if it can't be, and the client tries again), then each notice,
  an `event: ping` every 20 seconds, and closes after 30 minutes, or once the session is no longer
  signed in with a role or the user must change their password (checked every 5 minutes). A client that hears nothing for 50 seconds
  treats the stream as dead and opens a new one:
  ```
  event: change   data: { type: 'changed', model, id, event, action: 'created' | 'updated' | 'deleted',
                          actor: { id, name } | null }
  event: lease    data: { type: 'lease', model, id, event }
  event: resync   data: {}        // notices may have been missed: refetch everything
  ```
  A notice says only which record changed (`model` as for edit leases), never its contents;
  the client refetches what it shows through the endpoints above. Notices are sent when the
  change commits; identical notices in one transaction arrive once (so a record saved over and
  over in a transaction is one `updated`, though created-then-updated is two). An `event: bye`
  precedes the server's routine 30-minute close, so the client can reopen at once.
- **Delete preview:** `GET /api/{entity}s/{id}/delete-preview/` — what that delete would do,
  without doing it, for anyone allowed to delete it (403 otherwise). The delete itself follows
  the same plan, so the preview is exact at the time it's asked. **Every delete confirmation in the
  admin shows it** before offering the delete: what blocks it (no delete is offered), what goes
  with it, what's left behind but changed, and whether it can be restored; the delete waits for
  it, and only Cancel is offered if it can't be had.
  ```
  { can_delete: boolean,
    blocked_by: [{ detail, count, items: string[] }],   // why it can't be deleted
    deletes:    [{ type, name, count, items: string[] }],             // what goes with it
    changes:    [{ type, name, count, items: string[], description }], // what's left, changed
    restorable: boolean }
  ```
  `type` is the model (`camper`, `invitation`, …), `name` how to call `count` of them ("camper",
  "campers"), `items` up to 20 of their names (empty for email and audit records, which are only
  counted), and `description` what happens to them ("will be unassigned from their lodging",
  "stay in the email history"). `deletes` doesn't include the thing itself.
- **What a delete takes with it** (DR-54): deleting a lodging unassigns the campers in it or in
  anything under it (clearing their stay) and clears it from campers who asked for it; deleting a
  registration type leaves its registrations with no type, deletes its invitations and its
  invitation email, and drops it from the promo codes that exclude it (listed under `changes`,
  "will no longer exclude it", with deleted codes listed apart, "are deleted, and won't exclude
  it if restored"; §15, DR-107); deleting a deposit leaves its payments; a custom charge type campers or
  registrations still have, an organization with events, and an email account an event or sent email uses can't be
  deleted; only Admins delete events, and only before anyone has registered; only Admins delete
  payments and invoices, not a payment that has been refunded nor an invoice anything was paid on
  (§15, DR-93); only Admins delete promo codes (§15, DR-108) and custom charge types, and not
  the type cancellation fees are recorded as (§15, DR-184, DR-185); neither an invoice nor a
  registration is deleted while PayPal may yet record a payment on it, or on one of its invoices
  (§15, DR-133).
- **Soft delete** (registrations, campers, payments and promo codes; §15, DR-55, DR-67): `DELETE`
  marks one deleted (its `delete-preview` has `restorable: true`, and lists under `deletes` what
  goes out of sight with it: a registration's campers, invoices, payments and custom charges (its
  own and its campers'), a camper's own charges — not a cancellation fee kept for them, which is
  the registration's; a promo code's lists under `changes` the registrations that keep it). A deleted
  one — and a deleted registration's campers, payments and charges — is gone from every list,
  detail (404), total, lodging count, report and recipient list, until it's restored. A deleted
  promo code is gone from the list and can't be applied, but registrations that have it keep it
  and its discount. Its `deleted_at` is read-only everywhere (set only by these endpoints).
  - `POST /api/{registrations|campers|payments|promocodes}/{id}/restore/` (Registrars and
    Admins) → 200 with the object; 409 `{ detail }` if it isn't deleted, for a camper or payment
    whose registration is deleted ("Restore the registration first."), or for a promo code
    whose code a live one of the event now uses. Restoring a registration brings back its
    campers and payments, except ones deleted on their own before it.
  - `GET /api/registrations/deleted/?event=`, `GET /api/campers/deleted/?event=`,
    `GET /api/promocodes/deleted/?event=` and
    `GET /api/payments/deleted/?event=|registration=` (Registrars and Admins; 400 without a
    filter) → the deleted ones, most recently deleted first, as the usual entity plus
    `deleted_at` and `deleted_by` (`{ id, username, name }`, or `null`); registrations also have
    `camper_count`. `deleted_by` is `null` for anything the audit log has no delete for: one
    from before it began, or that was incomplete then (§15, DR-139). Campers and payments of a
    deleted registration aren't listed on their own — they come back with it.
  - `GET /api/{registrations|campers}/{id}/history/` works for a deleted one too.

Caching/invalidation uses query keys (one key namespace per entity, parameterized by the
filter params). Mutations invalidate the relevant entity key(s) so dependent lists refetch
automatically. Some mutations must invalidate **multiple** namespaces because they affect
derived data — e.g. updating a `Camper`, `CustomCharge`, `Payment` or `Invoice` must also
invalidate `Registration` queries (because totals/augmented data change), and a `Payment` and an
`Invoice` invalidate each other (an invoice's status comes from its payments).

Entities (each with the standard CRUD set unless noted): `Organization`, `Event`,
`Registration`, `RegistrationType`, `Report`, `Invitation`, `Lodging`, `Camper`, `Deposit`,
`Invoice` (no create, §9.7), `Payment`, `CustomCharge`, `CustomChargeType`, `PromoCode`, `EmailAccount`, `EmailTemplate`,
`EmailUnsubscribe` (no update), `User` (as ManagedUser, Admins only), `Contract` (Admins only;
below).

Non-CRUD admin endpoints:

- `GET /api/user` — current user (whoami): the Django user fields, plus `role` (the user's
  Camphoric permission group: `admin` | `registrar` | `reporter`, or `null` when signed out or
  without one; a superuser is always `admin`), `must_change_password` (§6; §15, DR-50), and
  `pending_contract_organizations` — the ids of the organizations whose latest contract version
  the user has yet to agree to, in the order they're asked to: by the organizations' names
  (§6; §15, DR-145, DR-151).
- `GET /api/version` — the release the server runs → `{ version: string | null }`: the version
  without the tag's `v` (`0.12.0`, `0.13.0-alpha.1`), or `null` when the server isn't a release
  build. Any role may read it (§8.1; §15, DR-98).
- **Roles on every admin endpoint (§6; §15, DR-50):** any role may read (including the POSTs that
  only read: the recipients preview, report render and template preview); Registrars and Admins
  may also write; organizations are written by Admins only, and payments, invoices, promo codes
  and custom charge types are deleted by Admins only (§15, DR-93, DR-108, DR-185). A signed-out caller gets 401, a
  signed-in one without the needed role 403, and user management (`/api/users/`) answers 404 to
  anyone who isn't an Admin.
- `POST /api/login` — `{ username, password }` → the signed-in user (the whoami shape); the
  client sets whoami from it and refetches whoami (§6).
  A wrong username or password is a 400. Sign-in is throttled across every way of signing in:
  sign-in requests per client address, and failed sign-ins per username tried. Over either
  limit, the answer is 429 with `Retry-After` (seconds), even for the right password (§6; §15,
  DR-124).
- `POST /api/reports/{id}/render` — render a Jinja report → `{ report: string, error: string |
  null, diagnostics? }`. The body depends on the report's `variables_source` (§8.7): legacy
  (`client`) reports post the template-variable bundle; `server` reports post `{}`, render from
  the server's own variables, and add `diagnostics` (the `TemplateDiagnostic` list below);
  `report` is empty when there's an error.
- **Server-rendered templates** (§9.3, §9.6; all admin-only):
  - `GET /api/events/{id}/templates/describe` → the **variable spec** (§15, DR-36):
    `{ contexts, types, filters, tests, tags, globals }`. `contexts` maps each kind of template
    (`report`, `confirmation_email`, `confirmation_page`, `invitation_email`, `invoice_email`,
    `bulk_email_registration`, `bulk_email_camper`, `bulk_email_manual`) to `{ title, doc, roots, sample }`, where `roots`
    are its variables and `sample` names the kind of record a preview renders for
    (`registration` | `camper` | `invitation` | `invoice` | null). `types` maps a type name to
    `{ doc, fields, base?, builtin? }`. `builtin: true` marks a Python value type — `string`,
    `number`, `money`, `date`, `datetime`, `dict`, `list` — whose fields are a selection of
    that value's read-only methods; a `list<T>` has the methods of `list`. `base` names a type
    whose methods this one also has: `dict` for every Camphoric object and event-specific
    type (§15, DR-86). A field (and a root or global) is `{ name, type, doc, example?,
    nullable?, callable?, signature?, title?, identifier?, enum?, format? }`. `type` is
    `string`, `number`, `bool`, `money`, `date`, `datetime`, `dict`, `any`, `list<T>`, or a
    type name — including event-specific types built from the event's own forms and pricing
    (`attributes:camper`, `attributes:registration`, nested `attributes:camper.<key>`,
    `admin_attributes:*`, `attributes:payment`, `pricing:registration|camper|event`).
    `identifier: false` marks a key that must be written `['key']`; `callable` marks a method
    or function. Filters are `{ name, signature, doc, example, builtin }`, tests
    `{ name, doc, example }`, tags `{ name, doc, snippet }` (Monaco snippet syntax).
  - `POST /api/events/{id}/templates/preview` — renders **unsaved** text. Request:
    `{ context, template, output: 'csv' | 'md' | 'txt' | 'html' | 'email', subject?,
    registration_id?, camper_id?, invitation_id?, invoice_id?, registration_type_id? }`. Response:
    `{ output, subject?, html?, diagnostics, truncated, duration_ms, sample: { kind, id, label }
    | null }` (`html` is the `email` body rendered from markdown, the same HTML the email is sent
    with, §8.9). Without a sample id, the first
    completed registration/camper/invitation/invoice is used. An unknown context or output, or a sample
    from another event, is a 400.
  - `GET /api/events/{id}/templates/check` → `{ ok, results: [{ kind, id, label, mode:
    'rendered' | 'parsed' | 'skipped', diagnostics }] }` — every saved template of the event,
    rendered (server reports), parsed only (legacy Jinja reports) or skipped (Handlebars).
  - **`TemplateDiagnostic`**: `{ severity: 'error' | 'warning', kind: 'syntax' | 'undefined' |
    'security' | 'timeout' | 'output_limit' | 'runtime', message, field, line, column }` —
    `field` is the text the problem is in (`template`, `subject`); `line`/`column` are 1-based
    or null.
- `POST /api/invitations/{id}/send` — queue an invitation email (send or resend) →
  `{ success: true, messageId, status }`. The server delivers queued email in the background
  (§15, DR-44) and sets the invitation's `sent_time` once it has been sent. If the registration
  type's invitation is written in Jinja and can't be rendered, nothing is queued and the response
  is a 400 `{ detail, diagnostics }` (the `TemplateDiagnostic`s below); an address that can't be
  emailed (invalid, or `@dontsend.com`) is a 400 `{ detail }`.
- `GET /api/customcharges/?camper=` — a camper's custom charges; `?registration=` — a
  registration's, its campers' and its own (`camper: null`); `?cancelled_camper=` — the
  cancellation fees kept for a camper (§15, DR-170).
- **A camper's cancellation fee** (Registrars and Admins; §8.5; §15, DR-170): `GET
  /api/campers/{id}/cancellation-fee/` → `{ amount }`: the event's `cancellation_fee` JsonLogic
  worked out for the camper as of today, to the cent (a half cent up), a result below 0 or that
  isn't a number being 0; `amount` is null when the event has none, and `{ amount: null, error }`
  when the logic can't be worked out. The logic sees `event`, `pricing`, `date` (today),
  `days_before_start` (from today to the event's `start`; null without one), `registration` (its
  answers and `registration_type`), `camper` (its answers, date answers as `{ year, month, day }`,
  and `admin_attributes`), the camper's price lines from its `server_pricing_results`
  (`tuition`, `total` …), `paypal_fees` (what PayPal kept as its fees on the registration's live
  PayPal and card payments, from each capture's `seller_receivable_breakdown.paypal_fee`; a
  refund doesn't reduce it, since PayPal keeps its fee) and `first_cancellation` (true until a
  cancellation fee has been kept on the registration, so a fee for the whole registration, such
  as PayPal's, can be added once). `date` and `days_before_start` go by today in UTC, as
  pricing's `date` does (§9.2). It's only what the offer starts with: the cancel records the amount
  it's sent.
- **Cancel a camper** (Registrars and Admins; §8.5; §15, DR-170): `POST
  /api/campers/{id}/cancel/` `{ cancellation_fee: { amount, notes } | null }` deletes the camper
  as `DELETE` does (soft, restorable; the same delete preview applies, and `If-Match` as for a
  delete → 412 when the camper has moved on) and, with a fee, adds it as a custom charge of the
  registration's own (`camper: null`, `cancelled_camper` the camper) of the event's cancellation-fee
  charge type (`name: cancellation_fee`, label "Cancellation fee", made the first time one is
  kept), in one transaction: both or neither. `amount` is more than 0, to the cent → 400
  otherwise, with nothing deleted. → 200 `{ cancellation_fee }`: the charge, or null.
- **Email history and accounts** (all admin-only; the outbox, §15, DR-44):
  - `GET /api/emailmessages/` — queued and sent email, newest first, 50 per page
    (`{ count, next, previous, results }`). Filters: `event`, `kind` / `kind__in`, `status` /
    `status__in` (comma-separated), `registration`, `invitation`, `account`, `batch`,
    `template`; `q` searches the recipient and subject. Each result is an `EmailMessage` without
    `text` / `html`. Account email (set-password links) is listed only for Admins, and account
    email to the address of a user with Django access (staff or superuser) only for superusers
    (§15, DR-52, DR-116); to anyone else those messages don't exist (404).
  - `GET /api/emailmessages/{id}/` — one message, with the `text` and `html` that were sent.
  - `POST /api/emailmessages/{id}/retry/` — queue a `failed` message again → the message; 409
    `{ detail }` when it isn't failed or its address can't be emailed.
  - `POST /api/emailmessages/{id}/cancel/` — stop a `queued` message → the message; 409 when it
    isn't queued (it may already be sending).
  - `GET /api/events/{id}/email/queue` — what the event's email is doing now: `{ queued,
    sending, failed_last_day, next_attempt_at, worker: { required, alive, last_seen },
    account: null | { id, name, max_per_minute, max_per_day, sent_last_minute, sent_last_day,
    paused_until } }`, the account the event's email actually goes through (null: the default
    mailer, as for an event whose saved account is another organization's; §15, DR-183).
    `paused_until` is set when a sending limit is used up (the account's mail waits until then); `worker.alive` is false when no worker has reported in for 2 minutes
    while `required`.
  - `POST /api/emailaccounts/{id}/test/` `{ to?, from_email? }` — queue a test message through
    the account (default `to`: the signed-in admin; default from: the account's username) →
    202 with the message. Deleting an account that an event or a message uses is a 409.
- **Group email** (all admin-only; §15, DR-45):
  - `GET /api/events/{id}/email/recipient-fields?source=registrations|campers` — the fields a
    group email's recipients can be chosen by: `[{ key, label, group, type, options? }]`, where
    `key` is a dotted path into the email's variables (`registration.balance`,
    `camper.attributes.meal_type`), `type` is `string` | `number` | `boolean` | `enum` | `date`
    | `list` (a multi-choice answer), and `options` (`[{ value, label }]`) lists an `enum`'s or
    `list`'s choices. Groups: Registration, Registration answers, Registration admin fields,
    Registration pricing, and for campers the same four for the camper.
  - `POST /api/events/{id}/email/recipients` — who an audience reaches, from a group template's
    fields, saved or not (`recipient_source`, `filter`, `filter_expression`,
    `address_expression`, `name_expression`, `recipient_list`, `include_incomplete`, and
    `template?`) → `{ recipients: [{ key, email, name, label, registration, camper,
    already_sent }], skipped: [{ label, reason, detail, email, registration, camper }],
    diagnostics }`. A recipient's `key` is `registration:<id>`, `camper:<id>` or
    `address:<email>`; `already_sent` is whether `template` has been sent to it. `skipped`
    reasons are `no_address`, `invalid`, `duplicate` (the same address, case-insensitively, as an
    earlier recipient; never for campers, who each are a recipient even when they share an
    address, §15, DR-186), `filter_error` (an expression failed for it) and `unsubscribed` (the
    address unsubscribed from the event's group email); a bad rule or expression is a diagnostic
    on its field (`filter`, `filter_expression`, …).
  - `POST /api/emailtemplates/{id}/send/` `{ recipient_keys, account?, from_email?, reply_to?,
    skip_already_sent? (default true), send_at? }` — send a `group` template to the reviewed
    recipients, now or at `send_at` (ISO 8601; later needs the email worker) → 202 with the
    `EmailBatch`. The sender fields given win over the template's, and blank is the event's:
    `account` null is the event's account, `from_email` blank the event's confirmation address,
    `reply_to` blank the account's default Reply-To (DR-47); a field left out is the template's.
    `account` is an account's id (400 otherwise; 404 for no such account). A 400 `{ detail }`
    when no recipients are given, the template isn't a group email, or the sending account isn't
    one of the event's organization's (a template's or event's own account must be too; saving
    another organization's is a 400 on that field; §15, DR-183). The copies are rendered when the batch is prepared: a recipient no longer in the data
    is skipped as `gone`, one that has unsubscribed since as `unsubscribed`, one the template
    already reached as `already_sent` (unless `skip_already_sent` is false), and a copy that
    can't be rendered is a `failed` message. The send records where the site is reached from
    outside (`CAMPHORIC_PUBLIC_URL`, else the request's host) for the copies' unsubscribe links.
  - `POST /api/emailtemplates/{id}/test/` `{ to?, recipient_key?, subject?, body?, …audience,
    account?, from_email?, reply_to? }` — queue one copy, `[Test]` before the subject, rendered
    for `recipient_key` (else the first recipient), to `to` (default: the signed-in admin), from
    the sender given as a send's is (left out: the template's); unsaved `subject` / `body` /
    audience fields may be given → 202 `{ message, rendered_for, diagnostics }`; 400 `{ detail,
    diagnostics }` when it can't be rendered or there's no recipient.
  - `POST /api/emailtemplates/{id}/duplicate/` — a copy of a `group` template, named
    “… (copy)” → 201 with it.
  - `GET /api/emailbatches/?event=&template=&status=` — the event's sends, newest first; each an
    `EmailBatch`. `POST /api/emailbatches/{id}/cancel/` stops one — before it's prepared, or its
    copies still waiting (409 when already cancelled); `POST /api/emailbatches/{id}/retry-failed/`
    queues its failed copies again → the batch with `retried`.
  - `GET /api/emailunsubscribes/?event=` — the event's unsubscribed addresses, newest first;
    `POST` `{ event, email }` adds one as an organizer (the address is lowercased; 400 on `email`
    when it's already there); `DELETE /api/emailunsubscribes/{id}/` removes one.
- **Unsubscribe** (public, no login: the signed token is the permission; §15, DR-48, DR-154):
  - `/api/unsubscribe/{token}/` — the link in each group email's footer and `List-Unsubscribe`
    header. `GET` changes nothing and redirects (302) to the client's page,
    `/unsubscribe/{token}` (§4). `POST` is a mail provider's one-click
    `List-Unsubscribe=One-Click` (RFC 8058), made without a browser: it unsubscribes the token's
    address from the token's event's group email — or, for an organization's email to past
    campers (DR-182), from the organization's — and answers JSON, as below. No HTML is rendered
    for either.
  - `GET /api/email/unsubscribe/{token}` → `{ event: { name }, scope, address, unsubscribed }` —
    what the page shows: `scope` `event` (its group email) or `organization` (its email to past
    campers, `event.name` then being the organization's); `address` lowercased; `unsubscribed`
    whether it's already on that list. It changes nothing. `POST` to the same URL — the page's confirm — records the address
    (source `link`; again is harmless) → the same, `unsubscribed: true`.
  - A changed or incomplete token is a 400, an event (or organization) that no longer exists a
    404, each
    `{ code: 'invalid' | 'gone', detail }` — from either method of
    `/api/email/unsubscribe/{token}` and from a `POST` to the link (a `GET` of the link always
    redirects; the page then says what's wrong).
  - The link, the endpoint and the page are all sent `X-Robots-Tag: noindex` (the page also
    carries a robots `noindex` meta tag), since they name the recipient's address.
- **Users and passwords** (§6, §8.10; §15, DR-52):
  - `POST /api/users/{id}/send-password-link/` — email the user a set-password link → 202
    `{ to, status, last_error }` (never the link); 409 `{ detail }` for a deactivated user or no
    public address to link to.
  - `POST /api/users/{id}/password-link/` — a set-password link to hand over yourself →
    `{ url, expires_at }`; 409 `{ detail }` for a deactivated user or no public address.
  - Set-password links point at `CAMPHORIC_PUBLIC_URL`, never at the host the request named; with
    it unset no link is made (§15, DR-129).
  - `POST /api/users/{id}/set-password/` `{ password, require_change? (default true) }` —
    superusers only (404 for anyone else): set the password, ending the user's sessions, apps'
    access and personal access tokens (§15, DR-149, DR-157) → 204;
    400 `{ password: [...] }` when the password rules refuse it; 409 for your own account.
  - The account of a user with Django access (staff or superuser) is only for superusers to act
    on: to anyone else, `PATCH`/`PUT`/`DELETE /api/users/{id}/`, `GET …/delete-preview/`,
    `send-password-link`, `password-link`, disconnecting their apps and revoking their personal
    access tokens answer 404 `{ detail }`. Reading them — the list, the user, their history,
    apps and tokens — is unaffected (§15, DR-116).
  - `POST /api/user/password` `{ current_password, new_password }` — change your own password
    (you stay signed in; it clears a must-change flag, ends every app's access to your account
    and revokes your personal access tokens, §15, DR-149, DR-157) → 204, or 400 keyed by field.
  - `POST /api/password-reset` `{ email }` (public) — always 202 `{ detail }` with the same
    message, whether or not the address has an account; emails a link to each active user with
    that address and a Camphoric permission group. Throttled per client address (429).
  - `GET /api/password-reset/{uid}/{token}` (public) → `{ username }` while the link works, 400
    `{ detail }` once it's used, expired or wrong. `POST` `{ new_password }` → 204 (or 400 keyed
    by field) sets the password, clears a must-change flag, ends every app's access to their
    account and revokes their personal access tokens; it doesn't sign the user in.
  - While a user must change their password, every admin endpoint except whoami, logout and
    `POST /api/user/password` answers 403 `{ detail, code: 'password_change_required' }`.
- **Apps using OAuth** (§6, §8.10; §15, DR-146 to DR-152).
  - `GET /api/oauth/authorize?<the app's authorization request>` (any role) → `{ application:
    { id, name }, scopes: { name, description }[], write_limited_by_role }`: what the app asks
    for, for the consent page (`write_limited_by_role`: it asks to change things the person's
    group can't). `POST /api/oauth/authorize?<the same>` `{ allow: boolean }` → `{ redirect_to }`:
    where to send the person — the app's redirect URI with a code (`allow: true`, recording the
    connection with the scopes approved) or with `error=access_denied` (anything else). Allowing
    answers 403 `contract_agreement_required` (with the first organization) while the person has
    terms to agree to (§15, DR-151). A request that can't be approved (a bad or missing PKCE
    challenge, an unknown scope…) answers 400 `{ error, description, redirect_to }`: with
    `redirect_to`, the app is to be told there; with it null (an unknown app, or a redirect URI
    that isn't registered), nowhere can be trusted, so the page says so. 403 `{ detail, code:
    'cannot_connect_apps' }`, with why, for someone with no permission group or a password to
    change. Only a session signed in to Camphoric is accepted: 403 for anyone else, an app's or a
    script's token included, so no app is approved without the person seeing the consent screen.
  - A connected app is
  `{ id, application: { id, name }, user: { id, username, name }, scopes: ('read' | 'write')[],
  approved_at, last_used_at }` (`last_used_at`: when the app last used its access, to the minute;
  null if it hasn't).
  - `GET /api/user/apps` (any role) → the apps you've connected. `DELETE
    /api/user/apps/{application_id}` → 204, ending the app's access to your account at once (its
    tokens and unused codes deleted); 404 `{ detail }` when it isn't connected.
  - `GET /api/users/{id}/apps/` (Admins only; 404 for everyone else) → that user's connected apps.
    `DELETE /api/users/{id}/apps/{application_id}/` → 204, or 404 `{ detail }` when it isn't
    connected; for a user with Django access, superusers only (404 to anyone else; §15, DR-116).
  - `/api/applications/` (Admins only; 404 for everyone else) — the registered apps:
    `{ id, name, client_id, redirect_uris: string[], created, updated, connected_users }`.
    `POST` `{ name, redirect_uris }` registers one (a confidential client using the
    authorization code grant with PKCE) → 201 with `client_secret` added: the secret is in that
    answer only, and stored hashed. `PATCH` changes `name` and `redirect_uris`. Both answer 400
    keyed by field: `name` must not be blank, and `redirect_uris` must be one or more absolute
    URIs with no fragment or wildcard, https unless the server allows http
    (`CAMPHORIC_OAUTH_ALLOW_HTTP_REDIRECTS`). `DELETE` → 204, ending every user's access through
    the app. `POST /api/applications/{id}/new-secret/` → `{ client_secret }`: the old secret
    stops working; connections are kept. `GET /api/applications/{id}/connections/` → the
    connected apps of everyone who approved it.
  - None of these, nor `/api/users/`, `POST /api/user/password`, agreeing to an organization's
    terms or publishing a version of them, answers a request made with an app's access token: 403
    `{ detail, code: 'app_not_allowed' }`; nor, with one made with a personal access token: 403
    `{ detail, code: 'token_not_allowed' }` (§15, DR-159).
- **Personal access tokens** (§6, §8.10; §15, DR-157 to DR-159).
  - A token is `{ id, name, prefix, read_only, created_at, expires_at, last_used_at,
    created_via }`: `prefix` its first 13 characters (`cmph_` and 8 more), shown to tell it
    apart; `expires_at` null when it never expires; `last_used_at` to the hour, null if it hasn't
    been used; `created_via` `'account'` (made from the account) or `'command'` (made on the
    server with `manage.py camphoric_api_token`, §6). The token itself is never in it.
  - `GET /api/user/tokens` (any role) → your tokens that haven't expired, newest first.
  - `POST /api/user/tokens` `{ name, expires_at, read_only? }` (any role) → 201, the token with
    `token` added: the whole token, in that answer only. `name` is required, not blank, at most
    100 characters. `expires_at` must be sent: a time in the future, or null for never; when the
    server caps tokens (`CAMPHORIC_API_TOKEN_MAX_DAYS`), it must be within that many days, and
    null is refused. 400 keyed by field.
  - `DELETE /api/user/tokens/{id}` (any role) → 204, revoking one of your tokens; 404 `{ detail }`
    when you have no such token.
  - `DELETE /api/user/tokens/current` → 204: revokes the token the request was made with, a
    read-only one included, so a script can end its own when it's done; 400 `{ detail }` when the
    request wasn't made with one.
  - `GET /api/users/{id}/tokens/` (Admins only; 404 for everyone else) → that user's tokens.
    `DELETE /api/users/{id}/tokens/{token_id}/` → 204, or 404 `{ detail }` when they have no such
    token; for a user with Django access, superusers only (404 to anyone else; §15, DR-116).
  - Whoami's `api_token_max_days` is the cap, or null when there is none and a token may never
    expire.
  - Making, listing and revoking tokens (all but `current`) is for people only: 403 `{ detail,
    code: 'token_not_allowed' }` with a personal access token, `app_not_allowed` with an app's.
- **Contracts** (§6; §15, DR-145, DR-153). Each organization has a series of contract versions,
  each one Markdown document (`body`) whose headings are its sections — a privacy policy, a
  liability waiver, whatever the organization's terms are:
  - **The gate.** While a signed-in user has yet to agree to an organization's latest published
    version, every request that reaches that organization or what belongs to it — by a record or
    id in its URL (`/api/events/{id}/…`, a record's detail and actions), or an `organization`,
    `event`, `registration`, `registration_type`, `camper`, `custom_charge_type`, `invoice`,
    `lodging` or `account` id in its query string or body, in any form the API reads as that id,
    or any record a write refers to (an event's email account, a lodging's parent) — answers 403
    `{ detail, code: 'contract_agreement_required', organization, organization_name,
    contract_url }`, by session, app or personal access token alike, the live change feed's
    stream included. `detail` says, in words a script can print as they are, that the
    organization has new terms to agree to by signing in; `contract_url` is where to sign in (the
    admin, from `CAMPHORIC_PUBLIC_URL`), null when there's no public address (§15, DR-157). A list that names none, a deleted list, and a
    user's change history leave out the records of the organizations they have yet to agree
    with; the organization list (the chooser) has them all. An email belongs to its event's
    organization, or, with no event, its account's. An organization with no published version
    has no gate. A password to change comes first. Not gated: whoami, login, logout, changing
    your password, `GET /api/organizations/`, users, the endpoints below for reading and agreeing
    to a contract, and every public endpoint.
  - `GET /api/organizations/{id}/contract` (any role) → `{ contract: { id, organization,
    organization_name, number, content_sha256, published_at, body }, agreed }`: the latest
    published version and whether the user has agreed to it; 404 when nothing is published.
  - `POST /api/organizations/{id}/contract/agree` `{ contract_id, content_sha256, assent_text }`
    (any role) → the whoami shape, now without the organization pending. The server records the
    organization, user, version, its own time, the username, email and full name as they are
    then, the client address (as the throttles see it, behind `NUM_PROXIES` proxies), the user
    agent, the hash, `assent_text` (the wording of the control used) and the server's release.
    409 `{ detail }` when the id or hash isn't the latest version's (it changed since it was
    shown); agreeing again does nothing more. Agreements are never changed or deleted through the
    API, and outlive the user (the link to them is cleared).
  - `GET /api/user/agreements` (any role) → the user's agreements, newest first, each with its
    `contract` as above, to reread.
  - `GET /api/organizations/{id}/privacy-policy` (public) → `{ organization, organization_name,
    body, number, published_at }`: the latest version's text, its privacy policy among its terms;
    404 when nothing is published.
  - **Managing versions** (Admins only; 403 for other roles): `GET /api/contracts/?organization=`
    → `{ id, organization, number, content_sha256, published_at, published_by,
    published_by_name, agreement_count, body, created_at, updated_at, version }[]` (`number` and
    `published_at` null for the draft). `POST /api/contracts/` `{ organization }` starts the
    organization's one draft (409 when it has one), with a copy of the latest version's text, or
    empty for the first. `PATCH /api/contracts/{id}/` `{ body }` changes the draft's text, kept as
    typed (`If-Match` as for any record); `sections`, from a page older than DR-153, is refused
    (400 `{ sections }`) rather than ignored. `DELETE` removes the draft. `POST
    /api/contracts/{id}/publish/` makes the draft the next version: its `number`, the
    `content_sha256` of its text (SHA-256 of its UTF-8), `published_at` (its effective
    date) and `published_by`, and ends everyone's sign-ins (§15, DR-151): every web session that
    signs someone in, except the session that published (whose whoami then has the organization
    pending), and every app's OAuth access, the publisher's included, its tokens, codes and
    connections deleted as when the person disconnects it; personal access tokens are left to the
    gate. A
    refused publish ends nothing. 400 `{ body }` when it has no text; with `If-Match`, 412 when
    the draft was saved since that version (§15, DR-109), which the client always sends, as a
    published version can't change. A published version
    answers 409 to `PATCH`, `DELETE` and `publish`. `GET /api/contracts/{id}/agreements/` → who
    agreed: `{ id, organization, contract, contract_number, user, agreed_at, username, email,
    full_name, ip_address, user_agent, content_sha256, assent_text, app_version }[]`. Managing an
    organization's versions is gated like anything of the organization's.
  - An organization whose terms someone has agreed to can't be deleted (the delete plan says
    why); otherwise its versions go with it.
- **Registration drafts** (§15, DR-140): `GET /api/registrationdrafts/?event=&…`,
  `GET /api/registrationdrafts/{id}/` (any role) → `{ id, event, invitation,
  registration_type, promo_code, registrant_email, form_data, server_pricing_results,
  client_reported_pricing, submitted_at, created_at, last_activity_at }`, most recently active
  first; `submitted_at` is null while the form is being filled in. The draft's `uuid` isn't given:
  whoever holds it can discard the draft. `DELETE
  /api/registrationdrafts/{id}/` (Registrars and Admins). Drafts can't be created or edited here.
  The change feed names them `registrationdraft`, with a notice only when one is created, becomes
  active after two minutes without a save, or goes (§9.8).
- **Change history** (Registrars and Admins; 403 for Reporters; §15, DR-53):
  - `GET /api/registrations/{id}/history/` — the registration's changes and those of its campers,
    payments and custom charges (its own too), including ones since deleted; `GET
    /api/campers/{id}/history/` — the camper's and its custom charges', and a cancellation fee
    kept for them (§15, DR-170).
  - A registration's history starts when it's completed, which is when it's made from its draft:
    a `create` entry for it and for each of its campers (§15, DR-139, DR-141).
  - Each is an array, newest first, of `{ id, timestamp, request_id, actor, action, object,
    changes }`:
    - `actor` is `{ id, username, name }`, or `null` when no one was signed in (an online
      registration, a PayPal notification, the email worker); a user since deleted is
      `{ id: null, username: null, name }` with their email as `name`.
    - `action` is `'create' | 'update' | 'delete' | 'restore'`.
    - `object` is `{ type, id, label }`: `type` is the model (`registration`, `camper`,
      `payment`, `customcharge`), `label` what it was called at the time (a camper's name,
      "Check payment $100.00").
    - `changes` maps each changed field to `[old, new]`. JSON fields (`attributes`,
      `admin_attributes`, `stay`, the pricing results) come back as JSON; other values as text,
      with `null` for none. A create lists every field's first value, a delete its last.
    - `request_id` is the same for every entry one request caused, e.g. an edit and the pricing it
      recalculated.
  - `GET /api/users/{id}/history/?page=` (Admins only; 404 for everyone else; §15, DR-80) — what
    the user changed, in every event and organization, newest first: entries of the same shape,
    `object.type` any audited model (`event`, `report`, `lodging`, `user`, …), paginated 50 a
    page as `{ count, next, previous, results }`.
- **Event data export** (Registrars and Admins; 403 for Reporters and users without a role, 401
  signed out, 404 for no such event; §8.8; §15, DR-169): `GET /api/events/{id}/export/` — the
  path with its trailing slash, which the `data/download-event-data.ts` script also requires — →
  200 with `Content-Type: application/json`, `Cache-Control: no-store` and `Content-Disposition:
  attachment` naming the file `<event name> data <YYYY-MM-DD>.json`: the date in the event's time
  zone, `/ \ : * ? " < > |` and control characters in the name replaced with `-` (as a downloaded
  report's are, §8.7), `event <id>` for a blank name, the event's name cut short to keep the whole
  within 255 bytes, and the RFC 5987 `filename*` form for a name that isn't plain ASCII. The
  server writes the whole document from one consistent read of the database, then sends it:
  ```
  { export: { format: 'camphoric-event-data', format_version: 1,
              camphoric_version: string | null, exported_at, event: { id, name } },
    organization: { id, name },
    event: { …the event's fields },
    registration_types, promo_codes, custom_charge_types, lodgings, reports, email_templates,
    registrations, invitations, campers, custom_charges, pricing_overrides, deposits, invoices,
    payments, email_messages, email_batches, email_unsubscribes: [{ …the record's fields }] }
  ```
  in that order. Each array holds the event's records of that model, by `id`. A record has every
  field of its model by field name, timestamps and `deleted_at` included (soft-deleted records
  are in it); a relation is the related record's id (`null` for none) and a many-to-many relation
  a list of ids (a promo code's `excluded_registration_types`); money is a decimal string and
  times ISO instants, as elsewhere in the API. Nothing about users is in it: not who made the
  file, no record's `created_by`, and no test email (`kind: 'test'`, sent to the organizer who
  asked for it). Nor are the organization's own records (its email accounts,
  contracts and the agreements to them) or the change history. Left out too are the secrets: the
  event's `paypal_client_id`, an invoice's `token`, an invitation's `invitation_code`, a
  registration's `uuid` (it opens the registration's payment step), an email message's
  `unsubscribe_url`, and any encrypted field; an email message's `subject`, `text` and `html`
  have the codes they carried replaced with `[redacted]`: those in links (`/invoices/<token>`,
  `code=<code>`, `/api/unsubscribe/<token>/`), any uuid, and any of the event's invitation codes
  standing on its own, in any case. A download is a read, so like any other it isn't recorded
  in the change history.
- **Multi-event reports** (§8.12; §15, DR-177 to DR-182), under
  `/api/organizations/{id}/multi-event/`; any role reads, Registrars and Admins write (403 for
  Reporters), and the organization's contract gate applies (§6). 404 for no such organization.
  - `GET …/events` → the organization's events in the event chooser's order (§8.1): `{ event,
    name, start, end, registration_start, included, series }[]`; `series` is `''` for none.
  - `PATCH …/events/{eventId}` `{ included?, series? }` → that row. `series` is trimmed with its
    inner spaces collapsed, at most 100 characters (400 keyed by field); 404 for an event of
    another organization. Leaving an event out keeps its series.
  - `GET …/campers` → the live camper records (DR-55) of the included events, by id: `{ camper,
    event, registration, person, name, first_name, last_name, age, email, registrant_email }[]`.
    `person` is the person the record is linked to, or null (a link made in another
    organization, before the record or its event moved here, counts as none); `name` is the camper's name as the
    rest of the API gives it; `first_name`, `last_name`, `age` and `email` come from the camper's
    attributes (null when absent or empty; a number becomes a string), and `registrant_email`
    from its registration.
  - `GET …/suggestions` → the suggested matches (DR-178), strongest first: `{ campers, people,
    level, reasons, name }[]` — the records, oldest event first; the people already linked among
    them; `level` `strong`, `likely` or `possible`; `reasons`, any of `same_name`,
    `same_first_name`, `same_last_name`, `nickname`, `similar_first_name`, `similar_last_name`,
    `same_email`, `same_registrant_email`; and the name on the newest record.
  - `POST …/link` `{ campers: id[] }` → `{ person, campers }`: the records, and every record of
    the people they belong to, are now one person (the lowest-numbered of those people, or a new
    one), and `campers` is all its records. 400 keyed `campers` for fewer than two, for a record
    that isn't a live record of an included event of this organization, or when two live records
    of the result are in one event (the message names them and the event).
  - `POST …/unlink` `{ campers: id[] }` → `{ person }`: the records leave their person. One
    record is then linked to no one (`person` null); two or more stay together as a new person
    (`person` its id). Either way they won't be suggested with the records left behind again, and
    a person left with fewer than two records is dissolved. 400 keyed `campers` when a record
    isn't linked or isn't a live record of an included event, when they're records of different
    people, or when they're all of a person's records.
  - `POST …/dismiss` `{ campers: id[] }` → 204: every two of these records not linked together
    won't be suggested as a match again. 400 as for link.
  - `GET …/stats?series=` → `{ series, events, people }` (DR-180): the included events' series
    names; for each event in scope (one series, or every included event), oldest first, `{
    event, name, series, date, year, campers, registrations, people, new, returning, previous,
    received }`, `previous` being `{ event, name, people, returned }` for the event before it in
    its series, or null, and `received` the money received for it — its live payments less
    refunds — as a decimal string; and for each person, most events first, `{ key, person, campers, name, events, attended,
    first_event, last_event, longest_run }` — `key` is `person:<id>`, or `camper:<id>` for a record
    linked to no one, and `longest_run` the most consecutive calendar years attended.
  - `GET …/templates/describe` → the variable spec for multi-event report templates (DR-181), in
    the shape of an event's (above): `contexts` holds only `multi_event_report`, and `types` the
    shared types plus `included_event`, `person` and `person_record`, with no event-specific
    types (a camper's `attributes` are a plain `dict` here).
  - `POST …/templates/preview` `{ template, output, series? }` → `{ output, diagnostics,
    truncated, duration_ms, sample }` as an event's preview (above), rendering unsaved text for
    every included event or the series named; `sample` is always null. A read: any role may.
    400 when `template` isn't text or `output` isn't `csv`, `md`, `txt`, `html` or `email`.
    With `output: email` (`{ template, subject?, filter?, recipient_key? }`), an email to past
    campers is rendered for one person (DR-182) — `recipient_key`, else the first `filter`
    reaches — → `{ output, subject, html, diagnostics, truncated, duration_ms, sample }`,
    `sample` `{ kind: 'person', id, label }`; 400 when the rules have problems or reach no one.
  - `GET …/email/recipient-fields` → the fields people can be chosen by, for the rule builder,
    as group email's (below): `person.*` — name, included events attended (number), the
    included events and series attended (lists), first and most recent year, most consecutive
    years, whether their records are linked, and `registered`, every event of the organization
    they're registered for (a list: by a linked record, or by a record of the same name at one of
    their addresses, the camper's own or a registrant's) — and `latest.*`, the
    registrant email and the camper and registration answers of their newest record (the newest
    included event's questions). The event fields hold event ids, so a rule outlasts a renamed
    event; their options label each by its name, with the year added (or the id) where two
    events share one.
  - `POST …/email/recipients` `{ filter, email? }` → `{ recipients, skipped, diagnostics }`, as
    group email's (below): who `filter` reaches among the people across the included events,
    each recipient keyed `person:<id>` (or `camper:<id>` for a record linked to no one) with
    `camper` and `registration` its newest record's, and `already_sent` against `email` — by the
    person, or by the address a copy went to, so linking records since doesn't lose it. A read:
    any role may.
- **Organization emails** (`/api/organization-emails/`, filter `organization`; §8.12; §15,
  DR-182): an organization's emails to past campers, listed by name ignoring case (then by
  `id`), created, changed (with `If-Match`) and deleted as other entities are; any role reads,
  Registrars and Admins write. Saving checks the subject's and body's Jinja and the rules (400 on
  the field); `account` must be one of the organization's, and `organization` can't change.
  - `POST /api/organization-emails/{id}/send/` `{ recipient_keys, account?, from_email?,
    reply_to?, skip_already_sent?, send_at? }` → 202 with the send (an `EmailBatch` of the
    organization), as a group email's send: 400 without recipients, without a From address, for
    a later send with no worker, or when the account (given, or the email's) is another
    organization's (§15, DR-183). `account` and `reply_to` given (null: the server's default
    mailer; blank: the account's default Reply-To) win over the email's; left out, the email's
    are used.
  - `POST /api/organization-emails/{id}/test/` `{ to?, recipient_key?, subject?, body?, filter?,
    account?, from_email?, reply_to? }` → 202 `{ message, rendered_for, diagnostics }`, as a
    group email's test, from the sender given as a send's is (left out: the email's).
  - `POST /api/organization-emails/{id}/duplicate/` → 201 with the copy.
- **Organization unsubscribes** (`/api/organization-unsubscribes/`, filter `organization`; §15,
  DR-182): list, add (source `admin`) and remove, as an event's (`/api/emailunsubscribes/`).
- `/api/emailbatches/` and `/api/emailmessages/` also filter by `organization` (an
  organization's emails to past campers and their tests), and batches by `organization_email`.
- **Organization reports** (`/api/organization-reports/`, filter `organization`; §8.12; §15,
  DR-181): an organization's multi-event report templates, listed by title ignoring case (then
  by `id`), created, changed (with `If-Match`, DR-109) and deleted (with its delete preview,
  DR-54) as other entities are; any role reads, Registrars and Admins write. `output` may not be
  `hbs` (400), and `organization` can't change (400).
  - `POST /api/organization-reports/{id}/render` `{ series? }` → `{ report, error, diagnostics }`,
    as a `server` report's render: for every included event, or the series named. A read: any role
    may.
- `GET /api/eventlist` — public list of events for the splash page: `[{ name, url, open,
  registration_start, registration_end, time_zone }]`, the window as ISO instants (or `null`)
  and the event's time zone to show them in. Events whose registration closed more than 3
  months ago are left out. `?organization=<id>` lists one organization's events; other
  parameters, and an `organization` that isn't an id, are ignored (§15, DR-136).

### Registration API (public)

- `GET /api/events/{eventId}/register{?invitation/query}` → `ApiRegister` config bundle
  (schemas, ui schema, pricing logic, pricing vars, template vars, event subset, optional
  invitation/registration-type info, PayPal options, pre-submit template, `draftRetentionDays`
  — how many days an unfinished registration is kept without activity (§15, DR-139) —,
  `registrationErrorMessages` — the event's custom validation messages, `{}` when it has none;
  §7.1 — and `hasPromoCodes`, whether the event has a promo code this registrant could use now:
  one that's usable and doesn't exclude the registration type of the query's invitation, or, with
  no valid invitation, registrants without one; §15, DR-107 — and `privacyPolicy`, `{
  organization }` naming the event's organization, whose public terms include its privacy policy,
  or null when it has published none; §7, DR-145, DR-153). A request that looks up an
  invitation — this query's `email` and `code`, or a `registration` step's `invitation` — is
  throttled per client address (429).
- `POST /api/events/{eventId}/checkpromo` with `{ code, invitation? }` (anyone; throttled per
  client) → 200 `{ code, label, scope, pricingLogic }` for a code of the event that's enabled, not
  expired and not deleted — matched without regard to case or surrounding space — and that this
  registrant may use, or 400 `{ detail }`, shown to the registrant (§7.1; §15, DR-67, DR-107).
  `invitation` is the config's `invitation`, as the registration step sends it; it gives the
  registration type. The `detail` says why: "That promo code isn't valid for this event."; "That
  promo code can't be used with this registration type." when the code excludes the
  invitation's type; "That promo code can only be used with an invitation." when there's no
  invitation and the code excludes registrants without one; or, for an invitation that's no
  good, the same message the registration step gives for it.
- `POST /api/events/{eventId}/register/draft` with `{ uuid?, formData, invitation? }` (anyone) →
  200 `{ uuid }` and nothing else: the answers are for registrars, so a leaked `uuid` reveals
  none (§15, DR-140). It saves the form as it stands, with no validation or pricing. A `uuid` this
  event has no draft for starts a new draft under that `uuid`, so the browser can choose it before
  the first save; one another draft or registration has, one that isn't a `uuid`, or none, starts
  one under a new `uuid` (§15, DR-143). A valid `invitation` is
  recorded on the draft; one that isn't valid is ignored until the form is sent. While the event
  isn't open, a save without a valid invitation is a 409. A `formData` that isn't an object, or a
  request body over 60 KB or holding a NUL character, half of a character or a number too large for
  JSON, is a 400. A `uuid` of a registration of this event, whose
  draft has been completed, saves nothing and returns that `uuid`, and so does a save to a submitted
  draft: what was sent stands until the form is sent again. The exception is a save with the
  `reopen` a `lodging_unavailable` refusal gave, while the draft is still the submission refused:
  its changed answers return the draft to being filled in (§15, DR-142). Once the event holds
  `CAMPHORIC_MAX_OPEN_DRAFTS` (2,000 by default) drafts nobody has sent, a save that would start
  another, or reopen a sent one, is a 429 with `Retry-After`; other saves to the drafts it holds,
  and sending the form, go on (§15, DR-144). It's
  throttled per client address (scope `registration_draft`, `CAMPHORIC_REGISTRATION_DRAFT_RATE`, 30
  a minute by default) apart from `register`, and looking up an invitation counts as above.
- `DELETE /api/events/{eventId}/register/draft/{uuid}` (anyone holding the `uuid`) → 204, whether
  or not there was such a draft: "Start a new registration" (§7.1).
- `POST /api/events/{eventId}/register` with `{ step: 'registration', formData,
  pricingResults, draftUUID?, invitation?, promoCode? }` → payment-step payload
  (`{ registrationUUID, serverPricingResults, paymentOptions, handlingPercent, quote }`). A request
  body holding a NUL character, half of a character or a number too large for JSON is a 400, and so
  is a form whose total, or any payment option with its handling fee, is more than an invoice holds
  (99,999.99), as from a priced number field with no maximum.
  The form is
  checked against the served schema (Draft 7, its `email` format by the form's rule, §7.1; §15,
  DR-166) and priced and its draft (`draftUUID`, or a new one, under that `draftUUID` if no draft
  or registration has it, §15, DR-143) becomes *submitted*; no
  registration or campers exist until it's completed (§9.7; §15, DR-140), and `registrationUUID`
  is the draft's `uuid`, which the registration keeps. `paymentOptions` is
  `{ title, description, default, options: [{ name, title, amount, handling }] }`: the event's
  deposit choices worked out on the server against `serverPricingResults` (§15, DR-89) — each
  option's `amount` by check and the `handling` fee added when it's paid online — or a single
  "Full payment" option when the event has none. `handlingPercent` is the event's percent on
  online payments, or `null`. While the event isn't open (before
  `registration_start` or from `registration_end`), it's refused — 409 `{ detail: 'Registration
  for this event is closed.' }`, shown to the registrant — unless it carries a valid invitation
  for this event, so special registration types can still register. An invitation that isn't
  found, has been redeemed, has expired or is for another event is a 400 `{ detail }` saying
  which, shown to the registrant (the `GET` reports the same as `invitationError`). An
  invitation is redeemed only when a registration started with it is completed, so several
  drafts may be started with one, each recording it, and only the first of them completed gets
  it, as its `started_with_invitation` (§15, DR-137). A
  non-blank `promoCode` the `checkpromo` check would refuse is a 400 with the same `{ detail }`
  and nothing is saved; a usable one is recorded on the draft and priced (§9.2). The code
  travels outside `formData`, so it's never one of the registration's `attributes`. Each camper's
  requested lodging must be one the form offers: a node of this event's lodging tree below its
  root, shown on the form (`visible`, as is every node above it), a final choice (no visible
  node under it; §9.1), and with no choice on the way to it offered as `full` (DR-57). As on
  the form, the registration's own campers aren't counted against the room left, so a party may
  fill the last places past capacity (campouts count RV and tent spots, which a party shares).
  Otherwise it's a
  400 `{ 'campers.{index}.lodging.lodging_requested.id': [message] }` for the first camper
  refused (the lodging isn't available, or it has no room left) and nothing is saved. The
  remaining capacity counts the campers of completed registrations, as the form's `full` does: a
  draft holds no place. Registrations are checked the same way, one at a time, as they're
  completed, so two can't both take the last place (§15, DR-123, DR-140). Admins may still
  overbook through the camper endpoints.
- `POST /api/events/{eventId}/register` with `{ step: 'paypal-order', registrationUUID,
  paymentOption, paymentType, quote? }` (`PayPal` | `Card`) — what the PayPal or card button calls
  (§7.2; §15, DR-90, DR-91). It **completes** the registration (unpaid until money arrives),
  making it and its campers from its draft, makes or rewrites its registration invoice for the chosen option, and creates the PayPal order
  for it → `{ orderID, total, handling, invoice }`. The order has a single item, "Total for
  Invoice #{id} for {Event Name}", for what the invoice asks plus the handling fee; the fee
  isn't added to the invoice until the order is captured. `total` and `handling` are the
  order's. 409 `{ detail }` if the event doesn't take payments online, or the registration
  invoice has already been paid on; 409 `{ detail, code: 'cancelled', invoice }` if the
  organizers cancelled it, and 409 `{ detail, code: 'invoice_changed', invoice, paymentStep }`
  for an option from before they changed it (§15, DR-105); 409 `{ detail, code:
  'invitation_redeemed' }` when another registration started with the same invitation has been
  completed, which leaves this one a draft with nothing saved (§15, DR-137); 409 `{ detail, code:
  'lodging_unavailable', reopen }` when a camper's lodging has filled up since the form was sent,
  which also leaves it a submitted draft, and the registrant returns to the form, whose saves send
  `reopen`, naming this submission, to reopen it (§7.1; §15, DR-140, DR-142); 409 `{
  detail, code: 'invoice_changed', invoice: null, paymentStep }` when `quote` isn't what the
  payment step would show now, which saves the new price on the draft and nothing else, and
  `step: 'payment'` answers the same (§7.2; §15, DR-140). For a completed registration it's the
  same 409 with its `invoice`, which changes nothing; 400 on
  `paymentOption` for an option that doesn't exist or asks for nothing.
- `POST /api/events/{eventId}/register` with `{ step: 'payment-step', registrationUUID }` →
  the payment-step payload as it is now (`{ registrationUUID, serverPricingResults,
  paymentOptions, handlingPercent, quote, invoiceCancelled, paymentProcessing }`: `quote` is a
  digest of what the step asks for, and a draft's price is worked out afresh (§15, DR-140);
  `invoiceCancelled`
  true when the organizers cancelled the registration invoice, `paymentProcessing` true while
  PayPal is still processing a payment on it, §9.7; §15, DR-133); 404 `{ detail, code: 'registration_not_found' }` for a
  registration that isn't this event's (or an id that isn't one). Once a registrar or
  admin has changed the registration invoice, its options are that invoice alone:
  `{ name: 'invoice:{id}', title: <its description>, amount: <what it asks now>, handling: <the
  fee online> }` (§15, DR-105).
- `POST /api/events/{eventId}/register` with `{ step: 'payment', registrationUUID,
  paymentType?, paymentOption?, paypalOrderId?, quote? }` → confirmation-step payload
  (`{ confirmationPage, serverPricingResults, invoice, ledger, emailError }`):
  - **By check** (`paymentType: 'Check'`, the default): completes the registration and makes or
    rewrites its registration invoice for `paymentOption` (the default option when left out),
    waiting for the check. A registration with nothing to pay is completed without an invoice, and an
    unpaid invoice it already has is rewritten to ask for nothing.
    Either is refused, as for `paypal-order`, with 409 `{ detail, code: 'invitation_redeemed' }`
    when another registration has redeemed its invitation (§15, DR-137).
  - **PayPal or card** (`paypalOrderId`): the server fetches the approved order, checks it's for
    this registration's invoice and for what the invoice asks now, and captures it — the money
    moves only here. The invoice and the payment take `paymentType` — the button the payer
    pressed — as how it was paid; PayPal's own report of the payment source is used only when
    nothing else says (§15, DR-104). Repeating it after a capture returns the same payload (the order is found
    captured), with no second payment or email. When it doesn't go through, the registration
    stays completed and unpaid, and the response is an error `{ detail, code, invoice }`:
    `amount_changed` (409: the invoice changed since the order was made; nothing was captured),
    `declined` (402: PayPal refused, or declined the capture; nothing was taken), `pending`
    (409: PayPal captured it but is still processing the capture, so it isn't a payment yet —
    the order is kept pending on the invoice, nothing else can be paid on it meanwhile, and the
    confirmation is sent; §9.7; §15, DR-133), or `unknown` (502: PayPal's answer was lost, so
    money may have moved — the order is kept pending on the invoice, the event is emailed the
    details, and the confirmation is sent).
  - `confirmationPage` is the event's confirmation page already rendered on the server, as
    markdown (§7.3); `invoice` is the registration invoice (or `null`) and `ledger` the
    registration's `{ price, handling_charges, total_owed, total_paid, balance,
    uninvoiced_balance }` (§9.7). The confirmation email is queued, not sent, before the
    response (§15, DR-44): `emailError` is true only when it couldn't be queued.
  - The option and method can change until something is paid on the registration invoice;
    after that, repeating the step returns the same payload and changes nothing. Once a
    registrar or admin has changed what the invoice asks (amount, description, handling) or
    cancelled or reopened it, the step no longer rewrites it: its one option is the invoice,
    for what it asks now, and only the method is recorded. An option from before (a page
    loaded earlier) is refused with 409 `{ detail, code: 'invoice_changed', invoice,
    paymentStep }`, carrying the fresh payment step. While it's cancelled, a check or PayPal
    step is refused with 409 `{ detail, code: 'cancelled', invoice }` (§15, DR-105).
    The payment step isn't limited by the registration dates: a registration accepted before
    closing can still pay.
  - A request in the old shape (with `paymentData` or `payPalResponse`) is refused with a 409
    asking the registrant to reload the page.
- `POST /api/events/{eventId}/register` with `{ step: 'finish', registrationUUID }` — finish
  without paying now, after a PayPal attempt that didn't go through: sends the confirmation
  (once) and returns the confirmation-step payload. 409 for a submitted draft, which has had no
  payment button pressed.
  Before that confirmation goes out, an unpaid registration invoice to be paid by PayPal or card
  has its `payment_type` cleared — the registrant hasn't settled on how to pay — while any
  pending PayPal order stays on it (§15, DR-104). The worker's half-hour confirmation (§7.3)
  does the same.
- Every step after `registration` (`payment-step`, `paypal-order`, `payment`, `finish`) answers
  404 `{ detail, code: 'registration_not_found' }` when the `registrationUUID` names neither a
  registration nor a submitted draft the server has — an organizer deleted it, it was purged as
  incomplete (§15, DR-76), or a save reopened it after its lodging filled up (§15, DR-142) — or
  isn't a
  registration id at all. Nothing is changed or charged (§7.1; §15, DR-120).
  A registration of another event counts as none: each step checks the registration against
  this event's settings.
- Anonymous `POST` steps are throttled per client address (scope `register`, 10 a minute by
  default, counted per server process), as well as the invitation lookup above; signed-in
  users' posts, and the PayPal or card capture (`step: 'payment'` with `paymentType` `PayPal`
  or `Card`), aren't counted by this one. Past it, a
  step is refused with 429 `{ detail }` — "Too many registration requests have come from your
  connection. Please wait N seconds and try again." — shown to the registrant like the step's
  other errors (§15, DR-125).

> **Server is authoritative.** The client sends its locally computed `pricingResults`, but the
> server recomputes and returns `serverPricingResults`, which the client uses thereafter. Every
> amount on the payment step — each option's amount and handling fee, and what PayPal is asked
> to capture — comes from the server; the client never computes one (§15, DR-89, DR-90).

### Invoice pay API (public)

An invoice's pay page (§9.7; §15, DR-95) works from its link code (`token`), with no sign-in.
Anyone may call these; they're throttled per client (scope `invoice_pay`), and a code that isn't
an invoice is a 404.

- `GET /api/invoices/pay/{token}` → `ApiInvoicePay`: `{ event: { id, name }, invoice: { id,
  description, memo, due_on, amount, handling, total, amount_paid, amount_due, status, pending,
  processing }, campers, online }`. Money fields of `invoice` are decimal strings; `pending` says
  a PayPal order on it hasn't been confirmed, and `processing` that PayPal captured a payment on
  it and is still processing it (§15, DR-133). `campers` are the registration's campers as first name and last
  initial ("Pat A."). It never carries the invoice's `notes`, the registrant's email or other
  registration details. `online` is `{ clientId, handling, total, handlingPercent }` — the
  PayPal client id, the handling fee paying online adds (0 when the invoice already carries one),
  the total PayPal would be asked for, and the event's percent — or `null` when it can't be paid
  online: nothing is due, it's cancelled, PayPal is still processing a payment on it, or the
  event doesn't take payments online.
- `POST /api/invoices/pay/{token}/order` with `{ paymentType }` (`PayPal` | `Card`) →
  `{ orderID, …ApiInvoicePay }`: the server creates the PayPal order for the amount due plus the
  fee, as on the registration's payment step (§15, DR-90). 409 `{ detail, code: 'not_payable',
  …ApiInvoicePay }` when nothing is due, it's cancelled, or a capture on it hasn't settled; 400 on `paymentType` for any other
  type.
- `POST /api/invoices/pay/{token}/capture` with `{ orderID, paymentType }` → `ApiInvoicePay`
  after the server has checked and captured the order (the payment's notes say "Paid online").
  When it doesn't go through, the response is `{ detail, code, …ApiInvoicePay }` with the
  registration payment step's codes and statuses — `amount_changed` (409), `declined` (402),
  `pending` (409; PayPal is still processing the capture, so nothing is recorded yet),
  `unknown` (502; the order stays pending and the event is emailed), and `mismatch` (400: the
  order isn't this invoice's).

### Data model (entity shapes the client relies on)

These are the fields the client reads/writes. They must stay in sync with the backend
serializers. Define them as **explicit, `export`ed TypeScript types in a dedicated module**
(e.g. `api-types.ts`) that callers import — **not** as ambient `declare global` interfaces (which
pollute the global namespace and hide where types come from).
Until the types are generated from the backend (see below), they remain hand-maintained, so any
serializer change must be mirrored here. (Rationale: §15, DR-27.)

> **Future (needs a backend change, tracked in `TODO.md`):** auto-generate these types from a
> backend OpenAPI schema (`drf-spectacular`) via `openapi-typescript`, run in CI, so they can't
> drift. Deferred from V1 because it touches `server/`.

- **Organization:** `id`, `name`, timestamps. Any role lists them; only Admins create, rename
  (`name` must not be blank) and delete them. Deleting one that still has events is a 409
  `{ detail }` (§15, DR-50).
- **ManagedUser** (`/api/users/`, Admins only — 404 for everyone else; §15, DR-50, DR-52): `id`,
  `username`, `email` (required; unique regardless of case), `first_name`, `last_name`, `role`
  (the Camphoric permission group: `admin` | `registrar` | `reporter`, or `null` for no access;
  a superuser's is always `admin`), `django_access` (`regular` | `staff` | `superuser`; present
  in responses to superusers only, and only they may change it — others' values are ignored),
  `is_active`, and read-only `last_login`, `date_joined`, `has_password`. Creating takes `role`
  (required) and `send_password_link` (default `true`: email a set-password link); a superuser
  may instead give `password` and `require_change` (default `true`). `is_staff`,
  `is_superuser`, groups and permissions can't be written. Nobody may change their own `role`
  or `django_access`, deactivate or delete themselves (409 `{ detail }`); a superuser's `role`
  can't change while they're a superuser (400). Only a superuser may change or delete a user
  with Django access (404 to anyone else; §15, DR-116). Deactivating ends the user's sessions, API
  tokens and every app's access to their account (§15, DR-149).
- **Event:** `id`, `name`; `registration_start`/`registration_end` (the registration window:
  ISO instants, which the server answers in UTC, `…Z`, or `null` when unbounded; registration is
  open from the start, inclusive, until the end; a value written without a UTC offset is refused
  with a 400 rather than read as UTC); `time_zone` (the camp's IANA time zone, e.g.
  `America/Los_Angeles`, which the window is entered and shown in; a new event gets the server's
  template time zone; an unknown zone is refused with a 400; §15, DR-97); `start`/`end` (event
  dates, `YYYY-MM-DD`, or `null`); `default_stay_length`; JSON Schemas: `camper_schema`, `camper_admin_schema`,
  `registration_schema`, `registration_ui_schema`, `registration_admin_schema`,
  `payment_schema`, `deposit_schema`; `pricing` (named numeric vars);
  `camper_pricing_logic` / `registration_pricing_logic` (JSON Logic component lists, each
  `[{ var, label?, exp }]` with a component whose `var` is `total`; saving one without is
  refused with a 400 `{ <field>: ['message'] }`, §15, DR-69). Saving a form schema whose
  field default isn't one of that field's choices is refused the same way, on the schema's
  field; so is saving schemas or pricing logic where the pricing reads a text or choice answer
  that's neither required (at the top of its schema), nor given a fallback that's one of its
  choices, nor read only where an `if` has found it there — on the pricing logic field. Only
  what the save brings in is refused; a problem already in the event doesn't hold it up
  (§15, DR-106);
  `registration_template_vars`; `registration_error_messages` (custom validation messages,
  `{ field path: { validation keyword: Handlebars message } }`, §7.1);
  `confirmation_page_template` (a Jinja markdown template, §7.3; saving one that doesn't parse
  is refused with a 400 `{ confirmation_page_template: ['Line N: message'] }`);
  `confirmation_template` (read-only: the id of the confirmation email's `EmailTemplate`, created
  with the event, §8.3), `invoice_template` (read-only: the id of the invoice email's
  `EmailTemplate`, likewise; §8.3, §15, DR-96), `confirmation_email_from` (the event's
  sending address) and `email_account` (the account it sends through, null: the server's default
  mailer; one of its organization's, another's being a 400 on that field; an event whose email
  templates use its organization's accounts can't be moved to another organization, a 400 on
  `organization`; §15, DR-183);
  `paypal_enabled`, `paypal_client_id`, `epayment_handling` (percent); `payment_types` (the
  event's own offline payment types, a list of `{ value, label }`; §9.7, §15, DR-164) and
  read-only `payment_type_choices` (every type a payment can be recorded as, each
  `{ value, label, online }`; §9.7); `cancellation_fee` (the fee offered when a camper is
  cancelled: JsonLogic — an object with one operator, or a plain number — or null for none;
  anything else is a 400;
  §8.5, §15, DR-170); `organization`. The event import object
  (`data/packages/event-import-spec`) carries `payment_types` beside `paypal_enabled`, and
  `cancellation_fee`, and the importer sends them to the events API with the rest of the event. The events
  API lists them by `registration_start`, newest first with `null` first, then by name ignoring
  case (then by `id`), so every consumer sees one order (§8.1; §15, DR-156).
- **Registration:** `id`, `attributes` (registrant form data), `admin_attributes`,
  `registrant_email`, `server_pricing_results`, `client_reported_pricing`, `event`,
  `registration_type`, `promo_code` (the id of its promo code, or null), read-only
  `started_with_invitation` (the id of the invitation it was started with, or null; §15,
  DR-137), read-only `promo`
  (`{ id, code, label, scope, deleted }` of that code, or null — present even once the code is
  deleted, to label its discount), `uuid`, read-only `completed_at` (when a payment button was
  pressed; §15, DR-91) and `confirmation_sent_at`, timestamps; and its ledger
  (§9.7), read-only numbers: `total_owed` (the price plus the handling fees on its invoices),
  `total_paid` (its payments less refunds), `balance` (`total_owed − total_paid`; negative when
  a refund is due), `handling_charges`, and `uninvoiced_balance` (the balance no open invoice asks
  for yet, never below 0). A Registrar or Admin may set `promo_code` to any live code of the
  registration's event, usable by registrants or not, or clear it (400 on `promo_code`
  otherwise); a deleted code the registration already has may be sent back unchanged. Changing
  it reprices the registration. How the registrant chose to pay lives on its registration
  invoice, not on the registration (§15, DR-87).
- **Camper:** `id`, `attributes`, `admin_attributes`, `registration`, `lodging` (assigned),
  `lodging_requested`, `lodging_shared`/`lodging_shared_with`/`lodging_comments`,
  `server_pricing_results`, `sequence` (order within a registration), `stay` (array of ISO
  date strings the camper is present), `person` (the person it's linked to in multi-event
  reports, or null; read-only here: it's set by linking, §8.12), timestamps.
- **Report:** `id`, `event`, `title`, `category` (free text, at most 100 characters, trimmed; `''`
  for none; §15, DR-155), `description` (free text; may be `''`), `output` (`csv` | `md` | `txt` |
  `html` | `hbs`), `template`, `variables_schema`, `variables_source` (`client` | `server`; the
  API defaults to `server` (§15, DR-40), and `hbs` requires `client`), timestamps. The reports
  API lists them by title, ignoring case (then by `id`), so every consumer sees one order.
- **OrganizationEmail** (§15, DR-182): `id`, `organization`, `name`, `subject` and `body`
  (Jinja; the body is markdown), `from_email`, `reply_to`, `account` (null: the server's default
  mailer), `filter` (the rules, `{ combinator, rules }`, over each person's fields), timestamps.
- **OrganizationUnsubscribe** (§15, DR-182): `id`, `organization`, `email` (lowercased),
  read-only `source` (`link` | `admin`), `created_by`, `created_by_name` and `created_at`.
- **OrganizationReport:** `id`, `organization`, `title`, `category`, `description`, `output`
  (`csv` | `md` | `txt` | `html`), `template` (Jinja, with the multi-event variables; §8.12),
  timestamps. Deleted outright, as a Report is.
- **RegistrationType:** `id`, `event`, `name` (machine), `label`, `invitation_template`
  (read-only: the id of its invitation email's `EmailTemplate`, created with the type, §8.4).
- **EmailTemplate** (`/api/emailtemplates/`, filter `event`, `purpose`; §15, DR-45): `id`,
  `event`, `purpose` (`confirmation` | `invoice` | `invitation` | `group`), `name`, `subject` and `body`
  (Jinja; the body is markdown), `from_email` (blank: the event's `confirmation_email_from`),
  `reply_to` (blank: the sending account's default), `account` (null: the event's account; one
  of the event's organization's), timestamps. Saving one whose subject or body doesn't parse is
  refused with a 400 `{ subject | body: ['Line N: message'] }`, and one with another
  organization's account with a 400 on `account`. Only `group` templates can be created or deleted
  (the confirmation, the invoice email and invitations come with their event and types; deleting
  one is a 409), and a
  template's `purpose` and `event` can't change. A `group` template also has its default
  audience: `recipient_source` (`registrations` | `campers` | `manual`), `filter` (rules,
  `{ combinator: 'and' | 'or', rules: [{ field, op, value }] }` with `field` a recipient-fields
  `key` and `op` by type — string: `contains`, `not_contains`, `is`, `is_not`, `is_set`,
  `is_not_set`; number: `eq`, `ne`, `gt`, `lt`, `gte`, `lte`, `is_set`, `is_not_set`; boolean:
  `is_true`, `is_false`; enum: `is`, `is_not`, `any_of` (value: a list), `is_set`,
  `is_not_set`; date: `before`, `after`, `on`, `is_set`, `is_not_set`; list: `contains`,
  `any_of`, `is_set`, `is_not_set`), `filter_expression` (Jinja; it and the rules must both
  pass), `address_expression`, `name_expression`, `recipient_list` (for `manual`: one
  `email` or `Name <email>` per line) and `include_incomplete`; saving one with a malformed rule
  or an expression that doesn't parse is a 400 on that field.
- **EmailBatch** (§15, DR-45): `id`, `event` (null for an organization's email to past campers,
  which has `organization` and `organization_email` instead, its rules as `filter`, and each
  reviewed person's camper records as `recipient_campers`; DR-182),
  `template` (null once the template is deleted),
  `name`, `subject`, `body` (a snapshot of what was sent), `recipient_source`,
  `recipient_keys` (the reviewed recipients), `account`, `from_email`, `reply_to`,
  `skip_already_sent`, `send_at`, `status` (`scheduled` | `expanding` | `sending` |
  `cancelled`), `skipped` (`[{ key, label, reason }]`, from preparing it), `error`,
  `created_by`, `created_by_name`, timestamps, and read-only counts `total`, `sent`, `failed`,
  `cancelled`, `waiting`, and `state` (`scheduled` | `preparing` | `sending` | `done` |
  `cancelled`; `done` is sending with nothing waiting); `link_base` is where the site was reached
  from when it was sent, for the unsubscribe links.
- **EmailUnsubscribe** (`/api/emailunsubscribes/`, filter `event`; §15, DR-48): `id`, `event`,
  `email` (lowercased), read-only `source` (`link` | `admin`), `created_by`, `created_by_name`
  and `created_at`.
- **Invitation:** `id`, `registration?` (the one that redeemed it, once one is completed; null
  before that; §15, DR-137), `registration_type?`, `invitation_code`,
  `recipient_name`, `recipient_email`, `sent_time?`, `expiration_time?`, and read-only `email`:
  the latest invitation email's delivery, `null | { id, status, error, queued_at, sent_at }`,
  `redeemed` — a registration has been completed with it, not just started (§15, DR-138),
  `registration_deleted` — the completed registration it links to has been deleted (the
  invitation still counts as redeemed; §15, DR-55), and `register_link` — the registration page with this invitation's
  email and code (from `CAMPHORIC_PUBLIC_URL`, else the request; `''` for an invitation with no
  type).
- **EmailAccount:** `id`, `organization`, `name`, `backend`, `host`, `port`, `security`
  (`starttls` | `ssl` | `none`), `timeout`, `username`, `max_per_minute?`, `max_per_day?`,
  `default_reply_to`, and `password`, which is write-only (stored encrypted; blank on an update
  keeps it); read-only `password_status` is `set` | `unset` | `unreadable` (the encryption key
  changed, so it must be entered again). An update that changes `host`, `port`, `security` or
  `username` of an account with a stored password must give the password too, or it is a 400
  with an error on `password` (§15, DR-126). An account can't be moved to another organization
  (a 400 on `organization`; §15, DR-183).
- **EmailMessage:** `id`, `event?`, `organization?` (an organization's email to past campers, or
  its test; DR-182), `kind` (`confirmation` | `confirmation_report` | `page_report` |
  `payment_report` | `invitation` | `invoice` | `bulk` | `multi_event` | `test`), `registration?`,
  `invitation?`, `account?`,
  `account_name?`, `from_email`, `to`, `reply_to`, `subject`, `text`, `html`, `status`
  (`queued` | `sending` | `sent` | `failed` | `cancelled`), `attempts`, `next_attempt_at`,
  `last_error`, `sent_at?`, `smtp_message_id`, `created_by?`, `created_by_name?`, timestamps.
- **Lodging:** `id`, `event`, `parent`, `name`, `children_title`, `capacity`, `reserved`,
  `visible`, `sharing_multiplier`, `notes`.
- **Deposit:** `id`, `event`, `deposited_on`, `attributes`, `amount`.
- **Invoice** (`/api/invoices/`, filter `event`, `registration`, `registration__event`;
  §9.7, §15, DR-87): a request for one chunk of a registration's
  balance. `id`, `registration`, `origin` (`registration` | `payment_received` | `admin` |
  `migrated`, §9.7), `description`, `amount` (toward the registration), `handling` (the
  e-payment handling fee on it; adds to what's owed), `payment_type` (how the payer chose to pay
  it; empty once a registrant whose online payment didn't go through is confirmed without
  paying, §15, DR-104), `due_on`, `memo` (shown to the payer), `notes` (internal), read-only
  `pending_paypal_order_id`, `paypal_capture_pending` (PayPal captured that order and is still
  processing the capture; §9.7; §15, DR-133), `paypal_capture_lapsed` (and has been for longer
  than the worker asks about it, so only "Check PayPal order" asks now), `paypal_capture_held`
  (PayPal may yet record a payment on it — that capture, or one still being confirmed — so it
  takes no other payment, its amount and handling don't change, and it's neither cancelled nor
  deleted), `paypal_order_to_check` (the order "Check PayPal order" asks about: the held
  capture's, else `pending_paypal_order_id`), `organizer_changed_at` (when a registrar or admin last changed
  its amount, description or handling, or cancelled or reopened it; §15, DR-105),
  `cancelled_at`, `cancel_reason`, `created_by`, `created_by_name`, timestamps; and, worked out
  from its live payments, read-only `total` (`amount + handling`),
  `amount_paid` (net of refunds), `amount_due`, `overpaid`, `status` (`open` |
  `partially_paid` | `paid` | `overpaid` | `cancelled`) and `payments` (ids); and read-only
  `pay_url`, the invoice's public pay page (§9.7; §15, DR-95) — from `CAMPHORIC_PUBLIC_URL`, else
  the request. Its link code itself isn't a field. Money fields are decimal strings. Any role
  reads, notes included; Registrars and Admins edit `description`, `amount`, `handling`, `memo`,
  `notes` and `due_on` (neither amount may be negative). An invoice stays on its registration
  (400 on `registration` for a change). While PayPal may yet record a payment on it (§15,
  DR-133), a change to its `amount` or `handling` is a 409 `{ detail }`; the rest may change.
  - `POST /api/invoices/` (Registrars and Admins; §15, DR-96) `{ registration, description,
    amount, handling?, memo?, notes?, due_on? }` → 201 with the invoice, origin `admin` and
    `created_by` the user. (The payment step and recording payments make the others.)
  - `POST /api/registrations/{id}/invoice-balance/` (Registrars and Admins) `{ description?,
    memo?, notes?, due_on? }` → 201 with an `admin` invoice for the registration's
    `uninvoiced_balance` (description "Registration balance" unless given); 409 `{ detail }` when
    no balance is left to invoice.
  - `POST /api/invoices/{id}/send/` (Registrars and Admins) → `{ messageId, status, to }`: queues
    the event's invoice email (§8.3) for this invoice to the registrant's email (kind `invoice`).
    A cancelled invoice is a 409 `{ detail }`; when the email can't be rendered, nothing is
    queued and it's a 400 `{ detail, diagnostics }`; an address that can't be emailed is a 400
    `{ detail }`.
  - `POST /api/invoices/{id}/cancel/` `{ reason }` and `/reopen/` (Registrars and Admins) → the
    invoice. Cancelling one that still holds money (its payments don't net to 0), or one PayPal
    may yet record a payment on — PayPal is processing a payment on it, or a capture on it hasn't
    settled (§9.7; §15, DR-133) — is a 409 `{ detail }`; a cancelled invoice charges no handling.
  - `POST /api/invoices/{id}/check-paypal/` (Registrars and Admins): asks PayPal about the
    invoice's `paypal_order_to_check` (its pending order, or a held capture's) → `{ result: 'recorded' | 'pending' | 'not_captured', payment,
    invoice }`: an order whose capture PayPal completed is recorded as a payment (once), one
    PayPal is still processing stays pending (`payment` null; asked about for another 30 days if
    its watch had ended; §15, DR-133), and one never captured, or whose capture PayPal declined,
    is cleared. An order PayPal doesn't know, or that isn't the invoice's, is a 400 `{ detail,
    code: 'mismatch' }`, and a capture of it PayPal was processing is settled, so the invoice
    takes payments again; the `detail` then says so, and to record the payment by hand if
    PayPal took the money. Any other refusal (PayPal refusing the event's credentials, say)
    settles nothing: the event's PayPal settings are put right, and the order checked again.
  - `GET /api/events/{id}/payments-attention/` (any role; §8.11; §15, DR-171) → the event's
    "needs attention" list, built on the server from each live registration's ledger and its
    invoices: `[{ kind, registration, registrant_email, campers, invoice, amount, due_on,
    payment, paypal_refund, paypal_processing }]`, in `kind` order (`refund_due`,
    `overpaid_invoice`, `not_invoiced`, `past_due`, `online_unfinished`), then by registration.
    `campers` are the campers' names; `invoice` is the invoice it's about (for a refund, the one
    it goes on; null for `not_invoiced`); `amount` is a decimal string — the refund due, the
    overpayment, the balance no invoice asks for, or the amount due; `due_on` is a past-due
    invoice's due date; `paypal_refund` says a refund can go back through PayPal, from `payment`;
    `paypal_processing` marks a capture PayPal has been processing longer than the worker asks
    about it (otherwise an `online_unfinished` item is an order that was never confirmed).
  - `GET /api/events/{id}/payments-totals/` (any role; §8.11; §15, DR-173) → the event's money in
    totals, over its live registrations, every amount a decimal string: `{ registrations,
    summary: { price, handling, owed, received, balance, still_owed, refunds_due, not_invoiced },
    charges: { lines: [{ var, label, level, credit, amount }], other, total }, charge_types:
    [{ type, label, registration_own, count, amount }], cancellation_fees: { count, amount },
    payment_types: [{ type, label, payments, refunds, received, refunded, net }], online_fees:
    { handling, paypal_fees, difference } }`. `summary` sums the registrations' ledgers (§9.7):
    `price` their prices, `handling` the handling fees on invoices not cancelled, `owed` the two,
    `received` payments less refunds, `balance` owed less received — split into `still_owed`
    (registrations with a balance above 0), `refunds_due` (below 0) and `not_invoiced` (the
    `uninvoiced_balance`s, part of `still_owed`). `charges.lines` are the price lines each
    pricing logic's `total` adds up as they are (through `+`, `-`, times 1 or −1, and an `if`'s
    branches), in the logic's order (`level` `registration` or `camper`, a camper line summed
    from every camper's own results), each with the sign its total adds it with (`credit` when
    it subtracts it, the amount then negative), then the `promo` and `registration_charges`
    lines (`level: 'built_in'`) when any registration has them. A line the total multiplies by
    another or by any other number, divides, caps with `min` or `max`, or never reads (a count,
    a rate) is left out, as is a registration line named like a camper line (pricing sums the
    two together). `other` is what the lines don't account
    for, so the lines and `other` add up to `total`, the price. `charge_types` are the live
    custom charges by type, the campers' then the registrations' own (`registration_own`);
    `cancellation_fees` sums the registrations' own of the event's cancellation-fee type
    (DR-170). `payment_types` are the live payments by type, in the event's
    `payment_type_choices` order: how many payments and refunds, received, refunded and net.
    `online_fees.paypal_fees` is what PayPal kept as its fees on the payments it took (each
    capture's `seller_receivable_breakdown.paypal_fee`; refunds don't give it back), beside the
    handling fees; `difference` is handling less PayPal's fees.
  - `DELETE` (Admins only; §15, DR-93): only an invoice nothing was ever paid on (deleted payments
    count), not a registration's own (`origin: 'registration'`), which is cancelled instead
    (§15, DR-105), and not one PayPal may yet record a payment on, as for cancelling (§15,
    DR-133) — a 409 otherwise; a hard delete. Its delete preview says so too.
- **Payment:** `id`, `registration`, `invoice` (every payment belongs to one; §15, DR-87),
  `deposit?` (a bank deposit), `payment_type` (a built-in type or the `value` of one of the
  event's own; §9.7), `paid_on`, `attributes`, `amount` (negative for a refund; §15, DR-94), `notes`, `refund_of` (for a refund: the payment it gives money back
  from), read-only `paypal_response` (PayPal's reply) and `paypal_transaction_id` (PayPal's
  capture id, or refund id — unique, so one PayPal transaction is recorded once), read-only
  `refund_request_id` (for a refund made through PayPal: the `request_id` it was made with),
  `refunded` (how much of a payment has been refunded), `paypal_refundable` (some of it can go
  back through PayPal: a PayPal or card payment with a capture, something left, and its refund
  window open) and `paypal_refund_until` (`YYYY-MM-DD`, the last day PayPal can refund it: 179
  days after PayPal captured it, by the capture's time in `paypal_response`, else `paid_on`;
  null for a payment PayPal can't refund at all; §15, DR-172); write-only `new_invoice`.
  Recording one (Registrars and Admins) without `invoice` puts it on the registration's oldest
  invoice with money due, or — with none, or `new_invoice` — on a new `payment_received` invoice
  for exactly it (§9.7). An invoice PayPal may yet record a payment on (§15, DR-133) takes no
  other: recording, restoring or moving a payment onto it, or raising the amount of one on it,
  is a 409 `{ detail }` (asked with the invoice's row held), and one recorded without `invoice`
  passes it over. A refund names `refund_of` (its invoice is that payment's) or at least
  `invoice`, and can't give back more than is left of the payment (400 otherwise). A payment
  can't go on another registration's invoice or a cancelled one. An edit can't take a payment's
  `amount` below what its refunds gave back or move a refunded payment to another `invoice`, a
  refund's `refund_of` can't change, and a payment or refund PayPal recorded (it has a capture or
  refund id) keeps its `amount` and stays `PayPal` or `Card` — 400 for a change; the same values
  sent back are accepted (#767). Restoring a deleted refund whose payment is deleted, or that
  would give back more than is left of its payment, is a 409. Recording, editing or restoring a
  refund waits for a refund of the same payment through PayPal that's underway, then checks
  what's left (§15, DR-122). Only Admins delete a payment (§15, DR-93), and not one that has
  been refunded (409); restoring stays with Registrars and Admins.
  - `POST /api/payments/{id}/refund-paypal/` `{ amount, reason, request_id }` (Registrars and
    Admins): refunds some or all of a PayPal or card payment through PayPal and records the
    refund, for the amount PayPal's reply says it refunded → 201 with the refund payment.
    `request_id` (at most 64 characters; 400 otherwise) is made once per payment refunded from
    while the refund dialog is open — kept if the amount is changed, another for another
    payment — so a retry refunds once (§15, DR-122): a retry of a refund already recorded gets
    that refund back (201), even when nothing is left to refund. 409
    `{ detail, code: 'refused' }` when it can't (not a PayPal payment, more than is left, a retry
    asking for another amount than that refund, or PayPal refused — past its
    `paypal_refund_until`, saying PayPal refunds for 180 days and to give the money back another
    way; §15, DR-172); 502 `{ code: 'unknown' }` when
    PayPal's answer was lost, PayPal refunded but recording it failed, or PayPal's reply can't be
    this payment's refund — its `up` link names another capture, or its amount is more than is
    left of the payment (nothing is recorded, and the event is emailed the details). After a lost
    answer or a recording failure the same request is sent again (it's recorded once); a refund
    recorded by hand instead would be counted again by that retry. A reply that can't be this
    payment's refund isn't retried: PayPal would answer it the same way.
- **CustomCharge / CustomChargeType:** charge has `registration`, `camper` (null for a charge of
  the registration's own, such as a cancellation fee), `cancelled_camper` (read-only: for a
  cancellation fee, the camper it was kept for), `custom_charge_type`, `amount`, `notes`; type has
  `event`, `name`, `label`. Created with a `camper`, a charge is on the camper's registration
  (`registration`, if sent too, must be it); without one, `registration` is required. Its type is
  of the registration's event, and it can't move to another registration (§15, DR-170). A type's
  `name` is how templates and reports refer to it: a new or changed name is lower-case letters,
  digits, hyphens and underscores, starting with a letter, and unique among the event's types → 400
  on `name` otherwise; a name saved before this rule is kept until it's changed. The
  cancellation-fee type's `name` (`cancellation_fee`) can't change, no other type may take it, and
  its delete is blocked (§15, DR-184). A type can't move to another event → 400 on `event`.
  Registrars and Admins create and edit types; only Admins
  delete one, and preview the delete (§15, DR-185).
- **PromoCode** (`/api/promocodes/`, filter `event`; soft-deleted; §15, DR-67): `id`, `event`,
  `label` (names the discount's price line), `code` (what the registrant enters; stored trimmed,
  not blank, and unique among the event's live codes regardless of case — a 400 on `code`
  otherwise), `pricing_logic` (one JsonLogic expression for the discount, a positive amount),
  `scope` (`registration` | `camper`: worked out once, or for each camper; §9.2), `enabled`,
  `expiration_date` (ISO datetime or null; registrants can't use the code after it),
  `excluded_registration_types` (ids of the event's registration types whose registrants can't
  use the code; `[]` by default; a 400 on it for another event's type), `excludes_uninvited`
  (true if registrants without an invitation — no registration type — can't use it; false by
  default; §15, DR-107), timestamps. Any role reads; Registrars and Admins write and restore;
  only Admins delete (403 otherwise, as for its `delete-preview`; §15, DR-108).
- **PricingOverride** (`/api/pricingoverrides/`, filter `event`, `registration`, `camper`,
  `registration__event`; §15, DR-56): a registrar's amount for one price line, in place of what
  the pricing logic computes. `id`, `registration`, `camper` (null for a line of the
  registration itself), `var` (the line), `amount`, `reason`, read-only `created_by`,
  `created_by_name`, `applied` (whether it's in effect: the event's pricing still has that
  line), timestamps. Any role reads; Registrars and Admins write. Rules (a 400 on `var`
  otherwise):
  - `var` is one of the event's camper pricing lines (for a camper) or registration pricing
    lines (for the registration); never `total`, which is always the sum. The e-payment
    handling fee isn't a price line: it's edited on its invoice (§9.7; §15, DR-88).
  - One per line; `reason` can't be blank. A camper's override takes its registration from the
    camper.
  - It applies right after its line is worked out, so everything after it — the totals, a
    deposit — follows.
  - The pricing results record the amounts overrides replaced as `overridden`
    (`{ var: computed }`, on the registration's results and each camper's). It's for the admin:
    templates, emails and the registrant never see it, only the new amounts.
- **User** (whoami): `id`, `username`, `email`, `first_name`, `last_name`, `is_staff`,
  `is_superuser`, `is_active`, `last_login`, `date_joined`, `role`, `must_change_password` and
  `pending_contract_organizations`; an anonymous user has `username: ''`, `id: null`, `role: null`
  and no pending organizations.

The client also derives **augmented** view models that a V2 should reproduce (in selectors or
hooks):

- **AugmentedRegistration** = registration + `campers[]` (its campers) + resolved
  `registrationType` + `total_payments` and `total_balance` (the server's `total_paid` and
  `balance`, under the names older Handlebars reports use; `total_owed` is the server's too,
  §9.7).
- **AugmentedLodging** = lodging + `children[]` (nested) + `isLeaf` + `campers[]` (assigned
  here) + `count` (campers in subtree) + `capacity` (explicit, or sum of children) +
  `maxCapacity` + `fullPath` (e.g. `Building A→Room 101`) + `pathParts`.

---

## 6. Authentication

- The admin guard requires a non-empty `username` on the current user. Anonymous users see a
  **Login** form (username/password) that posts to `/api/login`; on success the login response
  (the same shape as whoami) becomes the current user, so the guarded content renders at once,
  and whoami is refetched to confirm it.
  A refused sign-in (400) says the username or password is wrong; a throttled one (429: too
  many attempts from the address, or failures at the username; §15, DR-124) says to try again
  later, in the time its `Retry-After` gives when it gives one; any other failure says only
  that sign-in failed.
- The registration flow needs no authentication, but an **invitation code** in the query
  string grants access to otherwise-closed registration and pre-fills invitation context. The
  server enforces this too: outside the registration dates, only a submission carrying a valid
  invitation for the event is accepted (§5).
- A **logout** action (`POST /api/logout`) clears the session.
- The client authenticates with the session alone; it never sends a token.
- **Personal access tokens (scripts)** (§15, DR-157 to DR-159). A person's own scripts, such as
  the importer (`data/`), call the API with a personal access token, sent as
  `Authorization: Bearer cmph_…`, with no CSRF token (endpoints in §5):
  - **The token** is `cmph_` and 43 URL-safe characters; the prefix tells it from an app's OAuth
    token (also `Bearer`) and lets secret scanners find committed ones. The server keeps only its
    SHA-256 hash and its first 13 characters, so the whole token is shown once, when it's made.
  - **Making one.** Anyone signed in with a permission group makes their own from their account
    actions (*Personal access tokens*, below), with a name, an expiry and, if they want,
    read-only access.
    Anyone with a shell on the server makes one for any active user with `manage.py
    camphoric_api_token` (§15, DR-158) — for instance just before an import:
    - `create <username> [--name NAME] [--expires DURATION|never] [--read-only] [--replace]`
      prints only the token and a newline on stdout, so `TOKEN=$(…)` captures it; everything else
      it says goes to stderr, and a problem (an unknown or inactive user, a bad or too long
      expiry, a blank name) exits 1. `--name` defaults to `manage.py`; `--expires` takes a number
      and `m`, `h`, `d` or `w`, or `never`, and defaults to `1h`; `--replace` first revokes the
      user's other tokens of the same name (a token made afresh each time something starts).
    - `list <username>` lists the user's tokens; `revoke <prefix or token>` revokes one (refused
      when a prefix matches more than one), `revoke --all <username>` all of theirs.
    - The importer (`data/`) reads its token from `CAMPHORIC_API_TOKEN`, or the file
      `CAMPHORIC_API_TOKEN_FILE` names, and never a password. CI and the Ansible role mint one
      for each import (two hours) and revoke it afterwards; the import-tools e2e harness mints one
      in its throwaway server, and against an existing server takes `CAMPHORIC_E2E_SERVER_TOKEN`;
      the local Docker stack's server mints one that never expires (`docker-import`, replacing
      the last) each time it starts, for its data service. With `--if-empty`, the importer first
      checks that the token's user has no terms pending, since lists leave out what the gate
      hides.
  - **Expiry.** A token expires when it was made to, or never. `CAMPHORIC_API_TOKEN_MAX_DAYS`,
    unset by default, lets a deployment cap it: set, every token must expire within that many
    days, and "never" is refused, by the API and the command alike. Expiry is a time limit, not
    single use, so a script that's done can revoke its own token (`DELETE
    /api/user/tokens/current`; the importer's `--revoke-token`).
  - **What a token may do.** It acts as its user with their current permission group, in the
    audit log too. A read-only one is refused anything that writes (403 `{ detail, code:
    'read_only_token' }`; a POST that only reads, §5, is a read), except revoking itself. No
    token may do what only a person signed in to Camphoric may: make, list or revoke tokens,
    manage users, apps and connections, change a password, or agree to or publish an
    organization's terms (403 `{ detail, code: 'token_not_allowed' }`; §15, DR-159). The terms
    gate applies to tokens as to sessions: until the user agrees — by signing in to the admin —
    a request that reaches the organization is refused with a 403 a script can print as it is
    (§5).
  - **Refusals.** A token that's unknown, expired or revoked, or whose user is inactive, is
    refused with 401; too many of those from one address (`CAMPHORIC_API_TOKEN_FAILURE_RATE`)
    with 429, counted apart from apps' bad tokens, while a valid token is never throttled.
    `Authorization: Token …`, from the retired `POST /api-token-auth/`, is refused with 401 saying
    how to get a personal access token, and `/api-token-auth/` itself answers 410 the same way
    (§15, DR-157).
  - **Ending a token**, at once: its user or an Admin revokes it (§8.10), a script revokes the
    one it's using, a superuser deletes it (or its user) in the Django admin, the user is
    deactivated, or their password changes in any way (theirs, a
    reset, a superuser's, the Django admin's or `manage.py changepassword`), after which scripts
    need new tokens. Publishing an organization's terms leaves tokens alone; the gate refuses
    them until the user agrees (§15, DR-151). Expired tokens are deleted by the nightly clean-up.
  - Making and revoking a token are in the audit log, never its hash; one made or revoked with
    `manage.py` is credited to the command and the account that ran it. Using a token isn't
    logged, but its last use is kept, to the hour.
  - **Personal access tokens** (account). Everyone with a permission group can, from their
    account actions, see their tokens that haven't expired — each one's name, prefix, when it was
    made, when it expires (or that it never does), when it was last used, whether it's
    read-only, and whether it was made from the account or on the server — make one, and revoke
    any of them. It says what a token may and may not do, and that changing the password revokes
    them all. Making one asks for a name (required, at most 100 characters), read-only access if
    wanted (off by default), and an expiry chosen on purpose — nothing is preselected and the
    token can't be made without one: a few common lifetimes, a date and time of their choosing
    (in the future), or never. With a cap (whoami's `api_token_max_days`), never isn't offered,
    the lifetimes and dates offered stop at the cap, and it says so; the latest offered is a few
    minutes short of it, so a browser clock running ahead isn't refused. The server's refusals
    show under their fields. The new token is then shown once, in full, with a way to copy it,
    how to send it (`Authorization: Bearer`), and word that it won't be shown again; closing it
    forgets it. Revoking asks first, saying anything using the token is refused from then on,
    and that it can't be undone. None of this is URL-addressable.
- **Third-party apps (OAuth 2.0)** (§15, DR-146 to DR-152). Apps an Admin registers (§8.10) call
  the API for the people who approve them. Camphoric is the OAuth 2.0 authorization server, and
  the client provides its authorization page:
  - **Approving an app.** The app sends the person to `/o/authorize/` (authorization code grant,
    with PKCE `S256` required), a page of the client (§4; §15, DR-152), which asks
    `/api/oauth/authorize` about the request as sent (§5). In turn, at that same address:
    - **Sign-in.** Someone signed out signs in there (`/api/login`, throttled like every sign-in,
      DR-124, with "Forgot password?"); the session is the admin's too.
    - **Terms.** Someone with organizations' terms to agree to is asked for each in turn, exactly
      as the admin asks (*Agreeing to an organization's terms*, below). Declining tells the app
      `error=access_denied` (the request is denied), then signs out (§15, DR-151); if the app
      can't be told, it signs out all the same and says so.
    - **Consent.** The consent screen names the app, who is signed in (with their permission
      group, and a way to sign in as someone else — signing out, the request kept), what the app
      asks for (and, for a Reporter asking to write, that it can't change anything either), and
      offers Cancel and Connect. It's shown every time, and an app can't skip it. Connect is
      refused while terms are pending, which brings the terms back. Connecting records the
      connection with the scopes approved, replacing any earlier approval of the same app and the
      tokens it gave; the person is sent back to the app's redirect URI, which must match one
      registered exactly, with a code it exchanges at `POST /o/token/` with its client id, secret
      and PKCE verifier. Cancel sends them back with `error=access_denied`.
    - **Refusals.** Someone with no permission group or a password to change is told why, and can
      sign in as someone else. A request that can't be approved sends the person back to the app
      with its error, or, when the request can't be trusted to say where to go (an unknown app, a
      redirect URI that isn't registered), says the app can't connect and to tell whoever runs
      it. When the request can't be checked at all (the server unreachable, say), the page says
      so and offers to try again.
  - **Scopes.** `read` (to read) and `write` (to change anything; a POST that only reads, §5,
    needs only `read`). An app's access is its token's scope and the person's current permission
    group, both (§15, DR-147): a `read` token's write is refused (403 `{ detail, code:
    'insufficient_scope' }`), and a token never does more than the person's group allows.
    Managing users, apps and connections, changing a password, and agreeing to or publishing an
    organization's terms are for people only (403 `app_not_allowed`; §15, DR-151).
  - **Tokens.** An app sends `Authorization: Bearer <access token>`, with no CSRF token, and acts
    as the person, in the audit log too. An access token works for
    `CAMPHORIC_OAUTH_ACCESS_TOKEN_TTL` seconds (an hour); the refresh token is replaced each time
    it's used, and stops working once left unused for `CAMPHORIC_OAUTH_REFRESH_TOKEN_TTL` (90
    days). Presenting a refresh token already replaced ends every token of that approval (§15,
    DR-148). A token that isn't valid is refused with 401, and too many of those from one address
    (`CAMPHORIC_OAUTH_BEARER_FAILURE_RATE`) with 429; requests to the token endpoint are
    throttled per address too (`CAMPHORIC_OAUTH_TOKEN_RATE`). `POST /o/revoke_token/` lets the
    app give a token back; once the app holds nothing that works, by that or by a reused refresh
    token, it's no longer connected. Only tokens a person approved work: any other is refused
    with 401.
  - **Ending an app's access** (§15, DR-149), at once, its tokens and unused codes deleted: the
    person disconnects it (Connected apps, below), an Admin disconnects it for them or removes the
    app (§8.10), the person is deactivated or deleted (§15, DR-160), or their password changes
    in any way (theirs, a reset, a superuser's, the Django admin's or `manage.py
    changepassword`) — after which they approve their apps again. Publishing a version of any organization's terms ends every app's
    access for everyone (§15, DR-151): the app's next call is refused with 401 and its refresh
    with `invalid_grant`, and connecting again asks for the new terms first.
  - **Connected apps.** Everyone can see the apps they've connected — what each may do, when they
    approved it and when it was last used — and disconnect any of them, from their account
    actions.
  - Approving, disconnecting, and registering, changing, giving a new secret to or removing an
    app are in the audit log (§15, DR-53); the secret isn't. The Django admin shows apps and their
    OAuth tokens and codes, and changes none of them, though deleting a user there deletes
    theirs (§15, DR-160).
- A **401** on any admin request (query or mutation) means the session has lapsed. A global
  handler re-checks who is signed in — the same whoami check session monitoring uses (below) —
  and, when the session is gone, the admin asks the user to sign in again without navigating, so
  the attempted URL is kept. Keeping in-progress edits across that sign-in is the in-place
  re-authentication requirement below. A failed save is not also reported as a "Request failed"
  error unless that check finds the user still signed in, and once a check has found them signed
  out, further 401s are neither re-checked nor reported. The handler acts only on the admin
  surface (where the guard watches who is signed in): a 401 from the whoami check itself, or in
  the public registration flow, is not treated as a lapsed session. A 401/403 on a registration
  submit surfaces a friendly error (see §15, DR-9).
- **The query cache holds one user's data** (§15, DR-117). Signing out removes every cached query
  except whoami, which becomes the anonymous user. Whenever whoami turns into a signed-in user
  other than the last one seen in that tab — a sign-in there, or a whoami check that finds someone
  else signed in from another tab — every cached query except whoami is reset before anything
  renders as the new user: cached data is dropped, and anything still on screen refetches as the
  new user. Signing back in as the same user — after a session expiry, say — keeps the cache, so
  in-place re-authentication (below) loses nothing.
- **Roles.** Every admin user has one site-wide **Camphoric permission group** (§15, DR-50):
  - **Admin** — everything, including users and organizations. A superuser is always an Admin,
    and only a superuser changes the account of a user with Django access (§15, DR-116).
  - **Registrar** — everything except users and organizations, and deleting payments, invoices,
    promo codes and custom charge types (§15, DR-93, DR-108, DR-185).
  - **Reporter** — read-only: they can open every section, render and download reports, and use
    previews, Template Help and recipient previews, but can't create, edit, delete or send
    anything (test emails, invitations, retries and cancels included), don't see change
    histories or deleted items, and can't download an event's data (§8.8; §15, DR-53, DR-55,
    DR-169).

  The server enforces the roles (§5). A signed-in user without a group sees a **no-access**
  screen (who they're signed in as, that an administrator must give them a group, and Sign out)
  instead of the admin. For a Reporter the admin is **read-only** (§15, DR-51): controls that
  create, change, delete or send are hidden, forms and editors are shown but can't be changed,
  and dragging on the lodging timeline is off; records still open for reading, a template opens
  to read, and previews, renders and recipient review work. The signed-in user's name and group
  are always visible, with Sign out, Change password, Connected apps, Personal access tokens
  (for anyone with a group), and — for Admins — Users and Apps (§8.1, §8.2, §8.10). A 403 the admin didn't prevent is reported as "You don't have permission to do that."
  (§10).
- **Passwords** (§15, DR-52): anyone can ask for a link to choose a new password from the sign-in
  form; new users get one by email; signed-in users can change their own; and a superuser can set
  someone's password, requiring them to change it before they can do anything else (§8.10).
- **Agreeing to an organization's terms** (§15, DR-145, DR-151). Each organization has a
  contract — its terms, such as a privacy policy and a liability waiver for using the software,
  as one Markdown document whose headings are its sections (§15, DR-153) — that everyone who
  signs in must agree to before reaching it. Registrants never sign in, so never meet it; the
  terms, privacy policy included, are also public (§4, §7). People are asked when they
  sign in, for every organization pending, one after another: in the admin (below) and on the
  OAuth sign-in and consent pages (*Third-party apps*, above). The gate (§4) comes after the auth
  guard: sign-in, a password to change and no access come first.
  - Which organizations need agreeing to, and in what order (by name), comes from whoami's
    `pending_contract_organizations`. Straight after signing in, before anything of the admin
    shows and whatever the URL, the first one's latest version shows, its whole text, its Markdown
    rendered and sanitized (§9.3), the version and its effective date, a link to the public
    terms, wording saying that agreeing is required to continue, and two
    separate actions, agree and decline. Nothing is chosen for them. With more than one pending,
    it says how far along they are ("Organization 2 of 3").
  - Agreeing sends the version's id and hash with the agree action's wording, and goes on to the
    next pending organization; after the last, to the URL asked for. If the version changed since
    it was shown (409), the latest is shown to read again. Declining isn't recorded: it signs out
    at once, as Sign out does (the cache cleared and the other tabs following; §15, DR-117,
    DR-127).
  - Each organization is agreed to separately, once per version.
  - **A new version** ends everyone's sign-ins but the publisher's (§5; §15, DR-151), so others
    meet it when they sign in again — over the admin they had, when signing back in as the same
    user (DR-127). The publisher is asked straight away. Whenever terms become pending with the
    admin already showing — the publisher, signing back in over the admin, or a whoami check or
    403 `contract_agreement_required` that finds a version published in the moment around
    signing in — they open over the admin as the sign-in prompt does (DR-127): the admin stays in
    place, out of reach, with its unsaved edits; agreeing to the last returns to it and fetches
    again what was refused meanwhile, and declining signs out. A refused fetch isn't reported, as
    the gate explains it; a refused change is ("Agree to the organization's terms before
    continuing.").
  - Anyone can reread the versions they've agreed to, with when they agreed, from their account
    actions.
- **Proactive session monitoring (admin).** Rather than waiting for a request to fail, the admin
  surface checks session validity (against the lightweight whoami endpoint, `GET /api/user`) on
  window **focus**, on **user activity** (throttled), and on a **regular interval**, and treats
  that traffic as keep-alive so an active admin's session is refreshed and doesn't lapse
  mid-work. If a check finds the session has expired, the admin is **immediately presented with
  an in-place way to re-authenticate** (e.g. a login prompt over the current screen); on success
  they continue exactly where they were, preserving any in-progress edits, without a full reload
  or navigation. The reactive 401 handling above remains the backstop. The public registration
  flow is anonymous and unaffected. This relies on backend session keep-alive config (see §15,
  DR-26, and Appendix A).
- **Signing in again (admin).** Once the admin has been shown in a page's life, a session that
  ends — found by session monitoring or by the 401 handler's re-check (above) — doesn't take it
  away (§15, DR-127):
  - The admin — its current screen, open dialogs, drawers and menus, and every editor's unsaved
    state — stays in place, but can't be used: no pointer, keyboard or focus reaches any of it,
    and Escape doesn't act on anything underneath the sign-in prompt. The prompt can't be
    dismissed; it offers the username (filled in with the signed-out user's) and password, and
    "Forgot password?".
  - Underneath the prompt, the admin is still the signed-out user's: what depends on who is
    signed in — their role's permissions (what's shown or editable), their edit leases, their
    name — holds still rather than changing to the anonymous user's.
  - While the session is being re-checked (the current user is momentarily unknown), the admin
    stays as it is rather than giving way to a loading screen.
  - Signing back in as **the same user** removes the prompt and keeps the cache (§15, DR-117),
    then reloads the admin's data, so anything that failed or went stale while signed out is
    fetched again; unsaved edits are kept.
  - Signing in as **a different user** resets the cache (§15, DR-117) and rebuilds the admin from
    scratch at the same address: the previous user's open dialogs and unsaved edits are
    discarded, not carried over to the new user, and the admin's data is fetched as them.
  - Signing in as a user who must change their password, or who has no permission group, shows
    that screen in place of the admin, as on a first sign-in.
  - **Sign out** chosen on purpose is not a lapsed session: it returns to the sign-in page, with
    nothing kept underneath — in the tab where it was chosen and in the admin's other open tabs
    of the same browser.
  - When there is no session on a page's first load, the sign-in page is shown on its own.

---

## 7. Registration Flow (Public)

The registration client store (Zustand; see §5) holds: `registration` (form data, initialized
to `{ campers: [{}] }`), `totals` (PricingResults), optional `paymentStep`,
`confirmationStep`, and an `updating` flag.

Before any step renders, the app loads the registration config (`GET …/register`) and:
- indicates loading while it fetches;
- if the event is not currently open **and** there's no invitation, presents a
  registration-closed message;
- otherwise sets the document title, surfaces invitation context when an invitation/type is
  present (and any invitation error), then shows the current step, with a link to the event's
  organization's public terms, its privacy policy among them (§4), when the config's
  `privacyPolicy` (`{ organization } | null`) names one; none when it's null (§15, DR-145,
  DR-153).

### 7.1 Step 1 — Registration form

- Renders a JSON Schema Form from `config.dataSchema` + `config.uiSchema` with the in-progress
  `registration` as form data. A field whose uiSchema gives it the class
  `camphoric-hide-during-registration` (`"ui:classNames"`) is hidden here but shown in the admin's
  forms — e.g. a parking pass's type, which the organizers assign.
- **Email addresses:** the served schema adds `registrant_email` (required, `format: email`, at
  most 254 characters) with no `pattern` of its own. Every `email`-format field — that one and any
  the event's schemas declare — takes an address that both ajv's `email` format and Django's
  `validate_email` accept: a dot-atom local part (letters, digits and
  ``!#$%&'*+/=?^_`{|}~-``, as in `o'brien@example.com` or `jane+camp@example.com`) at a host
  name whose labels are at most 63 characters and whose top-level domain is 2–63 letters, with
  inner hyphens allowed (`jane@example.photography`), or a punycode label; the whole at most 320
  characters, all ASCII. Quoted local parts, `[IP]` literals, bare hosts such as `localhost`
  and non-ASCII characters are refused. The register endpoint checks the same rule, so an
  address the form takes is never refused on submit (§5; §15, DR-166).
- **Phone numbers:** every field the phone widget answers (`ui:widget: PhoneInput`, §9.1) takes
  a number of a possible length for its country that fits the general pattern of that country's
  numbers (or of any country sharing its dial code; a dial code of no country, such as `+800`
  freephone, has only its length checked), by Google's phone metadata: `+17073975275` is
  taken, `+1707` (an area code alone) is refused with "Please enter the whole phone number", one
  too long or with no such country code with "Please check this phone number", one its country's
  numbers can't be — `+10612345678`, a French `06 12 34 56 78` autofilled into a US field, since
  no US number starts with 0 — with "Please check this phone number, or choose its country from
  the list" (`params.reason` `NOT_IN_COUNTRY`), and a saved value
  not in E.164 form (`(707) 397-5275`, from an import) with "Please enter this phone number
  again (it was saved as “(707) 397-5275”)" (`params.reason` `NOT_E164`; `params.value` holds the
  value, since the field can't show one it can't read), as it's saved in E.164 form once entered
  again. Neither check asks whether the number is in service or assigned: a made-up `555` number
  is taken. The failure is a `format` error with
  `params.format` of `phone` (and `params.reason`, such as `TOO_SHORT`), so the event's own
  `format` message for the field, or its `*` default for `format`, replaces the built-in one. A
  phone field the form isn't showing (an unmet condition, or an object's `oneOf`/`anyOf` option
  the data doesn't match) isn't checked. The register endpoint
  doesn't check phone numbers' length (§15, DR-174).
- **Live updating:** on every change it (a) marks `updating`, (b) saves form data to the
  store, (c) recomputes totals via `calculatePrice` (§9) and stores them, (d) persists form
  data to localStorage (debounced). A write still waiting when the step closes (as it does on
  submitting) is made then, not dropped: coming Back to the step rehydrates from it, so the
  last change before leaving must be in it. The running price total is shown and updates live
  as the form changes, with a progress indication while it recalculates.
- **Local persistence:** form data is saved to localStorage under a key derived from the
  event id, the schema title and the event start date, so two events don't share data saved
  under it.
  Every read and write of it tolerates storage being unavailable (site data blocked), losing
  only the persistence, never the page. On mount the step rehydrates from localStorage (if
  present) and recomputes the price. After successful submission/confirmation the stored data
  is cleared (unless a `KEEP_REG_DATA` localStorage flag is set, used for debugging).
- **Data saved under the earlier key:** data saved before the key carried the event id sits
  under the title-and-date key alone, which events with the same title and dates shared. Saved
  form data falls back to it when the event's own key has none, and moves to the event's key
  once read. A sent registration saved under it is offered (see *Already sent*) only after the
  server's `payment-step` answer for this event confirms the registration is this event's (a
  failure other than "not found" is retried); it then moves to the event's key with that
  payment step. While that check is in flight the form can't be sent. Clearing the saved data
  (confirmation, starting over) clears the earlier key's form data too, and its sent
  registration only when it is the same registration.
- **Validation:** switches to live validation after the first failed submit. On error it
  surfaces the validation problems prominently — in a list at the top of the form and under
  each affected field — and takes the registrant to the first problem: the first field *on the
  page* with a visible error is focused and scrolled into view (for a composite field such as
  the lodging picker, its control marked invalid). The browser's own required-field check runs
  first and behaves the same way for empty required inputs.
- **Validation messages:** every validation error is shown in plain language, using the event's
  own message where it has one (`registrationErrorMessages`, edited in Settings, §8.8; §15,
  DR-34):
  - **Contract.** The messages are a map of *field path* → *validation keyword* → *message*.
    The path is the error's location with array positions written as `*`
    (`campers.*.lodging.lodging_requested.id`); the path `*` holds event-wide defaults per
    keyword. Keywords are ajv's (`required`, `pattern`, `format`, `enum`, `minLength`, …);
    `dependencies` errors count as `required`.
  - **Lookup order:** the field's own message → the event's `*` default for that keyword → the
    app's built-in message (e.g. "This field is required") → the validator's own message.
  - **Messages are Handlebars templates** rendered as plain text, with `{{camper}}` (e.g.
    "2nd camper (Child Miles)"), `{{camperNumber}}` (1-based), `{{field}}` (the field's label)
    and `{{params.*}}` (the error's parameters, such as `limit` or `pattern`). A message that
    fails to render falls back to the built-in one; it never breaks the form.
  - **Placement.** The message appears under the field; the list at the top adds the camper
    and field ("2nd camper (Child Miles) – Lodging: …") unless the message already names them.
    Custom fields show their errors too — the lodging picker marks an unfinished choice (e.g.
    "RV Camping" without an RV length) under its last dropdown.
  - **Noise.** When a conditional branch fails, the validator also reports summary errors
    ("must match exactly one schema") beside the real one; those are hidden, and exact
    duplicates are shown once. Hidden errors still block submission.
- **Pre-submit content:** before the registrant proceeds, optionally show an electronic-payment
  handling-charge notice — the event's `epayment_handling` percent, added to what's paid online,
  when the event takes payments online (no amount: the fee is worked out on what's paid; §15,
  DR-88) — and the server-provided `preSubmitTemplate` (rendered through the template engine).
  An action advances the registrant to payment.
- **Promo code** (§15, DR-67): when the config's `hasPromoCodes` is true, the registrant can
  enter a promo code just before advancing to payment. Applying it checks it with
  `checkpromo`, sending the config's `invitation` when there is one, since a code can exclude
  registration types (§15, DR-107): a usable code is shown as applied (with its label), kept in the registration
  store and priced live (§9.2) against the form as it stands when the answer arrives (edits made
  while the code is checked count); a refused one shows the server's message by the field. An
  applied code stays applied only while the field still holds it, and can be removed. A code
  that has been typed but not applied blocks advancing, with a message by the field, until it's
  applied or cleared. Pressing Enter in the field applies the code; it doesn't submit the form.
- **Saving to the server:** the first change to the form starts a draft on the server, so nothing
  is recorded for someone who only opens the page (§15, DR-140). A changed field is saved when it
  loses focus, not on each keystroke, at most every 30 seconds; a change held back by that limit
  is sent when the page is hidden, and so is a change made while a save was on its way, once it's
  done, if the page was hidden meanwhile. The browser chooses the draft's `uuid` before the first
  save, where the page can (a secure page), and keeps it in localStorage beside the form data, so
  a first save whose answer is lost as the page closes still names it (§15, DR-143); returning to
  the page goes on with it, and if the server no longer has it, the next save starts it again from
  what the browser holds. A failed save never interrupts the form, and the browser backs off on a
  429 or 503. While a sent registration is offered (below) nothing is saved, since what was sent
  stands until the form is sent again (§15, DR-142); once the browser is sent back to the form
  because a camper's lodging filled up, its saves carry the refusal's `reopen` until the form is
  sent again or the page is reloaded. Submitting, or starting a new registration,
  waits up to three seconds for a save under way; an answer that comes later is ignored, and a
  draft it started under another `uuid`, or brought back after starting again, is discarded. The step says that answers are saved as the form is filled
  in, and deleted after `draftRetentionDays` days if the registration isn't finished.
- **Submit:** posts `{ step: 'registration', formData, pricingResults, draftUUID?, invitation?,
  promoCode? }` (`promoCode` only when one is applied). On success it stores the returned payment-step payload
  in the store and advances to the payment step. It also saves the *sent registration* in
  localStorage beside the form data: the payment-step payload together with the form data and
  applied promo code exactly as they were sent.
- **Already sent:** when this browser has a saved payment step for the event (the form was sent,
  and the registrant hasn't reached the confirmation), the step says so and offers to continue
  to payment for that registration, or to start a new one (which clears what's saved and deletes
  the draft from the server). A reload
  of the payment step resumes from what's saved the same way, so leaving PayPal's window or
  closing the tab doesn't lead to a second registration from the same browser. Resuming restores
  the payment step, the form data and the promo code that were sent, so the payment step's
  review shows what was entered — not edits made to the form afterward, which weren't sent.
- **Sent registration gone:** the server may no longer have the registration this browser saved
  (an organizer deleted it, or it was purged as incomplete — §15, DR-76). When a payment-step
  request for it (`payment-step`, `paypal-order`, `payment` or `finish`) answers
  `registration_not_found` — or any 404 — the browser forgets the saved sent registration (if
  it's still that one: another tab may have sent a new one) and returns to this step with the
  form data and promo code kept, saying the earlier registration couldn't be found and asking
  the registrant to send the form again. The server's raw message isn't shown (§15, DR-120).
- **Lodging gone:** nothing holds a place until a registration is completed, so a payment button
  can find it taken (`lodging_unavailable`, §5). The browser forgets the saved sent registration
  and returns to this step with the form data and promo code kept, giving the server's message and
  asking the registrant to choose again and send the form (§15, DR-140).

### 7.2 Step 2 — Payment

**Review registration.** Before the payment options, the step presents a read-only rundown of
everything entered in step 1 (§15, DR-33): the registration's own fields, then one section per
camper. Values are shown in human-readable form derived from the form schema and uiSchema —
field titles as labels, `enumNames`/`oneOf` titles instead of raw enum values, booleans as
Yes/No, multi-choice arrays joined, nested objects (address, emergency contact, lodging) as
indented groups, a requested lodging by its name — following `ui:order`, skipping hidden widgets
and empty values, and resolving conditional fields (`$ref`, `dependencies`, `if/then`) against
the entered data so the review lists exactly the fields the form showed. Each section ends with
its share of `serverPricingResults`: the registration section lists the registration-level
pricing components (plus the promo code's discount) and the grand total — the e-payment
handling fee isn't part of the price; the payment options show it (§9.7); each camper section
lists that camper's components (with a per-camper promo discount) and its total. The discount is labelled with the applied code's label.
Components that come to exactly $0 are left out; negative ones (discounts, credits) are listed,
and the totals are always shown, even at $0 (§15, DR-33). Labels come from the pricing logic's
`label`s (§11).

Then reads the payment-step payload's `serverPricingResults.total`:

- **No payment needed** (total ≤ 0): an action completes the registration without collecting
  payment (posts `{ step: 'payment', registrationUUID }`; no invoice is made).
- **Payment needed** (total > 0): the registrant chooses a payment option and how to pay
  (§9.7). Every amount comes from the server (§15, DR-89, DR-90):
  - **Payment options:** the payload's `paymentOptions` (the event's deposit choices — "Full
    Payment", "50% Deposit" …) with its title and description; the default is pre-chosen. For
    the chosen option the step shows what paying by check costs (its `amount`) and, when the
    event takes payments online, what paying online costs (`amount + handling`, naming the fee).
    With a single option there's nothing to choose.
  - **Pay by check:** posts `{ step: 'payment', registrationUUID, paymentType: 'Check',
    paymentOption, quote }`. The server completes the registration and makes its invoice, which waits
    for the check.
  - **PayPal / credit card:** PayPal's buttons (its account button, and its own Debit or Credit
    Card button, which stays enabled; any guidance shown with the buttons matches the buttons
    PayPal shows — §15, DR-77). Pressing one posts `{ step: 'paypal-order', registrationUUID,
    paymentOption, paymentType, quote }` (`Card` or `PayPal`, from the button clicked); the server
    completes the registration and creates the PayPal order, whose id goes to PayPal's
    checkout. On the payer's approval the step posts `{ step: 'payment', registrationUUID,
    paymentType, paypalOrderId }` and the server captures it. The browser never creates or
    captures an order (§15, DR-90). While PayPal's script loads, the buttons' place shows that
    it's loading; if it can't load (PayPal refuses the event's client id, a blocker stops it,
    PayPal is down), the registrant is told online payment isn't available and to reload or
    contact the organizers — never left with no buttons and no reason.
  - **When a PayPal payment doesn't go through** — the payer closes PayPal's window, PayPal
    declines, or the amount changed — the registrant is told they're registered, that the
    option's amount is still due, and why (the server's message) when there is one. They can
    try again (perhaps with another option), pay by check, or **finish and pay later** (posts
    `{ step: 'finish', registrationUUID }`), which sends the confirmation and shows the
    confirmation page (§15, DR-91). The confirmation doesn't say they chose PayPal or card
    (§15, DR-104).
  - **When PayPal's answer was lost** (the `unknown` code): money may have moved, so the
    registrant is asked not to pay again — the organizers will check — and offered only to
    finish; the payment options and buttons aren't shown.
  - **When PayPal is still processing the payment** (the `pending` code, or `paymentProcessing`
    in the payment step asked for again): the registrant is told they're registered, that their
    payment is processing and is recorded once PayPal completes it, and not to pay again; they're
    offered only to finish, and the payment options and buttons aren't shown (§9.7; §15,
    DR-133).
  - **When the organizers cancelled the invoice** (the `cancelled` code, from Pay by check or a
    PayPal or card button, or `invoiceCancelled` in the payment step asked for again): the
    registrant is told they're registered, given the server's message to contact the
    organizers, and offered only to finish; the payment options and buttons aren't shown (§15,
    DR-105).
  - **When the organizers changed what's due:** the step asks for the payment step again
    (`payment-step`) when it opens, so a page reopened later shows the invoice they set, and its
    amount, as the one option. A page left open since gets `invoice_changed` from its next
    button, with the payment step as it is now: it takes that, so its options and amounts are
    the invoice's, and says the organizers changed what's due. Either way the step replaces the
    payment step this browser saved (§15, DR-105). The same goes for any other change to what's
    due: the step sends back the `quote` it was given, and shows the new payment
    step it's refused with, saying why, whether or not anything is due now (§15, DR-140).
  - While a payment is in flight, block further interaction and indicate progress (and prevent
    double submission). For PayPal, the payment is in flight from the payer's approval, not
    while PayPal's own checkout (its popup or its inline card form) is open. Cancelling PayPal's
    checkout, an SDK error, or a failed capture releases the block; an error also tells the
    registrant that the payment didn't go through (§15, DR-77).
- **When another registration has redeemed its invitation** (`invitation_redeemed`, from any
  button that completes it, owed or not): the registration isn't completed, and the step shows
  the server's message (§15, DR-137).
- **When the server no longer has the registration** (`registration_not_found`, or any 404,
  from asking for the payment step again when the step opens, any payment button, the PayPal
  capture or finishing — owed or not): the step forgets the saved sent registration and goes
  back to step 1, which keeps what was entered and asks for the form to be sent again (§7.1;
  §15, DR-120).
- On success the step stores the confirmation-step payload and navigates to the confirmation
  step. If the payment step data is missing and none is saved, it redirects back to step 1.

### 7.3 Step 3 — Confirmation

- Shows the confirmation page the server rendered for this registration
  (`confirmationStep.confirmationPage`, markdown), through the sanitizing markdown pipeline
  (§9.3). The client does no templating here (§15, DR-42).
- The page is the event's `confirmation_page_template`, a Jinja template rendered on the server
  when the payment step completes, with the confirmation email's variables (the
  `confirmation_page` context: `event`, `registration`, its `campers`, `pricing`, `invoice` —
  the registration invoice, with what's been paid on it and what's due — and, for older
  templates, `initial_payment`). It must read well when nothing has been paid yet (a check to
  send, or a PayPal payment that didn't go through). If it can't be rendered, the registration
  still completes, the registrant sees a short generic thank-you, and a report with each problem
  is emailed to the event's `confirmation_email_from` address.
- **When the confirmation email goes out** (§15, DR-91): when the flow reaches a result — they
  chose to pay by check, PayPal captured their payment, they finished to pay later, or there was
  nothing to pay — and otherwise half an hour after the registration was completed, by the
  worker (for someone who closed the page with PayPal's window open); while a PayPal order made
  in the last three hours is pending, the worker waits, since the payer may still approve it
  (§9.7; §15, DR-121). It's sent once.
- Clears the saved localStorage form data, sent registration and draft `uuid` (unless the
  keep-data debug flag is set).
- If there's no confirmation data (e.g. direct navigation/refresh), redirects to step 1.

---

## 8. Admin Application

### 8.1 Choosers

- **Organization chooser:** lists organizations; selecting one navigates to its event chooser.
- **Event chooser:** lists events for the org; selecting one navigates into the Event Admin
  container for that event. It offers a way back to organization selection (placed as in §9.6,
  *Way back*). Events are listed by open date (`registration_start`), newest first, with the
  events that have no open date yet (ones being set up) at the top; events with the same open
  date, or none, are listed by name, ignoring case. The events API returns them in this order
  and the chooser shows them as returned (§15, DR-156). It also leads to the organization's
  multi-event reports (§8.12).
- Both show who's signed in, with their Camphoric permission group, and Sign out (§6).
- Both show the server's version from `GET /api/version` beside the Camphoric title, in the place
  the Event Admin container shows the event's name (§8.2): `v` and the version (`v0.12.0`), or
  "unknown version" when the server reports none. Nothing shows while it loads (§15, DR-98).
- **Admins manage organizations** from the organization chooser (§15, DR-50): add one (a name),
  rename one, and delete one after confirming — refused, with the reason, while it still has
  events. Registrars and Reporters only see and open them.
- **Admins manage each organization's terms** from the organization chooser (§6; §15, DR-145,
  DR-153): its published versions — each one's text, effective date, who published it, and who
  has agreed to it, when and from where — and its draft. A new draft starts from the latest
  version's text, or empty. The draft is edited as one Markdown document, its headings its
  sections, with a preview. Publishing, once the draft is saved and has some text, says first
  that everyone, the
  publisher included, must then agree again, even for a typo, and that everyone else is signed
  out and every app disconnected (§15, DR-151). Someone who has yet to agree to the
  organization's latest version is told to open it and agree before changing its terms.

### 8.2 Event Admin container and navigation

The event-admin area provides navigation among the event's admin functions, indicating the
current one, showing the event's name, and offering a way back to event selection (§8.1). The functions (each addressable at
`…/event/:eventId/<section>`, so they're linkable) are `home`, `registrations`, `payments`, `campers`,
`lodging`, `reports`, `email`, `template-help`, `settings`; an unknown subpath falls back to `home`. (The routes are a
contract; the navigation's visual form is not.) The container shows who's signed in, with their
Camphoric permission group and Sign out, and marks the admin as read-only for a Reporter (§6).

Within each function the admin typically **finds/selects a record and views or edits its
details**. Two cross-cutting requirements (the presentation is the implementer's call):

- **Selection is URL-addressable** — the selected record, the open tab or view within a section
  or record editor (see §4 for each param; a default is left out of the URL, and an unknown or
  unavailable value falls back to it), and, for tables, the sort/filter/page state live in the URL so views are shareable, bookmarkable, and back/forward-friendly
  (e.g. `?registrationId=…`, `?camperId=…`, `?reportId=…`).
- **Data-heavy lists** (registrations, campers, invitations) support **sorting, filtering, and
  pagination** — handled client-side in the table over the full per-event dataset, which is small
  (≤~700 records; DR-19, DR-25); smaller lists need only lightweight client-side filtering
  (DR-20). Changing the sort or filter returns the table to its first page; a page past the
  last one (rows were removed, or the URL is stale) shows the last page. Whether a record is reached via a side list, a
  master/detail split, a drawer, or full pages is left open.

### 8.3 Home / Event configuration

Home shows, at a glance, how many of the event's payments need attention of each kind (§8.11),
with the way to Payments when any do. Below that is an interface to view and edit the event's
top-level configuration; saving persists via PATCH to the event:

- Event basics: `name`, `start`, `end`, `default_stay_length`. A cleared date is saved as
  `null`.
- Registration window: `time_zone`, `registration_start`, `registration_end` (§15, DR-97). The
  opening and closing times are picked and shown as clock times in the event's time zone, not the
  viewer's, with the zone named beside them, and are saved as ISO instants with an offset; a
  cleared one is saved as `null`. Changing the time zone keeps the clock times the admin
  entered (2 PM stays 2 PM, in the new zone).
- **Confirmation page** — its message, a Jinja markdown template edited in the template editor
  (§9.6) with the `confirmation_page` context and a live preview for a completed registration
  (§7.3).
- **Confirmation email** — `from` (the event's sending address), and the email's subject and body
  (its email template, edited as described below and saved with the rest).
- **Invoice email** — the subject and body of the email an invoice is sent with (§8.4; §15,
  DR-96), edited the same way and saved with the rest. It comes with the event, written to show
  the invoice's memo, description, amount due and due date, and a link to its pay page.
- PayPal: `paypal_enabled`, `paypal_client_id`, `epayment_handling` (the percent added to each
  payment made online, on the amount paid; §9.7).
- The cancellation fee (§15, DR-170): none, or JsonLogic for it, in a JSON editor with
  ready-made examples to start from (a fixed $50; 10% of the camper's total; 10%, or 50% within
  30 days of the event; $150, and PayPal's fees on the first camper cancelled). Save waits while
  the text isn't JsonLogic the server takes (an object with one operator, or a number), and a
  fee changed from elsewhere replaces the text (§9.8). What it comes to is what deleting a camper offers to keep, to start
  with (§8.5).
- `pricing` (a freely editable set of named integer values) and `registration_template_vars`
  (named string values).

(Exposing the underlying JSON is a useful debugging aid.)

**Email templates** (the confirmation and invoice emails here, and invitation emails, §8.4) are the event's
email templates (§5; §15, DR-45), written in Jinja: the subject and the markdown body render on the
server against the event's variables (§9.3). The body is edited in the template editor (§9.6) with
the email's context (`confirmation_email`: `event`, `registration`, `campers`, `pricing`,
`invoice`, and `initial_payment` for older templates; `invoice_email`: `event`, `invoice` (with
its `pay_url`), `registration`, `campers`; `invitation_email`: `event`, `invitation`,
`registration_type`), and the
preview renders subject and body exactly as they'd be sent, for a sample the admin can choose (any
completed registration; any invoice of a completed registration; any of the type's invitations, or
an example invitation when there are none). Subject problems are listed with the body's; a template that doesn't parse can't be saved
(§5). Emails once written in Mustache were converted to Jinja when the templates were introduced;
Help's *From Mustache emails* guide still maps the old variables.

**When a Jinja confirmation email can't be rendered** at the end of a registration, the
registration still completes; the registrant is sent nothing, and a report is emailed to the
event's `confirmation_email_from` address instead — the event, the registration's id and admin
link, the registrant's email, and each problem with its line and the template text on that line.
(With no `from` address, the problem is only logged.) The admin can then fix the template and
send the confirmation by hand.

### 8.4 Registrations

This function covers two areas of work: managing existing registrations, and managing
invitation-based ("special") registration.

**Managing a registration.** The admin finds a registration (the registrations list is a
sortable/filterable table — columns such as primary camper, registration type, promo code,
balance, payment status) and works with it. The list holds every completed registration — one
is completed once its registrant pressed a payment button, paid or not (§15, DR-91). Payment
status is Paid (balance 0), Partial (some paid), Unpaid, or Refund due (balance below 0); a
registration whose registrant chose to pay online and it didn't go through (its registration
invoice is open with a PayPal order still pending on it, §15, DR-104) says so — but not one
PayPal may yet record a payment on, which they did pay; one with a payment PayPal is still
processing says that instead (§9.7; §15, DR-133). For the selected registration
they can:

- **Edit core fields and attributes** — registration type, promo code (any of the event's live
  codes, or none; a deleted code the registration has is shown as deleted; §15, DR-67),
  registrant email, and the schema-driven `registration_schema` attributes (rendered in admin
  mode, §9.5). Persists via PATCH `{ registrant_email, registration_type, promo_code,
  attributes }`. The registration can be deleted
  after confirming (the confirmation shows the delete preview: its campers, invoices, payments
  and charges go with it, and it can be restored — §5; §15, DR-54, DR-55).
- **Edit admin-only attributes** — assembled from `registration_admin_schema` (a map of named
  `{ data, ui }` schema pairs combined, ordered by title). Persists via PATCH `admin_attributes`.
- **Review fees, invoices and payments** (§9.7) — every role sees the fee breakdown from
  `server_pricing_results` (labels from the pricing-logic vars; a promo discount labelled with
  the code's label; the registration's own charges as "Registration charges"), the
  registration's own custom charges (date, type, amount, notes — a cancellation fee among them;
  §15, DR-170), the ledger (the price; the handling fees on its invoices, when there are
  any; total owed; total paid; the balance due, or the refund due; and how much of the balance
  no invoice asks for yet), and each invoice: its description, where it came from (from
  registration, payment received, created by a registrar, converted), how it's to be paid, its
  due date, amount, handling fee, total, paid and due (or overpaid), status, memo and internal
  notes, and its payments — type, date, amount, `payment_schema` fields, notes — with each
  refund under the payment it gives money back from and how much of a payment has been
  refunded. An invoice with a PayPal order that wasn't confirmed says so, as does one PayPal is
  still processing a payment on — and, once that has gone on longer than the worker asks about
  it, that it's no longer asked about and needs checking (§9.7; §15, DR-133).
- **Open an action from a link** (Registrars and Admins) — a link naming an invoice action
  (`?invoiceAction` on `?invoiceId`, §4; the Payments area's "needs attention" items, §8.11)
  opens the registration's fees and payments with it ready to confirm: a refund (of the
  registration's refund due, or an invoice's overpayment; through PayPal from `?paymentId` when
  that payment can be, and set to record one made another way with `?refundBy=hand`), a new invoice for the balance no invoice asks for yet, sending an
  invoice, or checking its PayPal order. It opens once, and the request leaves the URL; for a
  Reporter, or an invoice no longer on the registration, nothing opens.
- **Record a payment** (Registrars and Admins) — `payment_type`, one of the event's
  `payment_type_choices` (Check, PayPal and Card while PayPal is enabled, Cash, and the event's
  own types, shown by their labels; §9.7, §15, DR-164, DR-176), `paid_on`, `amount`, dynamic attributes, `notes`, and which invoice it pays: the oldest one with
  money due to start with (filling in what's due on it), any other open one, or "on its own" (a
  new "Payment received" invoice). An invoice can take more than one payment — a second check
  for the rest, say — but not one PayPal is still processing a payment on, which isn't offered
  (§15, DR-133).
- **Make an invoice** (Registrars and Admins; §15, DR-96) — for more the registration owes (a
  meal plan added later) or the rest of the balance: a description, amount, due date, memo and
  notes. It starts as "Registration balance" for the balance no invoice asks for yet, and **Use
  the balance** fills that amount again. Paying it online adds the handling fee then.
- **Share an invoice's pay link** — every role can copy the pay link of an invoice with money
  due (§9.7; §15, DR-95), to send another way; Registrars and Admins can **send the invoice**
  (after confirming), emailing the registrant the event's invoice email (§8.3) for it. The email
  shows in the registration's email history.
- **Edit an invoice** (Registrars and Admins) — its description, amount, handling fee, due date,
  memo and notes. **Use the balance** fills the amount with what it asks plus the balance no
  invoice asks for yet; **Calculate** fills the handling fee the way the server charges it when
  the invoice is paid online — the event's percent of the amount less what's been paid on it,
  to the cent, a half cent up (§15, DR-88). While PayPal is processing a payment on it, its
  amount and handling fee can't be changed (§15, DR-133).
- **Cancel or reopen an invoice** (Registrars and Admins) — with a reason; nothing is owed on a
  cancelled one. One that still holds money (its payments don't net to 0), or that PayPal may yet
  record a payment on (§15, DR-133), can't be cancelled.
- **Check a PayPal order** (Registrars and Admins) — for an invoice whose PayPal order wasn't
  confirmed: the server asks PayPal, and records the payment if it was captured, keeps the order
  if PayPal is still processing the payment, or clears the order if it wasn't (no money was
  taken).
- **Refund** (Registrars and Admins; §15, DR-94) — from a payment, give back some or all of
  what's left of it: through PayPal for a PayPal or card payment (PayPal returns the money and
  the refund is recorded for what PayPal refunded; a retry from the same dialog, for the same
  payment, refunds at most once, even for a changed amount, and once the refund is recorded a
  changed amount is refused; when the refund couldn't be recorded, trying again from the same
  dialog records it — §15, DR-122), or record one made outside Camphoric (a check mailed back). An overpaid invoice
  offers to **refund the difference**, starting with the overpayment. A PayPal or card payment
  says until when PayPal can refund it; past that day (§15, DR-172) it's refunded only by
  recording one made another way, and the refund dialog says why.
- **Delete** (Admins only; §15, DR-93) — a payment (after confirming; not one that has been
  refunded), or an invoice nothing was ever paid on (but not while PayPal may yet record a
  payment on it; §15, DR-133). Registrars and Admins see the
  registration's deleted payments, with who deleted each and when, to restore them (§15,
  DR-55).
- **Add or remove a charge of the registration's own** (Registrars and Admins; §15, DR-170) — as
  for a camper's (§8.5), but on no camper: `registration`, `custom_charge_type`, `amount`,
  `notes`. It's added to the registration's total (§9.2), and stays whatever happens to its
  campers. Removing one asks first.
- **Override a price line** (Registrars and Admins; §15, DR-56) — set the amount of one of the
  registration's own lines (from `registration_pricing_logic`, e.g. a donation) with a reason,
  change it, or remove it (after confirming). Its campers' lines are overridden on each camper.
  An overridden line shows what the pricing works out for it, the reason and who set it — to
  every role; an override that isn't in effect is listed as such. The handling fee isn't a price
  line: it's edited on its invoice.
- **See its change history** (Registrars and Admins; §15, DR-53) — the registration's changes and
  its campers', invoices', payments' and custom charges' since it was completed (DR-139), newest first: when, who ("Anonymous User" when
  no one was signed in, e.g. the online registration; a user since deleted by their email), what
  it was about, and each changed field's old and new value — attributes by their schema titles
  and only the keys that changed, ids by name (registration type, lodging, charge type), a price as its
  total. The changes one save made (an edit and the pricing it recalculated) are shown together.
  Old values are marked reddish and new ones greenish (the order also reads old → new, so color
  isn't the only cue). A value longer than 120 characters is cut short, with a way to see the
  rest. A long JSON value (an event's pricing logic or schema) or long multi-line text (an email
  template) is shown as a diff instead: both sides pretty-printed and compared line by line,
  with removed lines red (−), added lines green (+), two unchanged lines of context around each
  change and the other unchanged runs counted rather than shown. In JSON, each section is headed
  with where in the value its first change is — keys and list items by name, an item named by
  its `var`, `name`, `label`, `title`, `key` or `id` where it has one besides other fields, else
  by position ("in tuition › exp › if › item 2"). A long diff shows its first 12 lines, with a
  way to see it all (§15, DR-81).
- **See and reorder its campers** — listed by `sequence`, each linking to the camper function,
  with the ability to change their order (PATCH `sequence`).
- **Add a camper** (Registrars and Admins) — e.g. after registration has closed. The event's
  camper questions in admin mode, with the event's template variables, checked on submit like
  the registration form; `POST /api/campers/` `{ registration, attributes, admin_attributes: {},
  sequence }` puts them at the end of the list, and the registration's price is worked out
  again. The server checks the answers against the camper schema, with the registration
  schema's shared `definitions` (for its `$ref`s). Lodging is assigned afterwards.

(Exposing the raw record JSON is a useful aid.)

**Invitations and special registration types.** An interface to:

- **Invite a special registration** — choose a registration type and enter recipient name and
  email; this creates the invitation and sends it (`/invitations/{id}/send`). (The registration
  types themselves are created/edited in Settings, §8.8.) If the type's Jinja invitation can't be
  rendered, nothing is sent and the problem is shown (§5).
- **Track invitations** — a sortable/filterable list of the event's invitations (default newest
  first) showing name, email, type, sent status, and linked registration (if redeemed), with
  per-row resend/delete and — until it's redeemed — **copy registration link** (`register_link`),
  so an organizer can register someone themselves after registration has closed, or send the
  link another way. Status is derived: `redeemed` (its `redeemed`: a registration has been
  completed with it — one only started with it doesn't count; §15, DR-138); otherwise from its
  latest invitation email (§15, DR-44) — `sending` (queued or being sent), `sent`, `failed` or
  `not sent` (e.g. a `@dontsend.com` address), with the reason for the last two; otherwise `sent`
  if it has a sent time (sent before email was queued), else `unsent`. While an invitation's email
  is on its way, the list refreshes every few seconds. A redeemed invitation links through to its
  registration. One whose registration has since been deleted says so instead (it still counts as
  redeemed).

**Deleted registrations, campers and payments** (Registrars and Admins; URL-addressable as
`?registrationsTab=deleted`; §15, DR-55). The event's deleted registrations (with their camper
count), the campers and payments deleted on their own, each with when and by whom it was
deleted, and restoring one. A deleted registration's campers and payments come back with it, so
they aren't listed on their own; a camper or payment can't be restored while its registration is
deleted (the server's 409 says so). Restoring a camper a cancellation fee was kept for offers to
remove the fee (or fees) from the registration, showing each amount and note; it stays unless the
registrar says to remove it (§15, DR-170).

### 8.5 Campers

The admin finds a camper (the campers list is a sortable/filterable table — columns such as
name, registration, lodging, the lodging they asked for, the other campers on the same
registration) and works with the selected one. The lodging shown is the camper's leaf unit; a
camper whose `lodging` is null or a non-leaf node reads "Unassigned". A camper in a leaf with no
days in their stay shows that leaf, though the lodging screen lists them as unassigned (§8.6;
§15, DR-119). For the selected camper, the admin can:

- **Edit the camper** — `camper_schema` in admin mode (admin-transformed UI schema; includes
  `registration_schema.definitions` for referenced types). Persists via PATCH `attributes`. The
  camper can be deleted after confirming (the preview lists its charges, and it can be restored;
  §15, DR-54, DR-55). Deleting a camper is how one is cancelled, and it offers to **keep a
  cancellation fee**: an amount (more than 0) and a note, starting as "Cancellation: <the
  camper's name>". When the event has a cancellation fee (§8.3), the server works it out for
  the camper as of today (`GET /api/campers/{id}/cancellation-fee/`, §5) and the offer starts
  taken, with that amount, saying what it is; the registrar may change the amount or not keep a
  fee. One that comes to $0 starts not taken, and one that can't be worked out starts not taken,
  showing why. The fee
  is kept as a charge of the registration's own, so it stays when the
  camper goes; the camper's deletion and the fee are one request (`POST
  /api/campers/{id}/cancel/`, §5), both or neither. The registration is repriced, and the
  registrar then refunds what was paid beyond the new total (lowering the invoice and refunding
  the difference, §8.4), which leaves a balance of 0 (§15, DR-170).
- **Edit admin-only attributes** — from `camper_admin_schema` (same pattern as registrations).
  Persists via PATCH `admin_attributes`.
- **See the camper's lodging** — the unit they're placed in (path, or "Unassigned") and their
  stay, the unit's notes, and the other campers in that unit with their stays, each opening that
  camper's record; and a way to the lodging screen with the camper selected (§8.6; §15, DR-72).
- **Set the lodging stay** — alongside the camper's lodging, a camper placed in a unit has the
  event days they're present ticked off, and the admin can change them (the days derive from
  event start/end; the last is departure day and can't be chosen, §8.6). The days are saved with
  the camper's other edits, in day order, and only when they've changed: PATCH `stay` (the
  selected days). A camper not in a leaf unit has no days to set; placing them, with their days,
  happens on the lodging screen (§15, DR-103). A camper in a leaf with no days has none ticked,
  and ticking some places them there.
- **Review fees and custom charges** — fee breakdown from the camper's `server_pricing_results`
  (labels via `camper_pricing_logic`); list custom charges (date, type, amount, notes) with the
  ability to add (`camper`, `custom_charge_type`, `amount`, `notes`; a negative `amount` is a
  discount or credit, which can't take the camper's total below 0, §9.2) and remove them.
- **Override a price line** (Registrars and Admins; §15, DR-56) — as for a registration, for
  the camper's lines (from `camper_pricing_logic`): tuition, meals and so on.
- **See its change history** (Registrars and Admins) — as for a registration, for the camper and
  its custom charges, and a cancellation fee kept for them.

(Exposing the raw record JSON is a useful aid.)

### 8.6 Lodging

This function manages the event's **lodging hierarchy** and **assigns campers to lodging units
across date ranges**, with capacity visibility. Required capabilities:

- **See unassigned campers** — those not yet placed in a leaf unit for any of the event's days —
  with the context needed to place them: name, requested lodging, sharing preference/partner, and
  comments. A camper counts as **unassigned** when their `lodging` is null, *or* a non-leaf node,
  *or* a leaf but their `stay` is null, empty, or has none of the days a camper can be present
  (the event's days but departure day). Registration sets a camper's `lodging` to the node they
  requested, with no stay: often a non-leaf (e.g. "Cabins"), but sometimes a leaf (e.g. Lark's
  "Let registrar assign my lodging"). A camper unassigned in a leaf still counts toward that
  leaf's occupancy, and their lodging details still name it; being unassigned means only that
  they have no days placed. Placing them (with their days) works as for any unassigned camper
  (§15, DR-119).
- **Manage the lodging hierarchy** — view it as a tree showing, per node, occupancy vs. capacity
  (and reserved count), each node's children listed by name in natural order, as the timeline
  lists units ("Cabin 2" before "Cabin 10"; §15, DR-63), any node with nodes under it but the
  root collapsible to hide them (all start collapsed, so the tree opens at the root's children),
  and create/edit/delete nodes (deleting one unassigns the campers in it and in anything under
  it; §15, DR-54). A node has: parent, name, a title for
  its children, capacity (0 ⇒ auto-sum of children), reserved count, visibility, **availability**
  on the registration form — `auto` (by capacity, the default), `full` (always shown full) or
  `open` (never shown full; §15, DR-57) — and notes; for a non-leaf node the calculated capacity
  is shown, and a node marked full or open says so. A node with notes says so, and its notes can
  be read from the hierarchy without opening its edit form (e.g. an icon beside the node that
  opens them; §15, DR-70).
- **Assign and schedule campers** — place a camper into a leaf unit and set the **days they're
  present** (`stay`), and later move, reschedule, or unassign them. Assigning/scheduling persists
  via PATCH camper (`lodging`, `stay`); unassigning sets `lodging: null, stay: null`. A new
  assignment seeds its stay from the event's `default_stay_length`. **The event's last day is
  departure day:** campers leave by midday and no one stays over, so a stay never includes it —
  it can't be chosen, a stay placed or stretched toward it ends the day before, and an older
  stay that includes it loses it when next edited. (A one-day event keeps its only day.) The
  client enforces this; the server accepts any days (§15, DR-65).
- **Inspect a camper in place** — selecting a camper (in the unassigned list, the hierarchy, or
  the timeline) shows their lodging details without leaving the lodging screen, beside whichever
  view is open, so bars stay draggable while they're shown: the unit they're placed in and their
  stay, the unit's notes, the lodging they requested, whether they're sharing and with whom, their
  own lodging comments, the registration type, the registration's notes — its free-text fields,
  those its form renders as a textarea (§15, DR-60) — and the camper's answers in readable form
  (as in the registration review, §7.2). From there the admin can open the camper's record (§8.5)
  or unassign them. Selecting a camper never navigates away; a click that falls short of a drag
  just selects (§15, DR-61). Each view keeps its own selection, so details opened in one don't
  show in the other (§15, DR-71); it's URL-addressable (`?camperId`, `?timelineCamperId`, §4).
- **Inspect a lodging node in place** — selecting a node by its name in the hierarchy, or a
  unit or the node a group sits under on the timeline, shows that node's details beside the view,
  alongside any selected camper's: its path, occupancy vs. capacity (flagged when over), and every
  value its form sets — capacity (saying when it's the sum of the units under it), reserved
  count, sharing multiplier, the title for its children, visibility, availability on the
  registration form, and notes — plus, for a non-leaf, how many units are under it. From the
  node's details, on either view, the admin can edit the node (§15, DR-75). On the timeline, units and groups whose node
  has notes are marked. Selecting a node never navigates away; each view keeps its own selection
  (§15, DR-71), URL-addressable as `?lodgingId` and `?timelineLodgingId` (§4; §15, DR-70).

The screen has two views, each named for what the admin does there: the hierarchy is labelled
**Layout** and the timeline **Assignments** (§15, DR-74).

These must work efficiently across a whole event's campers and the event's date range. A
productive realization is a **calendar/timeline assignment view** — a column per event day,
campers shown as draggable/resizable bars spanning their stay, with unassigned campers dragged
in. If built that way, use dnd-kit with day-column snapping and a custom resize handle (DR-6),
with one drop target per unit rather than per day (§15, DR-62). The drag interaction is a
recommendation, not a requirement; what's required is the assign/schedule/unassign capability
and capacity visibility above. However it's built, a camper's stay changes only when the admin
completes a change: a gesture the browser cancels (a touch it takes for a scroll, say) or one cut
short by leaving the screen changes nothing, and a later click or tap elsewhere never completes it.

**Finding units.** The units are listed grouped by where they sit — each group headed by its
parent's path ("Camp 1 → Cabin"; units directly under the root form a "Top level" group) — with
the groups ordered by that path and the units within a group by name, numbers in numeric order
("Cabin 2" before "Cabin 10"). The view can be narrowed to any set of lodging nodes, leaves
included (a top-level unit with no sub-units, such as Lark's "Off Site", is a leaf), picked from a
searchable list of full paths; it then shows every unit under any chosen node. The choice is
URL-addressable (`?lodgingFilter`, §4; §15, DR-63). Days are shown in local time (§10).

**Capacity & sharing rules:** campers attach only to **leaf** nodes; non-leaf nodes are
containers whose occupancy/capacity aggregate their descendants; `sharing_multiplier` and
`reserved` affect remaining-capacity figures (also surfaced to the registration-time lodging
selector).

### 8.7 Reports

The admin can **browse/select the event's reports** (selection via `?reportId`), **view a
report's rendered output**, and **create/edit/delete a report's definition**.

**The report list** is grouped by **category** (§15, DR-155): each category's reports appear under
its name, the categories in alphabetical order, and the reports with no category together after
them. Within each group, reports are sorted by title. Both orders ignore case, and categories that
differ only in case or surrounding spaces are one category, named as the first of its reports by
title spells it. While no report has a category, the list is a single group, ordered by title, with
no heading. Each report's **description**, when it has one, is shown with it in the list and with
the selected report. The order holds after a report is added, renamed or recategorised.

Each category, and the uncategorised group, can be **collapsed and expanded** by mouse or
keyboard, and the control exposes whether it is expanded to assistive technology (e.g.
`aria-expanded`). A collapsed category hides its reports; its name and its report count stay
shown. The category holding the selected report is expanded whenever the selection lands in it:
when the report is opened from the URL, chosen, added, or recategorised (§15, DR-168). The admin
can still collapse it afterwards. Categories start expanded each time the Reports page opens, and a
category that leaves the list (its last report moved or deleted) comes back expanded. The
reports under a category's heading are indented from it, so it's clear which category each belongs
to; while the list has no headings, its reports aren't indented and there is nothing to collapse.

A report's **`variables_source`** says where its template's variables come from:

- **`server` — Camphoric variables.** The server builds the event's data itself (the
  relationship-resolved, read-only model of §9.3; §15, DR-35) and renders the template; the
  client posts nothing. New reports created in the client use this source.
- **`client` — the browser bundle (legacy).** The client assembles the template-variable bundle
  and posts it with each render. Existing reports keep this source until they're rewritten, and
  Handlebars (`hbs`) reports always use it.

The reports the data importer creates for new events (`data/`) all use Camphoric variables (§15,
DR-41); only reports saved in existing events before then still use the browser bundle. An event's
import data gives each report's category and description, so its reports arrive already grouped.

- **Report category and description** — the admin sets a report's category by picking one of the
  event's existing categories or entering a new one, or leaves it empty. A changed category that
  matches another report's except for case or surrounding spaces is saved in that report's
  spelling; an unchanged one is saved as it was, and a change of only its capitals or spaces is
  kept as typed, even when other reports share the category, so a category can be respelt (its
  group takes the new spelling once its first report by title has it). The description is
  optional free text, saying what the report shows and who it's for.
- **Editing a report** — its title; its category and description; its variables source; output
  format (`csv` Jinja→CSV, `md` Jinja→Markdown, `txt` Jinja→Text, `html` Jinja→HTML, and — for
  the `client` source only — `hbs` Handlebars→Markdown); and the template body. Title must be non-empty — surface that error.
  - **`server`** — the template is edited in the template editor (§9.6): autocomplete and hover
    docs from the variable spec for the `report` context, problems marked in the text, and a
    live preview in the chosen format. There is no variables schema.
  - **`client`** — the template is edited in Monaco with the language matching the format, plus
    the `variables_schema` (JSON, validated; it must parse before saving).
  - Changing the source of a saved report with a template asks for confirmation (the two sources
    have different variables, so the template needs rewriting); the text is left unchanged.
    Switching to `server` moves an `hbs` report to `csv`.
  - Saving writes `title`, `category`, `description`, `output`, `template`, `variables_schema`
    and `variables_source`. Deleting drops the `reportId` selection.
- **Viewing a report** — `csv`/`md`/`txt`/`html` render on the server via
  `/api/reports/{id}/render` (§5): `server` reports post `{}`, and legacy reports post the
  variable bundle, which is assembled only when a legacy (or Handlebars) report is shown. The
  returned string is shown per format:
  - **CSV** → parsed (`d3-dsv`) and shown as a table with a row count; downloadable. A cell the
    server made formula-safe (§9.3) shows its leading `'` here too.
  - **Markdown** → run through the markdown→HTML pipeline; downloadable.
  - **HTML** → shown in a sandboxed frame that runs no scripts; downloadable.
  - **Text** → shown as preformatted text; downloadable.
  - A download is saved as `<event name>, <category>, <report title>.<format>`, the format
    being the report's `output` (`csv`, `md`, `html`, `txt`) — for example
    `Lark Camp 2026, Staff, Crew, Office, Camp 1.csv`. A blank part is left out with no empty
    segment, so an uncategorised report (blank `category`) is saved as
    `<event name>, <report title>.<format>`. In each part, the characters `/ \ : * ? " < > |`
    and control characters are replaced with `-` and runs of whitespace become one space, so a
    report titled `Cabins 1/2` is saved as `…, Cabins 1-2.csv`.
  - **Handlebars** (`hbs`) → rendered **client-side** through the template engine (Handlebars +
    markdown pipeline) using the variable bundle.
  - A `server` report's problems are listed with their template line and column (warnings, such
    as a misspelled field, appear above a successful render). A legacy report's render error is
    shown as its raw text.
  - The output, in every format, scrolls within its own area in both directions, at most about
    a window tall, so a wide or long report never widens or stretches the page; a CSV table's
    header row stays in view as it scrolls, and a Markdown report's tables scroll with the rest
    of the output, not in boxes of their own (§9.3).
- **Printing a report** — a `csv`/`md`/`txt`/`html` report's output can be printed by itself,
  without the admin page around it (§15, DR-113). It prints from a standalone document of the
  output alone, titled with the report's title, opened in the browser's print dialog from a
  hidden sandboxed frame that runs no scripts; no report content runs in the admin page, and
  focus stays where it was. The frame stays until the next print replaces it, since some
  browsers report printing done while their print dialog is still open. That document:
  - **CSV** → a table numbered like the on-screen one, its header row in a `<thead>` so it
    repeats at the top of each printed page.
  - **Markdown** → the sanitized markdown→HTML output; **Text** → preformatted text.
  - **HTML** → the report's own document, keeping its title and styles, parsed in standards
    mode as its on-screen frame is.
  - Every format gets page margins and these page-break classes, which report authors use in
    Markdown (on a `div` or `span`) and HTML: **`page-break`** starts a new page before the
    element; **`no-break`** keeps the element on one page. Table rows and images don't split
    across pages, and a heading stays on the page with what follows it. CSV, Markdown and Text
    are laid out in plain black-on-white type with bordered tables, fitted to the page width:
    tables, images and long values (in text, prose and cells alike) wrap or shrink rather than
    running off the page's edge. An HTML report's look is its own. An HTML report's own styles —
    including `@media print` rules and `@page` margins — come after Camphoric's, so they win.

**Legacy report template variables** (the bundle assembled client-side and passed to
render/Template): `event`, `registrations` (augmented) + `registrationLookup`, `campers` +
`camperLookup`, `lodgingLookup`, `registrationTypeLookup`.

### 8.8 Settings

An interface to edit the event's JSON configuration directly (in Monaco), each piece saving back
to the event via PATCH:

- Schemas: camper, registration, registration UI, deposit, payment.
- Pricing logic: camper pricing, registration pricing. Each must keep a `total` component; the
  server refuses a save without one and the error is shown (§15, DR-69). It also refuses a
  schema default that isn't one of its field's choices, and pricing that reads a text or choice
  answer a registration may lack (§15, DR-106); the error names each field.
- Admin attribute schemas: registration admin attributes, camper admin attributes (each a map
  of named `{ data, ui }` pairs).

Registration types are also managed here: create/edit a type's machine `name` and `label`, and
its invitation email — subject and body, its email template (§15, DR-45), edited like the
confirmation email (§8.3) with the `invitation_email` context and a preview for any of the type's
invitations. A new type starts with a standard invitation, editable once the type exists. Types
persist via POST (new) / PATCH (edit) on `registrationtypes` (see §15, DR-32); the invitation via
PATCH of its template.

Promo codes are managed here too (§15, DR-67): the event's codes with their label, code, scope,
who can't use them, expiry and whether registrants can use one now (enabled and not expired); add
or edit a code's `label`, `code`, `scope`, `pricing_logic` (JSON, edited like the pricing logic;
invalid JSON can't be saved), `enabled`, `expiration_date`, and who can't use it — any of the
event's registration types (`excluded_registration_types`) and registrants without an invitation
(`excludes_uninvited`; §15, DR-107) — (POST / PATCH on `promocodes`); and, for Admins only,
delete one after the usual preview (§15, DR-108). Registrars and Admins also see the deleted
codes, with who deleted each and when, and restore them. Any role can view a code.

**Custom charge types** — the kinds of charge (or credit) registrars add to campers and
registrations (§8.5) — are managed here too (§15, DR-184, DR-185): the event's types with their
label and name; add a type, and edit its `label` and `name` (POST / PATCH on
`customchargetypes`); and, for Admins only, delete one after the usual preview (§15, DR-54). A type
that campers or registrations still have charges of can't be deleted, and the preview says so. A
new or changed name is lower-case letters, digits, hyphens and underscores, starting with a
letter, and no other of the event's types may have it; the form checks the pattern before saving
and shows the server's reason when it refuses one (a name already taken). A name saved before
this rule stays until it's changed. While a type is being added, its name follows its label
until the name is edited. The type cancellation fees are recorded as (`cancellation_fee`, §15,
DR-170) is listed and marked as such; its label can be edited, its name can't, and it isn't
offered for deletion. Registrars and Admins add and edit types; any role can view one.

**Validation messages** (the event's `registration_error_messages`, §7.1; §15, DR-34) are also
managed here. Admins can:
- list the event's messages, each shown as its field (by title, with the path), its error type
  (in plain language) and its message;
- add, edit and remove messages — choosing the field from every field the registration form can
  have (as registrants receive it, so conditional and server-built fields such as lodging are
  included) or typing a path directly; choosing the error type from those that can occur on
  that field; and seeing a live preview of the message with sample values;
- see the built-in messages that apply when no custom message matches;
- edit the whole map as JSON.

A second message for the same field and error type, an empty message, or a template that fails
to compile can't be saved; a path the form doesn't currently have is allowed with a warning (the
field may be added later). Changes are saved together, via PATCH of
`registration_error_messages` on the event.

**Email** — the admin chooses the **account the event sends through** (confirmations,
invitations and group email alike; or none, for the server's default mailer), one of its
organization's: email is never sent through another organization's account — one saved before
that was refused is passed over for the event's own account, else the default mailer, with a
warning in the server's log (§15, DR-183) — and manages the organization's **email accounts** (§5): add and edit an account — its name, whether it sends
through a mail server (SMTP) or only to the server's log (for testing), the server, port and
security (STARTTLS, SSL/TLS or none; changing the security moves a standard port along), the
timeout, username and password, its sending limits (most messages a minute and a day; blank is no
limit), and a default Reply-To (blank: each email's From address; §15, DR-47). The password is
never shown: when editing, a blank password keeps the stored one, and one the server can no longer
read (its encryption key changed) is flagged and must be entered again (§15, DR-46). Changing the
server, port, security or username of an account with a stored password needs the password
entered again; the form says so before saving, and the server refuses the change without it
(§15, DR-126). The admin can send a test message through an account (to themselves; it appears in
the Email history, §8.9) and delete an account no event or sent email uses (otherwise the server
refuses, and the reason is shown).

**Data export** (Registrars and Admins; §15, DR-169) — a Registrar or Admin can download all of
the event's data as one JSON file, to analyse with their own scripts: its configuration (the
event's own fields, registration types, promo codes, custom charge types, lodging, reports and
email templates), its people and money (registrations, invitations, campers, custom charges,
pricing overrides, deposits, invoices and payments) and its email (messages, group sends and
unsubscribes), each record with its id and the ids of the records it's linked to, under a header
saying which Camphoric version made it, when, and for which event (§5). It holds nothing about
users (who made the file, who created a record, the test emails they sent themselves), nothing of the organization's (its contracts and
the agreements to them, its email accounts), and no change history. The file is downloaded
straight from the server (`GET /api/events/{id}/export/`) under the name it gives, so the data
never passes through the page. The control says the file holds everyone's personal and payment
details, that secrets (passwords, and the codes that open someone's invoice, invitation or
registration or unsubscribe them) are left out, and that it can't be imported back. Reporters
aren't offered it, and the server refuses them.

### 8.9 Email

Every email the event sends is queued and delivered in the background (§15, DR-44). The Email
section shows **what the event's email is doing now**, the event's **email templates**, its
**history**, and who has **unsubscribed** from its group email.

**Now** — how many emails are waiting (and when the next is tried) and how many failed in the
last day, refreshed every few seconds (every couple of seconds while email is waiting). Two things
hold email back, and each is explained when it happens:
- **No worker is running** — email is still queued and goes out once one runs again; the admin
  sees when a worker last reported in.
- **The sending account's limit is used up** — its email waits until a slot opens; the admin sees
  which limit (e.g. 500 in 24 hours) and when sending resumes. The short waits of a normal send
  kept to a per-minute limit aren't called out.

**History** — every email the event has queued, newest first: confirmations, invoices,
invitations, group email, the problem reports sent to the organizer (PayPal problems among them),
and tests. Each shows when, what kind, to whom,
the subject and its status (waiting, sending, sent, failed, not sent — e.g. a `@dontsend.com`
address), marking one that's waiting to be tried again after a failure. The admin can filter by
status and kind, search by recipient or subject, and page through (on the server; §5). Opening an
email (URL-addressable, `?messageId`, §4) shows who it went to and from, the account it was sent
through, when it was queued (and by whom) and sent, the attempts and the last problem, and exactly
what was sent (the HTML in a sandboxed frame, §9.6, and the plain text). A failed email can be
**retried**; a waiting one can be **stopped** before it's sent.

**An email rendered from a template** (a confirmation, invoice, invitation or group email, the
organization's email to past campers, and the tests of each) is sent as its markdown body as
plain text and as that body's HTML: GitHub-flavored Markdown with any raw HTML left out. A
Markdown table in it is drawn with a thin line around every cell and a little padding inside it,
written as inline styles on the table and its cells, and its columns keep their Markdown
alignment (§15, DR-187). The template preview (§9.6) shows exactly this HTML.

The history also lists the event's **group email sends**, newest first (the latest few, and all on
request): the template's name, when it was sent (or when it's scheduled) and by whom, and its
progress — sent, failed, not sent and still waiting, out of its copies, and how many were skipped
when it was prepared — refreshed like the history. A send that hasn't finished can be
**cancelled** (after confirming): a scheduled one sends nothing; one under way stops the copies
still waiting. A send's failed copies can be **retried** together. Choosing a send shows only its
copies in the history (URL-addressable, `?mbatch`, §4), until the admin shows all email again.

**Templates** — every email the event sends is an email template in Jinja (§15, DR-45):

- **Automatic emails** — the registration confirmation and each registration type's invitation,
  sent on their own when someone registers or is invited. They're listed with their subjects and
  lead to where they're edited: the confirmation with the event (§8.3), each invitation with its
  registration type (§8.8). They can't be deleted.
- **Group emails** — templates the admin sends to a group when they choose. Each is listed with
  its name, subject, default recipients (e.g. "Campers, 2 conditions") and when it was last
  changed. The admin can create one, edit it (URL-addressable, `?templateId`, §4), duplicate it
  (the copy opens for editing) or delete it (after confirming; emails already sent from it stay
  in the history).

**Editing a group email** — its **name** (for the admin; recipients don't see it), its **default
recipients**, its **sender** and its **message**:

- **Recipients** come from one of three sources, each with its own template context:
  - **Campers** — the event's completed registrations' campers (`bulk_email_camper`: `event`,
    `camper`, `registration`, `recipient`).
  - **Registrations** — the event's completed registrations (`bulk_email_registration`: `event`,
    `registration`, `campers`, `recipient`).
  - **Listed addresses** — typed one per line, as `email` or `Name <email>` (`bulk_email_manual`:
    `event`, `recipient`).

  For campers and registrations, the admin narrows the list with **conditions**, built without
  code: all or any of a list of *field → operator → value* rows. The fields come from the event
  (§5, `recipient-fields`), grouped (the registration, its answers, admin fields and pricing; for
  campers, also the camper's own), each with a type that decides its operators and its value:

  | Type | Operators | Value |
  |---|---|---|
  | text | contains, doesn't contain, is, is not, is set, isn't set | text |
  | number | = ≠ > < ≥ ≤, is set, isn't set | a number |
  | true/false | is true, is false | — |
  | choice | is, is not, is any of, is set, isn't set | one or several of the field's choices |
  | date | is before, is after, is on, is set, isn't set | a date |
  | list (several answers) | includes, includes any of, is set, isn't set | one or several values |

  No conditions means every camper or registration. Changing the source clears the conditions
  (they name the source's fields). A condition on a field the event no longer has stays visible
  and is marked. Under **Advanced**, a Jinja **filter expression** must also be true (e.g.
  `registration.balance > 0`), and Jinja **address and name expressions** give each copy's
  recipient; left blank, they default to the registrant's email (registrations), or the camper's
  `email` answer falling back to the registrant's, with the camper's first and last name
  (campers). The defaults are shown. The admin can also include registrations that weren't
  completed.

  As the recipients change, the admin sees **how many the audience reaches and how many it
  skips**, and on request the lists: each recipient (who they are, address and name, and whether
  this template was already sent to them) and each skipped one with why — no address, not a
  valid address, the same address as an earlier recipient (compared case-insensitively; each
  address gets one copy, except for campers: each camper is a recipient and gets their own copy,
  even when campers share an address; §15, DR-186), an expression that failed for that one, or an address that
  unsubscribed from the event's group email. The count uses only the
  finished conditions; a condition still missing its field or value keeps the template from
  being saved. A problem in an expression or a condition is marked on its field. These are the
  *default* recipients: each send reviews exactly who gets it.
- **Sender** — the email account (default: the event's), the from address (default: the event's
  confirmation `from`) and the reply-to (default: the account's, else the from address; §15,
  DR-47).
- **Message** — subject and markdown body, edited with the email template editor (§8.3) in the
  source's context, previewed for any of the recipients the audience reaches.

Saving checks the subject and body, the expressions and the conditions on the server (§5), and
shows any problem on its field.

**Sending a group email** — the admin reviews exactly who gets it before it goes:

- **The recipients** start as the template's default recipients, all chosen. Each shows who they
  are, their address and name, and whether this template already reached them; the admin can
  uncheck or check each one, search, and choose all or none of those a search shows.
- **Choosing more** — for campers and registrations, an ad-hoc filter (conditions, the filter
  expression and incomplete registrations, as in the editor; the source and the address and name
  expressions stay the template's) finds recipients that are either **added** to the list (chosen)
  or **replace** it. Listed addresses come only from the template.
- **Left out** — those the recipients can't include (no address, not a valid address, a duplicate
  address for registrations and listed addresses, an expression that failed, unsubscribed), with
  why, on request.
- **Already sent** — when any recipient already got this template, "only send to those who
  haven't received it yet" is offered, on by default, with how many of the chosen it skips;
  skipped ones are marked in the list.
- **Sender** — the account, from and reply-to, starting as the template's (blank uses the
  defaults, as in the editor).
- **When** — now, or later at a chosen date and time, which must be in the future.
- **Test** — sends one copy, rendered for the first chosen recipient (or the template's first
  recipient), to the admin, from the sender chosen here, with `[Test]` before the subject; nobody
  on the list is sent anything.

Sending asks for confirmation, restating the template, how many it goes to, the from address and
account, how many are skipped as already sent and how many were left out, and when it's sent. It
then creates the send with the chosen recipients' keys (§5); the admin is taken to the history,
showing that send's copies. Each copy is rendered when the send is prepared (at its time, for a
later send), from the template's subject and body as they were when it was sent; a recipient
who's no longer in the event's data, or who has unsubscribed since, is skipped, and a copy that
can't be rendered is recorded as failed with the problem while the others still go.

Each copy ends with a short footer saying which event it's about, with a link to **unsubscribe**
from the event's group email, and carries the same link as a one-click `List-Unsubscribe` header
(§15, DR-48). Following the link opens the unsubscribe page (§4; DR-154), which asks to confirm;
confirming — or a mail provider's one-click unsubscribe — adds the address to the event's
unsubscribed list. Tests and
the editor's preview don't have the footer.

**Unsubscribed** — the addresses that don't get the event's group email, newest first: each
address, how it got there (an email's unsubscribe link, or added by an organizer, named) and
when. Every group email leaves them out (as "Unsubscribed"); confirmations and invitations still
reach them. The admin can add an address (e.g. someone who asked by replying) and remove one
(after confirming), which lets group email reach it again.

### 8.10 Users, apps and API tokens

Admins manage who can sign in (§15, DR-50, DR-52); the screen and its API are hidden from
everyone else, and the way there (the user menu's **Users**) only appears for Admins. Users
opens over whatever admin page the Admin is on, filling the screen, and closing it returns to
that page exactly as it was — not reloaded, with its selection, scroll and any unsaved work
intact (URL-addressable, `?overlay=users`, §4; §15, DR-84). Escape closes the dialogs opened
within Users (editing a user, …), not Users itself.

- **The list** — every user: username and name, email, **Camphoric permission group** (Admin,
  Registrar, Reporter, or No access), whether they're deactivated, whether they've chosen a
  password yet, and when they last signed in. Superusers also see each user's **Django access**
  when it's more than a regular user's.
- **Adding a user** — username, email, first and last name, and their Camphoric permission group
  (default Reporter). By default they're emailed a link to choose a password; the admin may turn
  that off. A superuser also chooses the user's **Django access** — "Regular user" (the default),
  "Staff (for developers)" or "Superuser (for developers)" — and may instead **set a password
  now**, with "Require a password change at next sign-in" (on by default).
- **Editing a user** — the same fields, plus whether the account is active. A superuser is
  always an Admin; to change their group, change their Django access first (superusers only).
- **For each user** — email a set-password link (after confirming); copy a set-password link to
  hand over yourself (shown with when it expires); deactivate or reactivate; delete (after
  confirming — deactivating keeps the account and its history instead); and, for superusers,
  **set their password** (twice, with "Require a password change at next sign-in", on by
  default), which signs them out everywhere and, as it says, ends their apps' access and revokes
  their API tokens. Only a superuser may edit, deactivate, delete, or
  email or copy a link for a user with Django access (staff or superuser); anyone else is refused
  by the server, and the refusal is shown (§15, DR-116). They still see those users in the list,
  with their change history.
- **A user's change history** — choosing a user (their row, or *Change history* in their menu)
  shows, beside the list, what they changed (§15, DR-80): in every event, newest first, the
  changes one save made together, each named in full (which registration, event, report, …)
  with each field's old and new value as in a registration's history (§8.4: colored, long values
  cut short, long JSON and text diffed), and how many there are in all. Older changes load a page
  at a time. It stays open while the list is used, and the user is marked in the list; closing
  it, or choosing another user, is URL-addressable (`?historyUserId`, §4).
- **Guard rails** — nobody changes their own group or Django access, or deactivates or deletes
  their own account, so there's always an active Admin. Refusals from the server are shown.

**Passwords** (§6):

- **Choosing a password from a link** — the page a set-password link opens (§4) checks the link,
  names the account, and takes the new password twice; the server's password rules are shown
  under the field. Once set, it offers to sign in. A used or expired link says so and offers to
  email a new one.
- **Forgot password** — the sign-in form offers "Forgot password?", which takes an email address
  and always answers the same way, whether or not an account uses it.
- **Changing your own password** — from the user menu: the current password, then the new one
  twice. It says that changing it disconnects your apps and revokes your API tokens, so scripts
  need new ones; a password chosen from a link says the same.
- **A password to be changed** — when a superuser set someone's password and required a change,
  signing in shows only a "Choose a new password" form (and Sign out) until they do; a 403 saying
  so (from a request already under way) brings that form up too.

**API tokens** (§6; §15, DR-157):

- **A user's apps and tokens** — for each user, with their connected apps (below), the personal
  access tokens they have that haven't expired (as they see them themselves, §6), each of which
  an Admin can revoke after confirming; only a superuser revokes one for a user with Django
  access (§15, DR-116), and a refusal says that may be why. Admins don't make tokens for others
  here; that's done on the server (§6).

**Apps using OAuth** (§6; §15, DR-146, DR-149):

- **A user's connected apps** — for each user, the apps they've connected (what each may do, when
  they approved it, when it was last used), each of which an Admin can disconnect after
  confirming; only a superuser disconnects one for a user with Django access (§15, DR-116), and a
  refusal is shown.
- **Apps** — the apps that may use the API for the people who approve them, for Admins only. It
  opens over whatever admin page the Admin is on, as Users does, and closing it returns to that
  page as it was (URL-addressable, `?overlay=apps`, §4); the way there (the user menu's **Apps**)
  only appears for Admins.
  - **The list** — each app's name, client ID and redirect URIs, and how many people have it
    connected.
  - **Registering an app** — its name, which people see on the consent page, and one or more
    redirect URIs (`?appId=new`). Once it's registered, its setup details are shown: the client
    ID, the secret — this once only, to copy — the authorization, token and revocation URLs, and
    the scopes it may ask for.
  - **Editing an app** — its name and redirect URIs (`?appId=<id>`).
  - **For each app** — its setup details again, without the secret; who has it connected, each
    of whom can be disconnected after confirming; a new secret, after confirming (the old one
    stops working at once, connections are kept, and the new one is shown once); and removing it,
    after confirming, which says how many people lose its access.
  - Refusals from the server are shown, under their fields when they name one.

### 8.11 Payments

The event's money work in one place, for every role: Registrars and Admins act on it under the
rules of the registration's fees and payments (§8.4: they refund, make, send and check invoices;
only Admins delete), and Reporters read it. Its four views (`?paymentsTab`, §4):

- **Needs attention** (the default) — what needs doing, from `GET
  /api/events/{id}/payments-attention/` (§5), which the server builds from the same ledger the
  registration shows (§9.7), so the two never disagree (§15, DR-171). How many of each kind are
  shown at a glance (on Home too, §8.3); each item names the registration (its campers, else
  its email), its email, the amount and what to do:
  - **Refund due** — the registration's balance is below 0: refund the difference, saying
    whether it can go back through PayPal (a PayPal or card payment on the invoice it goes on,
    with something left to refund, within PayPal's refund window, §15, DR-172 — the one with the
    most left)
    or must be made another way and recorded by hand. It names the invoice the refund goes on (an
    overpaid one first; else that PayPal payment's), and is the only item for that money: the
    registration's overpaid invoices aren't listed too.
  - **Overpaid invoice** — an invoice's payments are more than it asks, on a registration that
    still owes overall: refund the difference, or edit the invoice.
  - **Not invoiced** — the registration owes more than its open invoices ask
    (`uninvoiced_balance`, a price that went up or a charge added): make an invoice for it.
  - **Past due** — an open invoice with money due whose due date has passed, on a registration
    that still owes (an invoice left asking after the price fell isn't money anyone owes): send
    it.
  - **Online payment not finished** — a PayPal order made for an invoice that was never
    confirmed (nothing paid on the invoice), or a payment PayPal has been processing longer than
    the worker asks about it: check the PayPal order.

  An invoice PayPal may yet record a payment on (§15, DR-133) is neither past due nor an
  unconfirmed order: its payment is on its way. Each item opens its registration's fees and
  payments with the action ready to confirm (§8.4); a Reporter's opens the registration. The
  list stays current as payments, refunds, invoices and prices change, here or elsewhere (§9.8;
  §15, DR-112).
- **Invoices** — every invoice of the event, as a sortable, searchable table: registration,
  description, origin, how it's to be paid, due date, amount, paid, due or overpaid, and
  status. It filters by status, origin, how it's to be paid and a due-date range.
- **Payments and refunds** — every payment and refund, as a sortable, searchable table:
  registration, payment or refund (and the payment a refund gives back from), type, date (the
  day it was paid, else recorded), amount, PayPal transaction id, and the invoice it's on.
  Unsorted, each refund comes right under the payment it gives back from. It filters to payments
  or refunds, by type, and by a date range.
- **Totals** — the event's money summed, from `GET /api/events/{id}/payments-totals/` (§5;
  §15, DR-173), over every live registration and as current as the list above:
  - **Owed and received** — what the registrations are priced at, the handling fees charged,
    what that comes to, what's been received (payments less refunds), and the balance, split
    into what's still owed (and of that, what no invoice asks for yet) and the refunds due.
  - **Charges** — the price line by line: each line the event's pricing totals add up (a camper
    line over every camper), a credit the total subtracts shown as one, then promo discounts
    and the registrations' own charges; what no line accounts for is shown as its own line, so
    the lines add up to the price. Lines the totals don't add as they are — counts, rates, a
    count times a rate, a cap — aren't listed; what they come to is in that line.
  - **Payments by type** — for each payment type, how many payments and refunds, received,
    refunded and net, with the totals of every type.
  - **Custom charges by type** — the campers' charges and the registrations' own, by type, with
    how many and how much; the cancellation fees kept (§8.5; §15, DR-170) are counted on their
    own.
  - **Online payment fees** — the handling fees charged on invoices beside what PayPal kept as
    its own fees on the payments it took, and the difference, so it shows whether the one covers
    the other.

Both ledgers show the totals of the rows shown — the filters and search applied, on every
page — for reconciling a date range or a payment type against the bank, PayPal or a deposit:
invoices' asked (cancelled ones ask nothing), paid, due and overpaid; payments' received,
refunded and net. Their amounts and statuses are the API's invoice and payment fields, as the
registration shows them. Filters, sort, search and page live in the URL (§4, §8.2). A row opens
its registration, over the page (`?registrationId`).

### 8.12 Multi-event reports

An organization's data across several of its events, to follow people from year to year (§15,
DR-177). It's an admin area of its own, reached from the event chooser (§8.1): it shows the
organization's name, a way back to event selection, navigation among its sections indicating the
current one, who's signed in with their permission group and Sign out (§6), and marks the area as
read-only for a Reporter. Its sections are addressable at
`…/organization/:organizationId/multi-event/<section>`, and the selections within them live in
the URL (§4, §8.2). Any role views everything and renders reports; choosing events, linking,
unlinking, dismissing suggestions, writing reports and writing and sending email are for
Registrars and Admins (§15, DR-51). Every change is recorded in the change
history (§15, DR-53): a link or unlink in the camper's history, with who made it.

- **Events.** The organization's events in the event chooser's order, each included or not, with
  its series. Including or leaving out an event takes effect at once, and is the organization's:
  saved on the server, the same for every organizer. A series is a name, trimmed with its inner
  spaces collapsed; events with the same name are one series, and the names already in use are
  offered. Leaving an event out keeps its series and its records' links, which count again when
  it's included again.
- **People.** Only live camper records (§15, DR-55) of the included events take part. A person is
  two or more records from different events linked as one; a record linked to no one stands on
  its own. The area lists both: each with the name on their newest record, how many events, the
  most recent one, age, and email addresses; searchable by every name and address they're
  recorded under, sortable and paged (§15, DR-19, DR-20). Events are in time order: by start,
  else by opening, undated last.
  - **Linking.** Two or more people or records are linked as one person, which merges people.
    It's refused when two of them were at the same event (a person has one record per event),
    which the area says before sending.
  - **A person's record.** Their records by event, oldest first, each with its name, age, email
    and registrant's email, and opening that camper in its event's admin
    (`…/event/:eventId/campers?camperId=`). A record linked by mistake is unlinked; to undo a
    mistaken merge, two or more records are split off together as another person. Records taken
    out aren't suggested with the records left behind again, and a person left with one record
    is no longer one. Should a person ever hold two records of one event, that's pointed out.
  - **Suggested matches.** Records from different included events that are likely one person,
    each with how strong the match is (strong, likely or possible) and why, strongest first,
    shown by strength or all together (§15, DR-178). Accepting one links its records as one
    person; saying they aren't the same person keeps any two of them from being suggested together
    again.
    Nothing is linked until accepted. Suggestions are worked out when they're looked at, not as
    people register.
- **Stats.** Across the included events, or one series (§15, DR-180):
  - **Events side by side**, in time order: campers, registrations, people, how many were new
    (at no earlier event shown) and returning, the money received for it (payments less
    refunds), and how many of the people at the event before it in its series came back to it (the count, out of how many, and the share); nothing for
    the first event of a series, or when no one was at the one before.
  - **Attendance:** each person's events attended, the first and most recent, and the most
    consecutive calendar years they came. Selecting one opens their record in People.
  - A record linked to no one counts as a person of its own, so a returning camper whose
    records aren't linked yet counts as new; the area says so.
- **Reports.** The organization's own report templates across the included events (§15,
  DR-181), listed, grouped by category and written as an event's reports are (§8.7): a title, a
  category, a description, an output format (CSV, Markdown, text or HTML; no Handlebars) and a
  Jinja template, edited with autocomplete, help and a live preview (§9.6). A report renders for
  every included event, or one series, with the same download and print as an event's. Its
  variables are the organization's name, the series, the included events in time order —
  each with all its own report variables (registrations, campers, payments, invoices) and its
  figures from Stats — and the people across them, each with their records and attendance
  (§9.3). Saving a report from an older version than the one stored asks first, as other edits
  do (§9.8); no one is shown as editing it.
- **Email.** Email to past campers across the included events (§15, DR-182) — to announce next
  year's registration, say, or invite back everyone who came before but hasn't registered yet.
  - **Emails.** Each has a name, the rules choosing who it usually goes to, a sender (one of the
    organization's accounts, a From address and a Reply-To) and a subject and markdown body in
    Jinja, edited with autocomplete, help and a preview of one person's copy (§9.6). Emails can
    be duplicated and deleted; what was sent stays in the history.
  - **Recipients** are people across the included events: each linked person once, and each
    record linked to no one on its own. A person's address is their newest record's that has one
    — the camper's own email, else their registrant's. The rules are group email's rule builder
    (§8.9) over each person's attendance (events and series attended, how many, first and most
    recent year, longest run, linked or not), the events of the organization they're registered
    for — any event, included or not, matched by a linked record or by a record of the same name
    at one of their addresses (a sibling registered at the family's address doesn't count), so
    "not registered for 2027" works before 2027 is included — and their newest record's answers. As
    the rules change, the area shows how many they reach and who's left out and why. Every
    candidate is a recipient or skipped with a reason: no address, an invalid one, a duplicate
    (the same address goes once), or unsubscribed.
  - **Sending** reviews exactly who gets it, each with a checkbox, shows who's left out and why,
    can skip those it already reached, sets the sender, and sends now or at a chosen time (with
    the email worker), after confirming what will happen. A test copy, from the chosen
    sender, can be sent to the organizer first. The list is checked again when the send is prepared, so someone who
    unsubscribed or was removed since is skipped, and a repeated send never sends twice — someone
    already sent it counts by person or by the address it went to, and someone whose records were
    linked or unlinked since review is found again by their records, so linking doesn't drop or
    repeat anyone. Sends go
    through the outbox (§15, DR-44) and can be cancelled while waiting, as group email's.
  - **History.** Every one of these emails and tests, and the sends with their progress, as the
    event's Email history (§8.9).
  - **Unsubscribed.** The addresses that left the organization's email to past campers — by the
    link at the foot of each copy, or added by an organizer — which an organizer can add to or
    remove from. An address that unsubscribed from any included event's group email is left out
    too. Leaving the organization's email doesn't leave any event's group email.

---

## 9. Shared Systems

### 9.1 JSON Schema Form engine

A wrapper around React JSON Schema Form (rjsf v6) with the `@rjsf/mantine` theme is the
backbone of both surfaces. The schema/uiSchema is the single source of truth. (Rationale and
the rjsf v4→v6 upgrade notes: §15, DR-4.) The wrapper must:

- Accept `schema`, `uiSchema`, `formData`, `onChange`, `onSubmit`, `onError`, a custom
  `templateData` object exposed to descendants via React context (so description fields can
  render templated help text), `errorMessages` (the event's validation messages, plus — for a
  form that renders part of the registration — a path prefix such as `campers.*` and the camper
  being edited), and `liveValidate` (validate on every change from the start).
- Apply validation messages (§7.1) to every validation pass, against the form's current data,
  rewriting both the inline message and the error-list text (§15, DR-34).
- Check the `email` format by the registration's email rule (§7.1), the one the register
  endpoint applies, in every form and when resolving conditional fields for the review (§15,
  DR-166). In the admin forms it flags a stored address the rule refuses, without blocking the
  save.
- Check every field the phone widget answers by the phone-number rule (§7.1), in every form,
  reporting a failure as a `format` error at the field's path; like the email rule, the admin
  forms flag a stored number the rule refuses without blocking the save (§15, DR-174).
- On a failed submit, focus the first field (in page order) with a visible error, mapping each
  error to its field by rjsf's id scheme and walking up the path when the exact field has no
  control of its own (§7.1).
- Admin forms that render the registration (the camper and registration edit forms, §8.4,
  §8.5) use the event's messages too, validate live, and never block saving on validation
  errors — admins may need to save partial or legacy data.
- Wait for Google Maps to be injected before rendering **if** a Google API key is configured
  (spinner meanwhile); otherwise render immediately.
- Register the custom fields, widgets, and templates below.

**Custom fields:**
- **Campers** — array field for multiple campers; labels each "1st/2nd/… Camper" (ordinal),
  with add/remove controls.
- **Address** — composite address (street, city, state/province, zip, optional country) with
  optional address autocomplete on the street field via Google's `PlaceAutocompleteElement`
  (Places API New) that, on selection, populates all sub-fields; suppresses Enter-to-submit while
  the autocomplete list is open. A selection writes to the field's current position (a camper's
  field moves when an earlier camper is removed), and one still being looked up when the field
  goes away is dropped. Only the latest selection counts: an earlier one whose lookup returns
  later writes nothing. If the latest selection's lookup fails, nothing is written and the
  street field says so until a selection succeeds. If Google can't be used — its script or Places
  library doesn't load within 10 seconds (blocked, offline, stalled), Google refuses the key, or
  the autocomplete has a request denied — the street is a plain text input instead, keeping the
  street already written or any text typed since the last selection, and the cursor if it was in
  the street field. A load that failed is requested again when another Address field mounts, and
  one still pending is waited on again for up to 10 seconds; a refused key applies to every
  Address field until the page is reloaded, a denied request to its own field (§15, DR-189).
- **ShortAddress** — where someone comes from, as only a ZIP / postal code and a city (no street,
  state or country), for an object schema with `zip_code` and `city` properties (§15, DR-188).
  The ZIP comes first, then the city. The two inputs are labelled from the schema's property
  titles (else "ZIP / Postal code" and "City"), marked required as the schema's `required` says,
  and show their own validation errors (none with `ui:hideError`); the object's `title` heads
  them. It writes only
  `zip_code` and `city`, and leaves out an empty one — any other property already in the data
  (say, a street from a full address) is dropped on the first edit, so a schema with
  `additionalProperties: false` accepts the value; a value stored as a number is shown, and saved,
  as text. When a Google API key is configured, once the ZIP is at least 3 characters and the
  schema's `minLength`, and has stopped changing, the city input suggests the towns Google gives
  for exactly that postal code (a US ZIP+4 by its five-digit ZIP; a code Google doesn't know, or
  a partial one, suggests none; a town that can't be fetched leaves out only that town);
  suggestions for an earlier ZIP are never shown. The field's `ui:options.regionCodes` (CLDR
  codes, e.g. `['us', 'ca']`) limits the lookup to those countries, since one code can exist in
  several (95460 is a ZIP in California and a postcode in France); without it, any country's.
  The city can still be typed freely, and nothing is filled in without the registrant choosing
  it. With no key there are no suggestions. A disabled or read-only form shows the inputs disabled and looks
  nothing up. The review step (§7.2) and the admin's registration view show it as they show an
  Address: a group under its title, with a row for each of the two values.
- **LodgingRequested** — cascading select that walks the lodging tree level by level; only a
  leaf may be the final choice; tracks the chosen path; shows its validation errors (including
  those for its `id`/`choices`) under the last dropdown. The server's lodging nodes (on the
  field's uiSchema as `lodging_nodes`) carry `full`; a full option is labelled "(full)" and
  can't be chosen (DR-57). Without `full` (an older server), a node with no
  `remaining_unreserved_capacity` is full. The dropdowns form a group whose accessible name is
  the field's title (`ui:title`, else the schema's, else "Lodging"; none with `ui:label:
  false`); the title isn't shown again, since the lodging section around the picker already
  heads it. Each dropdown is labelled by its parent node's `children_title`, below the top level
  by the parent's name, so assistive technology announces what each one is, before and after a
  choice; a top-level dropdown with no `children_title` has the field's title as its accessible
  name and no visible label. When a finished choice is needed (the field is required, or its
  schema requires `id` or `choices`, as the server's lodging schema does), every dropdown is
  marked required, its label carrying the required mark; the placeholder carries no marker
  (§15, DR-118). The register endpoint refuses a choice that has filled since the form
  loaded (§5; DR-123).
- **Description** — renders schema/ui descriptions as templated markdown (via the Template
  engine and the form's `templateData`).

**Custom widgets.** The `@rjsf/mantine` base theme already provides the standard inputs —
including **Select** (enum with disabled options + value coercion), **Checkboxes** (inline +
disabled options), and text inputs with datalist-examples support — so only the genuinely
additive widgets are layered on (§15, DR-29):
- **PhoneInput** — international phone entry, Mantine-native (§15, DR-175), saved in E.164 form
  (`+12025551234`), or as the field's `emptyValue` when there's no number. A country picker
  (flag and dial code, searchable by country name, two-letter code or dial code) sits beside the
  number, which is formatted as it's typed. The selected country starts as the field's
  `ui:options.defaultCountry` (a two-letter code such as `GB`), else the US. A number without a
  leading `+` is a number in the selected country, read by that country's own rules — so
  `(202) 555-1234` in the US and `020 7946 0958` in the UK (dropping the national `0`) save as
  `+12025551234` and `+442079460958` — and that's also how a value filled in all at once, by
  browser autofill or paste, is read; a North American one that starts with `1` is read as giving
  its country code. A number dialled with the selected country's exit code (`011 44 20 7946 0958`
  in the US, `00 1 707 397 5275` in the UK) is saved as the number it dials (`+442079460958`). A
  number with `+` and a country code switches the country to match. A saved number shows in its
  own country's format and flag; a saved value not in E.164 form (`(707) 397-5275`, from an
  import) shows as a number in the field's starting country, is flagged to be entered again
  (§7.1), and is saved in E.164 form once edited. A dial code alone (`+44`) is no answer (the
  field's `emptyValue`), so a required phone number with nothing more is rejected as missing. It
  asks the browser for a whole number to autofill (`autocomplete="tel"`). Flags are the app's own
  static files, each loaded when shown. A number that isn't a possible length for its country is
  rejected by the phone-number rule (§7.1; §15, DR-174).
- **Number** — every `number` and `integer` field without a `ui:widget` of its own (rjsf's
  default `text` widget, for a number schema) (§15, DR-161). It never changes a registrant's
  answer under them: with a `minimum` of 0 or more the minus sign can't be typed, and for an
  `integer` the decimal point can't; any other value outside `minimum` / `maximum` stays as typed
  and is rejected with the field's limit message, never clamped. A saved answer those keyboard
  rules exclude (`-5`, saved before a `minimum` of 0) is shown as it is, not stripped, and
  rejected the same way. The schema's `multipleOf` is the step, and its `examples` are offered as
  suggestions. The `ui:options` events give
  number fields — `prefix`, `suffix`, `thousandSeparator`, `decimalSeparator`, `decimalScale`,
  `fixedDecimalScale`, `hideControls`, `step` — apply. Its description is templated markdown
  between the label and the control, like every custom widget's.
- **NaturalNumberInput** — a non-negative whole number (no minus sign, no decimal point) whatever
  the schema's type; otherwise the Number widget, with the schema's own `minimum` (above 0) and
  `maximum` and its `ui:options` applied, and no step controls unless they ask for them.
- **Select** — overrides the base select to show the field's description (templated markdown)
  between the label and the control, which the base widget omits. Choosing the option that's
  already chosen keeps it. An optional select can be cleared with an explicit clear control;
  a required one can't be emptied once answered. A field's `ui:options` (`allowDeselect`,
  `clearable`) override either (§15, DR-99).
- **Textarea** — overrides the base textarea to enforce `maxLength` truncation (guarding pasted
  or pre-filled overflow).
- **Checkboxes** — overrides the base checkboxes so the chosen values are saved in the order the
  schema lists its options, not the order they were ticked (§15, DR-66). Emails, reports and
  admin views then list the choices (e.g. attendance days) in a stable, meaningful order. It
  also shows the field's description (templated markdown) between the label and the
  checkboxes, which the base widget omits.

Each custom widget shows its field's label, then its description, then the control. To
assistive technology the description is the control's description (`aria-describedby`), along
with its validation error, and a group of checkboxes is named by the field's label
(`aria-labelledby`), so a screen reader reads each field's help and name (§15, DR-163).

**Templates.** The base theme's templates render field layout, errors, help and objects (§15,
DR-29). The custom templates are:
- the **Description** renderer (`DescriptionFieldTemplate`) noted above, which renders
  schema/uiSchema descriptions as templated markdown via the Template engine and the form's
  `templateData`;
- an `ErrorListTemplate` that omits errors hidden as noise (§7.1);
- **lists** (`ArrayFieldTemplate`, `ArrayFieldItemTemplate`; §15, DR-49): an array field reads
  like any other section — its title as a section heading, its description, then its items — and
  each item is in its own bordered box with its remove (×) button in the box's top-right corner.
  The add button after the items says what it adds: `ui:options.addButtonText`, else "Add"
  and the item schema's title. Items can't be reordered unless the field's `ui:options` has
  `orderable: true` (the form defaults `ui:globalOptions.orderable` to false).

### 9.2 Pricing engine (`calculatePrice`)

A pure function computes a `PricingResults` object from the registration config and current
form data. **It must produce results identical to the server's `calculate_price`** (the
server remains authoritative; this is for live UX only). The server also applies registrars'
price overrides (DR-56); those only exist on registrations already submitted, so the form never
meets one and the client engine ignores them.

The server prices a registration **as of one moment** (§15, DR-167): its `date`, and the
`event.is_open` it sees, are those of that moment, not of the save. A draft (a registration
being filled in or waiting to be paid for) is priced as of now, at the `registration` step, on
the payment page and at completion. A completed registration is priced as of its `completed_at`
(else its `created_at`) on every recalculation after (an organizer's edit, a camper, charge or
override saved), so its price doesn't move with the calendar. One an organizer adds is completed
as it's added, and priced as of then. `event.is_open` is that moment against the event's
registration dates as they are now: changing them can change a completed registration's price
on its next recalculation. `registration.created_at` stays when the form was submitted, so a rule
reading it holds from submission, while one reading `date` goes by completion. The client prices
the form as of now.

Inputs: `config.event` (`{ is_open, epayment_handling?, start?, end?, registration_start?,
registration_end? }`, each date as `{ epoch, year, month, day }`; the registration window's
`year`/`month`/`day` are its day in the event's time zone, its `epoch` the instant), `config.pricingLogic` (`{ registration: [...], camper: [...] }`),
`config.pricing` (named numeric vars), `config.dataSchema` (to find camper date properties), the
`formData`, and the applied promo code, if any (`{ code, label, scope, pricingLogic }`, §7.1).
The e-payment handling fee isn't part of the price: it's charged on each invoice paid online
(§9.7; §15, DR-88).

Algorithm:
1. Build a logic context `data = { event, registration: { ...formData, registration_type,
   created_at: {epoch,day,month,year}, custom_charges: [] }, pricing, date }` (a registration
   being registered has no charges of its own). `date` is now, and so is
   `created_at` (the registration isn't saved yet); their `year`/`month`/`day` are the day in
   UTC, as the server's are, not in the browser's time zone (§15, DR-128).
2. Identify camper date properties (schema properties with `type: string, format: date`) so
   they can be converted from `"YYYY-MM-DD"` to `{ year, month, day }` for logic evaluation.
3. **Registration-level:** for each `{ var, exp }` component, evaluate `exp` with json-logic
   against `data` and round the value as money (below; a boolean counts as 1 or 0, and any other
   non-number is kept as it is), store it in `results[var]` (NaN → 0), and feed it back into
   `data[var]` so later components can reference it.
4. **Camper-level:** for each camper, set `data.camper = { ...camper, index, custom_charges:
   [] }` (converting its date props; a camper being registered has no custom charges), then for
   each `{ var, exp }` component evaluate and store per-camper results, as they are, and feed
   every result, a number or not, back into `data[var]`. When the value is numeric/boolean,
   **accumulate** it into the registration-level `results[var]` (a running total across
   campers, rounded as money after each camper). A camper's
   `total` below 0 is 0, both in its breakdown and in what it adds to `results.total`. Append
   the per-camper breakdown to `results.campers[]`. Once every camper is in, a `results.total`
   below 0 is 0 (§15, DR-68); only that sum is floored, not the registration-level `total`
   component on its own, so a registration-level credit still comes off the campers' totals.
5. **Promo code** (only when one is applied; §15, DR-67): its `pricingLogic` works out a
   discount, as a positive amount, after every other line. A result that isn't a number, or is
   negative, is 0; the discount never takes a total below 0.
   - `registration` scope: evaluated once against `data` without `camper`, with every
     registration-level result fed in (camper lines as their sums across campers, and
     `total`); capped at `results.total`.
   - `camper` scope: evaluated for each camper against `data` with that camper's `camper` (as
     in step 4) and that camper's own results fed in; capped at that camper's `total` (when it
     has a numeric one) and at what's left of `results.total`. Each camper's discount is stored
     as `promo: -discount` in its breakdown and taken off its `total`.
   The discount (for `camper` scope, the sum) is stored as `results.promo = -discount` and
   taken off `results.total`. Each discount, and each total it comes off, is rounded as money.
6. **The registration's own custom charges** (server only: a registration being registered has
   none, so the client never meets one; §15, DR-170): when a saved registration has any (a
   cancellation fee, say), their sum, rounded as money, is stored as
   `results.registration_charges` and added to `results.total` after the promo code, so the code
   doesn't discount them; a total below 0 is then 0. The logic sees them as
   `registration.custom_charges` (as camper logic sees `camper.custom_charges`) and mustn't add
   them to its own lines too. A registration without any has no such line and prices as before.

**Rounding money:** to the cent, a half cent up (away from zero), going by the amount as
written in its shortest decimal form, not the binary float under it: 2.675 rounds to 2.68. The
server's `money_fmt` and the client's `roundMoney` both work this way; `toFixed` and
`Math.round(x * 100) / 100` don't, and aren't used for amounts the two sides compare.

`PricingResults` is an open object (`total`, named subtotals, etc.) plus `campers: [...]` and
optional `promo` and `registration_charges`. Pricing rules work in whole dollars by convention.

> **TODO (future):** `calculatePrice` (client, `json-logic-js`) and `calculate_price` (server,
> `json-logic-qubit`) are a dual implementation kept in lockstep by tests (DR-14). Keep
> json-logic for now, but explore removing the parity risk entirely in the future — see §13.C.

### 9.3 Templating engine

Two engines render templates: **Handlebars in the client** (below) and **Jinja on the server**
(*Server-rendered Jinja*, at the end of this section).

Client-side, a two-stage rendering is used for descriptions, pre-submit content,
and Handlebars reports:

1. **Handlebars** compiles the template with the provided variables and custom helpers, then
2. a **markdown → HTML** pipeline (`remark-parse` → `remark-gfm` → `remark-rehype` with raw
   HTML allowed → `rehype-raw` → **`rehype-sanitize`** (extended to permit `class` — only
   `page-break` and `no-break` — and `style` on `div`/`span`) → a step that keeps only harmless
   CSS in each `style` → a step that puts each
   table in a box of its own (a `div` with the class
   `md-table-scroll`; a table inside another's cell scrolls with that one) → `rehype-external-links` (external links open in a new tab) →
   `rehype-stringify`).

A table wider than the column it sits in — an event's rates, on a phone — scrolls sideways
within its box, so templated text never makes the page wider than the screen (§15, DR-114).
While a box scrolls, it takes keyboard focus as a group named "Table, scrolls sideways" (a group,
not a landmark region, since a page can hold several), so the keyboard can scroll it in every
browser (Safari doesn't make a scrolling box focusable on its own); a box whose table fits takes
no focus and adds no tab stop. It is checked again whenever the box or its table changes size,
except that a box with focus keeps it.
In an area that already scrolls both ways and is at most about a window tall — a report's output
(§8.7), the expanded template editor's preview (§9.6) — tables scroll with the rest of it
instead, and in print no table is cut off at its box's edge.

A `style` keeps only these properties: `color`, `background-color`, `font-size`, `font-style`,
`font-variant`, `font-weight`, `text-align`, `text-decoration` and `text-transform`. A value
holds only words, numbers, units, `#` colors and the color functions `rgb()`, `rgba()`, `hsl()`
and `hsla()` — no quotes, slashes, backslashes, `!important` or other functions (`url()` among
them). Two properties are narrower still, since their size can reach past their text:
`font-size` is an absolute keyword (`xx-small` … `xxx-large`) or a size of at most `72px` or
`4rem` — no viewport units, and none relative to the parent (`em`, `%`, `smaller`, `larger`),
which nesting would multiply; `text-decoration` holds only keywords (`underline`,
`line-through`, `wavy` and the like) and colors, so no thickness. Any other declaration is
dropped, and a `style` left empty is removed. A `class` keeps
only the print classes `page-break` and `no-break` (§8.7); any other class — the app's own
stylesheets, Mantine's among them, have classes that fix a box over the whole page — is dropped.
So templated text can change how its words look but can't position, size or move a box over the
page around it (§15, DR-132).

Output is inserted via `dangerouslySetInnerHTML`; sanitization is mandatory. Rendering errors
are caught and shown as text (in a `<pre>`), never as HTML — an error quotes the template —
rather than crashing.

**Custom Handlebars helpers** (must be preserved): lookups (`getLodgingValue`,
`getRegistrationValue`, `getCamperValue`), array ops (`count`, `filter` with comparison
operators, `eachsort`, `eachrsort`, `eachLookupSort`), comparisons (`compare`, `lt`, `gt`),
math (`sum`, `subtract`, `abs`), and `or`. Template Help (below) documents them, each with an
example and its result.

**Server-rendered Jinja.** Reports with Camphoric variables (§8.7) and Jinja emails (§8.3,
§8.4, §8.9) render on the server, in Jinja, against a model of the event that the server builds
(§15, DR-35):

- **Variables** — each kind of template (a *context*) has its own root variables; a report gets
  `event`, `registrations`, `incomplete_registrations`, `campers`, `payments`, `invoices`,
  `lodging` (the root), `lodgings`, `registration_types`, `custom_charge_types`, `invitations`,
  `today` and `now`. `registrations`, `campers`, `payments` and `invoices` are those of
  completed registrations;
  `incomplete_registrations` are those sent but never finished: submitted drafts (§15, DR-140),
  whose `id` and campers' `id`s are text rather than numbers and which have no payments or
  invoices. The server deletes them once they've had no activity in the retention period (30
  days by default; §15, DR-76, DR-139). A form still being filled in isn't in any template. A
  registration's `completed` is true, and a submitted draft's false (§15, DR-141). A
  confirmation email — and the confirmation page — gets the one registration it's for
  (`registration`, its `campers`, `pricing`, `invoice`, and `initial_payment` for older
  templates) and `event`; an invitation email gets `invitation`, `registration_type` and
  `event`; a group email's copy gets its recipient's registration or
  camper and `recipient` (§8.9). An organization's multi-event report gets the included events,
  each with its own report variables and figures, and the people across them (§8.12; §15,
  DR-181).
  A registration's `custom_charges` are its own (a cancellation fee, `name` `cancellation_fee`,
  say; §15, DR-170), each camper's its own; a charge's `camper` is none for the registration's.
  Relationships are resolved: `camper.registration`, `camper.lodging.full_name`,
  `registration.campers`, `lodging.all_campers`, `event.nights`, and so on. Money is a
  two-place decimal; dates and datetimes are real dates (datetimes in the server's configured
  template time zone).
- **The variable spec** — the describe endpoint (§5) publishes every context's variables, every
  type's fields (with docs and examples, including the event's own form questions and pricing),
  and the filters, tests and tags. It is the single source for the editor's autocomplete and
  hover (§9.6) and for help.
- **Methods of values** — the values are plain Python data, so templates can call their
  read-only methods (`registrant_email.split('@')`, `balance.is_zero()`,
  `camper.attributes.get('nickname')`). The variable spec lists a useful selection for text,
  numbers, money, dates, dicts and lists; Camphoric objects, form answers and pricing results
  are dicts and have the dict methods (§15, DR-86). Written with a dot, a method comes before a
  key of the same name: for a form question named `items`, `camper.attributes.items` is the
  method and `camper.attributes['items']` the answer.
- **Read-only** — templates can't change Camphoric objects (no `.update()`/`.append()` on them),
  but can build their own lists and dicts (`{% set rows = [] %}`, `namespace`, `merge`).
- **Sandboxed, with limits** — templates run in Jinja's sandbox (no Python internals, no model
  methods), with a render time limit and an output-size cap (§15, DR-37). Legacy reports also
  render sandboxed, with the report time limit. The time limit is checked at every call, loop turn
  and branch of the template and of the filters it uses, in whichever thread renders it (§15,
  DR-111).
- **CSV cells can't run as formulas** — a cell whose text starts with `=`, `+`, `-`, `@`, a tab
  or a carriage return (or with these after a byte-order mark) gets a `'` in front, so a form
  answer opens as text in a spreadsheet; a signed number a spreadsheet reads as one — plain, a
  percentage, or with currency signs before or after (`-25`, `-10%`, `-25 €`, the `money`
  filter's `-$25.00`) — is left alone. The `csv` and `csv_row` filters do this for each value, and every CSV report's output —
  `server` and legacy, the rendered report and the editor's preview alike — is checked again
  cell by cell, so a value the template wrote without the filters (`{{ name }}`, or
  `"{{ name }}"` in its own quotes) is covered too. Only those cells change (§15, DR-165).
- **Diagnostics** — a render never fails with a traceback: syntax errors, undefined values,
  sandbox refusals, timeouts and the output cap come back as `TemplateDiagnostic`s (§5) with
  their line (and column where known). Using a field that a Camphoric type doesn't have (a typo
  such as `camper.frist_name`) renders blank and is reported as a warning, and so is printing a
  method instead of calling it (`{{ event.start.isoformat }}`, or `camper.attributes.items` for
  a question named `items`), with a message that says which. Rendering against an event, so is
  reading a key the event's own data doesn't define (§15, DR-162): a pricing line that isn't in
  its pricing logic (`camper.pricing.badge`; the server's own `promo`, `total` and `overridden`
  are always defined), an `event.pricing` variable it doesn't set, or a form question or admin
  attribute that no schema of the event has — its own forms, or a registration type's with its
  overrides merged in, every conditional branch included
  (`camper.admin_attributes.meal_assignment`) — with a
  message naming the dict and the key (`camper.pricing has no field 'badge'`). A question the
  event does ask, left unanswered, renders blank without a warning; and a form or object whose
  schema lists no questions, or allows keys it doesn't list (`additionalProperties` or
  `patternProperties`, in the schema or any of its branches), isn't checked. The read-only
  refusal's message points authors to the *Computed values* guide, so that topic keeps its
  title.

**Template Help.** Template authors get in-app help in two places: beside the template editor
(§9.6), and on a standalone page (`…/template-help`, §4) reachable from the admin navigation
and linked from the editor's help. Both offer, for one kind of template:

- **Variables** — the context's variables, then every type reachable from them (nearest first),
  then the Python value types those variables have (text, money, dates, `dict`, `list` …) with
  their methods; each field with its type, description, example, allowed values and whether it
  may be empty. Types link to their own entry (in `list<T>`, `list` and `T` each link to
  theirs); a type with a `base` says it also has that type's methods; the event's own types
  (its form questions and pricing) are marked as such. Generated entirely from the variable
  spec (§5; §15, DR-36, DR-86).
- **Filters, tests and tags** — each with its signature, description and example; Camphoric's
  own filters are listed first.
- **Markdown** — the GitHub-flavored Markdown that emails, the confirmation page and Markdown
  reports are written in: paragraphs and line breaks (a single line break is joined unless the
  line ends with `\` or two spaces), headings, emphasis, lists, links, images, tables (with
  `md_cell` for values in cells), dividing lines, quotes, code, escaping, and HTML (allowed in
  sanitized form on pages, dropped from emails). Each construct has an example and, except
  images, its rendered result; an opening line says how the chosen kind of template's output is
  used (an email's body becomes its HTML and is sent as is as its plain text).
- **Search** across the variables, the filters, tests and tags, and the Markdown reference, by
  name, title, type, description or example; a type whose name matches is shown whole.
- **Guides** — short topics: Jinja basics; loops, sorting and grouping; computed values (own
  lists and dicts, `merge`, `namespace`, macros); money, dates and CSV; lodging; printing
  (the page-break classes and a report's own print styles, §8.7); common errors
  (including the printed-method warnings above);
  moving from legacy reports (a mapping from the bundle's lookups to the linked variables);
  moving emails from Mustache (a mapping of each email's variables); and the Handlebars helpers
  (from the helpers' own help text).

Beside the editor, choosing a variable, field, filter, test, tag or Markdown example inserts it
at the cursor (`name`, `.field` or `['key']`, `| filter`, `is test`, a tag snippet, or the
example). The standalone page
lets the admin choose the kind of template, keeps its state in the URL (§4), and offers
**Download sample variables**: the chosen context's variables rendered as JSON from the event's
real data through the preview endpoint (§5), using the template
`{{ dict(<root>=<root>, <list root>=<list root>[:3], …) | dump(2) }}` — lists cut to their first
three items, Camphoric objects two levels deep with deeper links as `{"$ref": "type:id"}`.

### 9.4 Search

Smaller admin lists use `match-sorter` for client-side filtering and ranking (case-insensitive;
predictable starts-with → word-starts-with → contains → acronym → fuzzy ordering; empty queries
show the first N — typically 10 — records), over entity-appropriate fields. Data-heavy lists
(registrations, campers, invitations) instead use the data-table filtering in §8.2 — column and
global filters via `@tanstack/match-sorter-utils`, run client-side over the full per-event
dataset (small enough at this scale — DR-25; see also §15, DR-19, DR-20).

### 9.5 Admin vs. registrant form mode

The same JSON Schemas drive public and admin forms, but admin editing uses a transformed UI
schema that strips registrant-only constraints (e.g. removes `enumDisabled` so admins can pick
otherwise-disabled options) and includes shared schema `definitions`. A V2 must keep a single
schema source of truth and derive the admin UI from it.

### 9.6 Shared UI capabilities

The app needs the following shared building blocks. They're named here by **capability**, not by
component — realize them with Mantine primitives (or otherwise) as you see fit.

- **Focused/dialog surface** — a modal-or-equivalent for create/edit/confirm flows, including a
  confirmation step for destructive actions and a busy/disabled state while saving.
- **Loading indicator** — inline and full-surface variants.
- **Code/JSON editor** — a single **Monaco**-based editor for all JSON/template/schema editing
  (report templates, raw event schemas, admin/plugin config), with JSON-schema validation where
  applicable. V2 standardizes on Monaco (drops `vanilla-jsoneditor`; see §15, DR-8). Monaco and its
  web workers are bundled with the app and served with the rest of the static build; nothing is
  loaded from a CDN at runtime. Only what the admin uses is included: the editor's features,
  JSON (validated in its worker), highlighting for the legacy report formats (Handlebars,
  Markdown, HTML), and the template editor's own Jinja language (§15, DR-58).
- **Template editor** — the Monaco editor specialised for server-rendered Jinja (§9.3), used
  wherever such a template is written (server-source reports, §8.7). Given the event and the
  template's context, it provides (§15, DR-36):
  - **Jinja highlighting** — delimiters, comments, tags, filters, strings, numbers — with
    `{{ }}`, `{% %}` and `{# #}` auto-closed.
  - **Autocomplete from the variable spec** (§5) inside `{{ }}`/`{% %}`: the context's
    variables and globals; after `.`, the fields of the expression's type, then the methods it
    inherits from its `base` (a camper's `get`, `items` …), and for a list the methods of `list`
    — following chains (`campers[0].registration.`), keys (`['key']`, and `.get('key')`), method
    calls (by their result type, e.g. `name.split(' ')` → `list<string>`), loop and assignment
    variables (`{% for %}` with `loop`, `{% set %}`, `{% with %}`, macro parameters), and list
    filters (`| first`, `| sort`, `| selectattr`, `| map(attribute=…)`); after `|`, filters;
    after `is`, tests; after `{%`, tag snippets. A `.name` resolves to the base type's method
    before a key of the same name, as Jinja does; `['name']` to the key. Each suggestion shows
    its type and its doc/example. Keys that aren't identifiers are inserted as `['key']`;
    methods are inserted with parentheses. The event's own form questions sort first, inherited
    methods last.
  - **Hover docs** — the type, doc and example of the variable, field, filter, test or tag
    under the pointer.
  - **Live preview** — the unsaved text is rendered by the preview endpoint (§5), debounced,
    with the previous result kept on screen while the next renders. The output is shown in its
    format (CSV table, sanitized markdown, sandboxed HTML, text, or an email's subject and
    body), with the sample record it was rendered for and the render time, and a notice when
    it was cut off.
  - **Problems** — the preview's diagnostics are listed (errors first) and underlined in the
    text at their line/column; choosing one moves the cursor to it.
  - **Help** — Template Help for the editor's context (§9.3) can be opened alongside the editor
    without blocking it, inserts entries at the cursor, and links to the standalone help page.
  - **Room to write** — the preview can be hidden so the text gets the editor's full width; its
    problems stay underlined and their count stays visible. The editor can also be expanded to
    fill the screen, with the preview (which can still be hidden) and help, and edits made there
    are the same unsaved text the page holds. Escape in the expanded view belongs to the editor
    (dismissing suggestions), not to closing it (§15, DR-73).

  Several template editors can be open at once, each with its own context.
- **Unsaved changes** — where a template is edited (Home, §8.3; a registration type's
  invitation email, §8.4; a report, §8.7; a group email, §8.9), leaving with changes not yet saved asks first, warning that the changes will be lost,
  and offers to keep editing or discard them. Leaving is any navigation — a link, back or
  forward, a change of the URL-addressable state that closes the editor (choosing another
  report, closing a group email's editor) — as well as reloading or closing the tab (the
  browser's own prompt), and the page's own ways of dropping the edits: Cancel, closing the
  dialog, starting a new report. Saving, leaving an editor whose text is unchanged, and opening
  or closing Users over the page (§8.10, which leaves the page as it is) don't ask. Any field of
  the form counts as a change — on Home, every setting it saves, not only its two templates; a
  value changed and changed back doesn't count (§15, DR-79, DR-85).
- **Form actions** — on every admin screen or dialog where something is edited and saved (an
  event's settings, a registration, a camper, a report, a user …), the form's actions (Save, and
  any Cancel, Close or Delete) can be reached at any scroll position: while the form is on
  screen, Save is visible without scrolling to its end, whether the page or the dialog is what
  scrolls. They don't cover the field being edited, on a phone included: at the end of the
  form they sit after its last field, and a field moved to with the keyboard is brought into
  view clear of them. Where the screen tells whether its edits are unsaved (Home, validation
  messages, a report, a group email), the actions say so. They follow the read-only state
  (§15, DR-51): a Reporter sees only what they can use, such as Close, and none where there's
  nothing. The unsaved-changes prompt above applies to Cancel and Close as before. All the
  screens share one realization of this, so they behave alike (§15, DR-102).
- **Way back** — a screen that offers a way back up to where it was reached from (the event
  chooser back to organization selection, the Event Admin back to event selection) puts it in the
  app header, at the far left, immediately before the "Camphoric Admin" title, as a back-arrow
  icon button whose accessible name says where it goes ("Back to event selection"). It isn't
  repeated in the page body. Every new way back follows this placement (§15, DR-82).
- **Light or dark mode** — every page, public and admin, offers a choice of **Light**, **Dark** or
  **System** (follow the operating system, §10), reached from the top right of the page. System
  is the default; the current choice is shown. The choice applies at once, is remembered in this
  browser (not with the account, so it works the same signed in or not), and carries to the
  browser's other open tabs; choosing System goes back to following the operating system
  (§15, DR-101).
- **Error boundary** — isolates failures in risky subtrees (the registration form, invitation
  context, report rendering); shows detail in dev, fails quietly in prod. (This one *is*
  architectural, not just visual.)
- **Object/JSON viewer** — read-only rendering of arbitrary objects, for the raw-record aids.
- **Inputs** — labeled text/number/textarea, a money input, and an editor for a freely editable
  set of key/value pairs.
- **Registration chrome** — the live price total, the per-step page framing, and the
  closed-registration / invitation context described in §7.

### 9.7 Invoices, payments and balance

Money a registration owes, pays and gets back is kept in **invoices** and **payments**, on the
server (§15, DR-87). The developer guide `doc/payments.md` walks through it with diagrams; this
section is the contract.

- **A registration's states.** *Draft*: the form is being filled in, and then, once *submitted*,
  sent but with no payment button pressed; it isn't a registration yet, holds no lodging, and is
  deleted after the retention period without activity (§15, DR-76, DR-139, DR-140); a submitted
  draft is filled in again when a registrant sent back because a camper's lodging filled up changes
  the answers (§15, DR-142). *Completed*: a
  payment button was pressed — Pay by check, PayPal or Card, or Finish registration when nothing
  is owed (§15, DR-91). From then on it's in every admin list, unpaid until a payment arrives.
- **Invoice.** A request for one chunk of the balance: `amount` toward the registration, plus
  `handling` — the e-payment handling fee, added only when it's paid online. Every payment
  belongs to exactly one invoice, and an invoice holds any number of payments and refunds.
  Its `origin` says where it came from (informational only):

  | Origin | Made by | When | Typical description | Special behavior |
  |---|---|---|---|---|
  | `registration` | the payment step | the registrant pressed a payment button for an option that asks for money (at most one per registration) | the option's title ("50% Deposit") | rewritten by the payment step while nothing is paid on it and no organizer has changed it (a changed option or method; §15, DR-105); templates call it `registration.invoice` |
  | `payment_received` | recording a payment | a payment recorded with no invoice that has money due, or "on its own" | "Payment received" ("Refund given" for a refund converted from before invoices) | its amount always equals what its live payments net to, so it never shows money owed; cancelled when its payments are deleted, reopened on restore |
  | `admin` | a registrar | made by hand, for an amount or the balance no invoice asks for yet (§15, DR-96) | what the registrar types ("Registration balance") | none |
  | `migrated` | the conversion to invoices | an old handling fee with nowhere else to go | "Electronic payment handling" | amount 0, only `handling` |

- **Status** is worked out from the invoice and its live payments, never stored: `cancelled`;
  `overpaid` (paid more than its total); `paid`; `partially_paid`; `open`.
- **The ledger.** `total_owed` = the priced `total` (which includes the registration's own custom
  charges, such as a cancellation fee; §9.2) + the `handling` of the invoices that aren't
  cancelled. `total_paid` = the live payments, refunds subtracted. `balance` = `total_owed −
  total_paid`; negative means a refund is due. `uninvoiced_balance` = the balance no open or
  partially paid invoice asks for yet (never below 0). Templates (`registration.total_owed`,
  `total_paid`, `balance`) and the API agree.
- **Where a payment goes.** Recorded with an invoice, on it (same registration, not cancelled).
  Without one, on the registration's oldest invoice that still has money due; with none, on a
  new `payment_received` invoice for exactly it. A registrar's payment never adds a fee.
- **Payment types** (§15, DR-13, DR-164, DR-176). The built-in types are Check, PayPal, Card and
  Cash. PayPal and Card are the online types, paid through PayPal and offered only while the
  event's `paypal_enabled` is on; Check and Cash are open to every event. An event may add its own
  offline types in `payment_types`, each a `value` (what a payment stores) and a `label` (how
  it's shown): values are trimmed, distinct ignoring case, at most 255 characters, and never a
  built-in type's value in any case — the events API refuses the list (400 on `payment_types`)
  otherwise. The event's own types are recorded by hand only: they never start a PayPal order
  and are never offered during registration, whose payment step keeps to Check, PayPal and Card.
  - `payment_type_choices` (read-only) lists, in order, Check, PayPal and Card (while
    `paypal_enabled`), Cash, then the event's own types, each `{ value, label, online }`.
  - A payment's `payment_type` must be a built-in type or one of its event's own, matched
    exactly; anything else is refused (400 on `payment_type`). A type the event has since
    dropped stays where it's already used: a payment keeps it through an edit, and a refund of
    such a payment may be recorded as it. The client offers the refunded payment's type among
    the refund's choices for that reason.
  - An invoice's `payment_type` (how the payer chose to pay it) follows the same values: a
    "Payment received" invoice takes its payment's type.
  - The client shows the built-in types by name (Check, PayPal, Card, Cash), the event's own
    by their labels, and a type the event no longer defines as the value its payments stored.
  - Voucher is not built in. An event that recorded Voucher payments or invoices before Cash
    became built in has it as one of its own types, value `Voucher` and label "Discount or Gifted
    Credit", so those payments keep their type and are shown by that label; any other event may
    add it. An import that lists the event's own `payment_types` replaces them, so an event
    module for such an event that lists its own types lists the Voucher type among them. When
    Cash became built in, payments and invoices stored as `cash` in any case were stored as
    `Cash`, and the event's own Cash types were removed (§15, DR-176).
- **Payment options** (#675; §15, DR-89): the event's deposit choices (`registration_deposit_schema`,
  `oneOf` of `{ const, title }` or `enum` + `enumNames`, each const the JSON of `{ name, logic }`)
  are evaluated on the server against the registration's stored pricing results — a result that
  isn't a number is the total, and it's kept within 0 and the total. With no choices there's one
  "Full payment" option. Each option's `handling` is the fee on its amount when the event takes
  payments online.
- **The handling fee** (§15, DR-88) is the event's `epayment_handling` percent of the invoice's
  amount still due, to the cent, a half cent up, added to the invoice when it's paid online —
  never part of the price. Paying by check adds none; a deposit paid online carries a fee on the
  deposit only. Registrars and Admins can change it on the invoice.
- **PayPal** (§15, DR-90). The server creates each order — for the invoice's amount due plus
  the fee, with one item "Total for Invoice #{id} for {Event Name}", `reference_id` the
  registration's uuid and `custom_id` `invoice:{id}` — and keeps it as the invoice's pending
  order; nothing is owed for it until it's captured. On approval it fetches the order, checks it
  belongs to the invoice, and captures it only if it's still for what the invoice asks now.
  Each order asks PayPal for immediate payment (`payee_preferred: IMMEDIATE_PAYMENT_REQUIRED`),
  so PayPal doesn't offer funding that leaves the capture pending, such as an eCheck (§15,
  DR-133). A capture is a payment only once PayPal has completed it (capture status
  `COMPLETED`; or since refunded, `PARTIALLY_REFUNDED` or `REFUNDED`): it's recorded with
  PayPal's capture id as `paypal_transaction_id` (unique); an order found already captured is
  recorded (or returned) rather than captured again. Outcomes that don't record a payment:
  *amount changed* and *declined* (no money taken, including a capture PayPal declined or
  failed), *pending* (below), and *unknown*
  (PayPal's answer was lost, or PayPal captured but recording the payment failed; money may have
  moved) — the order stays pending, and a **PayPal problem email** goes to the event's
  `confirmation_email_from`: what happened, who (registration, registrant, campers, an admin
  link when `CAMPHORIC_PUBLIC_URL` is set), what for (invoice, amounts, payment type), PayPal's
  references and error, what the registrant was told, and what to do ("Check PayPal order").
  It's sent once per order and always logged. A capture is committed before anything else the
  payment step does, so a later error can't undo it. A capture whose outcome isn't
  known — the answer was lost, or the server stopped before recording it — is asked about by
  the worker 15 minutes after it started; PayPal's capture is then recorded as a payment noted
  "Recorded by the worker checking PayPal" ("Check PayPal order" settles it too). Until that
  outcome is known (for up to a day), the invoice takes no new PayPal order and the payment step
  refuses paying by check (409 `not_payable`), the payer is asked not to pay again, and the
  invoice is held as for a pending capture (below): no payment recorded by hand, no change to its
  amount or handling, no cancel or delete (409).
- **A pending capture** (§15, DR-133). When PayPal captures an order but says the capture is
  `PENDING` (its review, or the payee's receiving settings; the money isn't the event's yet, and
  PayPal may still deny it), nothing is recorded: the order stays the invoice's pending order,
  the invoice says how the payer chose to pay, and the registrant is told their payment is
  processing and not to pay again (the payment step and the pay page). Until it's settled the
  invoice is held: it takes no other payment — no new PayPal order (one PayPal was making as
  the capture went pending, in another tab, say, isn't kept: 409 `not_payable`), the payment step refuses
  paying by check (409 `not_payable`), and a payment recorded by hand can't go on it (409; one
  recorded without an invoice passes it over) — its amount and handling fee don't change (409),
  and neither it nor its registration can be deleted, nor it cancelled (409; the admin offers
  none of these), since the payment may yet be recorded on it; the admin shows the invoice's
  PayPal payment as processing, the registrations list says PayPal is processing it (not that
  the online payment didn't go through), and "Check PayPal order" asks about the held capture's
  order. The worker asks PayPal about it every half hour, for 30 days from
  the capture (a PayPal error waits the half hour too): once PayPal has completed it, it's
  recorded ("Recorded by the worker checking PayPal"), with the handling fee its order added,
  kept on the invoice when the order was made — whatever the event's percent, or what's due, has
  become since (for an order made before that was kept, the fee is found from the captured
  amount, which is what was due then plus its fee); if
  PayPal declined it instead, nothing is recorded, the invoice takes payments again
  (the order stays pending for "Check PayPal order", which clears it), and the event gets a PayPal
  problem email saying the payment didn't go through and to let the registrant know. The same
  email goes when PayPal no longer finds the order as the invoice's (it no longer knows it, or it
  isn't this invoice's), which settles it the same way. "Check PayPal order" does the same at once
  (without the email; for an order PayPal no longer finds as the invoice's it answers the error,
  400 `mismatch`, and releases the invoice). None of these emails goes when "Check PayPal order"
  settled the capture, or began another watch, while the worker was asking PayPal. A capture
  still pending after the 30 days is asked about once more, reported in a PayPal problem email
  (with PayPal's error, when it couldn't be asked), and then no longer asked about — but it stays
  held, its
  order still the invoice's pending order, since PayPal may yet complete it: the admin says it's
  no longer asked about, and a registrar settles it in PayPal (some pending payments need the
  payee to accept or refuse them there) and presses "Check PayPal order", which records it,
  clears it, or — still pending — starts another 30 days (whose end is reported again). Repeating
  the capture of an order PayPal is processing answers `pending` again without asking PayPal or
  disturbing the watch, even when the repeat read the invoice before the first marked it pending.
  Templates see `invoice.payment_processing`, so a confirmation can say the payment is processing
  rather than due. A capture PayPal completes and later reverses (a chargeback) isn't noticed
  automatically: that needs PayPal's webhooks, which the server doesn't take.
- **The pay page** (#670, #623; §15, DR-95). Every invoice has an unguessable link code and a
  public page at `/invoices/{code}` (its `pay_url`). Anyone with the link sees the event's name,
  the invoice — number, description, memo, due date, amount, handling, paid and due, and its
  status — and the campers as first name and last initial; never its notes or the registrant's
  email. While money is due on it, it isn't cancelled and the event takes payments online, the
  page offers PayPal's buttons for the amount due plus the handling fee (none when the invoice
  already carries one); the server creates and captures the order as on the payment step, with
  the same outcomes. So an invoice first meant for a check can be paid online, adding the fee
  only then; if PayPal's script can't load, the page says so, as on the payment step. Otherwise
  the page says the invoice is paid, cancelled, or can't be paid online; when PayPal is still
  processing a payment on it, it says so and offers no other payment; and when a PayPal order on
  it hasn't been confirmed, it asks the payer not to pay again.
- **Refunds** (§15, DR-94) are payments with a negative `amount` on the refunded payment's
  invoice (`refund_of`), never more than is left of it. A PayPal or card payment is refunded
  through PayPal's refund API on its capture, offered until its `paypal_refund_until` (§15,
  DR-172; after that, money goes back another way and the refund is recorded by hand), with a request
  id made once for each payment refunded from while the refund dialog is open, so a retry
  refunds once, even for a changed amount; the refund's id is its `paypal_transaction_id`, and
  it keeps the request id as `refund_request_id`. A retry of a refund already recorded gets that refund back, or is
  refused for another amount; otherwise the refund is recorded for the amount PayPal says it
  refunded (§15, DR-122) — unless PayPal's reply is a refund of another capture, or for more than
  is left of the payment, which isn't recorded. Those, a lost answer, and a refund PayPal made
  that couldn't be recorded send the PayPal problem email. After a lost answer or a refund that
  couldn't be recorded, the registrar is told to try again from the same dialog, which repeats
  the request, so PayPal refunds at most once and it's recorded once (recorded by hand, it would
  be counted again by that retry); the email asks the event to have whoever made the refund do
  that, and to record it by hand only if that dialog was closed. A reply that can't be this
  payment's refund is reported with advice not to retry but to check PayPal and put the ledger
  right, even when an earlier email about the same request went out. Others are recorded by
  hand. A refunded payment can't be deleted.
- **Editing a payment** can't contradict what already happened to it: its amount can't go below
  what its refunds gave back, its refunds stay with it and on its invoice, and a payment or
  refund PayPal recorded keeps PayPal's amount and stays a PayPal or card payment (so the ledger
  agrees with PayPal and the payment stays refundable through it). A deleted refund is restored
  only while its payment isn't deleted and there's enough left of it. Recording, editing or
  restoring a refund waits for a refund of the same payment through PayPal that's underway, so
  the two can't give back more than was paid.
- **Cancel and delete.** Registrars and Admins cancel and reopen invoices; one that still holds
  money can't be cancelled. Only Admins delete a payment or an invoice (§15, DR-93): not a
  refunded payment, nor an invoice anything was ever paid on, nor a registration's own invoice,
  which is cancelled instead (§15, DR-105). An invoice PayPal may yet record a payment on — one
  PayPal is processing a payment on, or whose capture hasn't settled — is neither cancelled nor
  deleted until that's settled (§15, DR-133).
- **Confirmation email timing** (§15, DR-91): sent when the payment flow reaches a result, or by
  the worker 30 minutes after completion when nothing did — waiting, though, while a PayPal
  capture's outcome isn't known (but not for one PayPal says is pending, which may take days;
  §15, DR-133), so it says what was paid, and while the invoice (not cancelled)
  has a PayPal order pending from the last three hours, since the payer may still approve it
  (§15, DR-121); once (`confirmation_sent_at`, and its dedupe key). The payment steps'
  `emailError` is true when the confirmation couldn't be queued; one marked sent with nothing
  queued and no problem reported was dealt with some other way (sent before the outbox, added by
  an organizer, or settled by migration 0090) and reports none (§15, DR-141).

### 9.8 Concurrent editing

Several admins may work on an event at once. A save never overwrites a change the person saving
hasn't seen (§15, DR-109).

- **An edit starts from a version.** An edit remembers the record's fields and `version` as it
  started (or as the form was opened again), and its save sends that version as `If-Match` with
  only the fields the user changed (§5, *Versions*). A save with nothing changed sends nothing.
  What the user types while a save is on its way stays in the form.
- **Edits survive refetches.** An edit shows the record as it is until the user changes
  something; from then on it keeps the user's edits whatever is refetched. When someone else
  saves the record meanwhile, the edit says so and offers to drop the user's changes for the
  record as it is now.
- **A refused save asks — when it matters.** When the server refuses a save (412) but the other
  person changed none of the fields the edit covers, the edit moves to their version and is saved
  again without asking; when their version already holds just the user's changes, it counts as
  saved. Otherwise the user sees what they
  changed, what the other person changed, and what both changed — compared field by field, and
  key by key inside objects such as `attributes` (arrays are compared whole). Leaving without
  choosing isn't offered; the user either:
  - puts their changes on top: what only the other person changed keeps their value, what only
    the user changed keeps the user's, and where both changed the same thing the user's wins;
    the result is saved from the new version (asking again if it moved on once more); or
  - drops their changes and takes the record as it is now.
- **Where it applies.** Every admin edit and delete of a record: registrations, campers, the
  event's configuration, schemas and validation messages, registration types and their
  invitation emails, the confirmation and invoice emails, group email templates, promo codes,
  custom charge types, lodging, invoices (with cancel and reopen), payments, pricing overrides,
  custom charges, reports, email accounts and unsubscribes, invitations and organizations. A promo
  code, custom charge type or email account form that's refused closes, and says to open it again to see the other person's
  version; elsewhere the user resolves the conflict in place. Moving a camper to other lodging
  and reordering a registration's campers send no version: each is an instruction about the
  record as shown that writes only those fields, so it can't undo anyone's other edits.
- **Who else is editing (§15, DR-110).** Registrations, campers, the event's configuration (Home
  and Settings), registration types, promo codes, custom charge types, lodging, reports and group
  email templates show who else is editing them:
  - While an edit has unsaved changes — for the event, any of Home's or Settings' forms (its
    details, confirmation and invoice emails, validation messages and registration form;
    registration types, promo codes and custom charge types are records of their own, and the
    organization's email
    accounts aren't held) — the user holds the record's edit lease, renewed every half minute; saving or dropping the
    changes, closing the record or the page gives it up. A lease not renewed for 90 seconds
    lapses, so one left by a closed laptop doesn't linger.
  - Opening a record someone else holds says who and since when, and shows the record without
    letting it be changed (other records on the same screen, such as a registration's invoices,
    stay as they are). It opens for editing once their lease ends — the live change feed says so
    at once, or it's looked at every 15 seconds without the feed — showing the record afresh,
    with whatever they saved; or at once if the user
    chooses to edit anyway, which takes the lease over and keeps it while the record stays open.
  - Someone whose lease was taken over, or who started editing at the same moment, keeps their
    unsaved changes and is told someone else has the record too; their save still goes through
    the version check, and they can take the lease back.
  - The holder may be the same person in another tab; it says so.
  - Wherever such records are listed — registrations, campers, lodging (its tree and timeline,
    and the campers placed in it), reports, email templates, registration types, promo codes and
    custom charge types — each one someone else holds is marked as being edited, with who and since when; the
    navigation to Home and Settings is marked while someone else holds the event. This tab's own
    edits aren't marked; the user's edits in another tab are, as theirs. The marks follow the
    event's leases (`GET /api/leases/?event=`): pushed by the live change feed, and looked at
    every 15 seconds while any lease is held (a lapse sends no notice) or without the feed.
  - A lease is a courtesy and never stops a save: the version check does that.
- **Nobody else is held up.** Nothing is locked while someone edits; a save that sends no
  version (the V1 client, a script) is written as before.
- **Live updates (§15, DR-112).** While an event's admin is open, what anyone changes in that
  event's records — registrations, campers, invoices and payments, lodging, invitations, the
  event's configuration (and so the registration form), its registration types, promo codes,
  charges and charge types, overrides, reports and email templates — shows without reloading, within a moment:
  the server's change feed (§5) says which records changed, and the client refetches them — with what their changes change too, as its
  own saves do (a payment refetches its registration's balance and its invoice) — along with
  change histories and deleted lists, gathering a quarter-second's notices at a time. Edit
  leases show as they're taken and given up; one someone holds is still looked at every 15
  seconds, since a lease that lapses sends no notice. A tab hidden for a minute closes its feed,
  and catches up when it's shown again; each time the feed (re)opens, everything is refetched,
  so nothing changed while it was connecting is missed. A rendered report shows the data as it
  was when rendered until it's rendered again, and group email's queue and batches keep
  refreshing on their own timers as they send. Unsaved edits are never replaced by a refetch
  (above): a registration, camper, lodging, report, group email template, registration type or
  promo code someone else deletes while it's open stays there, saying it was deleted and can't be
  saved, until the user closes it. While the user's lodging moves are on
  their way, refetching waits for them, so what the screen shows ahead of each move stays.
  After the feed drops — a network
  blip, a deploy, its 30-minute renewal — it reconnects by itself and refetches everything, as
  it does when told to resync. The admin shows when live updates are reconnecting (they were
  live and dropped: a deploy, a network blip — not the routine 30-minute renewal), or off (they
  haven't come on since the page opened: a server that isn't streaming); without them,
  refetching on returning to the tab still applies.

---

## 10. Cross-Cutting Concerns

- **Money:** formatted to two decimals; computed in whole dollars.
- **Dates/times:** Luxon (`DateTime`) with explicit timezone handling; form date values are
  `YYYY-MM-DD`, datetimes are ISO with offset. Camper `stay` is an array of `YYYY-MM-DD`
  strings. Pricing logic receives dates as `{ year, month, day }` objects. Dates are **displayed
  in the viewer's local time**, except the registration window, which is entered and shown in
  the event's time zone (§8.3; §15, DR-97). A date-only value is read as local midnight of that same day, so
  its label names the calendar day it holds; arithmetic that only builds `YYYY-MM-DD` strings
  (such as listing an event's days) may use a fixed zone (§15, DR-64).
- **CSRF & credentials:** every request includes credentials; mutations send `X-CSRFToken`
  from the cookie set at bootstrap.
- **Loading discipline:** components render a spinner until their required queries resolve;
  detail panes render nothing until a selection exists.
- **URL as state:** admin selections live in query params; registration step lives in the
  path; invitation code lives in the query string and is threaded through redirects and every
  step change.
- **Cache invalidation:** rely on TanStack Query key invalidation; mutations that affect
  derived totals must invalidate `Registration`/`Camper` query keys as appropriate.
- **Errors & notifications:** one strategy — Mantine `@mantine/notifications` toasts for mutation
  success/failure via a shared TanStack Query `MutationCache.onError` (opt-out per call), plus
  inline field errors on forms (§15, DR-10). A 403 reads "You don't have permission to do that."
  (§6). A 412 reads "Someone else changed this since you opened it, so your change wasn't saved.",
  unless the screen resolves the conflict itself (§9.8). A 401 from a lapsed admin session asks
  the user to sign in again instead of showing a failure toast (§6).
- **Data freshness & optimistic updates:** admin queries use a short `staleTime` and refetch on
  window focus; the registration config does not refetch on focus. Drag/reorder mutations
  (lodging assignment, camper `sequence`) are optimistic with rollback on error; other mutations
  invalidate-and-refetch (§15, DR-16). A refetch never replaces an edit the user hasn't saved;
  a refused save refetches the record (§9.8). While an event's admin is open, the live change
  feed refetches what others change as they change it (§9.8; §15, DR-112).
- **Colour scheme:** the client follows the operating system's light/dark preference
  (`prefers-color-scheme`), on every surface, and switches when the preference changes while a
  page is open. Where the browser reports no preference, it is light. A person can choose light
  or dark instead (§9.6, *Light or dark mode*). The scheme is in place before the app's script
  loads, so a page never shows the other scheme first (§15, DR-100).
- **Debug aids:** a `debug()` logger that prints only when a `DEBUG` localStorage flag is set
  (in any environment, so a deployed site can be traced from the browser console); the
  registration step logs each form change with its recomputed totals, validation errors and the
  submit result through it. Every form also traces each validation pass: per error, the raw
  validator error, the context the messages were resolved with (path prefix, camper, form data,
  rule count), the lookup path, and which message key matched (and from where) — or that none
  did — plus any error hidden as noise or template that failed to render (§7.1). Raw JSON views on admin detail screens; in dev, the registration
  `onChange` is exposed on `window` for autofill, and a `KEEP_REG_DATA` flag preserves
  localStorage across confirmation.

---

## 11. Non-Functional Requirements

- **Server authority:** the client never trusts its own pricing for money movement; it submits
  its computed pricing but always adopts the server's returned `serverPricingResults`.
- **Security:** all rendered HTML from templates/markdown must be sanitized; external links
  open in a new tab; never render unsanitized user/template HTML.
- **Resilience:** bootstrap retries CSRF/user fetch on failure; error boundaries isolate
  failures in the registration form, invitation banner, and report rendering.
- **Performance:** debounce localStorage writes during form editing; normalize list data into
  id-keyed lookups for O(1) access in detail views.
- **Bundle split — registration is the priority:** the public **camper registration** flow must
  load as **lean and fast as possible** (it's the mobile-facing, first-load-sensitive surface).
  The entire **admin** application and its heavy, admin-only dependencies are **code-split behind
  the `/admin` routes and lazy-loaded** so none of it ships in the registration entry bundle — in
  particular **Monaco** (bundled, DR-58; loaded only when a report/schema editor opens),
  `@tanstack/react-table`, `dnd-kit`, and the reports/templating tooling. Keep the registration
  bundle to what the form, pricing, and payment flow actually need (PayPal's SDK loads at the
  payment step); admin code may be heavier but should still code-split per section.
- **Accessibility/UX:** scroll to the error summary and focus problem fields on validation
  failure; show progress/disable interaction during payment.
- **Data-driven by design:** virtually all form structure, pricing, templates, and admin
  attributes come from server-configured JSON Schemas / JSON Logic / templates — the client
  must render whatever the event defines without code changes.
- **Responsive targets:** the public registration flow is mobile-first (usable down to ~360px);
  the admin is desktop-optimized (≥1024px), usable-but-not-optimized on tablet, and not designed
  for phones (§15, DR-17).

### Testing & quality gates

- **Tests ship with the code that they cover.** Every feature lands with its tests in the same
  change — pure logic with unit tests, components with component tests — rather than deferring
  testing to a later pass. A change that adds or alters behavior is incomplete until its tests
  exist and pass (§15, DR-28). Tests (`*.test.ts(x)`), Storybook stories (`*.stories.tsx`) and test
  fixtures live in a `test/` directory inside the folder of the code they cover — e.g.
  `components/form/test/JsonSchemaForm.test.tsx` — and import that code from `../` (§15, DR-43).
  Shared test utilities and the Vitest setup live in `src/test/`.
- **Unit (Vitest):** thorough coverage of the **pricing engine** and template helpers, plus
  date/money utilities and other pure functions.
- **Pricing parity:** a shared fixture set (inputs → expected `PricingResults`) run against
  **both** `calculatePrice` (client) and `calculate_price` (server) in CI; any pricing change
  updates both sides (§15, DR-14).
- **Component (React Testing Library):** the form engine (custom fields/widgets/templates) and
  key admin screens.
- **E2E (Playwright):** component e2e drives the Storybook stories (the form engine, templating,
  the data table, and admin widgets) against a static Storybook build, plus a registration-flow
  smoke against the dev server; every test runs on desktop and two mobile devices (§15, DR-31,
  DR-59), except one tagged `@desktop-only`: an admin-side test whose unit test already checks the
  same thing and which depends on nothing about the screen or browser runs on Desktop Chrome alone
  (§15, DR-130). The registration smoke skips when no backend is reachable, and CI leaves it out, with
  the dev server it needs (DR-130).
- **Gates:** type-check, lint, unit tests and the e2e suite pass in CI (the *Client* workflow,
  on every push/PR that touches `client/`) and in the pre-commit hook (§15, DR-15).

---

## 12. Behaviors to Preserve (and Pitfalls to Improve in V2)

These are subtle, load-bearing behaviors observed in the current client. Preserve the intent;
a V2 may implement them more cleanly.

- **Client/server pricing parity** is a hard requirement — divergence shows the registrant a
  different total than they're charged. Any change to `calculatePrice` must mirror the server.
- **The server decides every amount on the payment step** — each payment option's amount and
  handling fee come from the server, and the payment step posts the option's *name*. Never
  compute a deposit or a handling fee in the browser (§15, DR-89).
- **The browser never creates or captures a PayPal order** — PayPal's buttons ask the server
  for the order and hand the approved order back for the server to capture (§15, DR-90).
- **A payment button completes the registration** — after a cancelled or declined PayPal
  payment the registrant is registered and unpaid; say so, and let them try again, pay by check
  or finish and pay later (§15, DR-91).
- **Separate server-state from client-state** — server data lives in TanStack Query (keyed by
  entity + filter params, across the two API roots `/api` and `/api/events`); the only global
  client store is the small Zustand store for the in-progress registration. Don't push cached
  server data into the client store.
- **Trailing slashes** on every admin API path are required by the backend.
- **localStorage rehydration keyed on event id + schema title + event start** — clear it
  after confirmation; beware stale data across events.
- **Multi-key invalidation** for mutations that affect derived totals (`Camper`, `Payment`,
  `Invoice`, `CustomCharge` → also invalidate `Registration` queries; `Payment` ↔ `Invoice`).
- **Admin UI schema derivation** (stripping `enumDisabled`, injecting `definitions`) keeps one
  schema source for two audiences — retain a single source of truth.
- Several form/focus workarounds exist (phone-field focus, Enter-suppression in address
  autocomplete). Re-evaluate whether the chosen V2 form library still needs them.

---

## 13. Open Questions and Decisions to Resolve

The library, architecture, and process decisions are settled (see §15, Decision Records). The
items below are **deferred from V1** — they aren't blockers and several depend on backend work
that is out of scope for this pass.

### A. Deferred product decisions

- **Bank deposits admin UI.** The `Deposit` entity and `deposit_schema` describe a *bank
  deposit* that groups payments (not the registrant's deposit option, which is a payment
  option, §9.7). There's no admin screen to view/manage `Deposit` records; revisit if organizers
  need to view/reconcile/batch deposits.
- **Receipts for payments made later.** A registrant gets one confirmation email; a payment a
  registrar records, or one found by "Check PayPal order", sends nothing. Decide whether
  payments (and refunds) after the confirmation should email a receipt.
- **The parties to an organization's contract** (§15, DR-145). A waiver needs a legal entity on
  each side. With a contract per organization that's probably the organization, but the people
  who run Camphoric may need covering too. The wording itself should come from a lawyer before a
  version is published.

### B. Deferred with the plugin system (§14)

The plugin open questions in §14.10 are deferred along with the feature: build-time vs. runtime
loading, server-side plugin hooks, registry source of truth, org- vs. event-level activation,
and contribution-conflict handling.

### C. Future exploration

- **Eliminate the dual pricing implementation.** Client `calculatePrice` (`json-logic-js`) and
  server `calculate_price` (`json-logic-qubit`) must produce identical results (DR-14), but they
  are two implementations kept in sync by tests. Keep json-logic for now; in the future explore
  removing the parity risk entirely — e.g. a single shared pricing module both runtimes call, a
  compiled/WASM core, or generating one side from the other.

---

## 14. Future Feature: Plugin System

> **Status: design proposal for a future release.** Not part of the initial V2 build. This
> section captures the intended shape so the core is built with the right seams.

### 14.1 Goals

- Plugins are distributed as **npm modules** ("installed" into the client/build like any
  dependency).
- Plugins can be **activated per event**, independently, by an admin.
- Each plugin can store **per-event configuration/data** (a JSON blob), editable in admin.
- Plugins extend the app at **well-defined extension points** (custom registration fields,
  admin screens, report helpers, dashboard widgets, lifecycle hooks) without forking the core.
- The core stays authoritative for money and persistence; plugins enhance UX and add features,
  they do not become a trust boundary for pricing (see §14.9).

### 14.2 Concepts and backend models

Two backend models (following the backend conventions in `CONTRIBUTING.md`: inherit
`TimeStampedModel`, use `CustomJSONField`, validate JSON against a schema, expose via
`ModelViewSet` on the trailing-slash router):

- **`Plugin`** — the registry of plugins known to the deployment.
  - `name` (unique; **matches the npm package name**, e.g. `@camphoric/plugin-waiver`)
  - `version`, `display_name`, `description`
  - `enabled` (global kill-switch)
  - optional cached `config_schema` (the JSON Schema the plugin declares for its per-event data)
  - timestamps (via `TimeStampedModel`)
- **`PluginEvent`** — the per-event activation + data (join of `Plugin` × `Event`).
  - `plugin` (FK → `Plugin`), `event` (FK → `Event`) — `unique_together`
  - `active` (bool) — whether this plugin is on for this event
  - `data` (`CustomJSONField`) — arbitrary per-event plugin storage/config
  - validate `data` against the plugin's `config_schema` on write, mirroring the existing
    `validate_attributes` pattern.

**API.** Standard CRUD viewsets: `GET/POST /api/plugins/`, `GET/POST/PATCH /api/pluginevents/`
(with `filterset_fields = ['event', 'active', 'plugin']`). The two existing event-config
payloads must also surface active plugins so the client can load them without an extra
round-trip:
- the **registration config bundle** (`GET …/register`) includes the active plugins relevant to
  registration plus each one's `data`;
- the **admin event load** exposes active `PluginEvent`s (`{ plugin, active, data }`) for the
  event.

### 14.3 Loading and activation model

Recommended for v1: **build-time registration + runtime, data-driven activation.**

- Plugins are real npm dependencies, bundled at build time and **code-split** behind dynamic
  `import()` so an event that doesn't use a plugin never downloads it.
- A small **registry** maps a plugin's package name to a lazy importer, e.g.:
  ```ts
  // plugins/registry.ts  (hand-maintained or codegen'd from package.json)
  export const pluginRegistry: Record<string, () => Promise<{ default: CamphoricPlugin }>> = {
    '@camphoric/plugin-waiver':   () => import('@camphoric/plugin-waiver'),
    '@camphoric/plugin-tshirts':  () => import('@camphoric/plugin-tshirts'),
  };
  ```
- At event load, the host reads the active `PluginEvent`s, looks each `plugin.name` up in the
  registry, dynamically imports it, validates host/SDK version compatibility (§14.8), calls the
  plugin's `setup(ctx)`, and merges its contributions into the extension points.
- If a `PluginEvent` references a plugin **not present in this build** (installed server-side but
  not in the client bundle), show a clear diagnostic rather than failing silently.

> **Escalation path (later):** to "install a plugin without redeploying the client," move to
> runtime module loading via **Module Federation** (`@module-federation/vite` or
> `@originjs/vite-plugin-federation`) or native **import maps**. This is more flexible but adds
> real complexity and a code-trust/sandboxing problem — defer until build-time activation is
> proven insufficient. Keep the plugin *contract* (§14.4) identical either way so the loader can
> change without rewriting plugins.

### 14.4 Plugin contract (the SDK)

Publish a shared package **`@camphoric/plugin-sdk`** that both the host and every plugin depend
on (host: regular dep; plugins: **peer dependency**, so all plugins share one host instance). It
exports the plugin interface, extension-point types, and host-provided context — this is the
single source of truth for the contract.

```ts
// @camphoric/plugin-sdk
export interface CamphoricPlugin {
  manifest: {
    name: string;            // === npm package name === Plugin.name
    version: string;
    displayName: string;
    description?: string;
    sdkVersion: string;      // semver range of @camphoric/plugin-sdk it targets
    surfaces: Array<'registration' | 'admin'>;
  };

  // JSON Schema for this plugin's per-event PluginEvent.data; the host renders it with the
  // existing rjsf form for the admin config UI, and the server validates against it.
  configSchema?: JSONSchema7;

  // called once per event activation, before contributions are used
  setup?(ctx: PluginContext): void | Promise<void>;

  // contributions (all optional) — merged into the host's extension points
  registrationFields?:  Record<string, RJSFField>;
  registrationWidgets?: Record<string, RJSFWidget>;
  adminSections?:       AdminSectionContribution[];   // nav entry + lazy component
  homeWidgets?:         DashboardWidget[];
  templateHelpers?:     Record<string, HandlebarsHelper>;  // for emails/reports
  reportRenderers?:     Record<string, ReportRenderer>;

  // lifecycle hooks (UX/side-effects only; never authoritative)
  hooks?: {
    onRegistrationChange?(formData: FormData, ctx: PluginContext): void;
    onRegistrationSubmitted?(result: ApiRegisterPaymentStep, ctx: PluginContext): void;
    onConfirmation?(ctx: PluginContext): void;
  };
}

export interface PluginContext {
  event: ApiEvent;
  data: unknown;                      // this plugin's PluginEvent.data (typed via configSchema)
  setData(patch: object): Promise<void>;  // persists to PATCH /api/pluginevents/:id/
  api: HostApiClient;                 // scoped, read-mostly access to host queries
  navigate(to: string): void;
  surface: 'registration' | 'admin';
}
```

Design notes:
- **Declarative contributions over imperative patching.** A plugin returns objects/components
  the host merges; it does not reach into host internals. This keeps the blast radius small and
  the contract stable.
- Plugin-contributed **registration fields/widgets** plug into the same rjsf registry described
  in §9.1 — a plugin field is just an rjsf field keyed by name, referenced from the event's
  `uiSchema`. This reuses all existing form machinery.
- Plugin **admin sections** appear as additional entries in the event-admin nav (§8.2), each a
  lazy-loaded component, scoped to that plugin's `data`.
- Plugin **template helpers** register into the Handlebars environment (§9.3) so reports/emails
  can use them.

### 14.5 NPM module organization

- **Naming:** scope plugin packages under `@camphoric/plugin-*` (matching the
  `@camphoric/plugin-sdk` package). `Plugin.name` in the DB equals the npm package name — one
  canonical identifier.
- **Package shape:**
  ```
  @camphoric/plugin-waiver/
    src/
      index.ts          # default export: the CamphoricPlugin object (+ manifest)
      configSchema.ts   # JSON Schema for PluginEvent.data
      fields/           # rjsf fields/widgets
      admin/            # lazy admin section component(s)
      helpers/          # handlebars/report helpers
    package.json        # peerDeps: react, @camphoric/plugin-sdk, @mantine/core, @rjsf/*
    tsconfig.json
    README.md
  ```
- **Dependencies:** keep `react`, `@camphoric/plugin-sdk`, Mantine, and `@rjsf/*` as
  **peerDependencies** so there's exactly one copy of each at runtime (avoids duplicate-React
  and duplicate-context bugs). Bundle only plugin-private code.
- **Build:** ship ESM with types; target the same module format as the host. Each plugin is
  independently versioned and semver-compatible with an SDK range.
- **Testing/dev:** provide a thin **host harness** (a Storybook-like sandbox or a dev route) so a
  plugin can be developed against the real extension points without the whole app.

### 14.6 Per-event configuration UX

- In admin, an event gains a **Plugins** management area (within settings or its own section) listing
  registry plugins with an on/off toggle → creates/updates the `PluginEvent` (`active`).
- When active, the plugin's `configSchema` is rendered with the **existing rjsf form** to edit
  `PluginEvent.data` — no bespoke config UI needed, and the server validates it against the same
  schema. This directly reuses §9.1/§9.5.

### 14.7 Recommended libraries

- **JSON Schema + the host's rjsf/ajv stack** for plugin config (render + validate) — reuse what
  the app already has rather than introducing a parallel system.
- **`zod`** (optional) for validating the plugin **manifest** and giving plugin authors typed,
  runtime-checked access to their own `data`.
- **`semver`** for host ↔ plugin/SDK compatibility checks at activation time.
- **`@module-federation/vite`** / **`@originjs/vite-plugin-federation`** *only if/when* moving to
  runtime (no-redeploy) loading (§14.3).
- A tiny typed event bus (**`mitt`**) or webpack's **`tapable`** if the hook surface grows beyond
  the simple `hooks` object — start without one.
- The host already provides **TanStack Query** (plugin data fetching), **Mantine** (UI),
  **Handlebars** (helpers), and **rjsf** (fields/config) — plugins consume these via the SDK and
  peer deps instead of bringing their own.

### 14.8 Versioning and compatibility

- The SDK is the contract; version it with **semver**. Each plugin's `manifest.sdkVersion`
  declares the range it supports; the host refuses to activate (with a clear message) on a
  mismatch.
- Breaking changes to extension-point types are SDK major bumps. Add new extension points
  additively (minor) so older plugins keep working.

### 14.9 Security and trust

- Build-time plugins run **in the host origin with full privileges** — treat installing a plugin
  as adding first-party code. Only install reviewed/trusted plugins; this is a deliberate
  constraint of the v1 model (and the main reason runtime third-party loading is deferred).
- **Server stays authoritative.** Plugins must not be trusted to compute prices or write money;
  any plugin-driven charge flows through existing server-validated endpoints. Lifecycle hooks
  are UX/side-effect only.
- Any HTML a plugin renders must go through the **sanitized** Template pipeline (§9.3); never
  `dangerouslySetInnerHTML` raw plugin output.
- The server validates `PluginEvent.data` against the plugin's `config_schema`; don't trust
  client-supplied plugin data shapes.

### 14.10 Open questions (plugins)

- **Build-time vs. runtime loading** — start build-time (recommended); define the trigger for
  investing in Module Federation/import-maps.
- **Server-side plugin code.** This section covers client extension; do plugins also need
  *server* hooks (pricing components, new endpoints, email behaviors)? If so, design a parallel
  backend plugin contract — significantly more involved, and a separate effort.
- **Plugin registry source of truth.** Is the client registry hand-maintained, generated from
  `package.json`, or seeded from the `Plugin` table at build time? Decide one.
- **Org-level vs. event-level plugins.** Some plugins may be licensed/enabled per organization;
  decide whether activation is purely per-event or also gated at the org level.
- **Ordering/conflicts.** If two plugins contribute to the same extension point (e.g. two fields
  with the same name, or competing report renderers), define precedence and conflict handling.

---

## 15. Decision Records

The body of this spec reads as plain specification. This section preserves *why* the notable
choices were made and the alternatives weighed, so a decision can be revisited with its
original context. The spec body states the decision; these records explain it.

### DR-1 — Server state via TanStack Query; client state via Zustand

**Decision:** Server data lives in TanStack Query; the only global client store is a small
Zustand store for the in-progress registration (§5).
**Context:** The previous client used Redux Toolkit + RTK Query, but almost all of its "state"
was cached server data behind a CRUD API. Splitting the concerns lets TanStack Query own
caching/refetch/invalidation (its query-key invalidation maps directly onto the old tag
invalidation), while genuine client state is small enough for Zustand. Augmented view models
(AugmentedRegistration/AugmentedLodging) are computed with memoized selectors over cached data,
independent of either library.
**Alternatives:** Stay on Redux/RTK Query (rejected: mostly server-cache ceremony for a
REST-CRUD app, with DevTools/time-travel weight that isn't needed); one store for everything
(rejected: conflates server and client state).

### DR-2 — Routing via TanStack Router

**Decision:** TanStack Router (§4).
**Context:** Admin selection state lives pervasively in the query string (`?registrationId`,
`?camperId`, `?reportId`, `?registrationsTab`), read in the old client through ad-hoc, untyped
helpers. TanStack Router provides typed, validated per-route search params and pairs with
TanStack Query (route loaders can prefetch/await queries).
**Alternatives:** React Router v7 — larger ecosystem and a near-trivial migration from the old
v5, but no first-class typed search params. Revisit if broad ecosystem/team familiarity comes
to outweigh the typed-search-param win.

### DR-3 — UI kit: Mantine (replacing React-Bootstrap)

**Decision:** Mantine (core + `@mantine/hooks`, `@mantine/dates`, `@mantine/modals`), with
`@tabler/icons-react` for icons.
**Context:** Move off Bootstrap 4 / React-Bootstrap. Mantine's component set maps cleanly to the
admin needs (Modal, Select, Table, Tabs, Popover, Alert, Badge, Tooltip, Loader) and ships
date-input and modal/notification helpers.
**Alternatives:** Stay on React-Bootstrap (rejected: dated, Bootstrap-4-bound). Icons:
`react-icons` is an equivalent alternative to `@tabler/icons-react` (minor). **Ant Design** was
reconsidered for the admin's data-grid direction (sortable/filterable tables); Mantine was kept
because forms are shared rjsf (one theme across both surfaces), the public registration surface
favors Mantine, and antd's Table advantage is matched by headless TanStack Table rendered with
Mantine primitives without a kit switch (see DR-19).

### DR-4 — Forms: rjsf + `@rjsf/mantine`

**Decision:** Keep React JSON Schema Form, on the official `@rjsf/mantine` theme, **rjsf v6**
(the latest major) (§9.1). `@rjsf/mantine` v6 requires **Mantine ≥8**, which sets the project's
lowest Mantine major (§2, DR-24); the client runs Mantine 9 (DR-135).
**Context:** The form engine drives both surfaces and is the highest-leverage component.
`@rjsf/mantine` is an officially supported rjsf theme (an earlier assumption that no official
Mantine theme existed was incorrect), so the base widgets come for free. The substantive work
is therefore: (1) the rjsf **v4 → v6 upgrade** — form props/types move to `@rjsf/utils`,
validation is supplied via a separate validator (`@rjsf/validator-ajv8`), custom templates pass
through a single `templates` prop (e.g. a templated `DescriptionFieldTemplate`), and the
`@rjsf/mantine` default `Form` is rendered with custom `fields`/`widgets`/`templates` merged in;
and (2) re-implementing the custom fields/widgets/templates (§9.1) on the new base.
**Alternatives:** A hand-built Mantine theme or driving rendering with `@mantine/form` +
a bespoke schema renderer (rejected: re-implements schema traversal, `$ref`/`definitions`,
conditionals, and array handling that rjsf already provides).
**Why v6:** build on the latest rjsf major (rather than v5) so the new client starts current.

### DR-5 — Dates via Luxon (replacing moment)

**Decision:** Luxon `DateTime` (§2, §10).
**Context:** moment is in maintenance mode. Luxon provides immutable values and explicit-zone
methods (`setZone`/`toISODate`/`toFormat`). Be deliberate about UTC vs. local boundaries — the
old lodging grid header rendered day labels at a fixed UTC offset to avoid off-by-one day
shifts; reproduce that intent rather than relying on the local zone. (Superseded for display by
DR-64: dates are shown in local time.)

### DR-6 — Drag and drop via dnd-kit (replacing react-grid-layout)

**Decision:** dnd-kit (`@dnd-kit/core` + `@dnd-kit/sortable`) for the lodging assignment grid
and camper reorder lists, with a custom day-width resize handle for stay bars (§8.6).
**Context:** The assignment grid needs cross-container drag (sidebar camper → leaf grid),
day-column snapping, and stay-bar resize. react-grid-layout bundled move + resize on a fixed
grid but is heavyweight and no longer the best fit. dnd-kit is maintained, accessible
(keyboard + pointer/touch), headless, and lighter; it covers drag + reorder with a grid-snap
modifier. It has no built-in resize, but since the grid is N equal day-columns, a small custom
pointer-events handle suffices.
**Alternatives:** Atlassian **Pragmatic drag and drop** — consider if the board ever needs
Trello-grade performance. **Avoid** `react-beautiful-dnd` (deprecated) and a fresh adoption of
`react-grid-layout`.

### DR-7 — Linting & formatting: ESLint + Prettier

*For `eslint-plugin-jsx-a11y` and the ESLint version, amended by DR-134: ESLint 10, with
`eslint-plugin-jsx-a11y-x` in place of jsx-a11y.*

**Decision:** ESLint v9 (flat config) + `typescript-eslint` (type-checked) + Prettier, with
`eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `@tanstack/eslint-plugin-query`, import
sorting, and `eslint-config-prettier` (§2).
**Context:** Chosen for the broadest, most mature **type-checked** rule set — backed by the real
TypeScript compiler, so type judgments match `tsc` exactly; rules like `no-floating-promises` /
`no-misused-promises` catch unawaited queries/mutations, the key failure mode in a
data-fetching-heavy app — and the richest plugin ecosystem (a11y, hooks exhaustive-deps,
TanStack Query). Cost: slower, more configuration, two tools.
**Alternatives:**
- **Biome** — a single fast Rust tool for lint + format, near-zero config. Note: Biome **v2 does
  support type-aware rules** (e.g. `noFloatingPromises`, `noImportCycles`, `noUnresolvedImports`)
  via its own opt-in "Scanner" that builds a module graph + inferred types — it does **not**
  invoke `tsc`. The gaps vs. `typescript-eslint` are breadth (a small, growing set vs. dozens of
  mature rules), fidelity (its own inference is an approximation, not the real compiler), and
  ecosystem (younger a11y ruleset, no TanStack Query plugin).
- **Hybrid (Biome format + ESLint lint)** — both strengths, but two toolchains.
Chosen ESLint for maturity; revisit (e.g. Biome) if build speed becomes a pain point.

### DR-8 — Editors: Monaco only

**Decision:** A single Monaco-based editor for all JSON/template/schema editing; drop
`vanilla-jsoneditor` (§9.6).
**Context:** The current app shipped both. Monaco edits JSON with schema validation and already
handles report templates, so standardizing on it cuts bundle size and concepts.

### DR-9 — Session, logout, and 401 handling

**Decision:** Add a `logout` action (`POST /api/logout`). A global handler in the shared
TanStack Query caches (`QueryCache` and `MutationCache` `onError`) treats a 401 on any admin
request as a lapsed session: it invalidates the whoami query — the path session monitoring
already takes (DR-26) — so the guard shows sign-in at the attempted URL once the server confirms
nobody is signed in. Keeping in-progress edits across that sign-in is DR-26's in-place
re-authentication, not this handler's. Concurrent 401s share one whoami check. The failed
mutation's error toast (DR-10) is withheld unless the check finds the user still signed in; a
401 that arrives after the cached whoami already reads signed-out is neither re-checked nor
reported, since the sign-in form is already showing. The handler acts only while the whoami
query is being watched (the admin guard is mounted), and never re-checks on a 401 from the
whoami query itself. Public registration is
anonymous and unaffected, but a 401/403 on submit surfaces a friendly error (§6, §10).
**Context:** Login existed but there was no logout, timeout, or expired-session recovery.
Session auth + CSRF can expire server-side; the admin must recover gracefully. The server tries
token authentication first, so a request without a valid session is refused with 401; without a
global handler a save then failed with a generic error and the user stayed put until the next
session check, up to five minutes later.
**Alternatives:** Clearing the cached user at once — signs the user out on any stray 401, even
one the server didn't mean as "signed out", and drops the page before the server confirms.
Navigating to a login route carrying a return URL — loses the screen and its in-progress edits
outright, where in-place re-auth (DR-26) can keep them. Re-checking on a 401 from the whoami
query itself — loops.

### DR-10 — Error & notification strategy

**Decision:** Mantine `@mantine/notifications` toasts for mutation success/failure via a shared
TanStack Query `MutationCache.onError` (opt-out per call), plus inline field errors on forms
(§10).
**Context:** The old client surfaced errors ad-hoc (inline alerts/console). One consistent
mechanism across admin mutations and the registration/payment flow.

### DR-11 — Registration types: one canonical home

**Superseded by DR-32.** (Original decision: manage registration types in the registrations area
alongside invitations, not in Settings.)
**Decision:** Manage registration types in the registrations area, alongside invitations (§8.4)
— not in Settings (remove the stubbed editor there; §8.8).
**Context:** The current app exposed them in two places (one a stub). Co-locating with
invitations matches the actual workflow.

### DR-12 — Authorization granularity

*Superseded by DR-50 and DR-51: roles are enforced by the server and reflected in the UI.*

**Decision:** V2 keeps client auth simple — an authenticated-admin gate, with the **server**
enforcing per-object/org permissions. The UI renders only what the API returns (org/event lists
are already server-scoped) and surfaces 403s gracefully. Role-based UI gating from
`is_staff`/`groups` is deferred (§6).
**Context:** Avoids duplicating authorization in the client; the server is the trust boundary.
Revisit if the product needs an org-admin vs. super-admin UI distinction.

### DR-13 — Payment types per surface

*Amended by DR-176: Cash is built in in Voucher's place; Voucher is an event's own type where it
was used.*

**Decision:** The public flow offers Check / PayPal / Card; the admin Add-Payment modal also
records **Voucher** (and manual entries). This matches existing behavior (§7.2, §8.4).
**Context:** Voucher is a back-office reconciliation type, not a self-service option. An event
may add its own offline types for the admin to record, too (DR-164).

### DR-14 — Pricing-parity enforcement

**Decision:** A shared fixture set (inputs → expected `PricingResults`) committed once and run
against **both** `calculatePrice` (client, Vitest) and `calculate_price` (server, Django) in CI;
any pricing change must update both (§9.2, §11). The set is one JSON file,
`server/tests/data/pricing_parity.json`: each case gives the event's pricing and logic, the
registration and its campers, an optional promo code, the instant it's priced at, and the whole
expected result. `server/tests/test_pricing_parity.py` and the client's
`pricing/test/pricingParity.test.ts` both run every case and compare exactly. The file sits with
the server's tests, which run without the client; the client test reads it when it runs, so the
client still builds on its own.
**Context:** Parity is a hard requirement (mismatched totals = wrong charge). A shared
golden-fixture suite is the durable guard against drift.

### DR-15 — Testing strategy

**Decision:** Vitest + React Testing Library (unit + component), with thorough unit coverage of
the pricing engine and template helpers, and one Playwright e2e over
registration→payment→confirmation. Type-check + lint + tests gate CI and pre-commit (§11).
**Context:** The spec previously had no testing target; this sets the floor.

### DR-16 — Data freshness & optimistic updates

**Decision:** Admin queries use a short `staleTime` (~30s) and refetch on window focus; the
registration config does not refetch on focus. Drag/reorder mutations (lodging assignment,
camper `sequence`) are optimistic with rollback on error; other mutations invalidate-and-refetch
(§10).
**Context:** Snappy board/reorder UX without stale admin data, and the registration form must not
refetch its config mid-edit.

### DR-17 — Responsive / device targets

**Decision:** Public registration is mobile-first (usable to ~360px); admin is desktop-optimized
(≥1024px), usable-but-not-optimized on tablet, not designed for phones (§11).
**Context:** Registrants are often on phones; organizers work at desks. Effort goes where each
audience is.

### DR-18 — Localization & currency

**Decision:** English/USD only; i18n and multi-currency are explicit **non-goals** for V2 (§1).
**Context:** No current multi-language/currency requirement, and PayPal/formatting assume USD.
Recorded as a non-goal so it isn't silently assumed in scope.

### DR-19 — Admin data tables: headless TanStack Table + Mantine primitives

**Decision:** Use headless **`@tanstack/react-table`** rendered with Mantine `Table` primitives
for sortable, filterable, paginated admin tables — the registrations, campers, and invitations
lists (§8.2, §8.4, §8.5). Sort/filter/pagination run **client-side** over the full per-event
dataset (small at this scale — DR-25), with the URL-addressable bits (selection, and table state
as it's wired) held in TanStack Router search params.
**Context:** The admin is gaining real data-grid needs (sorting/filtering, and converting the
two largest lists to tables). This is a component-level need met *within* the chosen stack:
TanStack Table composes natively with TanStack Query (which fetches the per-event set) and
TanStack Router (table state as typed search params — the admin URL-as-state pattern, DR-2). It
does **not** justify switching UI kits — see DR-3. The turnkey wrapper `mantine-react-table` was
the original choice, but its stable line requires Mantine v6 and its v2 beta targets Mantine v7;
neither supports the Mantine 8 or later this client needs (DR-4). The headless library — the lean
fallback named below — has no Mantine peer constraint, so it's the realized choice; the extra
wiring (column defs, a small reusable `DataTable`) is modest.
**Alternatives:** `mantine-react-table` (turnkey, but Mantine ≤7 only — incompatible with our
Mantine 8+, the reason it was dropped). **Ant Design Table** (turnkey, but would mean an antd kit switch
with the rjsf/public-surface costs in DR-3, rejected). `match-sorter` (DR-20) handles lightweight
client-side filtering on smaller lists.

### DR-20 — Client-side search: match-sorter (replacing fuse.js)

**Decision:** Use `match-sorter` for lightweight client-side filtering/ranking of smaller admin
lists, and `@tanstack/match-sorter-utils` for the data tables' fuzzy column/global filtering
(§2, §9.4). Data-heavy lists filter in the data table (DR-19), client-side at this scale (DR-25).
**Context:** fuse.js was serviceable but no longer the clear best once its role shrank (big lists
moved to the data tables' own filtering) and TanStack Table entered the stack — TanStack Table's
fuzzy filter is already `match-sorter`-based. Standardizing on `match-sorter` gives one
filtering algorithm across tables and lists, a lighter dependency, and more predictable ranking
for short labels (names/titles): starts-with → word-starts-with → contains → acronym → fuzzy.
**Alternatives:** **fuse.js** (object-keys-with-weights API, but bitap ranking is less intuitive
on short labels; rejected for consistency). **uFuzzy** — faster and more typo-tolerant for large
client-side sets, but a lower-level API; adopt only if heavy typo-tolerant fuzzy is needed.
Full-text engines (FlexSearch/MiniSearch/Orama) are overkill for these list sizes.

### DR-21 — CSV parsing: d3-dsv (replacing papaparse)

**Decision:** Use `d3-dsv` (`csvParseRows`) to parse server-produced CSV report output into rows
for the table preview (§2, §8.7).
**Context:** The CSV is generated server-side (Jinja → CSV) and parsed client-side only to
preview it as a table; the download uses the raw string and needs no parser. papaparse's
streaming/web-worker/auto-delimiter machinery is therefore unused. `d3-dsv` is a smaller,
RFC-4180-correct parser (handles quoted commas/newlines) that fits this bounded
parse-a-string-for-display use.
**Alternatives:** **papaparse** (robust and ubiquitous, but heavier than needed here; fine to
keep if its edge-case coverage/streaming is later wanted). Naive `split(',')`/`split('\n')`
(**rejected** — silently corrupts quoted fields, the bug in the old client).

### DR-22 — Drop lodash and react-helmet

**Decision:** No `lodash` and no `react-helmet`. Use optional chaining for property access;
`@mantine/hooks` `useDebouncedValue`/`useDebouncedCallback` for debouncing (e.g. the form's
localStorage save) and `useDocumentTitle` for the page title. Reach for `es-toolkit` (a modern,
smaller, TS-native lodash alternative) only if a utility belt is genuinely needed (§2).
**Context:** lodash's uses here are just `get` and `debounce`, both covered by native syntax and
Mantine hooks the app already depends on. react-helmet is effectively unmaintained and was used
only to set the document title — `useDocumentTitle` (or a TanStack Router route `head`) replaces
it and drops the dependency entirely.
**Alternatives:** `lodash-es` (tree-shakeable, but still unnecessary here); `react-helmet-async`
(maintained fork, but more than needed for just a title).

### DR-23 — Address autocomplete: Places API (New)

**Decision:** Use Google's **`PlaceAutocompleteElement`** (Places API "New") with
`@types/google.maps`, injected at runtime when an API key is configured (§2, §9.1).
**Context:** The legacy `google.maps.places.Autocomplete` and the `@types/googlemaps` package are
both deprecated; the current supported surface is `PlaceAutocompleteElement`. Build on the
non-deprecated API. The field stays optional (no key ⇒ plain address inputs).
**Alternatives:** legacy `Autocomplete` (deprecated, rejected); third-party wrappers like
`use-places-autocomplete` (an extra dependency, unnecessary).

### DR-24 — Styling: Mantine CSS Modules + PostCSS (replacing Sass)

**Decision:** Style with Mantine's approach — CSS Modules + PostCSS (`postcss-preset-mantine`,
which provides Mantine's mixins/variables) — rather than Sass (§2).
**Context:** The current client uses Sass. Mantine (v7 onward) is built around CSS Modules +
PostCSS; adopting it keeps styling consistent with the component library, drops the Sass
toolchain, and provides Mantine's responsive/color-scheme mixins. Component-scoped styles avoid
global leakage. The project tracks Mantine **v9** (`@rjsf/mantine` v6 needs 8 or later — DR-4,
DR-135); the styling model is unchanged across these majors.
**Alternatives:** Sass/SCSS (works, but a parallel styling system to Mantine's; dropped).
CSS-in-JS (Mantine moved away from it in v7 for performance).

### DR-25 — Admin list scale: client-side (no server-side paging in V1)

**Decision:** Admin data tables (registrations, campers, invitations) fetch the **full per-event
dataset** (scoped by the existing `?event=` filter) and do sort/filter/pagination **client-side**
in `mantine-react-table`. No server-side ordering/pagination is added for V1 (§2, §8.2, §9.4,
DR-19).
**Context:** The largest per-event dataset is campers, at **~500–700 records**; registrations are
fewer and invitations smaller. A few hundred rows are trivial for client-side sort/filter/paging,
and computing the augmented view models (§5) over the full set is fine at this size. This also
avoids adding DRF `OrderingFilter`/pagination params to the API — a backend change the client
can't make on its own.
**Measured** (a real production event's completed-registration campers, `GET /api/campers/?…`):
**497 campers ≈ 535 KB raw JSON, ~60 KB gzipped** over the wire; per record ~1.1 KB avg /
1.55 KB max — uniform, with no outlier records or large blobs (heaviest fields: `attributes`
~390 B/record, then `server_pricing_results` and `stay`). Extrapolated to the 700 upper bound:
≈ 755 KB raw / **~85 KB gzipped**. That is fetched once and cached by TanStack Query, parses in
milliseconds, and renders through the table's row virtualization — comfortably fine; no
pagination needed.
**Alternatives:** Server-side sort/filter/pagination via TanStack Query — the escalation path
only if events ever grew an order of magnitude larger (many thousands of records; would require
new list-endpoint params and a backend change). Even then, a lighter list projection is
preferable to pagination.

### DR-26 — Proactive session monitoring & in-place re-auth (admin)

**Decision:** On the admin surface, proactively detect session expiry and keep an active session
alive: check session validity (via the whoami endpoint, `GET /api/user`) on window **focus**, on
**throttled user activity**, and on a **regular interval**, treating that traffic as keep-alive.
When the session has expired, present an **in-place re-authentication** affordance (e.g. a modal
login over the current screen) and resume in context on success, preserving in-progress edits.
The reactive 401 handling (DR-9) is the fallback (§6).
**Context:** Admin sessions (Django session auth) can expire while an organizer is working;
discovering that only when a save fails — and losing the edit — is a poor experience. Proactive
checks plus keep-alive keep an active user logged in, and in-place re-auth avoids losing work or
navigating away. The public registration flow is anonymous and unaffected.
**Backend dependency:** a cheap session/identity check (whoami already exists) and session
keep-alive config — Django `SESSION_SAVE_EVERY_REQUEST = True` with an appropriate
`SESSION_COOKIE_AGE`, so each request (including the checks) slides the expiry (Appendix A).
**Alternatives:** Reactive-only (DR-9) — simpler, but surprises the user and risks lost edits.
Token/JWT refresh — a larger auth change, unnecessary given session auth.

### DR-27 — API types: explicit exported module (not ambient globals)

**Decision:** Define the API entity types (§5) as explicit, `export`ed TypeScript types in a
dedicated module (e.g. `api-types.ts`) that callers import — not as ambient `declare global`
interfaces (the v1 client's `global.d.ts` approach). For V1 they stay hand-maintained and must
track the backend serializers.
**Context:** Ambient globals are convenient but pollute the global namespace, hide where a type
comes from, and invite drift. An imported module fixes discoverability and tooling immediately,
with **no backend change** — so it's in scope for V1.
**Future / alternatives:** The better long-term answer is to **generate** these types from a
backend OpenAPI schema (`drf-spectacular`) via `openapi-typescript`, wired into CI so they can't
drift (with `@extend_schema` annotations for the bespoke register/payment/report endpoints, and
JSON fields landing as `unknown`). This needs a `server/` change, so it's deferred and tracked in
`TODO.md`. Generators that also emit TanStack Query hooks (`orval`, `@hey-api/openapi-ts`) are an
option if hand-rolled hooks become a burden; optional Zod output adds runtime validation.

### DR-28 — Test-as-you-go (tests land with each feature)

**Decision:** Tests are written incrementally, in the same change as the code they cover, rather
than batched into a dedicated testing phase. Pure logic gets unit tests; components get component
tests; the cross-cutting suites (pricing parity, the Playwright e2e) grow as their surfaces are
built. A behavior change isn't done until its tests exist and pass (§11).
**Context:** DR-15 set the test *stack and targets* but not *when* tests get written; the build
order (Appendix B) could be read as "tests come at the hardening phase." Deferring tests lets
regressions accumulate and lets the highest-leverage logic (pricing, the form engine) go
unverified while it's being built — exactly when tests catch the most. Writing them alongside the
code keeps each phase shippable and the quality gates meaningful from the first feature.
**Tooling:** unchanged from DR-15 — **Vitest** is the runner (it reuses the app's Vite
transform/aliases, so there's no parallel Jest/Babel config to maintain) with React Testing
Library for components and Playwright for the one e2e. This DR is about cadence, not stack.
**Alternatives:** A dedicated end-of-build testing phase (rejected: defers feedback to when it's
least useful and least likely to happen); a strict TDD mandate (not required — the rule is that
tests ship *with* the feature, not necessarily *before* it).

### DR-29 — Custom form widgets/templates scoped to what the v6 theme lacks

*For array fields, superseded by DR-49: the theme's array template doesn't cover what it was
assumed to. For number fields, superseded by DR-161: the theme's number input clamps an answer
on blur and shows its description as plain text.*

**Decision:** Only re-implement the form widgets/templates whose behavior the official
`@rjsf/mantine` v6 theme does **not** already provide. The custom widget layer is therefore just
**PhoneInput**, **NaturalNumberInput**, and a **maxLength-truncating Textarea**; the one custom
template is the templated **DescriptionFieldTemplate**. Select, Checkboxes, integer/datalist text
inputs, and the Field/Object/Array templates come from the base theme (§9.1).
**Context:** The v4 reference (React-Bootstrap, rjsf v4) hand-built a long list of widgets and
templates — Checkboxes, Select, Text, Textarea, and Field/Object/Array templates — because its
base theme didn't cover them. Inspecting `@rjsf/mantine` v6 shows the base now provides those:
its `SelectWidget` supports disabled options + value coercion, `CheckboxesWidget` supports
inline + disabled options, `BaseInputTemplate` handles integer (`NumberInput`) and datalist
examples, and uiSchema options cover content-wrapper classes and array add/remove labels.
Re-implementing them would duplicate the theme for no behavior gain and add maintenance surface.
This realizes DR-4's premise ("the base widgets come for free") concretely.
**Alternatives:** Port the full v4 widget/template set 1:1 (rejected: redundant with the theme,
more code to maintain, and diverges from the supported theme's accessibility/behavior). Revisit
per-widget only if a base widget proves insufficient for a specific event configuration.

### DR-30 — Phone input: react-international-phone (replacing react-phone-number-input)

*Superseded by DR-175: the widget is built on `react-phone-number-input`, with Mantine controls.*

**Decision:** Implement the phone widget with **`react-international-phone`** — its
`usePhoneInput` hook composed with a Mantine `TextInput` and the library's flag `CountrySelector`
as the input's `leftSection` — rather than `react-phone-number-input` (§2, §9.1).
**Context:** Both give an international phone field with a country picker and an E.164 value.
`react-phone-number-input` hard-depends on `libphonenumber-js` (~75–145 KB depending on metadata)
and renders its own non-Mantine input with its own stylesheet — weight and a styling mismatch
that matter on the **mobile-first, bundle-sensitive registration surface** (§11). The original
client used it. `react-international-phone` is markedly lighter (no mandatory `libphonenumber-js`;
it formats via per-country masks), is TypeScript-native, and — via `usePhoneInput` — composes
with native Mantine inputs for consistent styling and accessibility. Strict per-country
*validation* (if ever needed beyond the server's) can add `libphonenumber-js` on demand.
**Alternatives:** `react-phone-number-input` + `libphonenumber-js` (heavier, non-Mantine input;
rejected for the registration bundle). A Mantine `TextInput` + `react-imask` US mask (lightest,
but US-only, no country picker/validation — only worth it if phone is treated as US-only, which
the spec's "international" intent rejects). Hand-rolling on `libphonenumber-js` (same weight as
the rejected option, more code).

### DR-31 — Playwright e2e: static-Storybook component suite + mobile projects

**Decision:** The Playwright e2e suite has two parts. The **component e2e** drives the
**Storybook stories** (the form engine, templating pipeline, data table, and admin widgets)
served from a **static `storybook build`** (not the dev server; the workbench was Ladle when this
was decided — DR-59). A **registration-flow smoke** drives the Vite dev
server (which proxies to the Django backend) and skips gracefully when the registration config
can't load, so it stays green without a backend and never submits (creates no data). Every test
runs across three projects — **Desktop Chrome, Mobile Chrome (Pixel 5), Mobile Safari
(iPhone 13)** — exercising layouts responsively (DR-17); DR-130 narrows this for tests that
duplicate a unit test, and leaves the smoke out of CI.
**Context:** The stories already exercise the real components through their providers, so
they're the natural e2e render targets (DR-7) — no backend, fast, deterministic. Driving the
workbench's **dev** server proved flaky: Vite's on-demand per-story compile and dep-optimization reload made
story loads race the assertions under parallel workers. Serving a **static build** removes
compilation from the hot path entirely, so the suite is fast and stable in parallel. The
registration smoke covers the one genuinely end-to-end public path (load → live pricing →
interact) without the fragility (or data mutation) of a full submit against a shared backend.
**Alternatives:** Driving the dev server for everything (flaky compile races; rejected). A full
registration→payment→confirmation submit e2e (mutates the shared dev backend and needs PayPal
sandbox wiring — deferred to a seeded test backend). Cypress (heavier, no first-class multi-device
projects; the stack is already Playwright-friendly).

### DR-32 — Registration types managed in Settings (supersedes DR-11)

**Decision:** Manage registration types (create/edit name, label, invitation email
subject/template) in **Settings** (§8.8), alongside the event's other configuration. The
Invitations area (§8.4) only *consumes* the types — choosing one when inviting — and points to
Settings when none exist yet.
**Context:** Registration types are event configuration, not per-invitation workflow: they're
edited rarely and belong with the schemas/pricing/admin-attribute config already in Settings.
Co-locating with invitations (DR-11) split configuration across two areas and cluttered the
invitation-tracking view. Settings is the natural canonical home now that it holds all other
event configuration.
**Alternatives:** Keep them with invitations (DR-11 — mixes config with workflow). Expose in both
places (the original app's mistake — two homes, one a stub; rejected in DR-11 and still rejected).

### DR-33 — Registration review on the payment step is schema-driven

**Decision:** The payment step's "Review registration" (§7.2) is generated from the form's
`dataSchema`/`uiSchema` and the entered data, using rjsf's own schema resolution
(`retrieveSchema`) to expand `$ref`s, `dependencies` and `if/then` against the data. Per-section
pricing summaries come straight from `serverPricingResults`, labeled from the pricing logic,
leaving out components that come to exactly $0 (the totals always show; negative amounts stay).
**Context:** Events define arbitrary registration and camper fields, so the review can't be a
fixed layout. The same schema that rendered the form already carries titles, `enumNames` and
conditional structure; reusing it (and the same resolver the form engine uses) keeps the review
in lockstep with the form for every event with no per-event configuration. A per-event review
template would be a second thing to author and would drift from the schema.
Events define many optional components (add-ons, per-camper extras, the handling fee when
paying by check) that are $0 for most registrations; listing them buried the real charges (#666).
**Alternatives:** A per-event Handlebars/Jinja "review template" (extra authoring, drifts).
Dumping the raw form data (unreadable enum codes and keys). Re-rendering the form read-only
(rjsf's `readonly` mode keeps widget chrome and empty fields, and is far noisier than a rundown).
Hiding $0 lines in the admin's fee breakdown too — the admin keeps them, since a registrar may
want to see or override one (DR-56).

### DR-34 — Per-event validation messages as a path-keyed lookup

**Decision:** Each event stores its validation messages as a separate JSON field,
`registration_error_messages`, keyed by field path (array positions as `*`) and then by ajv
keyword, with Handlebars message templates and an event-wide `*` default (§7.1). The form
applies them inside its validator — wrapping `@rjsf/validator-ajv8` so each validation pass's
errors are resolved against the data being validated — and rewrites both the inline `message`
and the error list's `stack`. Summary errors from failed conditional branches, and duplicates,
are blanked rather than removed. The Settings editor (§8.8) offers fields from the registration
form's full schema as served to registrants.
**Context:** A registrant who picked a non-final lodging option ("RV Camping" without a length)
saw only "must have required property 'id'": the error list showed ajv's raw text (a transformer
had only rewritten `message`, which the list doesn't display), and the lodging picker showed no
error at all. Events needed their own wording for such cases. The lodging schema is built by
the server rather than stored with the event, so messages can't live inside the event's JSON
Schema; a path-keyed table covers server-built and conditional fields alike, and keeps all of an
event's wording in one editable place. rjsf validates before the parent receives `onChange`, so a
`transformErrors` prop closing over `formData` would see the previous keystroke; the validator
receives the current data. Errors must stay in the list for rjsf to block submission, so noise is
hidden by blanking its text. The stored `registration_schema`/`camper_schema` lack the
server-built lodging fields, so the editor reads the served form schema instead.
**Alternatives:** An `errorMessage` keyword inside the JSON Schema (ajv-errors) — can't reach
server-built fields, and scatters wording across schemas. A per-field `ui:errorMessages` in the
uiSchema — rjsf has no such option, and a table is easier to review and edit as a whole.
Hard-coded client messages — no per-event wording. Registration-type (invitation) overrides of
the messages — deferred; they can later be merged like the schema overrides.

### DR-35 — Server-built, read-only template variables

*The API default this describes (legacy reports) changed in DR-40.*

**Decision:** A new kind of report renders from variables the server builds itself
(`variables_source: 'server'`, §8.7), alongside the legacy kind whose variables the client
uploads. The server builds a relationship-resolved model of the event in a fixed number of
queries: typed, plain-data objects (`event`, `registration`, `camper`, `lodging`, `payment`, …)
linked to each other (`camper.registration`, `camper.lodging`, `lodging.all_campers`), with
decimal money, real dates, and derived fields such as `event.nights` and `lodging.full_name`.
The objects are read-only to templates. Legacy reports stay the API default and keep working;
they move over one at a time.
**Context:** To render a report, the client built the whole event (six queries plus
augmentation) and posted it; Camp Harmony's bundle was about 10 MiB and hit request-size limits.
Templates had to join data through string-keyed lookups (`lodgingLookup[camper.lodging|string]`)
and mutate objects with `.update()`. The server already has the data, and one clean model can
serve reports and emails alike. Read-only objects mean one template can't corrupt the data
another part of the same render sees, while templates can still build their own lists and
dicts. Keeping the legacy path avoids rewriting the 62 existing `data/` reports at once.
**Alternatives:** Keep posting the bundle but compress or trim it — still slow, still
lookup-based. Expose the legacy camelCase bundle shape from the server — keeps the awkward
lookups. Pass Django model instances — lazy queries per access, and model methods (`delete`,
`save`) reachable from templates. Convert every legacy report in one go — too much risk at once.

### DR-36 — Editor language services driven by the server's variable spec

**Decision:** The server publishes a machine-readable **variable spec** (the describe endpoint,
§5), generated from one Python registry plus the event's own schemas and pricing, and the
template editor's autocomplete and hover are computed from it on the client (§9.6). Jinja
highlighting is a custom Monarch tokenizer (`camphoric-jinja`), adapted from Monaco's twig
language without its HTML rules. Completion and hover providers are registered once per Monaco
instance and look up each editor's spec and context by its model URI. The completion logic —
working out what's being typed, the scope of loop/assignment variables, and the type of an
expression through fields, subscripts and list filters — is plain functions, unit-tested apart
from Monaco. Registry tests on the server keep the spec equal to what the renderer passes.
**Context:** Template authors had no autocomplete, no help and no preview. The server knows
exactly what each kind of template receives, including each event's own form questions, so
publishing that is the only way suggestions can be both accurate and event-specific. One spec
also feeds the help surfaces. Monaco has no Jinja language; twig's tokenizer assumes HTML
templates, while Camphoric's are mostly CSV, markdown and text.
**Alternatives:** A Jinja language server (e.g. via a worker) — heavy, and it still wouldn't
know Camphoric's variables. Inferring variables from a sample render's output — no types or
docs, and misses empty collections. Hand-maintained client-side type definitions — drift from
the server. Monaco's twig or handlebars modes — wrong syntax details and HTML-oriented.

### DR-37 — Sandboxed Jinja with limits and structured diagnostics

**Decision:** All server-side Jinja — new reports, and legacy reports — renders in Jinja's
sandboxed environment. The new environment also blocks mutating methods on Camphoric objects,
renders `None` as blank, and removes `lipsum`; the legacy environment stays mutable (legacy
templates rely on `.update()`), so it behaves as before apart from the sandbox. Renders have a
time limit and an output-size cap (reports 20 s / 10 MB, previews 5 s / 2 MB, emails 3 s /
512 KB). Every failure is returned as a structured diagnostic with its line (and column where
it can be found); tracebacks are logged, never returned. Misspelled fields on Camphoric types
render blank and are reported as warnings. `manage.py check_templates` renders or parses every
saved template, and CI runs it after importing the live event data.
**Context:** The report environment wasn't sandboxed, so a template could reach Python
internals. Admins write templates, but they shouldn't be able to run code on the server, and a
runaway loop shouldn't tie up a worker. An editor can only mark problems in the text if it
knows their lines; a raw traceback is unreadable to a template author. Jinja renders undefined
fields as blank, which hides typos; a warning keeps the lenient output but tells the author.
Checking the imported templates in CI catches breakage from changes to the model or the sandbox.
**Alternatives:** A strict undefined that fails on any missing value — breaks templates that
rely on blank output for missing optional answers. A separate render process per template —
stronger isolation but much slower. Leaving the legacy environment unsandboxed — keeps the hole
open.

### DR-38 — Emails move to Jinja, per template, with a report when one can't render

*The API default this describes (Mustache) changed in DR-40. The per-template engine is gone
since DR-45: every email is a Jinja email template; the failure report stands.*

**Decision:** The confirmation and invitation emails can be written in Jinja against the same
server-built variables as reports (DR-35). Each template records its engine
(`confirmation_email_engine`, `invitation_email_engine`: `mustache` | `jinja`), defaulting to
`mustache` at the API so existing events, the importer and the v1 client are unaffected; the v2
client creates new registration types in Jinja. Jinja emails render their subject too. A Jinja
template that doesn't parse can't be saved. If a Jinja confirmation email can't be rendered when
a registration completes, the registration still completes, the registrant is sent nothing, and
a report with every problem is emailed to the event's `confirmation_email_from` address; a Jinja
invitation that can't be rendered is refused with a 400 and not sent.
**Context:** Emails used Mustache with thin, hand-built variables (camper attributes flattened,
lodging as `'none'`), no subject templating, and no preview. A per-template flag lets each email
move when it's rewritten, and lets the `data/` emails be converted and checked before the
defaults change. A confirmation email with a hole in it (a blank name or total) is worse than
none — the registrant can't tell what's missing — so the organizer is told instead, with enough
detail to fix the template and follow up; failing the registration would lose a completed
payment. Parse errors are caught at save time because they break every email; problems that
depend on the data can only show when rendering, which is what the preview and
`check_templates` cover.
**Alternatives:** Convert every email at once with one switch — riskier, and events differ.
Send the registrant whatever rendered — can send a misleading email. Fall back to the old
Mustache template on error — there may not be one, and two templates drift. Block saving on any
render problem for the sample — samples can't cover every registration.

### DR-39 — Bulk-email recipients chosen by expressions, sent by a background command

*Superseded by DR-44 and DR-45: group email templates, with recipients chosen by conditions (and
an optional expression), are sent in batches through the outbox; the task-based bulk email and
its background command are removed.*

**Decision:** A bulk email's recipients are built from the event's registrations or campers
(or a typed list): a Jinja filter expression chooses them and Jinja expressions give each one's
address and name, with defaults. Every candidate is either a recipient or skipped with a reason
(no address, invalid, duplicate, expression failed), shown before sending. The list is rebuilt
from the current data at each send, keeping rows already sent, so a resumed or repeated send
never double-sends. Each copy renders against the event graph (DR-35), built once per run. The
v2 client sends in the background: the send endpoint starts `manage.py send_bulk_email` in its
own process and returns at once, and the client polls the task. Tasks whose recipients were
added directly through the API keep working as before.
**Context:** Bulk email had sending machinery but no way to choose recipients short of creating
them one by one, and its Mustache body only knew the recipient's address (#654). Expressions
reuse what template authors already write, so "everyone who owes money" is
`registration.balance > 0` rather than a new filter language. Showing who's skipped and why
catches missing or duplicate addresses before anything is sent. A long, rate-limited send in a
web request would tie up (and could be killed with) the worker; a separate process outlives
the request, and the existing run fields let the client follow and cancel it.
**Alternatives:** A Jinja template that outputs the recipient list as CSV (the 2024 WIP) —
flexible, but hard to validate per recipient or explain what was skipped. A structured filter
builder — friendlier for simple cases, but a second language that can't express everything the
variables allow. A task queue (Celery, RQ) — more infrastructure than one command needs.
Freezing the list when the email is composed — misses people who register before it's sent.

### DR-40 — Jinja and server variables become the defaults

*For emails, superseded by DR-45: there's no engine to default any more.*

**Decision:** The `data/` confirmation and invitation emails are converted to Jinja, and the API
defaults flip: new email templates (event confirmation, registration-type invitation, bulk
email) default to `jinja`, and new reports to `variables_source: 'server'`. Existing rows keep
what they were saved with — only the defaults change. The importer sends the engine for its
emails, and marks its reports `client` unless a report says otherwise, since the 62 `data/`
reports are still written for the browser bundle. Each converted email was checked with a
temporary comparison tool (since removed; it remains in the project history), which rendered the
saved Mustache and the candidate Jinja for every registration and invitation of the live-import
events and diffed them after normalizing the differences the conversion is meant to make (HTML
entities, dollar formatting, insignificant whitespace).
**Context:** DR-35 and DR-38 kept the legacy behavior as the default so existing events, the
importer and the v1 client weren't affected until the `data/` emails were converted. With them
converted and verified, new templates should get the model that has autocomplete, preview,
checks and a failure report; keeping Mustache as the default would leave any new API client on
the thin, unchecked path. The deployed image serves only the v2 client, which always sends the
engine and variables source. The conversion also fixes the emails' visible Mustache quirks:
amounts print as `$1,234.50` rather than `$1234.5`, text emails no longer contain HTML entities,
lodging reads `Cabins, Cabin 4` without the root's name, and lists no longer start with a stray
comma.
**Alternatives:** Keep the legacy defaults indefinitely — new API clients would keep creating
templates with the weaker model. Change existing rows' engines in a migration — the saved text
is Mustache and would break. Convert the reports too — out of scope (DR-35); they move one at a
time. Byte-for-byte equivalent output — would mean reproducing the Mustache quirks in Jinja.

### DR-41 — The data/ reports are converted to Camphoric variables, checked against the old output

**Decision:** Every report under `data/` (Harmony, Lark, the Jughandle Campout and Family Week,
74 in all, including the Handlebars ones) is rewritten as a Camphoric-variables Jinja report: plain
Jinja over the server's objects, with no lookup tables, no changes to Camphoric objects (own lists,
dicts and `namespace` instead), and camp dates from `event.nights`/`event.start` instead of
hardcoded lists. Handlebars reports become markdown reports. Each conversion was rendered
alongside the legacy report on the same data and compared: the legacy variables were built by the
client's own code (`store/augmented.ts`) and Handlebars reports rendered by the client's own
Handlebars helpers, and the test data was enriched (varied stays, answers, admin fields,
registration types, payments, registration dates), always inside a rolled-back transaction. The
outputs match, except for listed fixes: crashes (sorting on missing values, missing lodging or
answers), wrong totals, stale references whose intent was plain (fields that moved, renamed
registration types, dates that meant the camp's first day). Unclear stale references are kept and
marked `TODO` in the templates. The comparison tools were temporary and were removed once the
conversion was accepted (they remain in the project history).
**Context:** The legacy reports needed the browser to build and upload the whole event (#653)
and mutated the uploaded data to join it. New events are created from `data/`, so converting
those files moves every future event onto the new model. Comparing against the legacy output,
rather than reviewing the rewrites by eye, is what makes 74 rewrites trustworthy; building the
legacy variables with the client's own code avoids a second implementation that could agree with
a mistake. The live-import test data leaves most branches unexercised (no stays, admin fields or
registration types), hence the enrichment.
**Alternatives:** Keep the legacy reports and a server-built copy of the legacy bundle — a
permanent shim over the old, lookup-based shapes. Convert the reports without comparing — too
easy to change a total silently. Convert the reports saved in live events too — out of scope for
now; the same tools would do it, and are recoverable from history.

### DR-42 — The confirmation page renders on the server

**Decision:** The event's confirmation page is a Jinja markdown template rendered on the server
when a registration completes, with the confirmation email's variables. The payment step returns
the rendered markdown (`confirmationPage`) and the client only displays it, through its
sanitizing markdown pipeline. This replaces the Handlebars template the client used to render
with the variables it held (`paymentInfo`, `pricing_results`, …); it is a breaking change with
no compatibility path: an existing event's Handlebars page must be rewritten in Jinja (until it
is, registrants see the generic thank-you and the organizer is sent the problems). A page that
doesn't parse can't be saved. The `data/` pages are converted (their output checked against the
Handlebars version for the test registrations; amounts now print as `$1,234.50`).
**Context:** The page said the same things as the confirmation email with a different engine
and different variables, and could only use what the browser happened to hold. Rendering it on
the server gives it the whole registration (campers, lodging, pricing, payments), the same
autocomplete, help, preview and checks as the email, and one variable model for everything
organizers write. A broken page shouldn't block a completed registration, so it falls back and
reports, like the email.
**Alternatives:** Keep Handlebars with an engine flag per event, as the emails did — not needed:
the user chose a breaking change, and the few live events are re-imported each season. Send
rendered HTML — the client already sanitizes and styles markdown for every other message.

### DR-43 — Tests, stories and fixtures live in per-folder `test/` directories

**Decision:** Each source folder keeps its `*.test.ts(x)`, `*.stories.tsx` and fixture files in a
`test/` subdirectory (e.g. `pricing/test/calculatePrice.test.ts`) rather than beside the code.
Vitest (`src/**/*.test.{ts,tsx}`) and Storybook (`src/**/*.stories.tsx`) find them by glob,
and a story's id comes from its meta title (DR-59), not its path, so the e2e suite's story URLs
are unaffected.
**Context:** With tests and stories beside every component, folders were twice as long and the
production modules were harder to pick out. A `test/` directory per folder keeps them near the
code they cover (the DR-28 intent) while separating them from it.
**Alternatives:** Co-locate beside the code (the previous layout) — noisy folders. A single
top-level `src/test/` tree mirroring `src/` — the tests drift away from the code and every move
has to be made twice.

### DR-44 — All email goes through one outbox, delivered by a task worker

**Decision:** Every outgoing email (confirmations and their problem reports, invitations, group
email and tests) is queued as a row in an email outbox, rendered when it's queued, and delivered
in the background by a worker process. The row is the permanent record of what was sent, to
whom, from which account, and how delivery went. Delivery retries temporary failures with
backoff and keeps to each sending account's per-minute and per-day limits. Requests no longer
wait on the mail server: the payment step and the invitation endpoint return once the email is
queued. The worker runs on Django's Tasks API with a database-backed queue (`django-tasks-db`);
the outbox row, not the task, decides what gets sent, so a task that runs twice or late can't
send twice.
**Context:** Email was sent inside web requests: a slow mail server delayed registration, a
dropped connection turned a completed registration into an error, a retried payment request
could send a second confirmation, nothing was retried, and nothing recorded what was sent. Bulk
email ran in an unsupervised subprocess. Gmail-style daily sending caps make pacing a correctness
issue, not only a nicety.
**Alternatives:** A Postgres outbox with a hand-written worker loop — viable, but the Tasks API
gives the same design a standard interface and a maintained worker. Celery or RQ with Redis — more
moving parts than Camphoric's volume needs. Procrastinate — capable, but needs psycopg 3. Keep
sending in the request and add retries there — still ties registration to the mail server.

**One connection per chunk (addition):** Having sent its message, a delivery keeps the SMTP
connection open and sends the sending account's other due messages over it — the most urgent
kind first, each claimed and checked against the account's limits like any other — up to 50
messages or two minutes, stopping at a limit or after a failed send. The other messages' own
wake-ups then find nothing to do. A group email to a few hundred people signs in to the mail server
a few times instead of once per message, which is faster and looks less suspicious to providers
such as Gmail. A separate task per chunk was the alternative; reusing the per-message wake-up keeps
one delivery path, and a message's row still decides whether it's sent.

### DR-45 — Every email is an email template, in Jinja

**Decision:** The registration confirmation and each registration type's invitation are stored as
email templates (`EmailTemplate`, with a `purpose`), linked from the event and the type and
created with them, alongside the templates for emails sent to groups. All of them are Jinja; the
Mustache engine is removed. A migration moves the existing text into templates, converting any
Mustache email mechanically: it reads the template with chevron (the library that rendered it),
resolves each name through the section scopes the way Mustache did, and maps it to the event's
variables, using the event's form schemas to tell lists from objects. Checked against the `data/`
emails as they were in Mustache, rendered both ways for the sample registrations, the output is
identical except that a camper's full lodging name no longer starts with the root lodging (the
camp itself) and the email loses a trailing newline. Anything it can't convert (a partial,
changed delimiters) keeps its text with a note, and the template checks report it.
**Context:** The two automatic emails were fields on the event and the registration type, with
their own engine each, while group emails were becoming templates — three places and two engines
for one kind of thing. One model gives one editor, one set of checks and one list of the event's
email, and removing Mustache removes a second variable model that had to be explained.
**Alternatives:** Keep the fields and only list them beside the templates — two storage models
remain, and Mustache with them. Convert by hand, as the `data/` emails were — live events hold
emails nobody here has seen, so a checked mechanical conversion is safer than asking every
organizer to rewrite theirs.

**Group email recipients and sends (addition):** A group email's default recipients are chosen with
conditions built field by field — a field from the event's catalog, an operator offered by the
field's type, and a typed value — stored as rules JSON the server evaluates against the same
variables a Jinja expression sees; a Jinja filter expression remains under Advanced, and both must
pass. The automatic emails are listed with the group emails but stay edited where they're set up
(the event, the registration type), which already offer previews for their own records. Each
send is a batch that records the recipients the admin reviewed (by key) and a snapshot of the
template; a task prepares it — at its time, for "send later" — rendering one copy per key through
the outbox (DR-44), so its progress is its copies' statuses. An ad-hoc filter while sending can
change who is chosen but not the source or the address and name expressions, which the batch
takes from the template.
**Context:** Most organizers don't write Jinja; the questions they ask ("who still owes money",
"vegetarians in the cabins") are one field compared with one value, which a builder covers
without code, while the expression keeps anything else possible. A catalog from the event's own
schemas names the event's real questions and choices, so a condition can't misspell a field.
Sending exactly the reviewed keys means what the admin confirmed is what goes out, even when data
changes before a later send; the snapshot lets the template be edited or deleted without changing
a send's record.
**Alternatives:** Expressions only (the task-based bulk email) — needs Jinja for every list. A
query language or nested groups — more than these lists need; any/all of flat rows plus an
expression covers them. Editing the automatic emails in the Email section too — a second editor
for the same text, without the confirmation's and invitations' own preview samples. Resolving the
recipients again when a send is prepared (the task-based bulk email) — the list could differ from
what was reviewed.

### DR-46 — SMTP passwords are encrypted; each account paces its own sending

**Decision:** An email account's password is stored encrypted (Fernet, under a `fernet:` prefix)
with a key from `CAMPHORIC_SECRET_KEY_EMAIL` (several comma-separated keys rotate: the first
encrypts, any decrypts; without one, a key is derived from Django's secret key). The API never
returns the password — only whether it's set, unset or unreadable (the key changed) — and a blank
password on an update keeps the stored one. Each account has a security mode (STARTTLS, SSL/TLS
or none), a timeout, and optional per-minute and per-day sending limits. Before sending, the
outbox worker counts the account's recent sends under a row lock on the account; over a limit,
the message waits — without counting as an attempt — until a slot opens, and the queue status
says why. An account an event or a sent email uses can't be deleted.
**Context:** Passwords were stored as plain text, in the database and every backup of it.
Gmail-style daily caps fail every message past the cap, so a large group email could use up a
shared account for the day; pacing per account turns that into a wait, and the lock keeps the
limits exact with more than one worker. Deleting an account used to delete the events using it.
**Alternatives:** Gmail OAuth — no stored password, but an OAuth app and token refresh per
organization. Encrypting with Django's secret key alone — rotating it would make every password
unreadable at once. Limits in the task queue — it has none, and limits kept per worker aren't
global.

### DR-47 — Replies go to the sender when no Reply-To is set

**Decision:** Every email has a Reply-To: the one its template (or the send) gives, else the sending
account's default Reply-To, else the email's own From address. The outbox fills it in when the
email is queued, so the history shows where replies go.
**Context:** Gmail's SMTP server rewrites an email's From to the account it signs in as unless the
From address is a verified "Send mail as" alias. A camp sending through a shared Gmail account
with From set to its registration address would otherwise get replies in the Gmail account's
inbox. A Reply-To equal to an unchanged From is harmless.
**Alternatives:** Require every account to set a default Reply-To — easy to miss, and one address
can't suit every event sharing the account. Fall back to the event's confirmation address — wrong
for a group email sent from a different address.

### DR-48 — Group email can be unsubscribed from, per event, with one click

**Decision:** Each copy of a group email carries a link, in a footer and as a `List-Unsubscribe`
header with `List-Unsubscribe-Post` (RFC 8058 one-click), to unsubscribe its address from that
event's group email. The link holds a token signed with Django's signing (the event and the
address), so it needs no login and can't be made for another address. Following the link shows
a page asking to confirm and changes nothing; confirming on the page, or the provider's one-click
POST to the link, records the address. The page is the client's (DR-154). Group email skips unsubscribed addresses when the recipients are worked out and again
when a send is prepared; confirmations, invitations and tests aren't affected. Organizers see
the list and can add or remove addresses. Links point at `CAMPHORIC_PUBLIC_URL`, else the host the
send was made from, recorded on the send because copies are prepared by the worker, outside any
request. An organization's email to past campers has a list of its own, the organization's
(DR-182).
**Context:** Gmail and Yahoo expect bulk mail to offer one-click unsubscribe and treat mail
without it as more likely spam; an event's announcements reach hundreds of people, and without a
way out, people mark them as spam instead, hurting delivery of every email the account sends,
confirmations included. Scoping it to the event keeps a camper who opts out of one event's
reminders reachable for next year's event, and keeps registration-related notices — which are
the event's business — out of the question.
**Alternatives:** A `mailto:` unsubscribe header only — nothing is recorded, and someone has to act
on each request by hand. Organization-wide unsubscribes — one opt-out would silence every
future event. An "essential" flag letting some group emails reach unsubscribed addresses —
more to explain, and easy to overuse; an organizer can still email someone directly. A link that
unsubscribes on GET — link scanners and previews would unsubscribe people who never clicked.

### DR-49 — Lists read as sections, one box per item

**Decision:** The form engine replaces the `@rjsf/mantine` array templates. An array field shows
its title as a section heading, like an object's, then its description and items. Each item is a
bordered box with its remove button in the top-right corner, and the add button is labelled from
`ui:options.addButtonText` (or "Add <item title>"). Reordering is off unless a field opts in with
`orderable: true`. The registration page also hides fields classed
`camphoric-hide-during-registration`, as the v1 client did.
**Context:** The theme draws an array as a filled, bordered `fieldset` with its heading on the
border, so a list such as Lark's parking passes looked unlike every other section, its heading
straddling two backgrounds. Its add button is an unlabelled "+" titled "Add Item", ignoring the
`addButtonText` the events' uiSchemas set, and it offered move buttons for lists whose order means
nothing. The v1 client had its own array template with a labelled add button and only a remove
button per item. Its registration-page CSS hid `camphoric-hide-during-registration`; without it,
registrants were shown the parking type organizers assign. DR-29 assumed the theme covered array
labels; it doesn't.
**Alternatives:** Restyle the theme's fieldset with CSS — its legend and fill are the problem, and
the add button would still be unlabelled. Change each event's uiSchema to turn ordering off —
every event's data would need editing and reimporting, when no registration list is ordered.

### DR-50 — Site-wide Camphoric permission groups, enforced by the server

**Decision:** Every admin user has one site-wide role — Admin, Registrar or Reporter — kept as
membership in a Django group of that name and called their **Camphoric permission group**. A
superuser always counts as Admin. Django access (`is_staff`: may use Django's admin site;
`is_superuser`: has every Django permission) is a separate setting that only superusers change,
and the API never looks at `is_staff`. Every admin endpoint is closed by default (DRF's default
permission is Camphoric's role check); public endpoints opt out explicitly, and a test walks the
URL configuration to keep it that way. Any role may read, including POSTs that only read (a
preview, a render); Registrars and Admins may write; organizations and users are Admin-only, and
user management answers 404 to everyone else so it isn't even confirmed to exist. When roles
arrived, superusers became Admins and other staff Registrars, so nobody lost access.
**Context:** Every admin endpoint checked only `is_staff`, so every staff user could do
everything — including editing any user and making them a superuser. Camps want some helpers to
see registrations and run reports without being able to change them, and user management kept
to a few. Each camp runs its own server, so one site-wide role per user is enough; groups need
no new tables and show in Django's admin. Keeping Django access separate means most users never
see Django's admin, and only superusers can grant it (otherwise an Admin could make themselves a
superuser through a second account).
**Alternatives:** Roles per organization — needed only if one server hosts several camps, and
every query would have to filter by organization. A role field on a profile model — a second
table for what a group already expresses. Tying Admin to `is_superuser` — would hand every Admin
raw database access through Django's admin. Keeping `IsAdminUser` on each view and adding checks
case by case — easy to miss one, where closed-by-default fails safe.

### DR-51 — A read-only admin for Reporters, from one permissions context

**Decision:** The admin shell provides the signed-in user's permissions (`canEdit`,
`canManageUsers`, `canManageOrganizations`) through a context. Controls that change data are
wrapped so they render only when the user can edit; form bodies are wrapped in a disabled
fieldset; schema forms and the code editors turn read-only on their own when the user can't
edit; the lodging timeline drops its drag sensors. The context's default is unrestricted, so the
public registration pages, Storybook stories and tests that render components on their own are
unaffected. A 403 that still happens gets a plain "You don't have permission to do that."
**Context:** A Reporter's view should show everything they may read without offering buttons
that would only fail. The server remains the authority (DR-50); the UI's job is not to invite a
refusal. Defaulting the shared form and editor components from the context covers most screens
without threading a prop through each.
**Alternatives:** Disable the whole admin with one fieldset — would also disable navigation,
tabs, filters and previews. Pass a `readOnly` prop down every screen — more churn, and easy to
forget on a new one. Show everything and rely on 403s — every attempted change would fail after
the fact.

### DR-52 — Passwords by emailed one-time link; superusers can set one to be changed

**Decision:** New users choose their own password through an emailed **set-password link**, and
anyone can ask for one from the sign-in form. The link is Django's password-reset token (single
use: it stops working once the password changes or the user signs in; it expires after
`PASSWORD_RESET_TIMEOUT`, 3 days by default) and opens a public page in the client
(`/account/set-password/:uid/:token`). Asking for a link answers the same whatever the address,
and is throttled. Account email goes through the outbox (DR-44) from `DEFAULT_FROM_EMAIL` and
the default mailer, and is hidden from the email history for anyone who isn't an Admin (it holds
live links; that of a user with Django access is hidden from Admins who aren't superusers too,
DR-116). When email doesn't work, an Admin can copy a link to hand over, and
`manage.py camphoric_password_link` prints one (or sets a password). A superuser can set a
password directly, by default requiring a change at the next sign-in; until then the server
refuses everything but changing it, and the client shows only that form.
**Context:** No endpoint set passwords, so new users needed someone with shell access. An
emailed link means the admin never knows the password and "forgot password" comes for free.
Test servers often send email only to a log, so the copy-link and command fallbacks keep them
usable. Setting a password is sometimes simply faster (a new helper at the registration desk),
and requiring a change keeps it from becoming their permanent password; enforcing that on the
server means a stale browser tab can't skip it.
**Alternatives:** Admins set every password — they'd know them, and resets would all go through
them. A server-rendered set-password page (as the unsubscribe page then was, DR-48, DR-154) —
this one belongs to the admin app, with its forms and validation. Enforcing the forced change only in the client — the API would still accept the old
password's session for everything.

### DR-53 — An audit log of changes, with old and new values

**Decision:** The server keeps an **audit log** with django-auditlog: every change to the event
data, organizations, email settings and users records who made it, when, and each changed
field's old and new values; deletes record the last values. A registration and the records under
it are logged only from when it's completed (DR-139). Only changes are logged, not reads, and
entries are kept indefinitely. Timestamps, PayPal's replies (they carry payer details and are
written once by the payment flow) and passwords are left out; pricing results are kept, so a
balance's history shows. The email outbox isn't tracked — its history already records each
message. Registrars and Admins can read a registration's or camper's history (Reporters can't);
superusers see the whole log in Django admin.
**Context:** The admin now has several users with different roles, and nothing recorded who
changed a registration, payment or lodging assignment, or what it said before — a mistaken edit
couldn't be traced or undone by hand.
**Alternatives:** django-simple-history (a full copy of each row per change, in a table per
model — more storage and migrations, for a whole-row view this admin doesn't need).
django-pghistory (Postgres triggers — also catches bulk updates, but ties the log to Postgres and
makes crediting the signed-in user harder). Logging reads too — far more data, for a privacy
audit nobody has asked for. Leaving pricing out — fewer entries, but no record of how a balance
changed.

### DR-54 — What a delete takes with it, shown before it happens

**Decision:** Deleting through the admin API never takes registrations, campers or payments with
it by accident:
- A lodging's campers are unassigned, their stay cleared.
- A registration type's registrations are kept with no type. Its invitations are still deleted,
  and so is its invitation email, rather than left orphaned.
- A deposit's payments are kept.
- A custom charge type campers still have can't be deleted.
- An organization with events can't be deleted, in the API or in Django admin.
- Only Admins delete events, and only before anyone has registered.
- An invitation outlives its registration.

Each rule is a foreign key's `on_delete` (`SET_NULL` or `PROTECT`), so Django admin follows it
too. Every delete is worked out first as a plan — what blocks it, what goes with it, what's left
changed — from Django's own delete collector plus a view's own rules (unassigning campers one by
one, so pricing is recalculated and each change is in the audit log, DR-53). The admin shows the
plan in the delete confirmation (`delete-preview`), and the delete carries out the same plan.
**Context:** An audit of every cascade found deletes that silently removed people's data:
deleting a lodging deleted every camper assigned to it or who had asked for it; deleting a
registration type deleted its registrations with their campers and payments; deleting a deposit
deleted its payments; deleting a charge type removed that charge from every camper's balance.
The confirmation dialogs couldn't say what would happen, because the client didn't know.
**Alternatives:** Refusing to delete a lodging while campers are assigned — safer, but moving
dozens of campers by hand first is the common case when reorganizing. Working out the preview in
the client — it would drift from the server's rules. A dry run that deletes inside a rolled-back
transaction — exact, but it would run the delete's side effects (signals, pricing, the audit log)
just to preview it.

### DR-55 — Soft delete for registrations, campers and payments

*Promo codes were later made soft-deleted too (DR-67).*

**Decision:** Deleting a registration, camper or payment through the admin marks it deleted
instead of removing it; Registrars and Admins can list what's deleted, with who deleted it, and
restore it. Only these three are soft-deleted — everything else is deleted for real (DR-54),
with the audit log (DR-53) keeping its last values. "Not deleted" is built into these models'
default managers: a deleted registration hides its campers, payments and charges without marking
them, so restoring it brings back exactly what went with it, while a camper or payment deleted
on its own earlier stays deleted. A deleted registration's price is left as it was, and
recalculated when it's restored.
**Context:** A mistaken delete of a registration or payment couldn't be undone; the models
already had an unused `deleted_at`. These are the records people type in and money depends on;
the rest (lodging, reports, templates, …) is set up by organizers and easy to recreate.
**Alternatives:** Soft delete for every model — many more places that would have to hide
deleted rows, and unique names blocked by deleted ones, for data that's cheap to recreate.
Marking the children too, with a shared timestamp to restore them together — more writes and
bookkeeping for the same result. Filtering deleted rows by hand in each query (the old
convention) — easy to miss in pricing, lodging counts, reports and the public flow; only joins
from another model (the lodging counts) still need it.

### DR-56 — Per-line pricing overrides, on top of JsonLogic

**Decision:** Pricing rules stay JsonLogic, written by developers. Registrars and Admins can set
the amount of any single price line of a registration or camper — tuition, meals, a donation, the
electronic-payment handling fee — with a reason, in place of what the rules compute; the total
can't be set, only its lines. An override is stored data applied right after its line on every
recalculation, so it survives later edits and everything after it follows. The admin shows the
computed amount it replaced; registrants only ever see the result. Overrides are in the audit log
and the change history (DR-53), from when their registration is completed (DR-139).
**Context:** #667 set out to "recreate pricing". Working through it: developers write the rules
and will keep doing so; every rule in the four events (lookup tables, age groups, per-day rates,
early-bird dates, registration-type exceptions, percentage discounts, caps) is expressible in
JsonLogic — the 40%-off-tuition discount of #568 already is. The need was one-off adjustments: a
registrar could only add a custom charge, a separate line, not correct the line that was wrong.
Replacing the engine is researched separately (#674); overrides sit on top of any engine.
**Alternatives:** Percentage overrides ("40% off this line") — more to explain, and a fixed amount
covers the one-off cases; percentages that apply to many registrations belong in the rules.
Overriding the total — the breakdown would no longer add up. Custom charges only — they add a
line rather than correcting one, and can't touch registration lines or the handling fee.
Replacing JsonLogic now (structured rules, Python pricing, an expression language) — a large
migration that doesn't address adjustments (#674).
**Amended by DR-88:** the electronic-payment handling fee is no longer a price line, so it can't
be overridden here; it's edited on its invoice.

### DR-57 — Organizers can mark lodging full or open

**Decision:** Each lodging node has an availability: **by capacity** (the default), **always
full**, or **always open**. It decides only whether the registration form offers the node as full;
the capacity and remaining-capacity counts are left as they are, for reports and the admin. A node
left by capacity is full when its remaining capacity is used up — unless something under it is
marked open — or when every visible choice under it is full. So marking every cabin full fills
the cabin area, and marking one tent spot open keeps its camp choosable. The server works this
out and sends `full` on each lodging node; the form follows it.
**Context:** The automatic cut-off doesn't always match what organizers want (#602): they need to
close a lodging type that still has room (it's being held, or they're reorganizing), or keep one
open past its count (they know the real space better than the numbers).
**Alternatives:** Setting capacity to the current count to close it, or raising it to open it —
the workaround organizers used, but it corrupts the counts reports rely on and has to be undone.
Hiding the lodging (`visible`) — it disappears instead of showing as full, which confuses people
who expected it. Working out "full" in the client — it would drift from the server's counts
and rules.

---

### DR-58 — Bundle Monaco; keep the React wrapper

**Decision:** Monaco is a dependency of the app (`monaco-editor`) and is bundled by Vite, lazily,
with its editor and JSON web workers; `@monaco-editor/react` stays as the React wrapper, with its
loader handed the bundled instance (`loader.config({ monaco })`). Only what the admin uses is
imported — the editor's features, JSON, and highlighting for Handlebars, Markdown and HTML — not
the whole package, whose TypeScript and CSS services add 8 MB of workers. Workers are emitted
into `static/` with the rest of the build, since that's all the server serves.
**Context:** The wrapper's loader fetched its own pinned Monaco (0.55.1) from jsdelivr, whatever
the lockfile said. So Dependabot's alerts on the installed copy (DOMPurify, inside Monaco) could
be silenced by an upgrade while browsers kept running the old one, and every admin session,
Ladle and the e2e suite depended on a third-party CDN being reachable.
**Alternatives:** Pinning the loader's CDN path to the installed version — keeps the CDN
dependency, and the two can drift again. Replacing the wrapper with our own component — about 150
lines to own and test (models per path, outside value changes without losing the cursor or undo
history, StrictMode, cleanup), for no fix beyond what bundling gives; revisit if the wrapper ever
blocks a React or Monaco upgrade. Importing all of `monaco-editor` — simplest, but ships the
unused language workers.

### DR-59 — Storybook replaces Ladle as the component workbench

**Decision:** The component stories run in **Storybook** (`storybook` + `@storybook/react-vite`),
built with the app's own `vite.config.ts` (its type/lint checker left out) and wrapped in the
app's Mantine provider and dark theme. Stories are CSF function stories (`StoryFn`). Each stories
file's meta title is its component's name in words (`'Confirm Delete'`), which gives the same
story ids Ladle derived from the file name (`confirm-delete--blocked`), so the e2e suite (DR-31)
opens the same stories at Storybook's `iframe.html?id=…`. Telemetry is off.
**Context:** Ladle ships its own Vite, and its last release (5.1.1, November 2025) is on Vite 6,
which by late 2026 gets security fixes only and loses support when Vite 9 ships. Ladle's move to
Vite 8 was merged in June 2026 but not released, and its pull requests have gone unreviewed since.
Because Ladle loads the app's Vite config, the app's own Vite and `@vitejs/plugin-react` upgrades
were held to what Ladle's Vite could run. Storybook supports Vite 5–8 and React 16–19 and is
actively released, so the workbench no longer gates the app's build tooling.
**Alternatives:** Staying on Ladle and letting the app move to Vite 8 alone — works, but keeps a
second, soon-unsupported Vite and caps `@vitejs/plugin-react` at a line that still supports Vite 6;
every future Vite major waits on a Ladle release. React Cosmos (maintained, any Vite) — its
fixture format means renaming and restructuring every stories file and changing every e2e story
URL. Storybook's costs: a larger install and slower build than Ladle, and its own major-version
upgrades (largely automated by `storybook upgrade`).

### DR-60 — A registration's notes are its free-text fields

**Decision:** Where the lodging screen shows "the registration's notes" (§8.6), it shows the
registration's top-level fields that its form renders as a textarea (`ui:widget: textarea`),
each under its own title — Lark's "Comments", for instance. Nothing is shown when none are filled.
**Context:** The old client read `registration.attributes.notes`, a key Lark's registrations
don't have (theirs is `comments`). The client is data-driven (§1), so it can't assume a field
name; a textarea is how an event asks for free-form text.
**Alternatives:** Every registration field in readable form — complete, but buries the notes
among addresses and phone numbers. Hard-coding `comments` and `notes` — works for today's events
only.

### DR-61 — Selecting a camper on the lodging screen shows their details in place

**Decision:** Clicking (or pressing Enter/Space on) a camper anywhere on the lodging screen
selects them — `?camperId` — and their lodging details show beside the open view (§8.6). Opening
the camper's record is an explicit action from those details.
**Context:** Clicking a timeline card opened the camper's record, leaving the lodging screen. The
card is also the drag handle: a drag starts only after the pointer moves 5px, so a slightly
shaky click navigated away, and the click the browser fires after a drag or resize did too.
Admins also needed a camper's lodging needs while placing them, and the old popover showing them
opened on hover — which fights with dragging and doesn't exist on touch screens.
**Alternatives:** A separate "open" control on each card — keeps navigation a click away but
leaves the details problem unsolved. Suppressing the click after a drag or resize — fragile
bookkeeping, and a short click would still navigate. A hover popover, as before.

### DR-62 — Timeline drop targets are rows, not day cells

**Decision:** Each unit's row is a single dnd-kit drop target; the day a camper lands on is read
from the pointer's position along the row (tracked during the drag). The day grid is drawn as a
background rather than an element per cell. Rows are memoized with stable callbacks, so starting
or ending a drag doesn't re-render the unchanged ones. The day columns share the available width
evenly, down to a minimum below which the timeline scrolls sideways; departure day (DR-65) is
drawn as a half column — its morning — since no stay reaches past its midday.
**Context:** With a drop target per unit per day, Lark (about 300 units over 10 days) had about
3,000 targets. dnd-kit re-renders every droppable and draggable whenever the target under the
pointer changes, and measures every droppable as a drag starts, so dragging stuttered: in a dev
build a pointer move took 78 ms on average (325 ms at the 95th percentile). With row targets it
takes about 14 ms (44 ms), and the page has half as many elements.
**Alternatives:** Memoizing the cells — doesn't help, since they re-render through dnd-kit's
context, not their props. Virtualizing the rows — more machinery than the problem needs now; worth
revisiting for much larger events. Pragmatic drag and drop (see DR-6).

### DR-63 — Narrowing the timeline to any set of lodging nodes; units grouped by where they are

**Decision:** The timeline can be narrowed to any number of lodging nodes, leaves included, chosen
from a searchable list of full paths, and kept in the URL (`?lodgingFilter`). Units are grouped
under their parent's path, the groups sorted by that path and the units by name in natural order.
**Context:** The filter offered only nodes with children, one at a time, so a top-level unit
with no sub-units (Lark's "Off Site") couldn't be picked, two areas couldn't be compared side by
side, and the choice was lost on leaving the page. The rows showed only a unit's own name
("Cabin 05"), which doesn't say which camp it's in, and came in id order, so a unit added later
sorted last.
**Alternatives:** Only the top-level areas — short, but can't narrow to one tent area. A
level-by-level picker walking the tree — one branch at a time, and slower to use than typing part
of a name.

### DR-64 — Dates display in local time

**Decision:** Dates are shown in the viewer's local time (§10). Date-only values are read as local
midnight of their own day, so a label always names the calendar day the value holds.
**Context:** DR-5 carried over the old client's practice of rendering day labels at a fixed UTC
offset. Organizers expect the dates they see to be in their own time, and reading a `YYYY-MM-DD`
value in local time gives the same calendar day as reading it in UTC, so the fixed zone bought
nothing for display.
**Alternatives:** Keep rendering in UTC — right for date-only values, but it shows timestamps
at the wrong hour and date for anyone outside UTC.

### DR-65 — No one stays over on the last day, enforced in the client

**Decision:** A camper's `stay` never includes the event's last day (§8.6). The lodging screen
doesn't offer it, and a drop or resize that reaches it stops on the day before. Only the client
enforces this; the server stores whatever days it's sent.
**Context:** A stay lists the days a camper is present, arriving midday on the first and leaving
midday the day after the last. At every camp the organizers have run, campers leave on the last
day, so a stay that includes it means a night that doesn't exist; the timeline allowed it, and
bars dragged to the end of the grid created one.
**Alternatives:** Validating on the server as well — would guard every writer (imports, the API),
but no other writer sets stays today. A per-event setting for camps where people do stay over —
no such camp yet; the rule lives in one helper (`stayableDays`), so it's easy to make
configurable later.

### DR-66 — Checkbox choices are saved in option order

**Decision:** A checkboxes field saves its chosen values in the order the schema lists the
options (§9.1). The client wraps the `@rjsf/mantine` base widget to reorder what it reports; the
server stores the list as sent.
**Context:** The base widget reports values in the order they were ticked (Mantine's checkbox
group appends each new one), so a camper who ticked Fri, Sun, Sat was saved that way, and the
confirmation email listed the days out of order. rjsf's own core widget keeps option order; the
Mantine theme doesn't. Fixing the stored order fixes every email, report and view at once, where
sorting at display time would need each template to know the option order.
**Alternatives:** Sort in each email and report template — every template would repeat it, and
Jinja templates don't have the schema's option order to sort by. Sort on the server — the server
doesn't otherwise interpret form fields. Neither reorders registrations already saved; those keep
their stored order.

### DR-67 — Promo codes carry their own discount logic

*Codes were later able to leave out some registration types (DR-107).*

**Decision:** An event's promo codes are records of their own (§5, §8.8): a label, the code
registrants type (matched without regard to case), whether it's enabled, an optional expiry, and
a JsonLogic expression for the discount with a scope — once for the registration, or for each
camper. A registration has at most one code. The discount is worked out after every other price
line and before the e-payment handling fee, as a positive amount, never more than the total (or
the camper's total) it comes off, so a code can't add a charge (§9.2). The event's own pricing
logic doesn't see the code. Registrants enter a code in the form just above advancing to
payment; the server checks it (`checkpromo`) as it's applied, and a code that's been typed but
not applied, or that the server refuses at submit, stops the registration from going through
(§7.1). Whether a code is usable is decided when it's applied: afterwards the registration keeps
it — through expiry, being turned off, or being deleted — and its discount is recomputed with
the code's current logic whenever the registration is repriced. Codes are soft-deleted (DR-55)
so deleting one never reprices a registration. Registrars can set or clear any registration's
code.
**Context:** Camps wanted discounts registrants unlock by typing a code (#651). An early server
attempt exposed the code's name to the event's pricing logic, which would have spread each
code's rules through the event-wide logic; keeping the logic on the code puts everything about a
code in one place that organizers manage in Settings. A per-camper scope is needed for discounts
like "half off each child's tuition".
**Alternatives:** Expose `promo.name` to the event's pricing logic — every code's rule would live
in the event logic, far from the code. A list of `{ var, label, exp }` components per code —
more to write for the common single-discount case. A signed amount added like any line — lets a
code add a charge and needs care to cap. Ignoring an invalid code at submit — registrants would
pay full price without noticing. Several codes per registration, or usage limits — not needed
yet. Hard delete that clears the code from registrations (SET_NULL) — would silently reprice
them; blocking the delete instead would leave unwanted codes in the list.

### DR-68 — No total is negative

**Decision:** The pricing engines (client and server) floor every camper's `total`, and the
registration's total once all campers are summed, at 0 (§9.2). Only the totals are floored: the
lines that make them up are shown as worked out, so a credit larger than what it comes off
still shows its full amount. The floor is applied before the promo code and the handling fee,
and holds whatever produced the negative amount — the event's logic, a negative custom charge,
or a registrar's override.
**Context:** Camp Harmony's campership was a credit taken off each camper's lodging; a
registrant gave a campership to an infant, whose lodging is free, and the infant's negative total
was taken off the adult's, doubling the adult's campership (#714). The form can't stop every
such combination, and the event's logic would need a floor on every credit, so the engine
guarantees it instead. A registration never has a negative amount owing; money owed back to a
registrant is a refund, not a price.
**Alternatives:** Hide the campership request for campers who pay nothing — Harmony-specific,
and the question shows before the price is known. Floor each credit at what it comes off in the
event's logic — every event's logic must remember to, and a forgotten one is the same bug.
Floor only the registration's total — one camper's credit would still come off another's
charges, which was the bug.

### DR-69 — Pricing logic must have a total

**Decision:** The server refuses an event's `camper_pricing_logic` or
`registration_pricing_logic` (400, on create or update) unless it's a list of components, each
an object with a string `var` and an `exp`, one of them with `var: "total"` (§5, §8.8). It
checks the shape only, not the expressions.
**Context:** The `total` lines are what everything downstream reads: the registration's amount
owed, the promo-code discount and its cap (DR-67), the floor at 0 (DR-68), the handling fee,
payments, and reports. Logic without one prices every registration at $0 with no error, and is
easy to do by hand-editing the JSON in Settings. Logic that isn't a list of `var`/`exp`
components makes pricing fail outright.
**Alternatives:** Check it in the client's Settings editor — the data loader and other API
callers would still get through. Treat a missing `total` as the sum of the other lines — not
every line is money (some are counts or rates), so the sum would be wrong.

### DR-70 — Lodging notes: an icon on the hierarchy, a details panel on the timeline

*Edit, offered here only in the hierarchy's details, is offered on both views since DR-75.*

**Decision:** On the hierarchy, a node with notes has an icon beside it that opens them on
click. On the timeline, units and groups whose node has notes are marked with an icon, and a
unit's or group's name selects that node (`?timelineLodgingId`), showing its details, notes
included, beside the timeline (§8.6). A node's name in the hierarchy selects it the same way
(`?lodgingId`), and its details there offer Edit. A unit's row label on the timeline is just its
name: its occupancy is in those details, and in the hierarchy. Notes are still edited in the
node's form.
**Context:** Organizers' notes on lodging (e.g. "1 bunk, 1 single - ADA") could be edited but
were shown only as the selected camper's unit notes, so they weren't in view while placing
campers (#520). The hierarchy has room beside each node for an icon; the timeline's unit labels
are narrow and its rows are packed with bars, so a side panel suits it, matching how a selected
camper's details show there (DR-61). Four ways were built and tried on real data before
choosing.
**Alternatives:** Each note's text under its node in the hierarchy, with an icon on the timeline
— long notes push the tree apart. Icons with popovers everywhere — a popover over the timeline
covers the bars being placed. A "Show notes" switch putting the text everywhere — timeline rows
grow to fit and the grid gets hard to scan. Hover popovers — no equivalent on touch screens, and
they fought with dragging (DR-61).

### DR-71 — Each lodging view keeps its own selection

**Decision:** The hierarchy and the timeline each have their own selected camper and lodging
node — `?camperId` and `?lodgingId` on the hierarchy, `?timelineCamperId` and
`?timelineLodgingId` on the timeline (§4, §8.6). Details opened in one view don't show in the
other, and each view's selections are still there on switching back.
**Context:** One `?camperId` served both views (DR-61), so a camper's details opened while
placing campers on the timeline followed the admin to the hierarchy, where they were working on
something else. The hierarchy keeps the original name, so a link to the lodging screen with a
camper selected opens on its default view as before.
**Alternatives:** Clear the selection whenever the view changes — one parameter, but switching
back and forth loses the camper being placed. Keep one shared selection, as before.

### DR-72 — The camper record shows its lodging and who's in the unit with it

*The stay became editable in this section: see DR-103.*

**Decision:** The camper's record has a read-only lodging section (§8.5): the unit and the
camper's stay, the unit's notes, and the other campers placed in the same unit with their stays,
each opening that camper's record, plus a way to the lodging screen with the camper selected.
Placing the camper stays on the lodging screen (§8.6).
**Context:** The old client's camper editor had a lodging tab, and organizers asked for the
unit's notes there (#520). Working from a camper's record, they also need to see who they're
sharing with, which otherwise means finding the unit on the lodging screen.
**Alternatives:** Only the unit's path and notes — leaves "who's in there with them" to the
lodging screen. Editing the stay here as well — the lodging screen already does it, with the
unit's occupancy in view; it remains the planned "Set the lodging stay" capability.

### DR-73 — The template editor can hide its preview and expand to fill the screen

**Decision:** The template editor (§9.6) has two ways to make room: hide the preview so the text
takes the full width (the problem count stays visible), and expand the whole editor — text,
preview and help — to fill the screen. Both apply everywhere the editor is used (reports, emails,
the confirmation page).
**Context:** Report templates are edited in a card on the reports screen and email bodies sit
beside their preview inside a dialog; organizers found both too cramped to write long templates
in.
**Alternatives:** Moving the preview into its own dialog — the preview is most useful while
typing, so it should stay beside the text. A draggable split between text and preview — more
machinery, and still bounded by the surrounding card or dialog. Expanding only the text without
the preview and help — loses the feedback that makes the editor worth using.

### DR-74 — The lodging views are labelled Layout and Assignments

**Decision:** On the lodging screen (§8.6) the hierarchy is labelled **Layout** and the timeline
**Assignments**. The URL values (`?lodgingView=hierarchy|timeline`, §4) and the selection
parameters keep their names, so existing links still open the same view.
**Context:** "Hierarchy" and "Timeline" describe how each view is drawn, not what it's for:
organizers set up and review the camp's lodging on one and place campers on the other.
**Alternatives:** "Full Tree" — still names the drawing. "Buildings & Units" — not all lodging is
a building (tents, RV spaces). "By Place" / "By Day" — accurate, but says less about what each
view is for. Renaming the URL values too — breaks saved links for no gain.

### DR-75 — Lodging details offer Edit on both views

**Decision:** A selected lodging node's details offer Edit on the timeline as well as the
hierarchy (§8.6), opening the same node form.
**Context:** DR-70 offered Edit only beside the hierarchy, where nodes are managed. While placing
campers on the timeline, organizers spot a unit whose capacity or notes need fixing and had to
switch views, find the node, and select it again to change it.
**Alternatives:** Keep Edit on the hierarchy only — the detour above. Edit the notes in place in
the details — a second way to edit one field, beside the form that edits them all.


### DR-76 — Incomplete registrations are deleted after the retention period untouched

**Decision:** Each night the task worker (DR-44) deletes the registration drafts (DR-140) with no
activity in `CAMPHORIC_INCOMPLETE_RETENTION_DAYS` days (30 by default, DR-139), counted from their
last activity. They're deleted for real, not soft-deleted (DR-55), and leave nothing in the audit
log, which starts at completion (DR-139). A draft holds no payment or PayPal capture, which begin
only once it's a registration (DR-133). Invitations and sent email that went with one keep their
rows, so an invitee can register again. The run is at 3 a.m. California time; a command runs it on
demand and previews what it would delete.
**Context:** Every registrant who stops partway leaves a registration behind, which piles up in
`incomplete_registrations` and the database (GitHub #339). A month leaves time to follow up
with someone who stopped, using the incomplete registrations a report or group email can reach.
**Alternatives:** Soft delete — restorable, but the Deleted list would fill with abandoned forms
nobody wants back. Counting from when the registration was started — would sweep one a
registrant came back to recently. A few days — too short to follow up. Deleting ones with a
payment too — money is never deleted by a background job.
**Note (DR-91):** a registrant who presses PayPal and doesn't finish is completed now, so they're
in the admin lists rather than left as an incomplete registration.
**Note (DR-140, DR-141):** an incomplete registration is a draft now, and there are no others.

### DR-77 — Keep PayPal's card button; block the page only after approval

**Decision:** Card payment uses PayPal's own Debit or Credit Card button, left enabled. The
payment page blocks interaction only once the payer approves (while the order is captured and
the payment posted), never while PayPal's popup or inline card form is open. Cancelling, an SDK
error, or a failed capture lifts the block. The button the payer clicked decides whether the
payment is recorded as `Card` or `PayPal`.
**Context:** Camp Harmony registrants (GitHub #646) were told to pay by card through the PayPal
button, though PayPal also showed a card button. Clicking that card button opens its form inline,
under the page, and the in-flight overlay, shown as soon as the order was created, covered the
form so it couldn't be filled in. Nothing lifted it short of leaving the page.
**Alternatives:** Hiding the card button (`disable-funding=card`) — PayPal advises against it,
since it's the way to pay without a PayPal account, and card payers would be pushed through the
PayPal popup. A separately hosted card-fields integration — more work, and more PCI scope to
consider.

### DR-78 — The handling fee paid online is kept; registrars can recalculate it

**Superseded by DR-88.** (Original decision: keep the handling fee charged online as a pricing
override of the registration's `handling` line, which a registrar could recalculate.)
**Decision:** When a registrant pays by PayPal or card, the server records the handling fee as a
pricing override (DR-56) at the amount charged. Later changes to the registration — a discount,
an adjustment, a camper added — leave the fee as it was. A registrar can recalculate it, which
sets the override to the fee the total works out now and keeps that; or change or remove it like
any override. Both engines round the fee in cents, a half cent up.
**Context:** The fee is a percentage of the total, so every adjustment after payment changed it,
which Lark found confusing (GitHub #622). Separately, the client and server rounded a half-cent
fee in opposite directions (the server's float `round`, the browser's `toFixed`), so a PayPal
payment of the client's amount often left a balance of ±$0.01.
**Alternatives:** Leaving the fee to recompute, with registrars overriding it by hand — what was
already possible, and what Lark found confusing. Charging the fee on each electronic payment
rather than on the total — closer to what PayPal charges, and it would cover a second payment
or switching from check (#623), but it reworks payments, balances and reports. Pricing only on
the server (#675) would remove the second rounding, but is a larger change.

### DR-79 — Ask before leaving unsaved template changes, through the router's history

**Decision:** A page editing a template registers a blocker with the router's history while its
edits are unsaved, so every navigation — links, back/forward, search-param changes, and
`beforeunload` — waits on a confirm dialog; the same dialog guards the page's own Cancel and
close actions. A blocker is released once its edits are saved, so the navigation that follows
a save isn't questioned. Where the editor unmounts on a page's own selection (Reports), the
page owns the guard and the form reports whether it has changed.
**Context:** Template text is long and was lost silently by clicking another report, closing a
dialog, or following the sidebar. The router's `useBlocker` needs a router in context, which
the components' unit tests and stories don't have; registering with `history.block` directly
does the same, and is skipped outside a router.
**Alternatives:** TanStack's `useBlocker` (needs a router in every test and story). A
`beforeunload` handler alone (misses in-app navigation, which is most of it). Autosaving drafts
(a larger change, and a saved template takes effect at once). Guarding every admin form, not
just templates — left for when it's asked for.

### DR-80 — A user's change history is what they changed, paged, for Admins

**Decision:** Users (§8.10) shows, for a chosen user, the audit entries crediting them as the
actor — every change they made, in every event — newest first, served 50 a page from
`/api/users/{id}/history/` with the user API's Admin-only permission. Entries keep the §5 shape
and its rendering, naming every object in full since the list spans registrations and events.
**Context:** Admins asked to see what a given person has been changing. The registration and
camper histories (DR-53) find entries by their registration/camper tags, which events, reports,
lodging and users don't carry, so a user's history is found by actor instead. One person's
changes over seasons run to thousands of entries (the dev admin had 858), so they're paged.
**Alternatives:** Changes made *to* the user's account (role, active, email) — a short list,
but not what was asked; it can be added as its own section. Showing every entry at once (the
registration histories do) — too many for one response. Tagging every entry with its event,
to show which event a change was in — needs a new tag on every audited model and old entries
wouldn't have it.

### DR-81 — Long changes are diffed line by line, with a small built-in diff

**Decision:** In change histories, a long structured or multi-line value is pretty-printed and
compared line by line — the changed lines with a little context, unchanged runs counted — rather
than shown whole; other long values are cut short with a way to see the rest; old values are
reddish and new ones greenish. The line diff is the client's own (a longest-common-subsequence
diff after matching the common start and end, which keeps typical edits cheap; past four
million line pairs the changed middle is shown as removed then added).
**Context:** A user's history (DR-80) and an event's own changes include whole pricing logic and
schemas — thousands of lines of JSON for a one-number edit — which made the lists too long to
skim and hid what had changed.
**Alternatives:** The `diff` (jsdiff) package — robust and fast, but a dependency for one view.
A structural JSON diff by key path — exact for objects, but JsonLogic is mostly arrays, where an
insertion shifts every later index. Always cutting values short — shorter, but doesn't show
what changed.

### DR-82 — A way back sits at the far left of the header, before the title

**Decision:** A screen's way back up to where it was reached from is a back-arrow icon button in
the app header, at the far left, immediately before the "Camphoric Admin" title, named for where
it goes, and not repeated in the page body. New ways back follow the same placement. This is one
of the few placements the spec fixes rather than leaving to the implementer.
**Context:** The Event Admin had its arrow in the header, left of the title, while the event
chooser had one in the page body next to its heading — two places for the same thing. Putting
every way back in one spot means it's always where the user looks for it.
**Alternatives:** Leaving placement to each screen, as the spec does for layout generally — what
let the two drift apart. Breadcrumbs — more than two levels of choosers don't exist to justify
them. A back link in the page body — scrolls away, and sits in a different place on each screen.

### DR-83 — Search params are written and read as plain strings

**Decision:** The router is given its own search parser and serializer: every value is written
as-is (URL-encoded) and read back as a string, with empty values left out; a value written
JSON-quoted (`"71"`) is unquoted on reading, so earlier links still work.
**Context:** TanStack Router's default serializer JSON-quotes any string that looks like a
number or boolean, so selecting report 71 wrote `?reportId=%2271%22`; its parser reads an
unquoted `71` as a number, which the admin routes' string-only search (`AdminSearch`) dropped —
so a typed or pasted `?reportId=71` selected nothing. The registration flow also sends the
address bar's query string to the server as is, where a quoted invitation code wouldn't match.
**Alternatives:** Keeping the default and accepting numbers in each route's `validateSearch` —
fixes reading, but URLs stay quoted. Storing ids as numbers in search — typed better, but every
selection, tab and table param is a string by contract (DR-2), and the quoting would remain for
string values like `new`.

### DR-84 — Users opens over the current page, kept in that page's URL

**Decision:** Users is an overlay over whichever admin page is showing — drawn full-screen with
a close button in the upper right, like the template editor's expanded view — rather than a
page of its own. Its state rides on the underlying page's URL (`?overlay=users`, `?userId`,
`?historyUserId`), so it's linkable, back/forward open and close it, and closing it only drops
those params: the page underneath was never left, so nothing reloads and unsaved work survives.
Opening or closing it therefore doesn't trip the unsaved-changes guard (DR-79). `/admin/users`
redirects to the overlay so earlier links work.
**Context:** Users is reached from the user menu on every admin page, usually for a quick look
or change, after which the Admin wants to be back where they were. As its own route it replaced
the page — losing scroll and in-progress edits, and returning only by the browser's back.
**Alternatives:** Keeping `/admin/users` as a route drawn as an overlay, with close going back —
simpler, but the page underneath reloads (losing scroll and edits, and asking to discard unsaved
template changes on the way in). Overlay state outside the URL — not linkable, and back
wouldn't close it.

### DR-85 — Home asks before any of its unsaved settings are lost

**Decision:** Home's unsaved-changes guard (DR-79) covers every setting Home saves — name, dates,
payments, pricing, template values and both templates — compared with the event as last loaded
or saved. After a save, the page takes the saved event from the server's reply, so a value the
server writes differently (a date) doesn't read as changed.
**Context:** DR-79 guarded only Home's two templates and left the other fields "for when it's
asked for"; it was asked for. Home's settings sit on one form with one Save, so losing a date
change is as easy as losing a template edit.
**Alternatives:** Keeping the guard to templates (DR-79) — what let other edits be lost silently.
Saving Home's fields as they change — no draft to lose, but a half-typed date or price would
take effect at once.

### DR-86 — The variable spec documents the methods of Python values

**Decision:** The variable spec (DR-36) describes the Python value types templates see —
`string`, `number`, `money`, `date`, `datetime`, `dict` and `list` — as `builtin` types whose
fields are a curated selection of their read-only methods, each with its signature and result
type. A type may name a `base` whose methods it also has: every Camphoric object and
event-specific type has `base: dict`, and a `list<T>` has the methods of `list`. The editor
offers inherited methods after a type's own fields and resolves `.name` to a method before a
key, as Jinja does. A rendered method — what a forgotten `()` or a key named like a dict method
(`camper.attributes.items`) prints — is reported as a warning. Server tests check every listed
method exists, is callable or not as described, and passes the sandbox on sample values, and
that no Camphoric object field shares a name with a dict method.
**Context:** Templates could call many methods (`.split()`, `.get()`, `.items()`,
`.is_zero()`) that autocomplete, hover and Template Help never mentioned; typing `.` after text
or a list suggested nothing, and type inference stopped at any method call. A form question
named `items` silently printed `<built-in method items …>`.
**Alternatives:** Listing every method Python offers — long, and most (`quantize`,
`expandtabs`, `fromkeys`) are useless or confusing in a template. Copying the dict methods into
each object type's fields — repeated in every type and the payload, and it breaks the drift
test that each object's fields equal its graph keys. A separate `methods` list per type — still
repeated for every object type, where one `base` says it once. Warning on any use of a dict
method name as a key — the method is sometimes what's meant; printing it never is. Flagging
calls to methods the spec doesn't list — they work, so a warning would be noise.

### DR-87 — Every payment belongs to an invoice

**Decision:** Money owed, paid and given back is kept as invoices and payments (§9.7). An invoice
asks for one chunk of a registration's balance: an `amount`, plus a `handling` fee once it's paid
online — one amount, not line items. Every payment belongs to exactly one invoice, which can
hold several payments and refunds; a payment recorded without one goes on the oldest invoice with
money due, or a new "Payment received" invoice for exactly it, whose amount follows its payments.
An invoice's status is worked out from its payments, never stored. The registration's own payment
fields (`initial_payment`, `payment_type`, `paypal_response`) are gone; templates still get them,
worked out from the registration invoice, so older templates keep working.
**Context:** The first payment was split between the registration (the amount the registrant
chose, in a JSON field) and the payments (only for PayPal, only when verifying it worked), and
admin balances read only payments, so a check registrant's balance and `initial_payment`
disagreed. Billing someone after the fact (#670), a second payment or a meal plan added later
(#353) and switching from check to PayPal (#623) all need a "this is what's asked" record apart
from "this is what was paid".
**Alternatives:** Line items on each invoice — every real invoice is "Registration balance" or "50%
Deposit" plus at most the fee, so a table of lines was overhead; charges belong on the price
(custom charges, overrides). A stored status — drifts when a payment is deleted or restored.
Payments optionally on an invoice — two kinds of payment, and the fee would have nowhere to go.
Keeping `initial_payment` alongside invoices — two records of the same thing.

### DR-88 — The handling fee is charged on each payment made online

**Decision:** The e-payment handling fee isn't part of the price. It's the event's percent of
an invoice's amount still due, to the cent, a half cent up, added to that invoice when it's paid
online (by the server, when it captures the PayPal order); paying by check adds none, and a
deposit paid online carries a fee on the deposit only. Registrars change it on the invoice, and
the admin's "Calculate" suggests it the same way (a small client `handlingFee` kept in step with
the server by shared rounding cases). Supersedes DR-78 and amends DR-56.
**Context:** On the total, the fee was charged in full on a deposit paid online and couldn't be
charged on a second payment, nor added when a check registrant paid by PayPal after all (#623);
it was also decided before the payment method was known (#675). DR-78 had rejected per-payment
fees as "closer to what PayPal charges, but it reworks payments" — invoices (DR-87) are that
rework.
**Alternatives:** Keeping the fee in the price with an override (DR-78) — the problems above.
A fee per payment rather than per invoice — a second online payment on one invoice would need
its own fee; one fee per invoice, on what it asks, is what the payer sees.

### DR-89 — The server works out the payment options

**Decision:** The registration step returns the event's deposit choices as payment options with
amounts worked out on the server (json-logic over the stored pricing results, within 0 and the
total), each with its online handling fee. The payment step posts the option's name; the
browser never computes an amount. Closes the gaps of #675 together with DR-90.
**Context:** The deposit was computed only in the browser and its total stored unchecked as
`initial_payment.total`; the check total was a second client pricing run (#675).
**Alternatives:** Evaluating in the browser and checking on the server — two evaluators to keep in
step for no gain, since the browser only displays the result.

### DR-90 — The server creates and captures PayPal orders

**Decision:** PayPal's buttons ask our server to create the order (the `paypal-order` step) and,
on approval, hand the order id back; the server checks the order is for this invoice and for
what it asks now, and captures it. Each order has one item, "Total for Invoice #{id} for {Event
Name}". A capture is recorded by its PayPal capture id (`paypal_transaction_id`, unique); an order
found already captured is recorded or returned, never captured twice. When PayPal's answer is
lost, the order stays pending on the invoice, the event's address gets the details, and
"Check PayPal order" settles it. Amends DR-77 only in where the order comes from: PayPal's card
button stays.
**Context:** The browser created the order for an amount it computed and captured it itself; the
server checked afterwards and, when the amount was wrong or PayPal unreachable, could only log
it ("fail open") — money was taken that the server couldn't confirm (#675). The order's item has
to name the invoice, which must exist first.
**Alternatives:** The browser creating the order after the server prepares the invoice — less
change, but the browser still sets the amount and captures, so mismatches and unverifiable
captures remain. A server-side webhook from PayPal — more setup, and still needs the capture
on approval.

### DR-91 — A payment button completes the registration

**Decision:** Pressing a payment button — Pay by check, PayPal or Card, or Finish registration
when nothing is owed — completes the registration: it's in the admin lists from then on, unpaid
until money arrives. A PayPal payment that doesn't go through leaves it completed and unpaid; the
registrant can try again (with another option, too), pay by check, or finish and pay later. The
confirmation email goes out when the flow reaches a result (check chosen, payment captured,
finished to pay later, nothing to pay) or, failing that, from the worker half an hour after
completion; once. The browser saves the payment step, so a reload resumes paying for the same
registration.
**Context:** A registrant who abandoned PayPal stayed incomplete — invisible to registrars, and
deleted after a month (DR-76), though they meant to register. (Since DR-140 the button also makes
the registration from its draft.) Sending the email at the button
press would tell a PayPal payer "amount due" moments before their payment; sending it only on
success would leave someone who closed the tab with nothing.
**Alternatives:** Completing only once paid (as before). Emailing at the button press. Emailing
only when the flow succeeds.

### DR-92 — Existing payments become invoices, balances unchanged

**Decision:** Migration 0076 builds invoices from what's there: each completed registration's
`initial_payment` becomes its registration invoice (from its first payment, or its price, for a
registration from before `initial_payment` was kept), with a PayPal or card payer's handling fee
moved onto it from the price and the matching payment linked; every other payment goes where a
payment recorded now would — the registration invoice while it has money due, else an invoice of
its own (a "Refund given" one for a refund recorded as a negative payment); a fee with nowhere
else to go gets a `migrated` invoice. The fee leaves the stored price without repricing. It then
checks every completed registration's balance is what it was, and aborts if one isn't. Going back
rebuilds the old fields (`initial_payment` recomputed, not byte-identical).
**Context:** Lark's live data (2,076 completed registrations, 1,846 payments, $3,695.58 of kept
handling fees) converted with every balance unchanged, also after migrating back and forward.
**Alternatives:** Converting only new registrations — two payment models in the code until old
events are gone. Repricing every registration — date-based rules would drift.

### DR-93 — Only Admins delete payments and invoices

**Decision:** Deleting a payment or an invoice is for Admins. Registrars record payments and
refunds, edit, cancel and reopen invoices, and restore deleted payments. An invoice anything was
ever paid on can't be deleted, and a refunded payment can't be. Every role reads invoices,
internal notes included; Reporters change nothing.
**Context:** A payment is a record of money received; deleting one changes a balance without a
trace in the ledger. Cancelling an invoice is the everyday way to stop asking for money.
**Alternatives:** Registrars deleting too (as before) — the risk the rule addresses. Hiding notes
from Reporters — they read everything else.

### DR-94 — Refunds are negative payments, through PayPal when paid online

**Decision:** A refund is a payment with a negative amount on the invoice of the payment it gives
money back from (`refund_of`), never more than is left of it. A PayPal or card payment is
refunded through PayPal's refund API by Registrars and Admins — all or part — and recorded with
PayPal's refund id; a request id made once per attempt makes a retry refund once. Others are
recorded by hand. An overpaid invoice offers to refund the difference.
**Context:** Registrars refund overpayments and lowered invoices (a dropped meal plan), and paid
more than once by check; refunds were already being recorded as negative payments by hand,
untied to what they refunded, and PayPal refunds were made in PayPal's dashboard.
**Alternatives:** A separate refund model — a second kind of money record the ledger would sum
too. Recording only, with refunds still made in PayPal's dashboard — the two drift apart.

### DR-95 — Invoices are paid through an unguessable link

**Decision:** Every invoice has a random link code (`secrets.token_urlsafe(24)`) and a public
pay page at `/invoices/{code}`, with no sign-in. The page shows the event's name, the invoice and
the campers as first name and last initial — never the invoice's notes, the registrant's email or
the rest of the registration. It pays the invoice online through the same server-made PayPal
orders as the payment step (DR-90), adding the handling fee only when it's paid (DR-88). Its API
is open to anyone and throttled per client. A Registrar copies the link or sends it in the
invoice email. Resolves #670 and #623 (switching from check to PayPal adds the fee then).
**Context:** Registrants who chose a check, abandoned PayPal or owe more later had no way to pay
online; registrars took card payments by hand. A link in an email is how payers expect to pay a
bill. The link may be forwarded, so the page shows only what someone paying needs to recognize
the bill.
**Alternatives:** A registrant sign-in — Camphoric has no registrant accounts. The registration's
uuid as the link — it's already in the payment step's API and would expose the whole
registration. Showing the registrant's email and campers' full names — more than a forwarded link
should reveal.

### DR-96 — Registrars make and send invoices

**Decision:** Registrars and Admins make invoices by hand (origin `admin`): any amount, or the
balance no invoice asks for yet ("Registration balance"), with a memo for the payer and a due
date. They send one to the registrant with the event's invoice email — an email template that
comes with the event (purpose `invoice`, context `invoice_email`, with `invoice.pay_url`), edited
on Home — and every role can copy its pay link.
**Context:** Lark asks for a deposit at registration and the rest later, and registrars add
charges after registering (a meal plan). Those amounts need an invoice to be paid online (DR-95).
**Alternatives:** Only invoicing the whole balance automatically — registrars bill a part, or
ahead of a price change. A fixed, built-in invoice email — every other email is an editable
template (DR-45).

### DR-97 — The registration window is date and time, in the event's time zone

**Decision:** `registration_start` and `registration_end` are instants, not dates, and each event
has a `time_zone` (an IANA name). Admins pick and read the window as clock times in that zone,
whatever zone their browser is in, and the client sends ISO instants with an offset; the server
refuses a datetime without one. Registration is open from the start (inclusive) until the end.
A new event's zone is the server's template time zone (`CAMPHORIC_TEMPLATE_TIMEZONE`). When the
change shipped, every existing event was put in San Francisco's zone and its dates became
midnight there.
**Context:** Registration should open and close at a set time at camp, such as 2 PM, not at
midnight UTC (the night before, in California). The picker's value has no offset, and the
server read such values as UTC, so a time entered in the browser's zone was stored hours off,
and a date-only column couldn't hold the time at all. Admins don't all sit in the camp's zone.
**Alternatives:** One zone for every event from server settings — simpler, but camps elsewhere
couldn't use it, and the client would still need the zone from the server. Keeping dates and
fixing only the picker — registration still couldn't close at a time of day. Showing the window
in the viewer's zone (as other times are, DR-64) — an admin elsewhere would see and edit times
that aren't the camp's. Templates still format datetimes in the server's template time zone;
moving them to the event's zone is a separate change.

### DR-98 — The admin shows the server's release version

**Decision:** The server reports the release it runs at `GET /api/version`, from its
`CAMPHORIC_VERSION` environment variable, which release images set from their tag (without the
`v`). The organization and event choosers show it as `v0.12.0`, or "unknown version" when the
variable is empty or unset, as it is in development and in images that aren't releases.
**Context:** Admins and developers need to see which release a server runs, for example to
confirm a deploy or report a bug against a version.
**Alternatives:** Building the version into the client bundle — the client built in development
and the one in an image can't know which release the server is, and the server is the one
deployed by version. Adding it to whoami (`GET /api/user`) — that response is about the user and
is polled to keep the session alive. A public endpoint — nothing outside the admin shows the
version, so it isn't advertised to anyone signed out. Setting it to `dev` in development — one
more variable to keep in each development setup, for what "unknown version" already says.

### DR-99 — Choosing a dropdown's chosen option keeps it

**Decision:** In form dropdowns, choosing the option that's already chosen keeps it. An
optional dropdown is cleared with its own clear control; a required one has none.
**Context:** The dropdown's default emptied the field when its chosen option was chosen again.
On a phone, opening a pre-answered dropdown (Camp Harmony's "first time at camp", answered "No"
by default) and tapping the answer to close it left the field blank, and as the field wasn't
required, the registration went through without an answer.
**Alternatives:** Making every such field required in each event's schema — it fixes only
those fields, and an optional answer was still lost by a tap. Keeping the deselect and adding
nothing — there'd be no way to tell an answer was cleared on purpose.

### DR-100 — The colour scheme follows the operating system

**Decision:** The client takes its light or dark scheme from the operating system's preference,
and uses light where none is reported.
**Context:** The client was always dark. Registrants and admins whose systems are set to light
got a dark page anyway, unlike the other sites they use. Browsers report the system preference,
and the UI kit can follow it, switching live, with no other change: every screen already works
in both schemes.
**Alternatives:** Always dark (the old behaviour) or always light — either ignores what the
person has asked for. Dark where no preference is reported — it keeps the old look for the few
browsers that don't report one, but needs its own check on top of the UI kit's.

### DR-101 — Light, Dark or System, remembered in the browser

**Decision:** Every page offers Light, Dark and System, with System the default. The choice is
kept in the browser's local storage.
**Context:** Following the operating system (DR-100) is the right default, but some people want
the other scheme for this site alone — a registrant reading a long form, an admin on a shared
screen. Registrants don't sign in, so the choice can't live with an account; the browser is
the one place every visitor has. Keeping System as a choice means overriding it isn't a one-way
door.
**Alternatives:** A two-way light/dark flip — the first use locks in a scheme, and there's no way
back to following the system short of clearing the site's data. A setting saved with the admin's
account — follows them between devices, but registrants have no account, and it would need a
server change for little gain.

### DR-102 — Form actions stick to the bottom of what scrolls the form

**Decision:** Every admin screen and dialog where something is edited and saved puts its
actions in one shared action area. It sticks to the bottom of whatever scrolls the form — the page, or the dialog's
body — while keeping its own place after the last field, and says when the screen's edits are
unsaved where the screen tracks that. Fields reached with the keyboard scroll to stop above it.
**Context:** Most screens put Save after the form (#757). On a long one — Home, or a schema in
Settings — the admin scrolled to the end to save, and only there learned whether anything was
unsaved. The registration and camper editors already pinned their actions below a scrolling
section; the other screens didn't. A sticky area stays in the flow, so scrolled to the end it
covers nothing, and on a phone it costs one row at the bottom of the screen. A dialog's title
already sticks to its top the same way.
**Alternatives:** A bar fixed to the bottom of the window — always over the last field unless
every page reserves room for it, and outside a dialog rather than in it. A second Save at the
top — two of the same button, and the one by the fields still scrolls away. A floating Save
button — covers content on a phone, and leaves Cancel and Delete at the end. Each screen
arranging its own — how the screens came to differ.

### DR-103 — The camper record sets the days present, saved with the camper

**Decision:** The camper record's lodging section (DR-72) ticks off the days a placed camper is
present, as checkboxes the admin can change; the camper's Save sends the new `stay` with the
rest of its edits, and leaves it out when unchanged. A camper not in a leaf unit has none to
set (DR-119).
**Context:** The old client's camper editor set the stay with a checkbox for each night, and
organizers asked for it back: a change of plans is usually handled from the camper's record, not
by finding their bar on the timeline. Sending the stay only when it changed means saving the
camper's answers doesn't undo a move made on the lodging screen meanwhile, nor drop departure day
from an older stay that has it (DR-65) unless the days were edited.
**Alternatives:** Keeping the section read-only, as DR-72 had it — the timeline can resize a bar,
but not leave a gap in a stay. A Save of its own for the days, as the old client had — two Saves
in one record, and a change made in one tab lost by saving the other. Setting days for an
unplaced camper — a stay without a unit isn't shown anywhere, and placing one sets its days
anyway.

### DR-104 — How they paid is the button they pressed; paying later settles nothing

**Decision:** A captured PayPal order is recorded as paid the way the payer chose: PayPal or Card,
by the button they pressed. PayPal's report of the order's payment source is used only when
nothing says (an invoice without a payment type). A registrant whose PayPal or card payment
didn't go through, and who is confirmed without paying (they finished to pay later, or the
worker's half-hour confirmation), has the registration invoice's `payment_type` cleared, so the
confirmation doesn't say they chose to pay online. Its pending PayPal order stays, and that order
is what marks the registration as an online payment not finished in the admin list.
**Context:** Testers who closed PayPal's window and then paid with the card button were told
they'd paid by PayPal (#758): PayPal's card button can report a card payment's source as
`paypal`, and that report overrode the button. Testers who closed PayPal's window and finished
to pay later were told they had elected to pay by PayPal (#759), as the invoice still held that
abandoned choice. The admin list's badge read the same field, so it moves to the pending order.
A confirmation sent after PayPal's answer was lost keeps PayPal, since that payment may have
gone through.
**Alternatives:** Trusting PayPal's payment source over the button — the cause of #758. Recording
Check when they finish to pay later — they never chose a check, and may pay online from an
invoice link. Keeping PayPal and leaving the wording to each event's template — every template
would have to work out that the choice didn't hold.

### DR-105 — An organizer's change to the registration invoice sticks

**Decision:** Once a registrar or admin changes what a registration invoice asks — its amount,
description or handling — or cancels or reopens it, the invoice records when
(`organizer_changed_at`), and the registration's payment step stops rewriting it. The step's
one option is then the invoice, for what it asks now: a page opened later asks the server for
its payment step and shows that; a page left open that posts an earlier option is refused, and
sent the fresh payment step to show instead. Paying the invoice records only how the registrant
chose to pay. While it's cancelled, the payment step is refused with a 409 telling the
registrant to contact the organizers. Changing only its memo, notes or due date doesn't count,
since the payment step never writes those. A registration's own invoice can't be deleted, only
cancelled: deleted, a payment page would make a new one at the option's amount.
**Context:** The payment step rewrites the registration invoice while nothing is paid on it, so
a registrant can switch option or method after an abandoned PayPal attempt (DR-91). It also
undid a registrar's change: a stale tab, or a registration resumed from the browser's saved
state, reopened a cancelled invoice or put back the option's amount (#766).
**Alternatives:** Paying the invoice as the organizer left it whatever option is posted — the
page would still show the option's amount, so a check payer could mail the wrong one (only
PayPal's window shows the real amount). Refusing the payment step without the fresh options — a
stale page becomes a dead end. Letting the invoice be deleted, and treating a missing one as
organizer-set — the page would have nothing to show what's due.
Counting any organizer edit, memo and notes included — it would stop a registrant changing
option for an edit that doesn't conflict. Reading the change history instead of a field — the
audit log isn't meant to drive behavior.

### DR-106 — Forms and pricing must agree on what a registration has

**Decision:** The server refuses to save an event's form schema when a field's `default` isn't
one of that field's choices (`enum`, or `oneOf`/`anyOf` of `const`s). It refuses to save its
schemas or pricing logic when the pricing reads a text or choice answer (`camper.<field>` or
`registration.<field>`, following a local `$ref`) that a registration may lack: one that isn't
required at the top of its schema, has no fallback in the logic, and isn't read only inside the
branch of an `if` whose condition finds it there (`{"var": …}` or `{"!!": …}`, or the branches
after a `{"missing": […]}`). A fallback is the `var`'s own default, or a constant right after a
bare `var` in an `or`, and it must be one of the field's choices. Numbers, lists, objects and
checkboxes aren't checked, choices or not: a missing one means none. Required is taken as a
guarantee, though it covers only registrations saved from then on: one saved before without the
answer still prices as no match until the answer is added, so the error suggests a fallback first
and says so. A save is refused only for problems it brings in, so one already in the event
holds up neither other edits nor a fix made one field at a time (as the importer sends schemas
before the pricing its overrides set). The same checks run, without a server, on every event
under `data/` in the data import validation, as each event is once its overrides have run; in
CI they can't be skipped.
**Context:** A Camp Harmony registration was priced at $0 (#771). The age field's default had
been left at a choice that no longer existed, so the form showed it blank; the registration went
in without an age, which wasn't required; and the pricing's fallback for a missing age was the
list of adult ages, which its `===` comparisons never match, so every rate fell through to $0.
Each step was legal JSON Schema and JsonLogic, and nothing reported it.
**Alternatives:** Requiring every answer the pricing reads — numbers and lists (donations,
parking passes) legitimately mean none when missing, and existing events would need fallbacks
added for them. Warning instead of refusing — nothing would make anyone fix it. Refusing a $0
price at registration — free registrations exist (staff, waived), and the registrant isn't the
one who can fix it.

### DR-107 — A promo code can leave out registration types

**Decision:** A promo code lists who can't use it (§5, §8.8): any of the event's registration
types, and, separately, registrants without an invitation (who have no type). Both are empty by
default, so a code is for everyone. The server refuses an excluded registrant's code with a
message that says why, both when it's applied (`checkpromo`, which takes the registrant's
invitation for their type) and when the registration is submitted (§7.1), and `hasPromoCodes`
counts only codes this registrant could use. As with expiry and being turned off (DR-67), it's
decided when the code is applied: a registration keeps its code if the code's exclusions or the
registration's type change later, and Registrars can still give a registration any live code.
Deleting a registration type drops it from the codes that exclude it, deleted codes included
(its preview lists those apart).
**Context:** Some registration types (staff, other invited types) already get special pricing and
shouldn't stack a promo code on it (#783). The code's `pricing_logic` can return 0 for them, but
then `checkpromo` accepts the code and the registrant sees it applied with no discount, every
code needs the same hand-written check, and nothing in Settings shows whom a code leaves out.
**Alternatives:** An allow-list (only these types may use it) — suits a code for one group, but
the cases in hand are a few types to leave out, and an empty allow-list meaning "everyone" reads
oddly. Both lists — more to explain for no case in hand. Treating registrants without an
invitation as always eligible — leaves no way to make a code for invited registrants only. The
`pricing_logic` workaround above.

### DR-108 — Only Admins delete promo codes

**Decision:** Deleting a promo code is for Admins (§5, §8.8). Registrars add and edit codes,
turn one off or let it expire to stop registrants using it, and restore a deleted one.
**Context:** A deleted code leaves the list Registrars work from, yet registrations keep it, and
changes made to it afterward — such as a registration type it excluded being deleted (DR-107) —
happen out of sight. Turning a code off stops its use just as well and leaves it in view.
Payments follow the same split (DR-93).
**Alternatives:** Registrars deleting too (as before) — codes vanish from view for an everyday
task that turning one off already covers. Admins restoring too — restoring only undoes a delete,
and Registrars restore deleted payments already.

### DR-109 — Saves are checked against the version they were made from

**Decision:** Every record counts its saves in an integer `version`, bumped in the database by
each save except one that only refreshes computed pricing. The client sends the version an edit
started from as `If-Match`, with only the changed fields; the server checks it under a row lock
and refuses a stale write with 412 and the record as it is now. The client then compares the
three versions field by field (and key by key inside objects such as `attributes`) and asks the
user to put their changes on top of the other person's or drop them — or, when the other person
changed nothing the edit covers, saves again from their version without asking. A pricing
recalculation writes only the prices, and every API write locks the row before reading it, so a
copy read before someone else's edit is never written back over it. A write to a camper, custom
charge or pricing override locks its registration first, as saving one reprices the whole
registration; taking them in that order, two writes to one family wait their turn rather than
deadlock. Edit forms stop following
refetches once edited. `If-Match` stays optional while the V1 client is in use. Lodging moves and
camper reorders send no version (§9.8).
**Context:** Several registrars work on an event at once, and the second of two saves silently
replaced the first (#770); edit forms also reset whenever a refetch landed, dropping unsaved
edits. Only the payment paths were guarded (row locks; DR-105).
**Alternatives:** `updated_at` as the token — `QuerySet.update()` skips `auto_now`, and two saves
can share a timestamp; rejected. `django-concurrency` — less maintained, and its model-level check
doesn't give the API a 412 with the current record; rejected. Bumping the version on every save —
saving a camper re-saves its registration and siblings' prices, so they'd look edited and
conflict falsely; rejected. Hard record locks — left behind when someone walks away mid-edit;
rejected (advisory edit leases may come later as a courtesy, with this as the safety net).
Requiring `If-Match` now — the V1 client doesn't send it; deferred until it's retired. Checking
lodging moves — a second quick move of the same camper would be refused while the first saves;
rejected. Last write wins (as before) — loses edits silently; rejected.

### DR-110 — Advisory edit leases show who is editing

**Decision:** A record being edited carries an advisory lease — who holds it, from which browser
tab, until when — taken when the user first changes something, renewed every 30 seconds while
the changes are unsaved, given up on saving, dropping or closing, and lapsing after 90 seconds
without renewal. Someone opening a record another tab holds sees who and since when, and the
record view-only until the lease ends or they take it over. Leases go over plain REST: a record's
lease is looked at every 15 seconds while it's open. They never block a save; the version check
(DR-109) keeps edits from being lost. Registrations, campers, the event's configuration,
registration types, promo codes, lodging, reports and group email templates carry them, and lists
of them mark the ones someone else holds, from the event's leases fetched once for the whole
admin; lapsed leases are purged nightly.
**Context:** Several registrars work an event at once (#770). The version check stops an edit
being lost, but only once someone has done the work twice; knowing a record is being edited
avoids the duplicate work.
**Alternatives:** Hard locks — orphaned when someone closes a laptop mid-edit, and they'd stop
the person who most needs to save; rejected. Taking the lease on opening a record rather than on
changing it — everyone who merely looks would show as editing; rejected. One lease per user
rather than per tab — a user's second tab would silently share the first's lease, so neither
would know the other was editing; rejected. Pushing lease changes instantly — needs the live
change feed; polling until then (now pushed: DR-112). Asking each list row for its own lease —
a request per row; one request for the event's leases serves every list instead.

### DR-111 — The server runs on ASGI, with psycopg 3

**Decision:** Production serves Django's ASGI application through gunicorn with uvicorn workers
(three by default), and talks to Postgres through psycopg 3, built against the system libpq.
Views stay synchronous: Django runs each request's view in a thread of its own, with its own
database connection, so each worker lets in at most `CAMPHORIC_WORKER_CONCURRENCY` requests at
once (default 4) and queues the rest, keeping connections bounded; one queued past
`CAMPHORIC_WORKER_QUEUE_WAIT` (30 s) is answered 503. A streaming response waits on the event loop
rather than a thread, but holds a slot like any request, so a long-lived stream must be let
past the cap. Template rendering's time limit is a deadline checked, through Python's
`sys.monitoring`, at every function call, loop turn and branch of the template's compiled code
and of the Jinja and Camphoric filters, tests and runtime it uses, so it holds in any thread and
through recursion; only a single call into Python's own C code (sorting a huge list) runs to its
end first. Legacy reports now have the 20 s report limit, where gunicorn's 30 s worker timeout
was their only bound. gunicorn's `--timeout` no longer stops a slow request: outside templates,
a view that never returns keeps its slot until the worker restarts, and once a worker's slots
are all held, requests to it get 503s rather than hanging. Behind nginx on a unix socket, gunicorn trusts the forwarded headers
(only nginx reaches the socket), so links keep https.
**Context:** The live change feed (#770) holds a response open per admin viewing an event; a
sync worker can't, and it listens on Postgres `LISTEN/NOTIFY`, which needs psycopg 3's async
notifications. The previous render limit used `SIGALRM`, which only a main thread receives, and
sync views under ASGI don't run in one.
**Alternatives:** A separate ASGI service for the feed alone, beside the sync app — keeps the
alarm, but every deployment would route one path to a second port; rejected. Redis with Django
Channels — more infrastructure than a one-way feed needs; rejected. gunicorn's own ASGI worker —
newer and less proven than uvicorn's; worth revisiting. A tracing
hook for the render limit — checks every line but slows every render; rejected. Running renders
in a subprocess to kill them — heavy for every email and preview; rejected. Checking the deadline
only in the sandbox's lookups, calls and arithmetic, or only at loop turns — comparisons,
filters and recursion slip past it; rejected. A watchdog that restarts a worker running any request too long — it would
take the worker's other requests down with it; left for later if a slow view ever appears.

### DR-112 — Live updates: notify, then refetch, over Server-Sent Events and Postgres

**Decision:** Each save or delete of a record admins edit (and each edit-lease change) sends a
notice of what changed — kind, id, event, action, who — never its contents, with Postgres's
`pg_notify` inside the saving transaction, so it's delivered only on commit, and identical
notices (a record re-saved by a repricing) arrive once. Each server worker has one connection LISTENing
for notices, and hands each to the Server-Sent Events streams open on its event; the streams
are outside the per-worker request cap. The client refetches through the usual endpoints, so
permissions, serializers and computed pricing stay in one place and the stream carries nothing
a user couldn't otherwise read. After a dropped listener or stream, everything is refetched.
Development servers run the ASGI server too; under a WSGI one the stream answers 503 and the
admin says live updates are off. A stream says hello only once its worker is listening, holds
no database connection while open, re-checks the session every 5 minutes, and counts against
the per-worker cap only until it starts. The client also refetches each entity's related
entities, as local saves do; closes the feed of a tab hidden a minute (browsers allow a site few
HTTP/1.1 connections, so the site should be served over HTTP/2); keeps polling a lease someone
holds, since lapsing sends no notice; and reopens a stream that has gone silent or been refused.
If a worker loses its listening connection, its open streams end, so admins see their live
updates reconnecting rather than a feed that has silently stopped. Restarting the app waits for
open streams up to gunicorn's graceful timeout (30 s), on any deployment, before they close.
Each notice refetches every open list of its entity in every admin tab, and each notifying
commit takes Postgres's notify lock; at a camp's scale (a few admins, a few registrations a
minute) that's small, and if it ever isn't, notices can be throttled per entity.
**Context:** #770: a change one admin makes should show in another's open views of the event
without a reload, within seconds, and survive network blips and deploys.
**Alternatives:** Pushing the changed data — duplicates the API's permissions and serializers in
the stream; rejected. Django Channels over WebSockets — two-way, which nothing needs (edits and
leases stay on REST), and a channel layer, usually Redis; rejected. A hosted push service
(Pusher, Ably) or Centrifugo — another service or vendor for a handful of admins; rejected.
Polling a changes endpoint — not instant, and constant load; refetching on focus remains the
fallback. Sending notices from `transaction.on_commit` — the same delivery, but repeated saves
of one record in a transaction would each send one; Postgres collapses identical notices itself.

### DR-113 — Reports print from a standalone document in a sandboxed frame

**Decision:** A Print control beside a report's download prints the output alone: the client
builds a complete HTML document of it (a `<thead>` table for CSV, the sanitized Markdown, the
text, or the HTML report's own document) with a print stylesheet, loads it into a hidden frame
sandboxed with `allow-same-origin allow-modals` and no `allow-scripts`, and opens that frame's
print dialog. Camphoric supplies the stylesheet — page margins, repeated table headers, rows that
don't split, and the `page-break` and `no-break` classes — and an HTML report can add its own
print styles after it. There's no print view with its own URL.
**Context:** #728: printing the reports page brought the admin chrome along, and an HTML report
lives in a sandboxed frame, so the browser's print gave no clean result. Authors need page
breaks (one cabin per page, a camper's block kept whole; #406). Markdown keeps `class` and
`style` on `div`/`span` through sanitizing, so the classes work there too.
**Alternatives:** A print-friendly route opened in a new tab — an HTML report would have to stay
in a frame there (its markup can't run in the app's page), and frames print poorly across pages;
not needed. Print styles on the admin page hiding the chrome — the HTML report's frame still
prints as one clipped box. Only author-written CSS — Markdown reports can't carry a `<style>`.
Only Camphoric's classes — would take away print CSS HTML reports can already write.

### DR-114 — Wide tables in templated text scroll in a box of their own

**Decision:** The markdown pipeline (§9.3) wraps each table it renders (but one inside another's
cell) in a `div` that scrolls sideways, after sanitizing, so a table wider than its column
scrolls there instead of widening the page. An area that scrolls both ways already, at most about a window tall (a report's output,
the expanded template editor's preview), lets its tables lay out as before, as does print. A box
that scrolls takes keyboard focus, as a labelled group, only while it scrolls.
**Context:** An event's text can hold a table wider than a phone: BACDS Family Week's six-column
camper rates are 472px wide, on a 393px screen. The whole registration page grew that wide, so it
scrolled sideways and taps could land on the wrong control. Registration is mobile-first
(DR-17). In a box at most a window tall, a tall table's own scrollbar would sit at its foot, out
of sight, so there the box's own scrolling covers it; on paper a scrolling box would cut the
table off. Chrome and Firefox let the keyboard reach a scrolling box without help; Safari
doesn't, so the client gives the box focus itself.
**Alternatives:** Making the table itself scroll with CSS alone (`display: block` with
`overflow-x: auto`) — no pipeline change, but changing a table's `display` can drop its table
semantics for screen readers in some browsers. Shrinking or wrapping the table to fit — a table
of prices is unreadable squeezed below its narrowest layout. Making every table's box focusable
— a tab stop, and a region announced, even for the many tables that fit. Asking events to keep
tables narrow — the text is theirs, and the client renders whatever the event defines (§11).

### DR-115 — The v1 client is removed; the v2 client takes over `client/`

**Decision:** The v1 client is deleted from the repository, and the v2 client moves from
`client_v2/` into `client/` in its place. It is the one frontend: the container image bakes it
in, the development Ansible role builds it from the checkout it provisions and installs the build into
`server/frontend_bootstrap/build/`, the dev compose `react` service runs its Vite dev server, and
releases attach only `frontend-build-v2.tar.gz`. The `js-build-main` branch and
the workflow that published v1 to it are retired.
**Context:** #798: the container image and the spec had already moved to v2, but Ansible still
deployed v1 from `js-build-main` (#797), and v1 had fallen out of step with the API — it edited
`confirmation_email_template`, which migration 0058 removed, so those edits were dropped, and it
knew nothing of invoices, promo codes, edit leases or email templates.
The release asset keeps the name `frontend-build-v2.tar.gz`, since `frontend-build.tar.gz` names
the v1 build on older releases.
**Alternatives:** Keep the v2 client in `client_v2/` — the suffix only distinguished it from v1,
which is gone. Keep v1 frozen alongside v2 — it would keep deploying through Ansible while
silently losing edits, and kept an outdated toolchain (React 17, Vite 4, ESLint 8) in CI. Have
Ansible download the release's `frontend-build-v2.tar.gz` — ties the frontend to a tag the role
doesn't check out (it provisions only the development VM, #797); building from the checkout
keeps server and frontend together.

### DR-116 — Only superusers act on the accounts of users with Django access

**Decision:** Changing, deactivating or deleting a user with Django access (staff or superuser),
and making or emailing a set-password link for one, is for superusers only; to anyone else the
server answers 404 with a `detail` saying only a superuser can manage the account. The email
history leaves out account email to such a user's address for anyone who isn't a superuser
(matched on the address, ignoring case). Admins still see these users in the users list, and
their change history. A set-password link also stops working when the user's Django access
changes, so a link an Admin made for someone can't be used once they're made staff or a
superuser; a regular user's link is Django's token unchanged. The client knows who has Django
access only when the viewer is a superuser (`django_access`, DR-50), so for other Admins it
offers those actions and shows the server's refusal.
**Context:** #794: only setting a password was kept to superusers. An Admin could get a working
set-password link for a superuser, or change their email and then ask for a reset, and sign in as
them — gaining Django's admin and the database, which DR-50 keeps from Admins. Staff accounts
(including those kept from before roles) open Django's admin the same way, and DR-50 makes Django
access a superuser's to grant. The account email in the history held the same live links, and a
link made for a user before a superuser promoted them kept working (Django's token doesn't cover
Django access).
**Alternatives:** A 403 — user management answers 404 to what a caller may not reach (the API
itself, setting a password); the `detail` says why, which tells an Admin no more than the
refusal itself, since the list already shows the user. Protecting superusers only — leaves staff
accounts, and Django's admin, open to Admins. Hiding these users from Admins altogether — Admins
would lose sight of who can sign in. Telling the client which users have Django access so it can
hide the actions — reveals what DR-50 shows only to superusers. Leaving the link out of the stored
message — the history shows exactly what was sent (DR-44), and an Admin can make a link for any
regular user anyway. A message sent to such a user's earlier address stays listed; its link
stopped working when the address changed (Django's token covers it). Adding Django access to
every user's token — would also void every link already sent to a regular user.

### DR-117 — The query cache is emptied on sign-out and when another user signs in

**Decision:** Signing out removes every cached query but whoami. A successful sign-in sets whoami
from the login response. A watcher on the whoami query resets every other query whenever whoami
becomes a signed-in user other than the last one seen in the tab (tracked per query client, by
user id), whether by a sign-in or a refetch; whoami becoming that same user again keeps the cache
(§6).
**Context:** #809: neither sign-out nor sign-in touched the cache, so on a shared computer a
Reporter signing in after an Admin signed out was shown the Admin's data (the users list,
registrations) straight from the cache for up to the 30-second stale time. The last signed-in
user is remembered apart from whoami because an expired session turns whoami anonymous: comparing
against whoami alone would either drop the cache when the same user signs back in, losing the
in-place re-authentication's point (DR-26), or keep it when someone else does. A sign-in resets
rather than removes, because a view still mounted under a re-authentication prompt keeps reading
a removed query's data until it re-renders; a reset clears it and refetches. A sign-out removes,
since the admin views unmount and a reset would refetch them as the anonymous user. Whoami is
kept so the guard never sees an empty user and flashes its loading screen. Watching whoami
itself, rather than the sign-in, also catches someone signing in as another user in a second tab:
this tab's next whoami check (on focus, activity or the interval, DR-26) brings the new identity,
and the watcher runs as the cache changes, before anything renders with it.
**Alternatives:** `queryClient.clear()` — also drops whoami (the guard flashes "Checking your
session…") and leaves mounted views on the old data. Clearing on every sign-in — simpler, but
re-authenticating after an expired session would refetch everything and could disturb edits in
progress. Reloading the page on sign-out — clears everything, but repeats the bootstrap (§3)
and does nothing for a sign-in after an expired session.

### DR-118 — The lodging picker is a named group of labelled dropdowns

**Decision:** The lodging picker (§9.1) is a group named by the field's title for assistive
technology, without showing the title. Each dropdown has a visible label — the parent node's
`children_title`, below the top level the parent's name — and a top-level dropdown without a
`children_title` is named by the field's title without a visible label. Whether a choice is
required comes from the schema — the field's own `required`, or its schema requiring `id` or
`choices` — and is shown by the labels' required mark and the controls' `required` state, not
by text in the placeholder.
**Context:** #811: the picker never showed the schema's title, and its dropdowns had only a
placeholder ("Area *"). Once a value was picked the placeholder was gone, so a screen reader
announced nothing about what the dropdown was, and the "*" was read as part of the text. The
server's lodging schema titles both the lodging section and the picker "Lodging", and the
section's heading already shows it, so showing the picker's title too — as a group label or as
the top dropdown's label — would repeat the same word two or three times. A dropdown is
read-only text to the browser, so marking it required leaves its own validation to the form's,
as before.
**Alternatives:** A visible group title — a section heading, as the Address field has, or a
label above the dropdowns, as a checkbox group has — repeats the section heading the server's
schema already gives. A `fieldset` with a `legend` — the same semantics, but a visible legend
repeats the heading too, and the form doesn't draw its groups as bordered fieldsets (even
lists, which the theme draws that way, are shown as sections; DR-49). `aria-label`s on the
dropdowns alone — named for assistive technology, but sighted users would still lose the
level's name once a value is picked.

### DR-119 — A camper in a leaf with no days counts as unassigned

**Decision:** On the lodging screen a camper is unassigned when their `lodging` is null or a
non-leaf node, or a leaf but their stay has none of the days a camper can be present (the
event's days but departure day, DR-65). One shared client helper decides it, and the timeline
lists such a camper with the unassigned and draws no bar for them. They still count toward the
leaf's occupancy, and the camper's lodging details (on the lodging screen, in the camper editor
and in the campers list) still name the leaf.
**Context:** #826: registration saves the node a camper chose as their `lodging`, with no stay.
When that node is a leaf, such as Lark's "Let registrar assign my lodging", the camper counted as
assigned but had no bar, so they couldn't be dragged in or out: the very campers the registrar
has to place. The days are what put a camper on the timeline, so a camper with none is not
placed, wherever they are.
**Alternatives:** Count only campers on a non-leaf as unassigned, and have registration build
such choices as branches — every event's form would have to avoid leaf choices, and data already
saved would stay stuck. Have registration set a stay — the days aren't known until the registrar
places the camper. Show "Unassigned" in the camper's lodging details too — it would hide the
unit they asked for, and the camper editor's days could no longer place them.

### DR-120 — A sent registration the server no longer has sends the registrant back to the form

**Decision:** When a payment-step request names a registration the server doesn't have, the
server answers 404 `{ detail, code: 'registration_not_found' }`, and the browser forgets the
sent registration it saved and returns to step 1 with the form data and promo code kept, asking
the registrant to send the form again (§7.1, §7.2). The browser acts on that code, and on any
404 from those steps: apart from the registration, the only thing they look up is the event,
and without it step 1 can't load either. It forgets the saved one only when it is the
registration that wasn't found — another tab may have sent a new one since.
**Context:** #769: the browser saves the sent registration and resumes it on a reload or
"Continue to payment" without asking whether the server still has it. When an organizer had
deleted it, or it had been purged as incomplete (DR-76), every payment button failed with
Django's "No Registration matches the given query.", and only clearing the site's data by hand
got the registrant out.
**Alternatives:** Show the error with a "Start a new registration" action — leaves the registrant
on a page that can't succeed, and starting over clears what they entered. Check that the
registration exists before offering "Continue to payment" — an extra request on every visit to
the form, and it still needs this handling for one deleted while the payment page is open. Key
on the server's message — it's Django's default wording, not a contract.

### DR-121 — The confirmation sweep waits on a recent pending PayPal order

**Decision:** The worker's confirmation sweep (DR-91) skips a registration whose invoice, not
cancelled, has a pending PayPal order made within the last three hours, and sends its
confirmation once that has passed. The invoice's `updated_at` stands in for when the order was
made, since making the order is the payment step's last save of the invoice.
**Context:** #767: a payer who leaves PayPal's window open for over half an hour and then approves
had already been sent the "unpaid" confirmation. The sweep's own population is people who pressed
PayPal or Card and left, so every one of them has a pending order: skipping while any order is
pending would mean no confirmation at all until a registrar pressed "Check PayPal order". The
sweep's wait on a capture whose outcome isn't known (#804) covers a payer who approved; this
covers one who hasn't yet.
**Alternatives:** Lengthening the sweep's delay for everyone — it also delays registrants with no
PayPal order in play. Skipping while any order is pending — walked-away payers would never hear
back. A dedicated timestamp for the pending order — a migration; `updated_at` is close enough,
and an organizer's later edit of the invoice only holds the email back a little longer.

### DR-122 — A PayPal refund is recorded for what PayPal refunded

**Decision:** A refund made through PayPal is recorded for the amount in PayPal's reply, not the
amount asked for, together with its request id. While it's open, the refund dialog keeps one
request id for each payment it refunds from, whatever the amount, so a retry refunds at most
once; refunding from another payment uses another id. A retry whose refund is already recorded
is answered from the ledger before PayPal is asked: that refund for the same amount, a 409 for
another. A retry whose first reply was lost reaches PayPal, which returns that first refund, and
is recorded for PayPal's amount — unless the reply's `up` link names another capture, or its
amount is more than is left of the payment, when nothing is recorded and it's reported as below.
A failure recording a capture or refund after PayPal moved the money — or PayPal saying an order
was already captured, then not answering what for — is handled as an unknown outcome: the
half-done write is undone, the event gets the PayPal problem email, and the caller is told
(`502 unknown`); a capture stays marked as started, so the worker asks PayPal about it again and
records it (#804), and for a refund (as for a lost answer) the registrar is told to try again
from the same dialog, and the email asks the event to have them do so, recording it by hand only
if that dialog was closed. A reply that doesn't fit is reported as such, with advice not to
retry, and emailed even after an earlier email about the same request. A
refund through PayPal holds its payment's row while it asks PayPal and records the answer;
recording, editing or restoring a refund takes the same row (after the refund's own, when it's
the one changing) before checking what's left, so it waits its turn. A refund whose payment is
deleted isn't restored.
**Context:** #767: PayPal answers a request id it has seen with its first refund. With one id per
dialog, a registrar who retried a timed-out refund with a different amount got PayPal's earlier
refund back, recorded for the new amount — the ledger and the payer disagreed. The same id sent
for another payment of the invoice would be answered with the first payment's refund. A database
error after PayPal moved money raised a bare 500 that nobody but the server log heard of. A
refund recorded by hand after such a failure has no request id, so the dialog's retry would
record PayPal's refund a second time; retrying is safe and records it once. A refund recorded,
edited or restored while one through PayPal was underway checked what was left before that one
committed, and the two could give back more than was paid; restoring a refund whose payment was
deleted counted it against a payment the ledger no longer has.
**Alternatives:** A new request id whenever the amount changes (as #767 suggested) — a refund
that went through but whose reply was lost, retried for a smaller amount, would then refund a
second time within what's left; with PayPal's amount recorded, one id keeps the ledger right
without that risk. Refusing a retry with a different amount on the server alone (#817 does this
for a refund already recorded) — a retry whose first reply was lost has nothing recorded to
compare with, so PayPal's amount still has to be what's recorded. Recording a reply for more
than is left, capped or as is — the ledger would disagree with PayPal or give back more than was
paid; a person has to look. Telling registrars to record a refund by hand when recording fails —
a retry from the still-open dialog then counts it twice.

### DR-123 — Registration checks the requested lodging on the server, one registration at a time

**Decision:** The register endpoint's `registration` step refuses a requested lodging the form
wouldn't offer — another event's, one not shown, one with choices shown under it, or one under or
at a choice offered as full — with the same notions the form uses: `visible`, and `full` from the
lodging tree (DR-57). Like the form, it doesn't count the registration's own campers against the
room left, so a party may fill the last places past capacity. Since DR-140 a place is taken only
when a registration is completed: drafts count for neither the check nor `full`, the check runs
again as a draft is completed, and that's where two can no longer both take the last place. A
registration asking for lodging locks the event's root lodging before counting, and keeps the
lock until the step's transaction (which saves the registration all or nothing, #806) commits,
so registrations for the same event's lodging queue up and each counts the ones before it.
Admin changes to a camper's lodging aren't checked: they may overbook.
**Context:** #795: "full" was only `ui:enumDisabled` on the form, and the server saved whatever
lodging id it was sent. Two registrants who loaded the form while one bed was left could both take
it, and a crafted request could book a full or hidden node, or another event's lodging, which
then fed pricing and that event's counts.
**Alternatives:** Locking only the requested nodes and their ancestors — finer-grained, but the
lock order has to be managed to avoid deadlocks, and registrations are few enough that one lock
per event costs nothing. Serializable transactions with retries — more machinery for the same
result. A database constraint — capacity is a sum over a tree with availability overrides, which
a constraint can't express. Checking without a lock — still lets two registrations take the last
place. Counting the
registration's campers together against the room left — stricter than the form, and wrong for
lodging counted in spots a party shares: on the campouts a party of six sharing one RV was
refused with every RV spot empty.

### DR-124 — Signing in is throttled: requests per address, failures per username

**Decision:** Every way of signing in with a password — the admin's `POST /api/login` and the
Django admin's login page (and, until DR-157 retired it, the importer's `POST /api-token-auth/`)
— is throttled twice. Every sign-in POST counts against the client's address, at the `login`
rate (`CAMPHORIC_LOGIN_RATE`, 10 a minute by default); a request refused for CSRF, and anything
but a POST, doesn't count. Every **failed** sign-in counts against the username tried (normalized
with NFKC and casefolded, since look-alikes sign in as the same user), from any address, at the
`login_username` rate (`CAMPHORIC_LOGIN_USERNAME_RATE`, 30 an hour by default). Over either limit
the server answers 429 with `Retry-After` without checking the password, and the sign-in form
says how long to wait. The DRF browsable API's own login (`/api-auth/`) is removed: nothing used
it, and the browsable API still works with a session from the admin. The throttles count the
connecting address unless `NUM_PROXIES` says how many proxies are in front (the development
Ansible role sets 1, for its nginx), so a client can't get a fresh count by writing its own `X-Forwarded-For`.
**Context:** #800: none of the sign-in paths was throttled, so passwords could be guessed without
limit, and the token endpoint needs no CSRF token, which made it easy to script. Counting by
address alone lets many addresses share the guessing at one username, so the username needs a
count of its own — and any per-username limit lets whoever exceeds it keep the user out: anyone
who fails at a known username 30 times an hour, from anywhere, keeps its owner from signing in,
even with the right password. Counting only failures, at an hourly rate, makes that take a
sustained effort, and a user's own correct sign-ins never count against them; whoever runs the
server can raise the rate or restart the app to let someone in. The counts live in Django's cache, which is per process by
default, so with several web workers the effective limits are that many times the rates.
**Alternatives:** django-axes (locks accounts out after failures, with its own models and admin)
— more than this needs, and it has the same lockout trade-off. Counting every attempt per
username — a person's own correct sign-ins would use up their limit, and the lockout would take
only a few requests a minute. No per-username limit — many addresses could guess at one account
unchecked. Removing `/api-token-auth/` — the importer got its token there then; it was removed
later, for personal access tokens (DR-157).

### DR-125 — Anonymous registration steps are throttled per client address

**Decision:** The register endpoint's anonymous `POST` steps share one throttle per client
address (DRF's `ScopedRateThrottle`, scope `register`, `CAMPHORIC_REGISTER_RATE`, 10 a minute by
default). The `GET`, posts by signed-in users, and the PayPal or card capture are left alone. A
refused step is a 429 whose `detail` asks the registrant, in plain words, to wait and try again.
The client address is the connection's own (`NUM_PROXIES`, 0 by default, which ignores
`X-Forwarded-For` so a client can't choose it); a proxied deployment sets `NUM_PROXIES` to its
number of proxies (the Ansible role writes 1 for its nginx, and a container behind one reverse
proxy sets 1), so the last entry of `X-Forwarded-For` is counted, since a client can write
anything before it. Counts live in each server
process's local-memory cache, so with several gunicorn workers a client may get up to that many
times the rate, depending on which worker each request reaches.
**Context:** #801: anyone could post the form, so junk registrations could fill the database,
and the check payment step emails a confirmation, carrying text the poster typed, to whatever
address the form gave. One honest registration makes 3 or 4 counted posts (the form; the
payment step asked for again as the payment page opens; then a check payment or a PayPal order;
and finishing unpaid if PayPal fails), more when PayPal is retried or the page reloaded, so 10 a
minute leaves room for that or for a household's two registrations, and anyone throttled waits
under a minute. Signed-in users have accounts an admin gave them, and the event importer and
bulk-registration tools post many registrations with a token. The capture only takes an order
the server made for a registration the counted steps already completed, and a 429 there would
throw away the payer's approval. Without `NUM_PROXIES` DRF counts the whole `X-Forwarded-For`
header, which a client can vary to dodge the throttle; and behind the Ansible host's gunicorn,
which trusts nginx's forwarded headers, the request's own address is the header's first,
forgeable entry.
**Alternatives:** A CAPTCHA — a third-party dependency and friction for every registrant; not
now. A cap on confirmations per address per event — stops the mail relay but not junk
registrations; worth adding if the throttle proves too loose. A longer window (per hour) —
stricter on spam, but shared addresses (an office, a camp's own network) would lock out honest
registrants for much longer. A cache shared by the workers (the database cache, or Redis) —
makes the count exact; worth adding as a follow-up, since every throttle would use it.

### DR-126 — Changing where an email account connects needs its password again

**Decision:** An update that changes an email account's `host`, `port`, `security` or `username`
must give the password again when the account has a stored one; without it the server answers
400 with an error on `password`. Fields sent with their current values don't count as changes,
and an account with no stored password (or one the server can no longer read) can change them
freely. The client checks the same rule before saving.
**Context:** #802: a blank password on an update keeps the stored one (DR-46), so a Registrar
could point an account at a server of their choosing, with security off, and send a test message:
the worker would log in there with the real username and password in clear text. The same steps
could probe internal hosts and ports, each failure's error shown in the email history.
**Alternatives:** Make email accounts writable by Admins only, as organizations are — Registrars
manage their event's email today, and re-entering the password closes the leak without taking
that away. Refuse private and loopback hosts — a local relay is a legitimate mail server, and the
password rule already keeps the stored password from going anywhere new.

### DR-127 — Signing in again keeps the admin mounted underneath

**Decision:** Once the admin has been shown, a lapsed session leaves it mounted under a sign-in
prompt that can't be dismissed (§6). Everything on the page but the prompt is made `inert`,
portaled dialogs, drawers and menus included, and Escape is stopped at the window before any
dialog underneath hears it. Inside the admin the current user stays the one whose admin it is
until they sign back in, so permission-gated screens and edit leases don't change underneath. The
admin is keyed by who is signed in: signing back in as the same user resumes it, unsaved edits
included, and reloads its data; signing in as someone else remounts it from scratch at the same
address, the query cache having been reset for them (DR-117). A lapse is found by session
monitoring or by the 401 handler's whoami re-check (§6); while that re-check runs, the admin
stays as it is. A deliberate Sign out is told apart from a lapsed session, and tells the admin's
other tabs (a `BroadcastChannel`), which return to the sign-in page too.
**Context:** #808: the guard rendered the sign-in page *in place of* the admin, which unmounted
every editor and threw away the in-progress edits DR-26 promises to keep. Keeping the admin
mounted is not enough on its own: with the user anonymous, permission-gated editors would unmount
anyway, and dialogs in portals sit outside the admin's own DOM. Another user's sign-in mustn't
inherit the previous user's screens or drafts.
**Alternatives:** Persist each editor's draft and restore it after sign-in — every editor would
need its own save/restore, and drafts would outlive the page. Keep the admin mounted for any user
who signs in — the next user would see, and could save, the previous user's unsaved work. Treat a
deliberate Sign out like a lapsed session — whoever signed out would leave their screens
(dimmed) behind a prompt for the next person at the computer.

### DR-128 — Pricing reads the date in UTC

**Decision:** The pricing context's `date` (and a new registration's `created_at`) gives the day,
month and year in UTC, on both sides: the server takes them from the moment the registration
is priced as of (DR-167), in UTC, and the client from the `getUTC…` parts of now (§9.2).
**Context:** #810: the client read the browser's local date while the server read UTC, so a rule
written with `date.day`/`date.month` (an early-bird deadline, say) changed price at a different
moment on each side. Registrants in the Americas saw the early price until midnight local time,
hours after it had ended on the server, then a higher total at payment.
**Alternatives:** Read the date in the event's time zone on both sides (DR-97) — what an organizer
most likely means by a deadline day, but it changes the server's prices for every event and
needs the zone in the register config; it remains possible future work. Keep the browser's local
date — the client's estimate would keep disagreeing with what the server charges.

### DR-129 — Links into the admin are made only from `CAMPHORIC_PUBLIC_URL`

**Decision:** Set-password links and the admin links in organizers' reports (a confirmation
that couldn't be rendered, a PayPal problem) are built only from `CAMPHORIC_PUBLIC_URL`. Without
it, no set-password link can be made — sending or copying one says to set it, and the attempt is
logged — and the reports leave their admin link out. Every development setup sets it (the dev
compose to the Vite server, the Vagrant VM to Django's forwarded port, the Ansible role to the
nginx site), and `manage.py check --deploy` warns when it's empty.
**Context:** #818: the links fell back to the request's host. A password-reset request is public,
so whoever sends it chooses the Host header; only `ALLOWED_HOSTS` kept a reset email from linking
to another site, where the link's token would be handed over.
**Alternatives:** Keep the fallback and rely on `ALLOWED_HOSTS` (and the deploy check that warned
when it allows any host) — one loose setting away from leaking reset tokens. Refuse only
set-password links — the organizers' admin links invite a sign-in on whatever site they name.

### DR-130 — Desktop-only e2e duplicates; no registration smoke in CI

**Decision:** An e2e test of an admin screen whose unit test already checks the same behavior,
and which depends on nothing about the screen or browser, is tagged `@desktop-only` and runs on
Desktop Chrome only; the mobile projects skip it (`grepInvert`). Every other test still runs on
all three projects (amends DR-31), the public registration's among them: registration is
mobile-first (DR-17), and only a real phone-sized browser checks that its controls can be
reached and used. CI leaves out the registration smoke and doesn't start the dev server for it; it still
runs locally, against a development backend.
**Context:** #910: the e2e suite ran 219 tests on two workers in about two and a half minutes.
About 15 admin component tests repeat a Vitest assertion in a real browser; running them on
three devices added nothing over one. In CI the registration smoke always skipped — there's no
backend — after waiting up to 20 s on each project, while its dev server ran the type and lint
checker alongside the browsers. The Sample Camp e2e (`docker.yml`) drives the real registration
form against a server.
**Alternatives:** Running only the viewport- or browser-dependent tests on mobile (a larger cut,
but layouts on mobile would then be covered only where a test checks them). Deleting the
duplicated e2e tests (they still prove the story renders in a real browser).

### DR-131 — API tokens expire a day after they're issued

*Superseded by DR-157: `/api-token-auth/` and its tokens are gone, replaced by personal access
tokens.*

**Decision:** A token from `POST /api-token-auth/` works for `CAMPHORIC_API_TOKEN_TTL` seconds
(86400, a day, by default; it must be positive) from when it was issued, however often its user
signs in. A request with an expired token is refused with 401 and the token is deleted. Signing
in returns the user's token while it has at least half its lifetime left; otherwise — nearer its
end, or expired — it replaces the token with a new key, even when the old token is sent along
with the password. Every sign-in therefore gets at least half a lifetime (12 hours by default).
A token added another way (the Django admin) counts from when it was made. Changing or
resetting a password still deletes the user's token.
**Context:** #818: tokens never expired, so one copied from a script's environment or log worked
for good. Tokens are used only by scripts — the importer (`data/`) signs in once per server per
run and keeps the token for the whole run (DR-124); the admin client uses its session. An import
takes minutes, so half a day covers any run, including one that starts just before an old token
would lapse. Handing back a live token's key while it has half its life left lets two scripts
signed in as the same user at once both keep working; a key that's never renewed means a leaked
one ends on time even while its user keeps signing in.
**Alternatives:** Restarting a live token's lifetime at each sign-in, keeping its key — a leaked
key would never expire while anyone signed in as that user within every lifetime. A new key at
every sign-in — another script's token would stop working mid-run. A lifetime that slides with
each request — a write on every request, and a token in steady use would never expire. Counting
only from when the token was made and handing it back until then — a run that started just
before it lapsed would fail part-way through. The importer signing in again on a 401 — the
half-lifetime guarantee already covers a run, and a prompted password would be asked for again.
django-rest-knox (per-client, hashed, expiring tokens) — a new dependency and a change to the
importer's sign-in for a single script user.

### DR-132 — Templated text keeps only CSS that can't draw over the page

**Decision:** The markdown pipeline (§9.3) still lets `div` and `span` carry `style`, but after
sanitizing keeps only declarations of color, background color, font size, style, variant and
weight, and text alignment, decoration and case, with plain values (words, numbers, units, `#`
colors and the `rgb`/`hsl` functions). A font size is an absolute keyword or at most `72px` or
`4rem`, and a text decoration takes keywords and colors only, no thickness. Everything else —
position, offsets, `z-index`, sizes, margins, transforms, `url()` and the like — is dropped. A
`class` keeps only `page-break` and `no-break`, the print classes a template has a use for.
**Context:** #818: the sanitizer let a `style` through whole, so an organizer's template (an
event description, the confirmation page, a Markdown report) could lay a fixed box over the
registration page — a fake Pay button, or a cover over the real form. Real events use `style`
for exactly what's kept: Jughandle Campout's waiver list sets `font-size` and `font-weight`, and
three events' Payments reports colour a balance with `color`; nothing in `data/` or the event
packages uses positioning or a `class`. A class reaches the same overlay without any `style`:
the app loads all of Mantine's stylesheet, whose stable class names include boxes fixed over the
whole viewport, and a template can't bring a stylesheet of its own, so the print classes are the
only ones that do a template any good. Two kept properties have a size of their own: a
`text-decoration` thickness paints a bar as thick as it says (`overline black 400px` covers
whatever is above the text), and an unbounded `font-size` (`100vw`, `40000px`) fills the screen
with one glyph. A cap on `em` or `%` sizes wouldn't hold, as each nested element multiplies its
parent's, so only `px` and `rem`, which don't compound, take a number.
**Alternatives:** Drop `style` altogether — breaks those reports, and templates have no other
way to colour text. Keep it whole — the overlay stays possible. Drop only Mantine's classes
(`m_…`, `mantine-…`) — any other global class with positioning, now or later, would get
through. Cap `em` and `%` font sizes too — nesting multiplies past any cap. Match the whole
`style` against one regular expression in the sanitizer's schema — one declaration it doesn't
like drops the others with it, and the rule is hard to read. A full CSS parser — more than a
short allowlist of properties and plain values needs.

### DR-133 — A pending PayPal capture isn't a payment until PayPal completes it

**Decision:** A PayPal capture is recorded as a payment only when its status is `COMPLETED` (or,
since refunded, `PARTIALLY_REFUNDED` or `REFUNDED`). A `PENDING` capture records nothing: the
order stays the invoice's pending order, marked (`paypal_capture_pending_at`) so the invoice is
held — it takes no other payment (nor one recorded by hand), what it asks (amount, handling)
doesn't change, and neither it nor its registration can be cancelled or deleted (nor the
registration cleared away by the nightly clean-up, DR-76) — the
registrant and the pay page are told it's processing, and the worker's sweep of unsettled captures (DR-90, #804) asks
PayPal again every half hour for 30 days, recording it once PayPal completes it and settling it
if PayPal declines it or no longer finds it. One still pending when the 30 days end stays held,
its order kept, and is no longer asked about: a registrar settles it with "Check PayPal order",
which asks about the held capture's order (`paypal_order_to_check`; an order made in another
tab as the capture went pending is refused, so it can't take that order's place), answers
`pending` for one still processing and starts another 30 days for one whose watch
had ended, and releases it when PayPal no longer finds the order as the invoice's. A denied or
lost capture, and the end of each watch, are emailed to the event, since the registrant was told
not to pay again (that it's processing, or, after a lost answer, that it couldn't be confirmed)
— but not news "Check PayPal order" overtook while PayPal was being asked. A repeated capture,
even one that read the invoice before it was marked, leaves the mark alone. The handling fee
recorded with it is the one its order added, kept on the invoice (`paypal_order_fee`) when the
order was made. Templates get `invoice.payment_processing`. Orders
are created with `application_context.payment_method.payee_preferred:
IMMEDIATE_PAYMENT_REQUIRED`, so PayPal doesn't offer funding that would leave the capture
pending.
**Context:** #767: the server accepted `PENDING` as a captured payment and booked it in full,
so an invoice showed paid for money the event didn't have, and nothing looked at it again if
PayPal then denied it (an eCheck that bounced). PayPal's Orders v2 reference says an order's
`COMPLETED` status can mean a capture that is pending or declined, and to check
`purchase_units[].payments.captures[].status` before fulfilling; a `PENDING` capture's funds
weren't yet credited to the payee, with a reason such as `ECHECK` or `PENDING_REVIEW`. Its
`IMMEDIATE_PAYMENT_REQUIRED` preference accepts only immediate payment (card, PayPal balance,
instant ACH) and "ensures that at the time of capture, the payment does not have the `pending`
status" (Orders v2 API reference, developer.paypal.com/docs/api/orders/v2/, schemas
`order_status`, `capture_status`, `capture_status_details` and
`payee_payment_method_preference`, version 2.36). A capture can still be pending for reasons it
doesn't cover (PayPal's review, the payee's receiving settings), so the capture status is
checked whatever the order asked for. A month is well past the few business days an eCheck
takes to clear; one still pending then is left to a registrar. It stays held then because PayPal
still has the payment and may yet complete it: were the invoice payable again, a new order would
replace the old one as its pending order, so "Check PayPal order" could no longer find the old
one, and a payment PayPal completed later would go unrecorded while the payer paid twice.
Cancelling or deleting a held invoice is refused for the same reason: the worker would record the
payment on a cancelled invoice, or lose it with a deleted one (or with its registration, which
hides its invoices). Its amount and handling don't change, and it takes no payment recorded by
hand, because the payment is recorded days later against what the invoice asks then: a $410
capture ($400 and its $10 fee) recorded after a $400 check, or after the amount was raised to
$600, would otherwise put no fee on the invoice and show $10 too much paid or too little due.
The fee itself is the one the order added, kept when the order was made: what's due can still
change some other way (a refund recorded meanwhile), and the event's percent, or whether it takes
payments online, can change before PayPal completes the payment. Writes to an invoice take its
registration's lock first, as the payment step and a capture do, so none deadlocks with them. A pending capture beyond a month
is one PayPal or the payee has to act on (PayPal's review, or a payment the payee must accept or
refuse in PayPal), so the registrar has a way to settle it there.
**Alternatives:** The newer `payment_source.paypal.experience_context.payment_method_preference`
(the reference marks `application_context` deprecated in its favor): it ties the order to the
PayPal wallet, but the order is created before the server knows which of PayPal's buttons
(PayPal, Card, Venmo, Pay Later) the payer finishes with, so it could refuse the others; moving
to it needs the button's funding source sent to the server. Recording a pending capture and
marking it (the ledger would still say paid for money not received). Handling `DENIED` and
`REVERSED` captures as they happen through PayPal's webhooks (`PAYMENT.CAPTURE.COMPLETED`,
`.DENIED`, `.REVERSED`): it would also catch a chargeback after a payment is recorded, but needs
a public webhook endpoint with signature verification; left for later. Asking about a pending
capture every minute with the unrecorded ones (more calls to PayPal for a state that changes in
hours or days). Letting the invoice be paid again once the watch ends, and keeping the old order
in a field of its own for "Check PayPal order" (a second order to track and check, and the payer
may still pay twice). Asking about a held capture forever (calls to PayPal for one that only a
person can settle).

### DR-134 — ESLint 10, with `eslint-plugin-jsx-a11y-x` in place of `eslint-plugin-jsx-a11y`

**Decision:** The client lints with ESLint 10 and `@eslint/js` 10. `eslint-plugin-jsx-a11y`
gives way to its fork `eslint-plugin-jsx-a11y-x`, with the fork's `recommended` rules (the same
34 rules, at the same levels, as jsx-a11y's `recommended`; §2). `eslint-plugin-react-hooks`
moves to 7 (its first major that supports ESLint 10) with its `recommended` rules, which add
the React Compiler's checks to `rules-of-hooks` and `exhaustive-deps`: refs aren't read or
written during render, state isn't reset in an effect (a form that starts afresh as it opens
compares what it's showing during render instead), and nothing is used before it's declared.
The few places that keep a flagged pattern on purpose disable the rule on that line, with the
reason: rjsf's `getTemplate` lookups (the registry's component, the same one every render), the
form engine's validator (it reads the latest messages as it validates; DR-34), the edit lease's
take (it sets state once the server answers; DR-110), and putting a newer version in an
unchanged form (the form's own setters, a Mantine form's included, run after render; DR-109).
Amends DR-7.
**Context:** ESLint 9 reached end of life on 2026-08-06. `eslint-plugin-jsx-a11y`'s latest
release, 6.10.2 (January 2025), declares an ESLint peer of at most `^9`, so ESLint 10 fails
`npm ci` with it installed; upstream's ESLint 10 issue (jsx-eslint/eslint-plugin-jsx-a11y#1075)
and the pull requests that add support have been open since February 2026 with no release.
`eslint-plugin-jsx-a11y-x` supports ESLint 9 and 10 with flat config, keeps jsx-a11y's rules
(less three it had deprecated) under a `jsx-a11y-x/` prefix, and is the fork most projects took
(about 110,000 weekly downloads in October 2026); its repository moved to the `eslint-community`
organization that month, after its 0.2.0 release (#922). v7's compiler rules reported 35 errors
on the code as it was; it now follows them (#921). TanStack Table's `useReactTable` stays a warning
(`incompatible-library`): the compiler can't memoize what it returns.
**Alternatives:** Staying on ESLint 9 until jsx-a11y supports 10 — no date to plan around, and
every other ESLint plugin's majors wait with it. Installing jsx-a11y anyway with
`--legacy-peer-deps` or an `overrides` entry — every install then ignores peer conflicts, and the
plugin may call APIs ESLint 10 removed. Dropping accessibility linting until upstream ships —
no date to plan around (#922). `@htmlacademy/eslint-plugin-jsx-a11y`, a fork that also supports
ESLint 10 but that few projects use (about 1,800 weekly downloads). Oxlint's or Biome's ports of
the jsx-a11y rules — a second linter for one rule group (DR-7 weighed Biome). Runtime checks
with axe-core in the Playwright suites — they check the rendered DOM rather than the JSX, and
only on the screens tested; a complement, not a replacement. Turning on only `rules-of-hooks` and
`exhaustive-deps` — the rules react-hooks 5 ran, but it leaves the compiler's checks off for code
written from now on.

### DR-135 — Mantine 9, keeping Mantine 8's radius, font weights and light-variant colours

**Decision:** The client runs Mantine 9 (every `@mantine/*` package on one version, since they
pin each other's), on React 19. The theme sets `defaultRadius: 'sm'` and
`fontWeights.medium: '500'`, `theme.css` sets buttons, button-group sections and switch tracks
in 600, and every `MantineProvider` given the theme also gets Mantine's `v8CssVariablesResolver`
(exported from `theme.ts` as `cssVariablesResolver`), so corners, text weights and the
light/subtle variants look as they did on Mantine 8. Notifications take Mantine 9's default for
hover: hovering pauses every visible notification's timer, not just the hovered one's.
**Context:** #870. Mantine 9 needs React 19.2 or later (#869). Two of its default changes alter
the look rather than behaviour: the default radius grows from `sm` (4px) to `md` (8px), and the
light variant's colours turn solid. In dark mode that variant's text becomes a near-white shade,
so subtle and light controls lose their hue — a red delete icon, a teal "Copy pay link" turn
white — which drops the colour cue that marks a destructive action. And Mantine 9 draws labels,
inputs, tables and menus, as well as buttons and switches, in one "medium" weight of 600, where
Mantine 8 drew the first in 500 and the second in 600: left alone, every field label turns
bolder than the hand-set 500 labels beside some of them. Comparing the computed colours,
weights, sizes, radii and spacing of all the stories on Mantine 8 and on Mantine 9 with these
settings, in light and dark mode, what's left is: a `SegmentedControl`'s corners (4px to about
1px); a `PasswordInput`'s text at the other inputs' size (18px, was 20px), with a larger
show/hide icon; grids spaced by CSS `gap` rather than negative margins, so a `Grid` no longer
reaches 8px past its container on each side; and a sticky table's header cells drawing their
borders in a way that keeps them in view, which leaves each column of a wide report table about
1px narrower, so a cell at the edge of fitting can wrap onto another line. `Select` inputs now
have the ARIA `combobox` role (they were `textbox`), which tests and the e2e suite look them up
by.
**Alternatives:** Take Mantine 9's look as it comes (rounder corners, solid light variants):
a restyle nobody asked for, and the dark-mode light variants lose their colour. Restyle the
affected controls one by one (`color` on each subtle `ActionIcon`): many call sites, and each
new one must remember. Stay on Mantine 8 (it supports React 19): falls behind the version
`@rjsf/mantine` and Mantine's fixes now target.

### DR-136 — Admin lists filter by `event` and refuse query parameters they don't filter by

**Decision:** Every admin list of an event's records filters by `event`, whatever path leads to
the event, alongside the longer names it already took. Invitations and registrations also filter
by `registration_type`, campers by `lodging`, and custom charges by `custom_charge_type`.
A list answers 400 to a query parameter that is none of its filters, its paging parameters,
`format`, or one the endpoint reads itself, and to a filter given no value; getting one record
doesn't check (a filter given there still narrows which record is found). The public event list
(`/api/eventlist`) filters by `organization` and ignores other parameters, and an `organization`
that isn't an id. The client's entity hooks name each list's filters as a type, so naming one
the list doesn't have fails type-checking.
**Context:** #935. django-filter ignores any parameter it wasn't told about, so a wrong or
missing filter returned every row with no error: `GET /api/invitations/?event=8` listed every
event's invitations, because invitations filtered only on `registration_type__event`. A filter
given no value (`?event=`, from a client whose event id is still empty) is skipped the same way.
A client that misspells a filter should find out at once, not show another event's records. The
public event list is left lenient because pages that embed it may add parameters of their own
(cache busters, tracking), and it holds nothing private.
**Alternatives:** Rename the longer filters to `event` outright: breaks the client and any
script using them, for no gain. Only add the missing filters and keep ignoring unknown ones: the
next missing or misspelled filter fails just as quietly. Refuse unknown parameters on every
request, single records too: a cache buster on a detail URL would start failing for no reason,
and a detail request can't return the wrong rows. Leave the client's list parameters untyped: a
misspelled filter is found only when its screen loads and gets a 400. Generate the client's
filter types from an OpenAPI schema instead of naming them by hand: removes the duplication with
the server, but needs a schema generator the project doesn't have.

### DR-137 — An invitation is redeemed by the first registration completed with it

**Decision:** Any number of registrations may be started with one invitation; each records it
(`started_with_invitation`). Completing one — the first payment button, owed or not — locks
the invitation and redeems it: the invitation links to that registration. An invitation is
redeemed once any registration it links to or that was started with it is completed (one since
deleted still counts, DR-55). Completing another registration started with it afterwards is
refused with 409 `invitation_redeemed`, and that registration stays a draft, to be purged as
abandoned (DR-76); starting one is refused as redeemed, the invitation locked while it's
checked, so one started while another completes never takes the link from it. A registration
whose invitation has been deleted completes as usual; deleting an invitation locks the drafts
and registrations started with it before the invitation, the order completing takes them in.
Registrations started before the link existed take it from the invitation's own
`registration`. One completed before another was started with the same invitation (which then
moved the invitation to the newer one) takes it too when it's the only completed registration
of the invitation's type, by its recipient or whoever started the one it links to, that no
invitation links to; the invitation then links back to it.
**Context:** #803. The invitation linked only to the registration last started with it, and
completing never looked at it again: start A, start B, then complete both, and both had the
invitation's registration type, its pricing and its way past closed registration. A registrant
starts again for ordinary reasons — a second tab, a lost page, a corrected form — so starting
shouldn't be where a second use is stopped. Two completing at once take turns on the
invitation's lock, so the second sees the first. A completed registration the invitation no
longer pointed at has nothing else tying it to the invitation, so it's matched by type and
email, and only where the match is unambiguous; where it can't be matched, the invitation can
still be redeemed once more, as it could before.
**Alternatives:** Refuse to start a registration with an invitation another started
registration holds: the registrant who lost their page, or whose registration the server
purged, couldn't start again until the first went away. Link the invitation only when a
registration is completed: its link is also what the registrations started before
`started_with_invitation` existed were traced by, and the admin list gets its status from
`redeemed` instead (DR-138). Record nothing on the registration and find its
invitation by its registration type: a type has many invitations, so it can't say which.

### DR-138 — The admin list shows an invitation as redeemed once a registration completes with it

**Decision:** An invitation carries a read-only `redeemed`: whether a registration it links to
or that was started with it has been completed, the rule the registration steps apply
(DR-137); a completed one since deleted still counts (DR-55). The admin invitations list calls
an invitation redeemed, links through to its registration, and stops offering its registration
link, only when `redeemed` is true; templates' `invitation.redeemed` means the same.
`registration_deleted` is true only when the registration
it links to was completed and then deleted. Completing a registration sends a change notice for
the invitation it redeems (§9.8), so a list that's open shows it redeemed at once.
**Context:** The list called an invitation redeemed as soon as it linked to a registration, and
it links to one as soon as one is started. A registrant who sent the form and never paid made
it look used, when it could still be used; the list hid the link to copy, and its "View" link
went to a registration the admin lists don't show (only completed ones are listed, DR-91). A
started registration deleted before it was completed showed as a deleted redemption.
**Alternatives:** Derive it in the browser from the linked registration's `completed`: the list
would fetch registrations it doesn't otherwise need, including started ones the admin lists
leave out, and repeat the server's rule. Link the invitation only on completion and keep
"has a registration": see DR-137.

### DR-139 — What's kept of a registration nobody finished

**Decision:** Personal details from a registration nobody finished are kept only as long as they
help a registrar reach that person.
- **The audit log starts at completion.** Nothing is logged for a draft, and a registration is
  made only at completion (DR-140, DR-141), so its first entries are `create` entries for it and
  its campers, holding the whole record. After that everything is logged as usual.
  Migration 0088 deletes what the log held from before this rule: all of an incomplete
  registration's entries, unless it has an invoice or payment, which stays on record (DR-141); all
  of a deleted one's that never was completed; and any others' from before their first completion.
  A registration completed before that keeps its history from the entry that completed it.
- **One retention period.** `CAMPHORIC_INCOMPLETE_RETENTION_DAYS` (30 by default, from 1 to 36500)
  is how long an incomplete registration is kept without a change (DR-76). Anything that states
  the period reads this setting.
- **Sent email stays.** Email sent to an incomplete registration stays in the email history; it may
  identify someone, which is acceptable for email.
- **Access.** Registrars, Admins and Reporters can all read incomplete registrations; a
  registration's change history stays with Registrars and Admins (DR-53).
- **Backups.** Registration drafts, so everything incomplete (DR-140), are left out of every
  backup: `dbbackup` passes `--exclude-table-data=camphoric_registrationdraft` to `pg_dump`, and
  dumps taken by hand use the same flag.
**Context:** Incomplete registrations hold personal details, including children's and emergency
contacts, from people who never finished. The log kept a full copy of their answers indefinitely,
long after the clean-up deleted them, where no screen could show it (GitHub #942). The period was
a constant, so a deployment couldn't change it.
**Note (DR-141):** until `completed` was removed, a `pre_log` receiver stopped entries for an
incomplete registration, and completing one wrote the `create` entries. Nothing needs that now.
**Alternatives:** Keep logging and have the clean-up delete a registration's entries: every
incomplete registration's answers would still sit in the log for the whole period, and in backups
of it. Log a registration's first save at completion as an update showing `completed` change:
the history would begin with a diff against answers it doesn't hold. Log only the registration and
its campers at completion: the check payment path makes its invoice just before completing, and
an organizer can add a charge or payment to an incomplete registration, so those would never be
logged. A setting per kind of data: more to explain, with nothing yet that needs them to differ.

### DR-140 — A registration nobody has finished is a draft

**Decision:** A `Registration` and its campers are made only when the registration is completed.
Until then there's a `RegistrationDraft`: event, `uuid`, invitation, registration type, promo code,
registrant email, the form data as JSON, the prices once it's sent, `submitted_at`, `created_at`
and `last_activity_at`. The browser starts one on the first change to the form and saves a changed
field as it loses focus, at most every 30 seconds, sending what that held back when the page is
hidden; a save returns only the `uuid`. The `registration` step checks and prices the form and
marks the draft submitted. Its `uuid` is the `registrationUUID` of the steps after it, and the
registration keeps it, so a browser notices nothing at completion. Completing makes the records
from the draft in the transaction that completes it, and removes the draft: if anything refuses,
the draft is still there. The registration is dated when the form was submitted, since early-bird
pricing reads `created_at`. Lodging is held by nothing until then, so the check runs again at
completion under the lodging lock; if the place has gone the step answers 409
`lodging_unavailable` and the registrant goes back to the form with their answers, whose saves
reopen the draft (DR-142). The price is
worked out again too. A payment step carries a `quote`, a digest of what it asks for (the
total, each option's name and amounts, the default, the handling percent: not the options' titles
or descriptions, which change no amount), and a payment button sends it back; one
that isn't what the step would ask for now, because the pricing, the options or a date they read
changed, is refused with the new payment step, so no one is charged an amount they haven't seen, and
another tab left on the old price is refused too, before or after the registration is completed.
A request with no `quote`, as from the event
importer's tools (released apart from the server) or a page loaded before quotes, is held to the price
the draft holds, so it's refused once and sees the new one. `payment-step` works a draft's price out
afresh, so a reopened page shows what's due now. The `paypal-order`
step commits the completion before it asks PayPal for the order, so that lock is never held across
a call to PayPal, and then refuses a registration already paid under the lock that writes its
invoice. Locks are taken in one order: draft, root lodging, then invitation. Reports'
`incomplete_registrations` and group email's "include registrations that weren't completed" read
submitted drafts, with no `uuid`; a draft still being filled in is in neither, and an email sent to one stays in
the email history unlinked to the registration it may become. Registrars, Admins and Reporters can
read drafts, and Registrars and Admins delete them; since whoever holds a draft's `uuid` can discard
it, neither the admin API nor a template gives it out. Each save and `payment-step` counts as activity,
and an idle open tab doesn't, nor does reopening the page: the form reports its schema's defaults as
a change as it loads, so a change counts only once someone has come to the form. A notice goes out on the change feed only as a draft is created,
becomes active after two minutes without a save, or goes. Migration 0089 turns incomplete
registrations into submitted drafts under the same `uuid`, leaving any that are deleted or hold an
invoice, payment, charge or override, which a draft can't hold; undone, it turns submitted drafts
back into incomplete registrations.
**Context:** A registration was created when the whole form was sent, and the answers before that
stayed in one browser, so someone who stopped partway left organizers nothing (#941). An incomplete
registration was a row that every list, report, price and count had to filter out, whose campers
held lodging that an unfinished form shouldn't, and which the audit log and backups then had to
treat specially (DR-139).
**Alternatives:** Completing at the price the draft stored: quick, but a registration would then
disagree with its own pricing until the next edit. Drafts only until the form is sent, with
incomplete registrations as they were:
less to change, but two homes for unfinished data, and lodging still held by people who may never
pay. Holding a bed for a submitted draft: fairer to whoever sent the form first, but a draft
abandoned at payment would keep a bed from people ready to pay until it's cleaned up. A
`last_activity_at` on `Registration`: nothing unfinished is one any more. A heartbeat from an open
page: an idle tab would look active. Returning the answers from a save: the browser has them, and
a leaked `uuid` shouldn't reveal them. A save on every keystroke: load for nothing a registrar can
use. Starting a draft on opening the page: visitors, crawlers and bots would leave records.

### DR-141 — A registration has no `completed` flag

**Decision:** `Registration.completed` is removed from the model and API, along with the `completed`
and `registration__completed` filters, because every registration is completed: one is made only
when a payment button is pressed (DR-140), or added by an organizer through the API, which counts
as completed with its confirmation already dealt with. `completed_at` stays, as the fact it
records, and the confirmation sweep reads it (DR-91). Templates keep `registration.completed`, true
for a registration and false for a submitted draft in `incomplete_registrations`, as do
client-side reports, whose bundle sets it, and recipient rules keep the field, since saved
templates and rules may use them. A list asked to filter on either gone name answers 400 (DR-136),
so an admin page loaded before this reaches a release must be reloaded. Setting a registration back to
incomplete, and marking one completed through the API, go with the field. Migration 0090 settles
what migration 0089 left incomplete: one with an invoice or payment becomes an ordinary registration
in the admin lists, even if it was deleted, keeping its audit history (DR-139), with `completed_at`
and `confirmation_sent_at` filled in from its last change so the worker doesn't send a confirmation
about a registration from long ago (a payment step its registrant comes back to reports no email
problem: #955); the rest, which were deleted or hold only a charge or override,
are deleted, with no retention period, and their ids are printed. Undoing it marks every
registration completed, as each one is, and doesn't bring those back.
**Context:** After DR-140 the flag could only be true on new rows, yet every list, report, price and
lodging count still filtered on it, and the audit log kept a receiver to tell the two apart. A flag
that can't be false invites code that handles a state that doesn't exist.
**Alternatives:** Keep the column for the rows 0089 left: every query keeps its filter for a handful
of rows no one can open. Delete those rows too: money is never deleted by a background job, and a
registrar should see a payment that was recorded. Send them their confirmation: an email about a
registration from long ago, which the sweep would otherwise send. Remove `registration.completed` from
templates as well: templates and recipient rules live in events' own repositories and saved
records, and would break for no gain.

### DR-142 — Only a save reopening it changes a sent draft

**Decision:** A draft save to a submitted draft saves nothing and returns its `uuid`: what was sent
stands until the form is sent again, which replaces it. The one way back to the form that keeps the
draft, a payment button finding a camper's lodging gone (`lodging_unavailable`), leaves it
submitted and gives the browser a `reopen` naming that submission (when it was sent). The browser
sends it with its saves, from the store, until the form is sent again or the page is reloaded, and
a save carrying it whose answers differ returns the draft to being filled in, while the draft is
still that submission: a save that left before the form was sent again, and arrives after, changes
nothing.
**Context:** A save whose answers differed from a submitted draft's used to return it to being
filled in. A save stuck for longer than sending the form waits, or a second tab opened before the
form was sent, could then reach the server afterwards, and the next payment button found no
registration and sent the registrant back to the form to send it again (#952). The browser already
stops saving while a sent registration is on offer, so a save that reaches a submitted draft is
one of these, or one made after sending failed in the browser though it reached the server, which
sending again covers. A plain flag to reopen would have let a slow save, marked before the form was
sent again, undo the new submission the same way.
**Alternatives:** Have the browser send a revision with each save and the form, and ignore a save
older than the submission: more state in both places, and a second tab's later edit would still
undo what the first is paying for. Return the draft to being filled in as the lodging is refused:
someone who leaves then, without choosing again, would drop out of the incomplete-registrations
report and group email, though they're the ones to follow up. Keep the mark in localStorage so it
outlives a reload: a reloaded page's saves wait for the form to be sent again, which it must be
anyway. Keep returning the draft to being filled in on any change and word the message better:
the registrant would still have to send the form again for nothing.

### DR-143 — The browser chooses a new draft's `uuid`

**Decision:** The browser makes the draft's `uuid` before the first save and keeps it beside the form
data before the save goes. The draft save and the `registration` step start a draft under a `uuid`
that no draft or registration has, and under a new one otherwise. Two requests starting the same
draft at once don't fail: of two saves the first stands, and the `registration` step sends the
draft a save started.
**Context:** The first save made as the page is hidden can lose its answer when the page closes,
and the browser never learnt the new draft's `uuid`: the next visit started a second draft with the
same answers, and both stayed until the retention period ended (#953). A `uuid` is the draft's only
key, and a random one chosen in the browser is as hard to guess as one the server makes.
**Alternatives:** Make sure the first save goes out as a field loses focus, before the page can be
hidden: closing a tab can still cut it off. A page that can't make one (not a secure page) leaves it
to the server, as before.


### DR-144 — An event holds only so many drafts nobody has sent

**Decision:** Once an event holds `CAMPHORIC_MAX_OPEN_DRAFTS` drafts that haven't been sent (2,000 by
default), a draft save that would start another, or reopen a sent one (DR-142), is refused with a
429 asking for ten minutes' wait, and a warning is logged. Other saves to the drafts it holds go
on, and so does the `registration` step, which starts or sends a draft whatever the count: it
checks the form and has its own throttle. A sent draft doesn't count until it's reopened. The count
isn't locked, so saves arriving together can pass the cap by a few. Drafts kept active stay until
they've been idle for the retention period, so someone who fills an event's places and re-saves
them keeps it full: registering goes on, but registrars see no new drafts until an operator raises
the setting or a Registrar or Admin deletes drafts (`DELETE /api/registrationdrafts/{id}/`).
**Context:** The public draft endpoint stores up to 60 KB a save, unchecked, and a save without a
`uuid` starts a new draft, kept for the retention period. At 30 saves a minute per address, with
the throttle's counts held per process, one address could store gigabytes a day (#957). A draft is
a convenience for registrars: refusing new ones loses only their view of someone still filling in
the form, and the browser waits a refusal out without a word, so registering still works. The cap
bounds the unsent drafts at about 120 MB an event.
**Alternatives:** A cap per client address: drafts would have to keep addresses, personal data the
retention policy would then cover, and an attacker with many addresses gets round it. A smaller
limit for a save that starts a draft: a browser whose draft was purged starts again with
everything it holds. A throttle cache shared by the workers (database or Redis) makes the rate
exact but still lets one address fill the table over days; it's an ops change worth making
apart from this. An alert on the table's size: needs monitoring the deployment doesn't have.

### DR-145 — Agreeing to an organization's terms gates the organization

**Decision:** Each organization has a versioned contract: drafted, then published, after which a
version can't change. Every signed-in user must agree to an organization's latest version before
the server lets them reach the organization or anything of its, by session or API token (403
`contract_agreement_required`, with the organization's id), and the client asks them to (when
they sign in, every organization pending in turn, DR-151). Every new version asks again. An agreement records the version, its hash, the server's time, the user's
details as they are then, the client address, the user agent, the wording agreed with and the
release, and outlives the user. Each version's text is public, so its privacy policy is (DR-153
made a version one Markdown document, where it had been sections, exactly one of them a privacy
policy that alone was public). The gate is applied by the permission classes, from the ids a request names (URL, query
string, body) and each record a view fetches; by the serializers, from every record a write refers
to; and by leaving pending organizations' records out of lists, deleted lists and users' change
histories. A test walks every API route. Users stay site-wide, but what a user changed in an
organization is that organization's data, so their history leaves it out (entries of a record
since deleted outright can't be placed, and stay). Admins publish, and only Admins see who
agreed.
**Context:** Nothing recorded that anyone had accepted terms for using Camphoric (#946). A
click-wrap holds up when the user had reasonable notice of the terms and clearly showed assent
(*Berman v. Freedom Financial*, 9th Cir. 2022): an explicit action, the full text on the page,
wording that agreeing is required, and a record of who agreed to which version and when. Changed
terms need direct notice and fresh assent (*Douglas*, 9th Cir. 2007), which the gate gives. Users
aren't tied to organizations and roles are site-wide (DR-50), so the organization comes from what
a request reaches, not from the user. California's CalOPPA requires a conspicuously posted privacy
policy, and most of what Camphoric holds comes from registrants, who never sign in: hence the
public page, linked from registration. An organization with nothing published has no gate, so
deploying it locks no one out.
**Alternatives:** One site-wide contract: organizations are run by different people with their
own policies. A gate in the client alone: the API, the importer's token and the live stream would
still serve the data. A link from users to the organizations they may use, gating by membership:
a bigger change to the role model, and still needing assent per organization. Version edits in
place, with a "material change" flag deciding who must agree again: a judgment the software
can't check, and the hash would no longer show what was agreed to.

### DR-146 — Third-party apps use OAuth 2.0, with the authorization code grant and PKCE

**Decision:** Camphoric is an OAuth 2.0 authorization server (django-oauth-toolkit) for apps
that call the API on behalf of the people who approve them. Admins register apps in the admin
client (Apps, §8.10). Each app is a confidential client: a secret, stored hashed and shown once,
and redirect URIs matched exactly (https, or http where `CAMPHORIC_OAUTH_ALLOW_HTTP_REDIRECTS`
allows it, by default with DEBUG on). The only grant is the authorization code with PKCE
(`S256`); the implicit and password grants, `plain` PKCE and tokens in the query string are
refused, and authorization responses carry `iss` (RFC 9700, RFC 9207). Tokens are opaque and
stored only as SHA-256 checksums. Each approval is recorded as a connection, with its scopes and
when it was approved and last used, for the person and Admins to see and end. The Django admin
shows apps and tokens but can't add, change or delete them, so no app is made another way, and
a token no person approved is refused (deleting a user there deletes theirs, DR-160). Sessions and `/api-token-auth/` (DR-131) are unchanged
(the latter since replaced by personal access tokens, DR-157).
**Context:** #964. The first app, lark-camp-admin-tool (a Laravel server app), signed in as one
shared account with its password in a `.env`, and is to give each of its users their own
Camphoric account. With a password or a token derived from one, an app holds every user's
credentials, can't be limited to what it needs, can't be cut off as a whole, and shows up in the
audit log as a shared account. The authorization code flow keeps passwords with Camphoric, works
with standard client libraries (league/oauth2-client, Socialite), and covers the shared-account
case too: an Admin approves the app once as a service user. Admins hold the Admin role but not
Django access (DR-50), so registering apps can't be left to the Django admin.
**Alternatives:** Personal access tokens pasted into the app — one long-lived, full-role token
per user, all leaked together with the app, no scopes and no way to end the app's access as a
whole; still right for a person's own scripts (#965). JWT access tokens — stateless checking
pays off across services without a shared database, which Camphoric doesn't have, and ending
access at once would need a deny list anyway (sessions were chosen over simplejwt for the same
reason, #69). The client credentials grant for a shared account — no person behind a request,
which the roles (DR-50) need. Registering apps in the Django admin — only staff and superusers
reach it.

### DR-147 — An app may do what its scopes and the person's group both allow

**Decision:** An app's access token carries the scopes approved: `read` for reading (a POST that
only reads, such as a report render, counts as reading) and `write` for any change. Each request
needs its scope and passes the same permission checks as the person's own request, with the
group they have now (DR-50), the password to change and the contract gate (DR-145) included. A
`read` token's write is refused with 403 `insufficient_scope`. Managing users, apps and
connections, changing a password and agreeing to an organization's terms are refused to every
app, whatever its scopes (403 `app_not_allowed`). The scope check is made as the token is
checked, for every API view, so a view can't leave it out.
**Context:** #964 asked for least privilege: the person approves what the app may do, and the
app can never do more than the person could. Taking the person's current group, not the one
they had when approving, means a change of group (or a removal) applies to their apps at once.
The account-level actions would let an app keep or widen its own access — make users, connect
other apps, change the password that would end its access — or assent to terms in the person's
name.
**Alternatives:** Finer scopes (`invitations:write`, `reports:render`) — none of the first app's
needs calls for them yet; they can be added. The group at the time of approval — a person
demoted or removed would leave their apps their old power. Letting `write` include reading —
the toolkit's convention is that each scope covers its own methods, and an app asks for both.

### DR-148 — Access tokens last an hour; refresh tokens rotate and lapse after 90 days unused

**Decision:** An access token works for `CAMPHORIC_OAUTH_ACCESS_TOKEN_TTL` seconds (an hour). A
refresh token is replaced with a new one each time it's used, with no grace period; one left
unused for `CAMPHORIC_OAUTH_REFRESH_TOKEN_TTL` seconds (90 days) after its access token expired
stops working. Presenting a refresh token already replaced ends every token of that approval.
A code lasts a minute and works once. The nightly clean-up deletes expired tokens and codes, and
the connections they leave with nothing that works.
**Context:** An hour bounds what a leaked access token can do; refreshing is cheap and automatic
in client libraries. The first app syncs from cron, so its refresh token has to outlast the
gaps between runs; 90 days covers a season off. A stolen refresh token used after the app has
used it (or the reverse) shows itself, and ending the whole approval then is RFC 9700's advice.
Tokens are stored only as checksums, so a grace period, which hands back the previous token,
isn't possible.
**Alternatives:** Longer access tokens — fewer refreshes, more damage from a leak. Refresh tokens
that never lapse — an app abandoned without being disconnected would keep its access for good. A
grace period for retried refreshes — needs the token stored in plaintext.

### DR-149 — When an app's access ends

**Decision:** An app's access to an account ends at once — its tokens and unused codes deleted
with the connection, so its next request is refused with 401 — when the person disconnects it,
an Admin disconnects it for them (a superuser, for a user with Django access, DR-116), an Admin
removes the app (every account's), the person is deactivated, or their password changes, however
it's changed — by them, a reset, a superuser, the Django admin or `manage.py changepassword`
(Django upgrading the stored hash at sign-in isn't a change). Every app's, for everyone, when an
organization's terms are published (DR-151). The API token ends with it too. A
deactivated person's token is refused even if one is left. Approving an app again replaces the
earlier approval and its tokens, so the app holds no more than the connection shows. When the
app gives its token back, or a reused refresh token ends the approval's tokens (DR-148), the
connection goes as well. Giving an app a new secret keeps its connections. Each connection made
or ended, and each new secret, is in the audit log under whoever did it.
**Context:** #964. A password change often follows a suspected compromise, and it already ends
the person's API token (DR-131); an app the attacker connected would otherwise outlive it. People
approve their apps again afterwards. Deactivating ends sessions and API tokens by refusing them;
OAuth tokens are deleted as well, so nothing is left to work if the person is reactivated. Ending
access a connection at a time keeps one app's trouble from affecting others.
**Alternatives:** Keeping apps' access across a password change — the change would leave an
attacker's app in place. Revoking an app by turning it off — removing it does the same, and it
can be registered again. Ending access by marking tokens revoked instead of deleting them —
nothing reads them again, and deleting leaves nothing to restore by mistake.

### DR-150 — The OAuth sign-in and consent pages are rendered by the server

*Superseded by DR-152: the pages are the client's.*

**Decision:** The sign-in page an app's user is sent to (`/o/login/`) and the consent page
(`/o/authorize/`) are Django templates, styled like the other server pages (unsubscribing,
DR-48), not routes of the admin client. Sign-in returns only to the consent page (any other
`next` goes to the admin), is throttled like every sign-in (DR-124), and starts the same session
the admin uses. The consent page is shown every time: the toolkit's `approval_prompt=auto`,
which would skip it while the app holds a token, is ignored. It offers a way to sign out and
back in as someone else, keeping the app's request, so an Admin can approve an app as a service
user. Organizations' pending terms are asked for on server pages too, before it (DR-151).
**Context:** The toolkit's authorization view expects a server-side login URL that honours
`next`; Django's admin login only admits staff. Keeping the flow on the server means it works
without the client's routing, its CSRF bootstrap or a redirect allow-list in the client, and
can't be broken by a client release.
**Alternatives:** The admin client's sign-in, taking a `next` back to `/o/authorize/` — the same
look as the admin, but client routing, a server-checked redirect allow-list and more to keep in
step. The Django admin's login — refuses everyone without staff access.

### DR-151 — People agree to every organization's terms when they sign in, and new terms sign everyone out

**Decision:** Agreeing is part of signing in, not of reaching an organization. Straight after
signing in — to the admin, or on the OAuth authorization page — the person is asked for
every organization whose latest version they haven't agreed to, one after another, ordered by
the organizations' names (whoami lists them so), with how far along they are. Agreeing records
what DR-145 records; declining signs out, and on the OAuth path also sends the app
`error=access_denied`. The consent page issues no code while anything is pending, so an app is
never given a token for someone the gate would refuse. Publishing a version ends everyone's
sign-ins at once, in the same transaction: every web session that signs someone in, except the
publisher's session, which is asked to agree straight away, and every app's OAuth access (the
publisher's apps too). So everyone else meets the new terms when they next sign in, and each app
when its person connects it again. Both paths ask with the same screens of the client (the
OAuth page since DR-152), so the terms read the same everywhere. API tokens for scripts are
left; the gate still refuses them. Publishing is for people only (403 `app_not_allowed`), as agreeing is (DR-147): an app
could otherwise sign everyone out and disconnect every app. The gate stays, as the backstop.
**Context:** #980. With OAuth (DR-146 to DR-150), someone could sign in at `/o/login/`, approve
an app and never open the admin, where the gate used to ask per organization; the app can't
agree for them (DR-147), so its calls kept failing with `contract_agreement_required`, which it
couldn't fix, and again whenever a version was published. Signing everyone out on publish turns
"published mid-session" into "asked at the next sign-in" for people, and into the 401 /
`invalid_grant` apps already handle by having the person connect again, which now passes through
the terms. In the admin, signing back in keeps the screen and its unsaved edits underneath
(DR-127), so the terms open over it. Publishing is rare, so signing everyone out costs little.
**Alternatives:** Keep the per-organization prompt in the admin and add only the OAuth path —
an app's person still meets new terms only by chance. Asking only for the organization on
screen when a version is published mid-session — fewer interruptions, but no sign-out, so apps
would keep their tokens and fail with an error they can't fix. Sending the admin through the
server's pages too, for one flow — loses signing in again in place (DR-127) and needs a
server-checked redirect back to the client. Signing out the publisher as well — they'd be asked
anyway, and would lose the page they published from. Ending API tokens too — a script still
can't agree, and its user signing in again is what fixes it either way. Server-rendered terms
pages for the OAuth path (DR-150's pages), with the Markdown rendered by cmark-gfm's safe mode —
it drops raw HTML blocks with their text, so a clause the admin shows could be missing from what
an app's person agrees to, while the agreement records the hash of the whole; a second sanitizer
on the server, or a script from the client build rendering it in the page, would be one more
thing to keep in step (DR-152).

### DR-152 — The OAuth authorization page is a page of the client

**Decision:** `/o/authorize/`, where apps send people, is a route of the client, which the
server answers with the client app; no page of the OAuth flow is rendered by the server, and
`/o/login/` and `/o/switch-account/` are gone. The page signs the person in with the admin's
sign-in form, asks for pending terms with the admin's contract gate, and shows the consent
screen, talking to `GET`/`POST /api/oauth/authorize`: the server checks the app's request as the
toolkit does, describes it, and on Connect or Cancel answers where to send the person, so codes
and errors are still made by the toolkit. The request goes to the API exactly as in the address
the page was loaded with, which the client keeps before its router rewrites search params. The
dev server sends only `/o/token/` and `/o/revoke_token/` on to Django.
**Context:** #980 put the terms on the OAuth path; DR-150's server pages needed the contract
Markdown rendered on the server too, which either loses raw HTML (cmark-gfm's safe mode) or adds
a second renderer to keep in step with §9.3 (a sanitizer on the server, or a script from the
client build that the page had to find by a fixed name). One set of screens means one look, one
Markdown pipeline, one contract gate and one sign-in form, and no server HTML to style apart.
The page needs the client's build to be served, as the admin already does.
**Alternatives:** Keeping DR-150's pages and rendering the terms with a script from the client
build — a second entry point at a fixed name, and nothing checking the template and the build
agree on it. Rendering on the server — loses or differently sanitizes raw HTML (DR-151). The
client redirecting to its own `/admin` sign-in with a `next` — a redirect allow-list to keep, and
a second hop for the app's request.

### DR-153 — A contract version is one Markdown document

**Decision:** Each contract version's text is one Markdown document, its sections its headings,
rather than a list of separately stored sections. A new organization's first draft is empty; a
later one copies the latest version's text. Publishing needs some text, and the version's hash is
of the text. No section is required or set apart: the privacy policy is whatever the terms say,
and the public page (and the registration page's link) shows the latest version's whole text,
so the privacy policy in it stays publicly posted. Versions made as sections became one
document, each section a `## title` heading followed by its text; a published version keeps the
hash recorded when it was published (its agreements recorded the same), and going back to
sections makes each text one privacy policy section, so nothing is lost either way.
**Context:** Organizations write their terms as a document: a required, separately edited privacy
policy section, and a list of titled sections to add, remove and reorder, was more machinery
than the text needed, and a heading does the same job. No version had been published when the
change was made.
**Alternatives:** Keeping sections with the privacy policy optional (marked, at most one) — still
the list editor, and a rule about marking. Dropping the public page with the privacy-policy
section — the policy must stay posted where registrants can read it (DR-145). Importing an
organization's terms with its events — organizations are imported once; publishing signs
everyone out, and the importer's user would then have to agree before importing further.

### DR-154 — The unsubscribe page is a page of the client

**Decision:** The page a group email's unsubscribe link opens is a route of the client,
`/unsubscribe/:token`; the server renders no HTML for unsubscribing. The emailed link keeps its
URL, `/api/unsubscribe/{token}/`, in the footer and the `List-Unsubscribe` header alike: a `GET`
of it (a person, or a link scanner) changes nothing and redirects to the client's page, and a
`POST` stays the one-click endpoint mail providers call without a browser, answering JSON. The
page reads the link and confirms through `GET`/`POST /api/email/unsubscribe/{token}`, which say
when the address is already unsubscribed and why a link can't be used (`invalid`, `gone`).
**Context:** After DR-152, the unsubscribe page was the last page the server rendered, with its
own styling, light/dark handling and copy kept in step with the client by hand (#982). The client
is served for every path that isn't the API, so the page needs nothing the admin and the invoice
page don't already. RFC 8058's one-click `POST` must go to the URL in the header and is made by
the provider's servers, so that stays a plain server endpoint. Keeping the link's URL means links
in emails already sent keep working, without a second URL to record per copy.
**Alternatives:** Linking the footer straight to `/unsubscribe/{token}` and keeping
`/api/unsubscribe/{token}/` for the header only — saves one redirect, but two URLs per copy, and
sent emails still need the redirect. Answering the link's `GET` with the client app at its `/api/`
URL (as `/o/authorize/` is answered, DR-152) — the dev server sends `/api/` to Django, and the
client would route an API path. Choosing JSON or a redirect by the request's `Accept` header —
one URL, but its behaviour hinges on a header a link scanner or mail client sets as it likes.

### DR-155 — Reports are grouped by a free-text category

**Decision:** A report has a `category`, a free-text field on the report (`''` for none), and a
`description`. The report list groups reports by category, matched without regard to case or
surrounding spaces, and sorts both the categories and each group's reports by title, ignoring case,
with the uncategorised reports last. The category is chosen from the event's existing ones or
typed new. A changed one that is another report's in other capitals is saved in that report's
spelling, so near-duplicates aren't started by accident; a change of only the capitals or spaces
of the report's own category is kept as typed, so a category can still be respelt, one report at a
time. The reports API orders reports by title, ignoring case, and
the client groups and sorts them again itself the same way. The event import format carries both
fields, and the importer matches a report to the event's saved one by title, so importing again
updates it (resetting what the data leaves out) rather than adding a copy.
**Context:** An event's report list grew long and was listed in whatever order the database
returned (#992). Related reports (finance, rooming, kitchen) are looked for together, and an
admin needs to know what a report is for before rendering it. Categories are few, per event, and
need no properties of their own beyond a name.
**Alternatives:** A category model that reports point to: renaming it renames it everywhere, but it
needs its own screens to create, rename and delete categories, and the importer would have to
create them first. Tags (a report in several groups): more than grouping needs, and a report would
be listed more than once. Sorting only in the client: the API's order would stay arbitrary for
its other consumers (the importer, scripts).

### DR-156 — Events are listed newest open date first, undated events at the top

**Decision:** `GET /api/events/` orders events by `registration_start` descending, events without
one first, then by name ignoring case (then `id`). The event chooser shows them in that order.
**Context:** An organization's events pile up year after year, and the chooser listed them in
whatever order the database returned, burying the current event (#993). The event being worked
on is the newest one, or one still being set up with no open date. Ordering on the server keeps
every consumer of the API in the same order.
**Alternatives:** Ordering by the event's own dates (`start`): an event can be set up before its
dates are known, and the open date is what an organizer is working towards. Sorting in the
chooser: other consumers would still get an arbitrary order. Putting undated events last: they're
the ones being worked on, so they'd be buried in their turn.

### DR-157 — Personal access tokens replace `/api-token-auth/`

**Decision:** Scripts call the API with personal access tokens (§6): each user has as many as they
make, each named, `cmph_` and 43 random URL-safe characters, sent as `Authorization: Bearer`, and
stored only as a SHA-256 hash with its first 13 characters to tell it apart. A token acts as its
user with their current permission group, optionally read-only. Its user lists and revokes their
own from their account, an Admin a user's from Users (a superuser's call for a user with Django
access, DR-116), and a script the one it's using; a superuser may also delete one in the Django
admin, which shows tokens (never their hash) but neither makes nor changes them, so that deleting
a user there isn't refused for their tokens. A token ends when it expires, is revoked, its
user is deactivated or their password changes in any way. `POST /api-token-auth/`, DRF's
single per-user `Token`, `CAMPHORIC_API_TOKEN_TTL` and `rest_framework.authtoken` (its table
dropped by a migration) are removed, in one breaking release: the route answers 410, and a
`Token` header 401, each saying how to get a personal access token. The terms gate's 403 also
carries the organization's name and a `contract_url` and a `detail` a script can print as they
are. Bad tokens are throttled per address on their own count; making and revoking are audited.
**Context:** #965. A script had one way in: post a username and password to `/api-token-auth/`
for the user's one token. So the password lived in every script's environment, every script
signed in as a user shared one token (`issue_token` handed the same key to each), revoking one
meant changing the password, users couldn't see what had API access as them, the key sat in the
database in plain text, and it lasted a fixed day whatever it was for. OAuth (DR-146) covers
other people's apps, but its browser redirect gets in a script's way. A password change often
follows a suspected compromise, so every credential derived from the account ends with it, as
apps' access does (DR-149); scripts need new tokens afterwards. The recognizable prefix tells a
token from an app's (both are `Bearer`), so the OAuth class and its throttle never see one, and
lets secret scanners (GitGuardian runs on the repository) flag a committed token. Keeping the
route alongside tokens would have kept the password in scripts, so every caller (the importer,
its e2e harness, CI, the Ansible role, the local Docker stack) moved to tokens at once.
**Alternatives:** Keeping `/api-token-auth/` with a deprecation period — two ways in to secure,
and the password stays where it was. `django-rest-knox` — a library's model and views would fit
the role, audit and throttle code less well than a small model here. OAuth for scripts (a public
client with a loopback redirect, RFC 8252, or the device grant, RFC 8628) — needs a browser or a
second device for every run, and apps are confidential clients with exact redirect URIs (DR-146).
Answering 404 at the old route — an old importer would get a page it can't read instead of what
to do.

### DR-158 — A token can be made on the server, and may never expire

**Decision:** `manage.py camphoric_api_token` makes (`create`), lists and revokes a user's tokens
on the server (§6). `create` prints only the token on stdout, so `TOKEN=$(…)` captures it, and
defaults to an hour; `--replace` revokes the user's other tokens of the same name first. A token
made there is marked as made on the server, and the audit log credits the command and the
account that ran it. Every token's expiry is chosen when it's made: a time, or never. Unless a
deployment sets `CAMPHORIC_API_TOKEN_MAX_DAYS`, never is allowed; with it, every token must
expire within that many days. The client never preselects never, and whoami's
`api_token_max_days` tells it the cap. Expired tokens are deleted by the nightly clean-up.
**Context:** #965. Most imports run where someone already has a shell on the server — a test
site, CI's container, the Ansible play, the local Docker stack — and want a token for the run
about to start, gone soon after. Shell access is a higher bar than knowing a password, and
nothing the import needs is kept afterwards; with `--revoke-token` the importer ends the token
when it finishes. Printing only the token keeps it out of anything but the variable it's
captured in. A script that runs unattended for good (a nightly export) needs a token that never
expires; since it still ends when it's revoked, its user is deactivated or their password
changes, and its last use is shown, a stale one can be found and ended. Where a deployment's
policy forbids lasting credentials, the cap enforces it.
**Alternatives:** A fixed maximum with no "never" — a long-running script would need a new token
by hand every so often. A token minted only from the account screens — every CI run and test
site would need someone to sign in and paste a token. A bootstrap token set from an environment
variable — the same secret in two places, and one that never changes. Revoking the token at the
end of every importer run — it would end a token its user meant to keep, so it's opt-in.

### DR-159 — Tokens and apps can't do what only a person may

**Decision:** A view that only a person signed in to Camphoric may use says `people_only`, and
both an app's OAuth token (`app_not_allowed`, DR-147) and a personal access token
(`token_not_allowed`) are refused there: making, listing and revoking tokens, managing users,
apps and connections, changing a password, approving an app, and agreeing to or publishing an
organization's terms. A read-only token is refused anything that writes (`read_only_token`),
except revoking itself. Revoking the token in use (`DELETE /api/user/tokens/current`) is open to
the token itself.
**Context:** #965. The API token from `/api-token-auth/` could do everything its user could, so a
token copied from a script's environment could change the password, approve apps, make more
credentials or agree to terms in its user's name. Agreeing is the person's act, recorded with
their wording (DR-145), and a token that could make tokens would outlive its own revocation. The
check was apps' only (`refuses_apps`); one name for both kinds of delegated credential keeps the
list in one place. The person a token belongs to can always do these things by signing in,
which is also how they agree to new terms before a script carries on.
**Alternatives:** Letting tokens do everything their user can, as before — the risks above. A
scope per token, like an app's — more to choose and explain, for scripts that are their user's
own; read-only covers the case that matters (exports and reports). Refusing tokens everything
but reads — the importer writes.

### DR-160 — Deleting a user in the Django admin deletes their credentials
**Decision:** A superuser deleting a user in the Django admin deletes, with them, their personal
access tokens and their apps' OAuth tokens and codes, and the delete isn't refused for them. The
Django admin may also delete a personal access token by itself, which revokes it; it still adds,
changes and deletes no OAuth token, code or app by itself. An app a user's deletion would take
with it still refuses the delete, and staff who aren't superusers are refused a user with apps as
before.
**Context:** Found reviewing #965. Django refuses a delete when an admin page forbids deleting
any object that would go with it, and the token and code pages forbade every delete (DR-146), so
a user who had connected an app, or made a token, couldn't be deleted there at all, not even by a
superuser. A deleted user's credentials can't outlive them, so deleting them is the point, and the
user's connections, which the audit log records, go with them.
**Alternatives:** Letting the OAuth token and code pages delete — a token deleted alone would leave
its connection behind, and ending an app's access belongs to camphoric.oauth (DR-149). Telling
superusers to deactivate instead — deactivating is the usual answer, but deleting is sometimes
wanted (a test account, a duplicate), and the refusal names no way round it.

### DR-161 — Number fields get a widget that keeps to the schema without clamping
**Decision:** Every `number` and `integer` field without a `ui:widget` gets Camphoric's Number
widget (§9.1): rjsf's default `text` widget is overridden, so a number schema gets it and any
other schema the theme's input as before. It blocks at the keyboard only what no answer in range
could contain — the minus sign when the `minimum` is 0 or more, the decimal point for an
integer — and leaves every other out-of-range value as typed, for validation to reject with the
field's `minimum` / `maximum` message. It renders through the same label-and-description frame
as the other custom widgets, so its description is markdown. NaturalNumberInput is the same
widget with no minus sign or decimal point whatever the schema says.
**Context:** The theme's number input (Mantine's `NumberInput`, through rjsf's
`BaseInputTemplate`) took any value and clamped it to the schema's limits when the field lost
focus, so a registrant who typed `-1` for Lark Camp's donation (`minimum: 0`) saw `$0` with no
word why (#988). It also handed the description to Mantine as a plain string, so a link in it
showed as markdown source (#987). NaturalNumberInput blocked the minus sign but ignored the
schema's limits and `ui:options` (Lark's `$` prefix) and had to be named in each uiSchema.
**Alternatives:** Blocking every out-of-range value at the keyboard (Mantine's `strict` clamping)
— a value below a `minimum` above 0 can't be blocked, since typing 12 for a minimum of 5 passes
through 1, and a refused keystroke says nothing about why. Naming the widget in each event's
uiSchema — every event would have to, and a field that forgot would clamp again. Overriding
`BaseInputTemplate` — it also renders the theme's text, email and URL inputs.

### DR-162 — Templates are warned of keys an event's own data doesn't define
**Decision:** When the variable graph is built for an event, its pricing results, `event.pricing`,
form answers (`attributes`) and admin attributes are tagged with the keys the event defines for
them — the same field lists the describe payload builds for the template help (§9.3) — and a
template reading any other key gets an `undefined` warning naming the dict and key, once per line,
as for a Camphoric type's fields. Pricing lines also include what the server adds to every event's
results (`promo`, `total`, `overridden`). A form's keys are those of the event's own form and of
each registration type's with its overrides deeply merged in, as registering merges them, and an
object's are those every branch of its schema gives it. A form type is checked only when its
schema lists its questions and allows no others; a question the event asks but this camper
didn't answer stays silent. The tag is kept where templates can't read it, so it can't hide an
answer of the same name.
**Context:** A report reading `camper.pricing.name_badge` after the pricing logic's `var` was
renamed, or a misspelt `registration.pricing.donaton`, rendered a column of blanks or `$0.00`
with nothing said (#994). These dicts are plain JSON, so the existing typo check, which knows only
Camphoric's own types, couldn't see them; event packages could only search the template text for
names, which misses names reached any other way.
**Alternatives:** Warning on every missing key — a question left unanswered is the common case,
not a typo. A strict undefined that fails on a missing key — breaks templates that rely on blank
output (DR-37). Checking template text against the event's names before rendering — can't follow
a key reached through a variable, a loop or `[]`.

### DR-163 — Custom widgets link their description through Mantine's input wrapper
**Decision:** Each custom widget passes its Mantine input an `inputContainer` that renders the
input inside a copy of Mantine's input-wrapper context with the field's description id added to
`describedBy` (and, when the wrapper has no label of its own, the field's label id as `labelId`).
Mantine then puts the description beside its own error in the control's `aria-describedby`, and
names a checkbox group by the field's label in `aria-labelledby`.
**Context:** The custom widgets show the field's label and templated-markdown description
themselves, outside Mantine's input (DR-29, DR-161), because Mantine's own description is a
plain-text `<p>`. So nothing linked the description to the control, and screen readers never
read it; a checkbox group had no name either, since a `<label>` can't name a group. Found
reviewing #1000, where number fields moved from the theme's input, which did link its
plain-text description. Mantine sets `aria-describedby` on its input from that context, after
the props passed in, so passing the attribute directly is overwritten.
**Alternatives:** Passing `aria-describedby` to each input — Mantine overwrites it. Rendering the
description through Mantine's own `description` slot as a `div` — a larger change to every
widget's layout, and Mantine's checkbox group still wouldn't be named. Setting the attribute on
the DOM after render — fragile, and fights Mantine's own updates.

### DR-164 — An event defines its own offline payment types
**Decision:** An event holds its own payment types as a JSON list on the event,
`payment_types: [{ value, label }]`, beside the built-in Check, PayPal, Card and Voucher (Cash
in Voucher's place since DR-176), and the events API adds a read-only `payment_type_choices`
with every type a payment can be recorded as. The database no longer restricts `Payment.payment_type` and `Invoice.payment_type` to the
built-in choices; the payment serializer checks a payment's type against its event instead,
still allowing a type the event has since dropped where a payment already uses it (the payment
itself, or a refund of it). The event's own types are offline only. The client shows them by
label and the built-in types by name.
**Context:** Payment types were a fixed server-wide list, so an event couldn't tell Cash, Venmo,
Zelle or a scholarship from a check, in reports or on invoices (#1002). They differ per event and
should come with the event's import, like its other settings. PayPal and Card keep their meaning
(the online types, gated by `paypal_enabled`) so the payment flow is unchanged.
**Alternatives:** A separate payment-type model per event, like registration types — another
endpoint and import step for what is two strings per type, and its rows would need soft deletion
to keep old payments' labels. Keeping DB-level `choices` and adding types to them — choices are
global, not per event. Showing the built-in types by their long server labels ("Debit or Credit
Card") — changes every existing invoice screen for no gain.

### DR-165 — CSV reports put a `'` before cells that would run as formulas
**Decision:** CSV report output is made formula-safe on the server (OWASP CSV Injection): the
`csv` filter prefixes `'` to text starting with `=`, `+`, `-`, `@`, a tab or a carriage return,
and after a CSV report renders, its output is scanned as CSV and the same `'` is put inside any
cell that still starts that way. Every other character of the output is kept. Signed numbers a
spreadsheet reads as numbers (plain, percentages, currency signs before or after) are left
alone; a "number" with letters (`-CHF 25.00`) gets the prefix, since a spreadsheet doesn't read
it as a number and some are cell references (`-US$25` is cell US25). The scan splits cells on
commas and line breaks, as the reports are written; a reader that splits a report on `;` or tabs
instead (some locales' spreadsheets) sees cells the scan doesn't. The client shows the cells as
they come, `'` included.
**Context:** CSV reports hold text registrants type on the public form, and a value like
`=HYPERLINK(…)` ran as a live formula in the admin's spreadsheet (#1004). The filter alone
wasn't enough: report templates, the samples included, write answers raw (`"{{ name }}"`), and
a `"` in such a value can break out into a cell of its own.
**Alternatives:** Only the filter — misses every raw `{{ }}`. A Jinja `finalize` that escapes each
output — it can't tell whether the value sits inside the template's own quotes, so it can't
quote correctly. Re-serialising the parsed CSV — changes every report's quoting. Quoting values
that contain `;` — protects only a cell that starts its line, since in a comma-separated report a
`"` part-way through a `;`-split cell isn't an opening quote. Stripping the
leading `'` in the client's table — the downloaded file would still need it, and the table
would then differ from the file.

### DR-166 — One email-address rule on the client and the server
**Decision:** An `email`-format field (the registrant's email the server adds to the form, and
any of an event's) takes an address that both ajv's `email` format (ajv-formats' "full" mode)
and Django's `validate_email` accept. The client registers that rule as rjsf's `email` format
(ajv's regex plus Django's limits: labels of at most 63 characters, a top-level domain of two or
more letters or a punycode label, at most 320 characters). The server validates the form with a
`jsonschema` format checker whose `email` is `validate_email` minus the forms ajv refuses
(non-ASCII, a quoted local part, `localhost`, an `[IP]` literal). The event import spec's
conformance check holds an event's sample registrations to the same rule (and the served
`maxLength` of 254), so one the server would refuse fails before it's imported. The client's,
the server's and the import spec's tests run the same list of addresses.
**Context:** `registrant_email` carried a hand-written `pattern`
(`^[a-zA-Z0-9_+\.-]+@([\w-]+\.)+[\w-]{2,4}$`) on both sides, which refused valid addresses
such as `o'brien@example.com` and any top-level domain over four letters
(`jane@example.photography`) (#1013). `jsonschema`'s own `email` check only looks for an `@`.
Neither spec check alone matches the other: ajv takes `jane@gmail.c` (a likely typo), which
Django refuses, so the form would pass it and the submit fail; Django takes `jane@localhost`
and non-ASCII domains, which ajv refuses. Django's check is also what the outbox applies before
sending, so a registration's address can always be emailed.
**Alternatives:** Django's check on the server and ajv's alone on the client — they disagree on
the addresses above. A single shared regex in the schema's `pattern` — another hand-written
subset, and its message would be the generic pattern one. Accepting internationalized domains —
ajv's format refuses them, so the form would need a check of its own; their punycode form works.

### DR-167 — A completed registration is priced as of its completion

**Decision:** Pricing reads `date` and `event.is_open` as of one moment (§9.2). A completed
registration's is its `completed_at` (else its `created_at`), on every recalculation, however
late. Only a draft, which is what changes until it's completed, is priced as of now: the
`registration` step, the payment page and completion, which sets `completed_at` to the moment it
prices it at. A registrant who submits before a deadline and pays after it is shown the price as
of then, and the quote (DR-140) makes sure they see it before they're charged. The
`paypal-order` step chooses the payment option again under the lock it writes the invoice under,
so the invoice asks the price as it stands then. `manage.py camphoric_price_check` lists, without
changing anything, the registrations whose price would change on their next save (with their
balance before and after). It prices with the code it's run from, so a release that changes
pricing is checked by running it from that release against the live data, before anyone edits a
registration.
**Context:** #805: every save repriced with today's date and today's registration window, so an
organizer fixing a typo months after the early-bird deadline moved the total, with no one asking.
**Alternatives:** Price as of when the form was submitted, kept in a new field — a draft could
then hold an early-bird rate for as long as it waits to be paid for; the completed registration
is what's settled. Keep the registration window as it was at completion — needs the dates'
history for a case (an organizer moving the dates after registrations are in) nothing has
needed yet. Only document that logic must read `registration.created_at` —
`event.is_open` has no such counterpart, and logic written with `date` would keep drifting.

### DR-168 — Report categories collapse, and the selection opens its own

**Decision:** Each category in the report list (§8.7), the uncategorised group included, collapses
and expands, keeping its name and report count shown. Whenever the selection lands in a category
(the report is opened from the URL, chosen, added, or moved to it), that category expands; the
admin may collapse it again afterwards. Which categories are collapsed is kept only while the
Reports page is open; they all start expanded, and a category that leaves the list and comes back
returns expanded, so it never hides reports nobody chose to hide. The reports are indented under
their category's heading.
**Context:** #1014: in an event with many reports the list was long to scroll, every category was
always open, and the reports lined up flush with their headings, so it was hard to see where one
category ended and the next began.
**Alternatives:** Keep the selected report's category open at all times (its collapse control
does nothing, or is disabled, while it holds the selection) — a control that sometimes doesn't
work is confusing, and the admin may want to hide the category they've just opened. Remember the
collapsed categories per admin or per browser — no one has asked for it, and a category the
admin forgot they collapsed would hide its reports on their next visit. One category open at a
time (an accordion) — comparing reports across categories would mean reopening them in turn.

### DR-169 — An event's data downloads as one JSON file, for Registrars and Admins

**Decision:** A Registrar or Admin downloads all of an event's data from its Settings as one JSON
document (§8.8), served by `GET /api/events/{id}/export/` (§5). A download, a read like any
other, isn't recorded in the change history. It holds a header (Camphoric version, when,
the event's id and name), the organization by id and name, the event's own record, and one array
per model of the event's own data: configuration, people and money, and email. Records keep
every field of their model, soft-deleted ones included, with relations as ids, so scripts can
join them. Left out are users — who made the file, every record's `created_by`, and the test
emails organizers send themselves — the
organization's records (email accounts, contracts and the agreements to them), the change
history, drafts, edit leases, sessions, API tokens and connected apps; and secrets: encrypted
fields, the PayPal client id, and the codes that let whoever holds them pay an invoice, register
with an invitation, take a registration's payment step (its uuid) or unsubscribe an address,
taken out of the sent emails as well. The server writes the document a record at a time from one
REPEATABLE READ transaction into a temporary file (memory while it's small), then sends that file
in batches (from the request's thread under the ASGI server): every array is from the same
moment, a large event isn't held in memory, and a slow or paused download never holds the
transaction, and the locks it takes, open. The page links straight to it rather than fetching it.
**Context:** #1016: people analysing an event (pandas, jq, a notebook) had to ask someone with
database access. Registrars already see and edit every registration, camper and payment the file
holds, so it's theirs too; Reporters, who only read, don't get it. The file holds everyone's
personal and payment details. What's left out isn't the event's data:
users are the organizers, contracts are the organization's terms with them, and the change
history is about who changed what. `data/download-event-data.ts` downloads the same file with a
personal access token (DR-157), relying on the path, the 403/404 answers and the
`Content-Disposition` name.
**Alternatives:** Admins only — Registrars handle the same people and money every day. The
organization's contract versions and agreements — they're between the organization and its
organizers, not the event's, and the agreements carry organizers' addresses and browsers. The
event import format — it describes how to set an event up, not what happened in it, and leaves
out the people. Fetching each model through the existing APIs in the browser and assembling the
file there — the whole event in the page's memory, many requests, and each serializer's own
shape. The DRF serializers per model — they add computed fields and hide some of the model's, so
the shapes would follow the admin screens rather than the data. Sending each record as it's read
— a paused download would hold the transaction open, and with it the locks a migration waits on.
Recording each download in the change history — nothing else that only reads is recorded, and
the history is for changes. Excluding soft-deleted records — the arrays would then disagree with the payments that mention
them; `deleted_at` lets a script leave them out. Leaving incomplete registrations (drafts) in —
they're never audited, are deleted after a while (DR-139), and aren't the event's record.

### DR-170 — A cancellation fee is a custom charge of the registration's own

**Decision:** A custom charge belongs to a registration, and to one of its campers or to the
registration itself (`camper` null). Cancelling a camper is deleting them, as before (soft,
restorable, out of every roster, count and report), and offers to keep a fee: `POST
/api/campers/{id}/cancel/` deletes them and adds the fee as a charge of the registration's own, of
the event's `cancellation_fee` charge type (made the first time one is kept), naming them as its
`cancelled_camper` — in one transaction (§5, §8.5). The event's `cancellation_fee` is JsonLogic, as
a promo code's discount is (DR-67): the server works it out for the camper as of the day
they're cancelled, seeing their price lines, `days_before_start`, the PayPal fees on the registration and whether
it's the registration's first cancellation, so a fixed amount, a percent of their total, tiers
by how long before the event, or a flat fee plus PayPal's fees once (Lark Camp's policy) are all
one setting. The handling fee a registrant paid on an invoice isn't part of it: refunding the
difference already keeps it. What it
comes to is what the offer starts with, and the registrar may change it each time; the server
records the amount it's sent. The server adds a registration's own charges to its total after the promo code, as a
`registration_charges` line, with the total floored at 0; pricing logic sees them as
`registration.custom_charges` but needn't mention them (§9.2). The registrar then refunds the
difference as for any lowered price (§8.4, §9.7), leaving a balance of 0. Restoring the camper
offers to remove the fee; a whole registration is cancelled a camper at a time, and stays as the
record of what was kept and refunded. Templates read a registration's own charges as
`registration.custom_charges`.
**Context:** #1023. Charges belonged to campers and went with them, so a fee had nowhere to go:
refunding less than the difference left a permanent "Refund due", and overriding a
registration-level line (DR-56) hid the fee in an unrelated line reports couldn't tell apart.
Deleting a whole registration hides its payments, so it can't be how one is cancelled with a fee.
**Alternatives:** A **Cancelled** camper status instead of a delete — every roster, lodging count,
report and email recipient list would have to learn to leave them out, where a delete already
does, and restore already brings them back. Keep the fee as a charge on the deleted camper — it
would go out of sight with them. Have each event's pricing logic add the registration's charges
— an event whose logic doesn't would silently drop the fee, so every existing event would need
editing before a fee could count. Apply the promo code to them too — a discount would shrink the
fee the camp chose to keep. Two requests (add the fee, then delete) — one could succeed without
the other. A fixed amount or a percent of the camper's total, as a setting of its own — every
other rule (tiers by date, a different fee for staff) would need another kind of setting, where
JsonLogic already says them all. Working the fee out on the client — the logic would need the
same evaluation on both sides (DR-14) for a number the server can work out once. Charging the
event's fee whatever the registrar sends — they couldn't waive or adjust it for one camper.
Typing the fee each time with no event setting — camps with a policy (10%, say) want it applied
the same way every time. A one-step "cancel registration" (refund and
fee together) — refunds through PayPal can fail or need a retry from their dialog (DR-122), so
they stay their own step.

### DR-171 — The server builds the Payments area's "needs attention" list

**Decision:** `GET /api/events/{id}/payments-attention/` lists what the event's money needs doing,
worked out from the ledger (`invoices.ledgers`) and the invoices' own amounts and statuses, as
the registration screen shows them (§8.11). Five kinds count: a **refund due** (balance below 0),
an **overpaid invoice** (on a registration that still owes overall), money **not invoiced**
(`uninvoiced_balance` above 0), an invoice **past due** (open, money due, due date passed, on a
registration whose balance is above 0), and
an **online payment not finished** (a PayPal order on an invoice with nothing paid that was never
confirmed, or a capture PayPal has processed longer than the worker asks). A registration owed a
refund is listed once, for its whole balance, not again for its overpaid invoices. Nothing PayPal
may yet record a payment on is past due or unfinished. A refund can go back through PayPal when
a PayPal or card payment on the invoice the refund goes on has something left to refund and was
within PayPal's refund window (DR-172): a refund is recorded on its payment's invoice, so the
two are chosen together. One that can't opens to record a refund made another way. Each item opens the registration's invoices with its action ready (`?invoiceAction`), and
the list refetches with the registration ledger, so the live change feed keeps it current.
**Context:** #1024: registrars opened registrations one by one to find refunds to give, invoices
to make or send, and payments to check; the Registrations list's status column says neither what
to do nor about uninvoiced money, overdue invoices or stuck PayPal orders.
**Alternatives:** Build the list in the browser from every registration, invoice and payment —
loads and rejoins everything, and repeats the ledger's rules on the client, where they could
drift. List an overpaid invoice of a registration owed a refund too — shows the same money twice.
Count past due by the event's time zone — the server's date already decides the rest of the
ledger.

### DR-172 — PayPal refunds end a day before PayPal's 180 days

**Decision:** A PayPal or card payment can be refunded through PayPal until its
`paypal_refund_until`: 179 days after PayPal captured it, counted from the capture's time in
PayPal's reply (else the day it was paid). One rule on the server (`invoices.paypal_refundable`)
decides it for the payment's `paypal_refundable` and the Payments area's refund items. The admin
sees until when on each such payment; past it, PayPal isn't offered, and the refund dialog opens
to record a refund made another way — a check, or money sent from the event's PayPal account —
and says why. A refund through PayPal asked for anyway (a dialog opened before the day ended, or
another API user) still goes to PayPal, and its refusal is explained the same way: it may be the
retry of a refund whose answer was lost, which PayPal answers with the refund it made, so the
refund is recorded once rather than refused and made a second way.
**Context:** PayPal refuses to refund a capture more than 180 days old. Only the "needs
attention" list knew (DR-171): the refund dialog still offered PayPal, which failed after the
registrar tried.
**Alternatives:** Leave it to PayPal's refusal — no money moves, but the registrar learns only
after trying. Work the age out in the browser — a second copy of the rule, which other API users
wouldn't get. Refuse a refund past the day without asking PayPal — it would also refuse the
retry of a lost answer, telling the registrar to pay back money PayPal may already have
refunded. Count to 180 days exactly — a refund on the last day could still fail on PayPal's
clock or time zone; a day early always fails safe, since a refund by hand remains. Send the money
back through PayPal's Payouts API once the window has ended — needs Payouts enabled for the
account, costs a fee a refund doesn't, sends to an email address rather than back to the
payment, and isn't tied to the original transaction in PayPal's records.

### DR-173 — The server sums the Payments area's totals, line by line as the totals add them

**Decision:** `GET /api/events/{id}/payments-totals/` sums the event's money over its live
registrations (§5, §8.11): their ledgers (`invoices.ledgers`) for what's owed, received, still
owed, owed back and not invoiced; their stored prices for the price line by line; the live custom
charges and payments by type; and the handling fees beside PayPal's own fees (the capture's
`paypal_fee`, as a cancellation fee reads them, DR-170). A pricing logic's lines are listed as its
`total` adds them up: the server reads the `total` expression for the vars it adds as they are
(through `+`, `-`, times 1 or −1, and an `if`'s branches) and the sign it adds each with, so a
line it subtracts (a campership) is a credit. A line it never reads (a count, a rate per day, an
age), or doesn't add as it is (a count times a rate, half of something, a `min` or `max` cap),
isn't listed: its amount isn't the line's. Camper lines are summed from each camper's own results;
a registration line named like a camper line isn't listed, since pricing sums the two into one
value. What the lines don't account for — those, the total floored at 0, an amount the total
reads from the answers — is its own `other` line, so the breakdown always adds up to the
price. The totals' query sits with the registration ledger's,
so the live change feed keeps them current (DR-112).
**Context:** #1024 follow-up: the Payments area listed what to do and every invoice and payment,
but not the event's money as a whole — what each fee, charge and payment type comes to, the
cancellation fees kept, and whether the handling fee covers what PayPal takes.
**Alternatives:** Sum every numeric price line — counts and rates (Lark Camp's parking passes,
Camp Harmony's rate per day) would be added as dollars, and a campership the total subtracts
would read as a charge. Mark money lines in the pricing logic — every event's logic would need
editing for a view that can read what the total already says. Total only what's been invoiced —
an invoice holds one amount, not lines, so no per-fee breakdown could come of it. Sum in the
browser from every registration and payment — loads and rejoins everything, and repeats the
ledger on the client, where it could drift (as DR-171). Show only the handling fee, or only
PayPal's — the point is to set them side by side.

---

### DR-174 — A phone number must be a possible one for its country

**Decision:** The forms check every field the phone widget answers (found by `ui:widget:
PhoneInput`, since its schema is only `type: string`) with `libphonenumber-js`'s
`validatePhoneNumberLength`, which knows each country's possible lengths from Google's phone
metadata. The check runs in the forms' validator after ajv's, walking the form data with rjsf's
`retrieveSchema`, and an object's `oneOf`/`anyOf` option by rjsf's `getClosestMatchingOption`, so
only the phone fields the form is showing are checked, and reports a failure
as a `format` error (`params.format: phone`, `params.reason` such as `TOO_SHORT`), so events'
messages work as for any other error. The admin's message editor offers `format` for a phone
field. A number of a possible length must also fit the general pattern of its country's numbers
(Google's national number pattern, for any country sharing the dial code; a dial code of no
country, such as `+800`, has none), which refuses one that
starts as none of them can: a French `06 12 34 56 78` saved in a browser without its `+33` and
autofilled into a US field reads as `+10612345678`, ten digits, but no US number starts with 0.
Neither check asks whether the number is in service (`isValidPhoneNumber`), so made-up numbers
such as `+1 555 555 0101` in sample data and events' tests stay possible. The register endpoint
doesn't check it.
**Context:** #1034: the widget reports every answer in E.164 form, so an event's `pattern`
(Lark Camp's `^\+[0-9]+$`) can never fail, and a length pattern can't fit every country. An
area code alone (`+1707`) was taken and saved. The widget's value carries its country code, so
the check needs nothing but the value.
**Alternatives:** A `format: phone` the event adds to its schema — every event would need
editing, and the server's `jsonschema` would ignore an unknown format anyway. rjsf's
`customValidate` — its errors skip the message rules. Checking in the widget — a widget can't
block submission. Checking on the server too — it would have to read the uiSchema to find phone
fields and add a phone library; the form refusing more than the server does is safe, since
the form is what registrants submit through. `isValidPhoneNumber` — it refuses numbers that
aren't assigned, such as the `555` numbers sample data and events' own e2e tests use, and a
number assigned since the client's metadata was built.

### DR-175 — Phone widget on react-phone-number-input, with Mantine controls

**Decision:** The phone widget is `react-phone-number-input`'s full component with a Mantine
`TextInput` as its number input, a Mantine `Combobox` country picker (flag and dial code;
searchable by name, code or dial code) as its country select, and the two side by side. It shows
numbers in the selected country's national format until a `+` is typed, reads a number without
`+` by the selected country's rules, follows a typed country code, and reports E.164. A field's
country starts as `ui:options.defaultCountry`, else the US. The widget keeps the library's last
report while the form holds the answer it maps to (none, for a dial code alone), since the library
takes any other `value` as set from outside and starts over. The library reads a number dialled
with the country's exit code (`011 44 …` in the US) as a national one and would save
`+12079460958`, a possible US number the phone-number rule can't catch. So a number typed without
a `+` is also read with `libphonenumber-js` by the rules of its dial code's main country (`US` for
`+1`, not the first alphabetically, Antigua, whose rules turn a 7-digit `555-1234` into
`+1 268 …`), and that reading is saved only when it dials another country; otherwise the
library's stands. Within a country the parser keeps a trunk 0 the library drops, which would make
a number cut short look whole (`0207946` in the UK as `+440207946`). Flags are `country-flag-icons`
SVGs served as the app's own static files, each loaded when shown.
**Context:** #748: `react-international-phone` (DR-30) needed two workarounds that depended on
its hook's internals to handle autofill (#746): a national number was read as starting with a
country code (`(202) 555-1234` as Egypt's `+20`), and a whole number inserted at once was
dropped. Its maintenance had slowed, with autofill and country-data fixes left open upstream.
Reading national numbers per country (a UK `020` number) needs real phone metadata, which the
phone-number rule (DR-174) already brings in through `libphonenumber-js`, the library this one is
built on. Showing the national format rather than a fixed `+1` prefix is what lets autofill and
paste work without workarounds. The library's own select and stylesheet are replaced, so the
controls are Mantine's.
**Alternatives:** Keep `react-international-phone` with its workarounds and a "drop a leading 0"
rule for other countries — still fragile, and a hand-written trunk-prefix rule is wrong for
countries such as Italy. Build the widget on `libphonenumber-js` directly — the same metadata, but
formatting as you type with the cursor kept in place would be ours to write. Bundle the flags as
React components — every flag in the registration bundle. Load them from a CDN, as DR-30's
library did — another site in every registration.

### DR-176 — Cash is a built-in payment type; Voucher is an event's own
**Decision:** The built-in payment types are Check, PayPal, Card and Cash; Voucher is no longer
one. Cash is offline and open to every event, offered after the online types and before the
event's own. A data migration keeps what events recorded: every event with a payment or an
invoice stored as `Voucher` (in any case) gets `{ "value": "Voucher", "label": "Discount or Gifted
Credit" }` in its `payment_types`, unless it already has a Voucher entry (compared ignoring case;
that entry takes the value `Voucher` and keeps its label), and those payments and invoices are
stored as `Voucher`. Every `payment_types` entry whose value is `cash` in any case is removed, and
payments and invoices stored as `cash` in any case are stored as `Cash`. Events with no Voucher
payments or invoices get no Voucher type added (an entry saved through the Django admin, which the
built-in type hid, shows from then on). Each row it changes is changed as an edit is, with a new
`version` (DR-109). Reversing it removes every Voucher entry and gives each
event with Cash payments or invoices `{ "value": "Cash", "label": "Cash" }` back. The event import
spec reserves Cash, not Voucher, for the built-in types; an event module whose event has Voucher
payments and that lists its own `payment_types` lists the Voucher type, since an import that lists
them replaces them.
**Context:** Cash is an offline way of being paid that any event may take, which events had to
add as their own type (Sample Camp did), while Voucher is a back-office reconciliation type
(DR-13) that not every event uses (#1037). The label stays "Discount or Gifted Credit", the one
the server gave the built-in type (the client, which showed built-in types by name, now shows it
by that label); an own Cash type's label gives way to the built-in "Cash", since a built-in value
always means the built-in type (DR-164).
**Alternatives:** Keep Voucher built in beside Cash — every event offered a type most never use.
Give Voucher to every event — events that never used it would get a type they didn't ask for.
Leave an event's own Cash type and skip the built-in for it — the same value would mean different
things on different events, which DR-164's rule against reusing a built-in value exists to stop.

### DR-177 — Multi-event reports: included events, and people as linked camper records
**Decision:** An organization chooses which of its events take part in multi-event reports
(§8.12), each with an optional series name; the choice is a row per event on the server
(`MultiEventInclusion`: the event, whether it's included, its series), kept when the event is
left out so its series comes back with it. A **person** belongs to an organization and holds no
details of its own: it's what ties its camper records together, through a nullable `person` on
the camper (cleared if the person goes). The link is set only by linking and unlinking in
multi-event reports: it's read-only on the camper API, and setting it is neither an edit of the
camper's details (no new `version`, DR-109) nor a reason to reprice. A person has at most one
live record per event, which linking enforces: it refuses two live records of one event, and
takes out of the person any deleted record of an event it now has a live record of, so restoring
that record can't break the rule. A person has at least two records, deleted ones included; one
left with fewer is dissolved, and a record whose only partners are deleted can still be unlinked. A person belongs to one organization: a link counts only among that organization's
records, so a record (or its event) moved to another organization is linked to no one there, and
linking it there takes it from its old person. Unlinking takes one record out, or splits two or
more off together as a new person, which undoes a mistaken merge without losing the true matches
among them. A suggestion an organizer turns down is kept as a pair of records, lower id first,
that goes with either record. Inclusions, people, links and turned-down pairs are in the change
history (DR-53). The API lives under `/api/organizations/{id}/multi-event/` (§5), behind the
organization's contract gate (DR-145) by the id in its URL. Multi-event reports start with
events, people and stats; organization-level report templates (DR-181) and email to past campers
(DR-182) are built on them.
**Context:** Organizers want to follow people across years: who keeps coming back, and who
stopped (#1041). The camper model always meant to tie campers to multiple events. Keeping names
and other details on the camper records alone leaves one source of truth for them.
**Alternatives:** Inclusion as fields of the event — choosing would be an edit of the event,
with a new version that refuses an organizer's open event settings (DR-109). A per-browser
choice — organizers would see different sets. A link table — nothing a nullable key on the
camper can't hold, at one record per event. Copying a name and email to the person — two sources
that drift apart. A person for every record, linked or not — a record of its own for nothing.

### DR-178 — Suggested matches from the fields every camp has
**Decision:** The server suggests records that may be one person by comparing what every camper
schema has: first and last name, the camper's own email and the registrant's email. Names are
compared lower case, without accents or punctuation; emails ignoring case. Two records in the
same event are never one person, nor are two whose ages (a number, or a bracket's first number)
go down from an earlier event to a later one, nor two an organizer said aren't. Each pair is:
**strong** — the same name and an email in common (either one's own email, or the registrant's
of both); **likely** — the same name, or the same first name and the camper's own email in
common (a changed last name); **possible** — a nickname of the first name (a list of common
English nicknames) or a one-letter difference in either name, with the other the same, or the
same first name and the same registrant's email. A person's records count together. Pairs are
gathered into suggestions, strongest first, while every two records of a suggestion could be one
person (no shared event, no falling age, no turned-down pair), whether or not they matched each
other directly; a suggestion is as strong as its weakest pair and gives every reason found.
Suggestions are worked out when they're looked at.
**Context:** No camp asks for a birthdate, and age is a bracket ("26–49 years old"); every Lark
schema has first and last name, and most have the camper's email. Registrants are households:
siblings share a registrant's email and a last name, so a registrant's email alone, or a last
name alone, is never a match. Grouping a returning camper's records into one suggestion saves
accepting each year's pair in turn.
**Alternatives:** A mapping per organization from its fields to identity (which field is the
birthdate) — there's nothing more to map yet. Suggesting matches as people register — another
step in registration for a list organizers can open when they want it. A list of pairs — a
four-year camper would be six suggestions. A fuzzy-matching library — more matches, and more
wrong ones, for names a short nickname list and a one-letter rule cover.

### DR-179 — Privacy of linked records
**Decision:** Linking records builds a history of each person over the years, many of them
minors, so it's kept to what the organization already holds: links join the organization's own
camper records, in its own events, and copy nothing from them. Who sees them is who sees those
events' data: any role views (DR-50, DR-51), and only Registrars and Admins link or unlink. A link
goes with its records: through the admin a record is only soft-deleted (DR-55), and keeps its
link, out of sight until it's restored; a record removed for good (an event with registrations
can't be deleted, DR-54, so only by a superuser outside the admin) takes its link with it, and a
person left with one record is dissolved. Only completed registrations' campers take part, never drafts, so the
retention of incomplete registrations (DR-139, #942) is untouched. An organization whose camps
follow people across years, or will email past campers about future events, says so in its
privacy policy (DR-145, DR-153); the wording is the organization's. Email to past campers
(DR-182) is limited to people from the organization's own events and always carries a one-click
unsubscribe.
**Context:** #1041 asks for cross-year tracking, and for its privacy to be recorded alongside it.
**Alternatives:** A separate permission to see linked people — permission groups are site-wide
(DR-50), so it would add a role for one screen; it can come with per-organization permissions.
Dropping a link when its record is soft-deleted — restoring the record would lose it.

### DR-180 — Multi-event stats: who's counted, and what "came back" means
**Decision:** The server works out the stats (§8.12). Someone counted is a linked person or a
record linked to no one; an unlinked returning camper counts as new until linked, and the area
says so. Events go in time order — their start, else their opening, undated last. "New" is
someone at none of the earlier events shown (one series, or every included event); "came back"
compares each event with the event before it in its series, events with no series being a series
of their own. A person's longest run is the most consecutive calendar years they came, whatever
the event.
**Context:** An organization's events aren't all alike: Lark has a camp each summer and a campout
each autumn, so the event before a camp is usually a campout, and retention from it says little.
Series compare like with like; years make a run comparable across them.
**Alternatives:** Working the stats out in the client — the same numbers will feed the
organization's report templates later, from one place. Comparing each event with the one before
it of any kind — a camp's returning rate would be its campout's. Counting only linked people —
every event would look empty until linking was done.

### DR-181 — Multi-event report templates
**Decision:** An organization has report templates of its own (§8.12): server-rendered Jinja,
stored as `OrganizationReport` beside the event's `Report`, with `/api/organization-reports/` and
its own render, describe and preview endpoints (§5). A template sees every included event, or one
series, in time order: each event brings all of its own report variables (built as its event
reports' are, §9.3) with its Stats figures, among them the money received (payments less
refunds); and the people come from Stats, each with their records and the events they were at.
The Reports page, list, output, editor and conflict-aware save are the event Reports section's
(§8.7). Gathering the events' variables counts toward the render's time limit (DR-111), checked
after each event, so a render or preview over many years stops with a timeout rather than
running on. Organization reports have no edit leases and no live updates.
**Context:** Templates need what the Stats section counts and what an event report reads (a
camper's answers, lodging, payments) together, so building each event's graph and reusing the
Stats figures means one count everywhere and nothing new to learn. Leases and the live feed are
kept per event (`EditLease` belongs to one); a stale save is still caught by the version check.
"Revenue" is taken as money received, which the payments say plainly; what was billed is in each
event's invoices for a template that wants it.
**Alternatives:** An `organization` on `Report` with its `event` made optional — every report
path (leases, the live feed, export, legacy rendering) assumes an event. A flat list of every
event's campers, as one big event — templates would lose which event each record is from.
Revenue as invoiced totals — invoices are cancelled and reissued, and handling fees are added.

### DR-182 — Email to past campers
**Decision:** An organization emails people across its included events (§8.12) with emails of
its own (`OrganizationEmail`), sent as group email is (DR-45): reviewed recipients, a batch of
the organization (`EmailBatch` with no event) expanded into outbox copies (DR-44), with tests,
sending later, cancelling and the history. Recipients are people — linked people once, records
linked to no one on their own — at their newest record's address (the camper's own, else the
registrant's; their newest record's that has one), chosen with group email's rule builder over
each person's fields, whose event fields hold event ids so a rule outlasts a renamed event; a
list field's
"doesn't include" lets "not registered for 2027" be said, and `registered` covers every event of
the organization, matched by link, or by the same name at any of the person's addresses, so it
works before the new event is included. A person's key changes as records are linked, so
"already sent" also goes by the address a copy went to, and a send keeps each reviewed person's
camper records to find them again when it's prepared.
Unsubscribing from one of these emails leaves the organization's email to past campers,
including events made later, and nothing else; anyone unsubscribed from any included event's
group email is also left out.
**Context:** #1041 wants organizers to reach past campers about next year. Group email's rules,
review, outbox and history already do the hard parts; only who the recipients are, and what
they've left, differ. The unsubscribe scope was chosen with the organizers: someone who leaves
"come back to camp" email shouldn't get it again next year, but shouldn't lose their own event's
announcements either; and someone who left an included event's group email didn't want camp
email.
**Alternatives:** A fixed set of conditions (events, series, a count, "not at") — simpler, but
the rule builder was wanted for its flexibility. Making `EmailTemplate` an organization's too —
it's built around an event (its purposes, sources, leases and the live feed). Including
registrants as recipients — only campers are linked (DR-177). A special rule for minors'
addresses — the registrant's address is already the fallback.

### DR-183 — Email accounts stay with their organization

**Decision:** An email only goes through one of its own organization's accounts: the event's
organization's, or for an organization's email to past campers, that organization's. An event,
an email template or an organization's email can't be given another organization's account; an
account can't be moved to another organization; and an event can't be moved to another while its
templates use its organization's accounts. A group send or test through another's is a 400. Any
other email (a confirmation, an invoice, an invitation, a send already scheduled, or one already
queued, or failed and retried) whose account is another organization's, saved before this was
enforced, goes through the event's own account instead, else the server's default mailer — it is
moved off that account when it's queued and again when it's delivered — and the server logs a
warning. The email queue's status shows the account the event's email actually goes through.
**Context:** An account holds an organization's mail-server credentials and sending limits.
Templates and events once accepted any account, so a registrar could send one organization's
email through another's account. A confirmation is sent as a registration completes, with no
organizer there to choose another account, and a registrant should still get it.
**Alternatives:** Refusing such an email (marking it failed) — the registrant would get no
confirmation until an organizer noticed. Clearing those accounts with a data migration — it
would change saved settings without anyone seeing; the fallback leaves them for an organizer to
correct when next saved, which refuses them.

### DR-184 — Custom charge type names, and the cancellation-fee type

**Decision:** A custom charge type's `name` is checked by the server whenever it's set or changed:
lower-case letters, digits, hyphens and underscores, starting with a letter, and unique among the
event's types (§5, §8.8). A name saved before the rule is kept until it's changed, so an event
imported or edited earlier still saves its other fields. The type cancellation fees are recorded
as (`cancellation_fee`, DR-170) is protected: its label can change, its name can't, no other type
may take the name (even before the first fee makes the type), and its delete is blocked. A type
can't move to another event, since its charges are of its event's registrations. The name checks
are made as a type is saved, not by a database constraint, so two saves of the same new name at
the same moment can both succeed; an admin renames one. The admin lists it with the others, marked as the cancellation-fee type, and offers no delete for it.
A new type's name follows its label until it's edited.
**Context:** Templates and reports refer to a charge's type by name (`charge.type.name`), so two
types with one name, or a name with spaces or capitals, make them ambiguous or awkward. The server
finds the cancellation-fee type by its name when it keeps a fee and when it adds up cancellation
fees (payment totals, the fee offered on cancelling): renamed, the server would make a second
type the next time a fee is kept, and earlier fees would drop out of those totals. Event packages
already use hyphenated names (`new-camper-discount`), which the pattern allows. The event import
spec carries the same rule (a major version, 2.0.0), so a package that breaks it fails the
importer's check, and its conformance tests, before anything is saved.
**Alternatives:** Locking `name` once charges of the type exist — safer for templates, but it
blocks fixing a typo in a type that's in use, and the server still couldn't stop two types
sharing a name. Warning before renaming a type that's in use — it doesn't stop the ambiguity, and
the admin can't see which templates use a name. Hiding the cancellation-fee type — its label
would still show on charges and invoices with nowhere to change it. A database uniqueness
constraint — events saved earlier may already hold duplicate names, which a migration would have
to resolve first.

### DR-185 — Who manages custom charge types

**Decision:** Registrars and Admins add custom charge types and edit their label and name; only
Admins delete one (and see its delete preview); Reporters view them (§5, §6, §8.8).
**Context:** Registrars add the charges, so they're the ones who find a type missing; a type's
delete only succeeds while no charge uses it, but it removes the type from the list every
registrar works from. Promo codes follow the same split (DR-108), as do payments (DR-93).
**Alternatives:** Registrars deleting too (what the server allowed before) — little risk, since a
type in use can't be deleted, but it breaks the pattern the other event records follow. Admins
only — Registrars would have to wait for an Admin to add a type before they could record a charge.

### DR-186 — Each camper gets their own group email

**Decision:** A group email sent to campers goes to every camper chosen, one copy each, rendered
with that camper's own `camper` context, even when several of them share an address. Only
registrations and listed addresses go once per address (a later one with the same address,
compared case-insensitively, is skipped as a duplicate). What a template was already sent to is
tracked by recipient key (`camper:<id>`), so one camper's copy doesn't count as sent for another
camper at the same address. An organization's email to past campers still goes once per address
(DR-182).
**Context:** Families often register everyone under one parent's address. A camper email is
usually written about one camper: a housing assignment lists that camper's lodging, nights and
linens. Sent once per address, the parent got the first camper's email and the others' were
skipped as duplicates and never sent (#1062). A camper email that says nothing about the camper
now reaches a shared address once per camper; an extra copy of a general letter costs little,
while a missing assignment is lost, and a template meant to go once per household can use
registrations as its source. A repeated address for a registration, or in a typed list, is the
same recipient getting the same email, so those still go once.
**Alternatives:** Combining the campers who share an address into one email — the template would
need a list of campers rather than one `camper`, unlike every other camper email. A
per-template "one copy per address" setting for campers — a setting to get right on every
template for little gain. Going once per address unless the template refers to `camper` —
implicit, and wrong for a template whose filter, not its body, is about the camper. Leaving it to
the template's address expression to make addresses differ — there's no other address to use.

### DR-187 — Email tables carry inline borders

**Decision:** The server renders an email's markdown body to HTML in cmark-gfm's safe mode, then
writes inline styles on the elements of each Markdown table: `border-collapse: collapse` on the
table, and a 1px light-grey border and 4px × 8px padding on every header and body cell. A cell
keeps the `align` attribute of its column's Markdown alignment and gets the same `text-align` in
its style. Only the tags cmark-gfm wrote for a table are changed: safe mode leaves raw HTML out
and escapes every other `<`, so a template still can't add markup or styles of its own. Every
email rendered from a template, and the preview, go through this one conversion.
**Context:** A bare `<table>` shows no lines in Gmail, Apple Mail or Outlook, so a table of
columns (a camper's nights and lodging) ran together (#1071), and a template couldn't fix that,
since safe mode drops `<table border=1>` and `style="…"`.
**Alternatives:** A `<style>` block in the email — many mail clients drop or ignore it, while
inline styles survive. Turning off safe mode so templates write their own HTML — undoes the
reason raw HTML is left out of email. A `border` attribute on the table — Gmail and Outlook draw
it inconsistently and it gives no padding.

### DR-188 — A city-and-ZIP address is its own field, ZIP first

**Decision:** An address that is only a ZIP / postal code and a city is a separate custom field,
`ShortAddress` (§9.1), rather than the Address field drawing only the sub-fields its schema
defines. It asks for the ZIP first; with a Google key, the city input then suggests the towns
of that ZIP, looked up with Places Autocomplete (New) predictions of type `postal_code` that are
exactly the code typed, each resolved to its locality (else postal town). Suggestions are only
offered; the city is never filled in for the registrant.
**Context:** Lark Camp dropped the billing address and asks each camper only for their town and
ZIP code, so the carpool report can group campers by ZIP (#1075). Its schema has only `city` and
`zip_code`, both required, and rejects other properties; the Address field always draws street,
state and ZIP inputs and its autocomplete fills a whole street address. The ZIP is what the
report uses, and from it the town is a short pick rather than something to spell out. Places
Autocomplete (New) is the API the Address field already uses (DR-23), so a key needs nothing more
enabled. A ZIP can span several towns, and Google may name a town by a different name than the
one its residents use, so the town stays the registrant's choice. Only exact codes are resolved,
so a partly typed ZIP doesn't suggest every town whose code starts with it, and at most three
predictions are resolved, each being a details call. Five-digit codes are shared by several
countries' postal systems, so an event can name the countries its registrants come from
(`ui:options.regionCodes`); it isn't assumed, since the field isn't Lark's alone.
**Alternatives:** Making Address draw only the sub-fields its schema defines — no new field name,
but it changes Address for every event whose address schema leaves a sub-field out on purpose,
and its street-address autocomplete would be the wrong lookup for a town. A single town-or-postal-
code autocomplete above both inputs that fills them on a choice — it doesn't use the ZIP the
registrant types. The Geocoding API, whose results for a postal code list every town in it
(`postcode_localities`) — a further API to enable on the key. Filling in the city when the ZIP has
a single town — writes an answer the registrant didn't give. A plain rjsf object — no layout of
its own and no suggestions.

### DR-189 — The street address falls back to a plain input when Google can't be used

**Decision:** With a Google Maps key configured, the Address field's street is Google's
autocomplete only while Google can be used. It becomes a plain text input, for that field's
lifetime, when the Maps script or Places library fails or takes more than 10 seconds to load,
when the Maps API refuses the key (its `gm_authFailure` callback), or when the autocomplete
element reports a denied request (`gmp-error`, e.g. a key not allowed to use Places API (New)).
The plain input keeps the street already written, or the text typed into Google's input since the
last selection if there was any (after a selection Google's input shows its own display text,
which isn't the street). A failed load isn't remembered, so the next Address field to mount
requests the script again; a load still pending (stalled) is shared, and the next field waits on
it for its own 10 seconds rather than requesting the script a second time. A refused key is
remembered until the page is reloaded and switches every Address field on the page to plain; a
denied request switches only its own field.
**Context:** Only a selection in Google's element writes the street, so an element that never
appears (an ad blocker, a stalled request) or never suggests anything (a key the Places API
refuses) left no way to enter a street, and a required one blocked registration. A load failure
is often passing (a dropped connection), while a refused key fails the same way every time until
the key's settings change. A denied request may be either (Google doesn't say), and since the
typed text and cursor carry over, one field at a time giving way costs the registrant little.
**Alternatives:** Showing an error and no input — the registrant still can't go on. A street
input beside the autocomplete at all times — two inputs for one value, with the typed and chosen
ones able to disagree. Retrying a refused key on each mount — every new camper's field would
wait on a request Google is bound to refuse. Requesting the script again after a time-out — a
stalled first copy could still arrive, and Google's script misbehaves when included twice. No
time limit — a stalled request can leave the field empty for minutes.

## Appendix A — Backend / API Dependencies

What this (frontend) spec assumes from the Django backend. Per the project's API-editing rule,
the frontend cannot change these unilaterally — the items marked **needs change** / **future**
must be coordinated with the backend. Grouped by status.

### A.1 — Exists today; frontend depends on it staying stable (contract)

- **Roles:** `role` and `must_change_password` on `GET /api/user` and the login response, and the
  role rules on every admin endpoint (§5, §6; DR-50).
- **Users, organizations and passwords:** `/api/users/` with its actions, organization writes for
  Admins, `POST /api/user/password`, `/api/password-reset` and
  `/api/password-reset/{uid}/{token}`, and the `password_change_required` 403, with the shapes in
  §5 (§8.1, §8.10; DR-50, DR-52); the 404 for anyone but a superuser acting on a user with
  Django access (DR-116).
- **Apps using OAuth:** `/api/user/apps`, `/api/users/{id}/apps/`, `/api/applications/` with
  `new-secret` and `connections`, `/api/oauth/authorize` and the `app_not_allowed` and
  `cannot_connect_apps` 403s, with the shapes in §5; `/o/authorize/` answered with the client app,
  and `/o/token/` and `/o/revoke_token/` (§4, §6, §8.10; DR-146 to DR-152).
- **Pricing overrides:** `/api/pricingoverrides/` and `overridden` in pricing results, with the
  shapes in §5 (DR-56).
- **Contracts:** `pending_contract_organizations` on whoami and the login response, in order of
  the organizations' names; publishing ending everyone's sign-ins but the publisher's (DR-151); the
  `contract_agreement_required` 403 on every gated endpoint and the live stream; lists leaving out
  pending organizations' records; `/api/organizations/{id}/contract` and `…/contract/agree`,
  `/api/user/agreements`, the public `/api/organizations/{id}/privacy-policy` (the latest
  version's text), `/api/contracts/`
  with `publish` and `agreements`, and `privacyPolicy` in the register config, with the shapes
  in §5 (§4, §6, §7, §8.1; DR-145).
- **Multi-event reports:** `/api/organizations/{id}/multi-event/` — `events` (list, and PATCH
  one), `campers`, `suggestions`, `link`, `unlink`, `dismiss`, `stats`, `templates/describe`
  and `templates/preview`, and `email/recipients` and `email/recipient-fields` —
  `/api/organization-reports/` with its `render`, `/api/organization-emails/` with `send`,
  `test` and `duplicate`, `/api/organization-unsubscribes/`, the organization filter on email
  batches and messages, `scope` on the unsubscribe page's link, and the camper's read-only
  `person`, with the shapes in §5 (§8.12; DR-177 to DR-182).
- **Deletes:** `GET /api/{entity}s/{id}/delete-preview/`, the 409 `{ detail }` when something
  keeps a delete from happening, and the delete rules, with the shapes in §5 (DR-54).
- **Record versions:** `version` on every record, `ETag` on detail responses, and the
  `If-Match` check with its 412 `version_conflict` answer on updates, deletes and invoice
  cancel/reopen, with the shapes in §5 (DR-109).
- **Edit leases:** `/api/leases/` (list, take or renew, take over, give up) with the shapes in
  §5 (DR-110).
- **Live change feed:** `GET /api/events/{id}/stream/` and its notices, with the shapes in §5
  (DR-112).
- **Invitations and campers:** `register_link` on invitations, and creating a camper on an
  existing registration (`POST /api/campers/`), with the shapes in §5 and §8.4.
- **Soft delete:** the restore and deleted-list endpoints for registrations, campers, payments
  and promo codes, and `registration_deleted` on invitations, with the shapes in §5 (DR-55).
- **Promo codes:** `/api/promocodes/`, `POST /api/events/{id}/checkpromo`, `hasPromoCodes` and
  `promoCode` on the register endpoint, `promo_code`/`promo` on registrations, and the `promo`
  pricing line, with the shapes in §5 and §9.2 (DR-67); the registration types a code excludes,
  and the invitation on `checkpromo` (DR-107).
- **Change history:** `GET /api/registrations/{id}/history/` and `GET /api/campers/{id}/history/`
  with the shape in §5 (DR-53); `GET /api/users/{id}/history/` — what a user changed, paginated
  (DR-80).
- **Event data export:** `GET /api/events/{id}/export/` — all of an event's data as one JSON
  file, for Registrars and Admins, with the shape, headers and exclusions in §5 (DR-169).
- **Auth & bootstrap:** `GET /api/set-csrf-cookie`, `GET /api/user` (whoami), `POST /api/login`
  (throttled; DR-124), `POST /api/logout` (§3, §6; DR-9, DR-26). Scripts' personal access
  tokens: `/api/user/tokens`, `/api/users/{id}/tokens/`, `manage.py camphoric_api_token`
  (§5, §6; DR-157 to DR-159); `/api-token-auth/` answers 410.
- **Server version:** `GET /api/version` with the shape in §5, read from the server's
  `CAMPHORIC_VERSION` (§8.1; DR-98).
- **CRUD entities** over the DRF `DefaultRouter` with **trailing slashes** and `?field=`
  filtering (`django-filter`; a list refuses a parameter it doesn't filter by, DR-136). The client
  fetches per-event sets via these filters (e.g. `?event=`) and does table ops client-side (DR-25). The entity field
  shapes in §5 must stay in sync with the serializers and the client's API types (§5, DR-27).
- **Registration/payment:** `GET`/`POST /api/events/{id}/register` — the `ApiRegister` config
  bundle (including `registrationErrorMessages`) and the `step: 'registration' |
  'paypal-order' | 'payment' | 'finish'` posts, with `paymentOptions`, the payment problem codes
  and the confirmation's `invoice` and `ledger` (§5, §7; DR-89, DR-90, DR-91). Anonymous posts
  are throttled (`register`; DR-125).
- **Invoices, payments and refunds:** `/api/invoices/` with `cancel`, `reopen` and
  `check-paypal`, payments' `invoice`, `refund_of` and `new_invoice`,
  `POST /api/payments/{id}/refund-paypal/`, and the registration's ledger fields, with the
  shapes in §5 (§9.7; DR-87, DR-88, DR-93, DR-94). Making invoices (`POST /api/invoices/`,
  `POST /api/registrations/{id}/invoice-balance/`), sending one (`POST /api/invoices/{id}/send/`),
  `pay_url`, the event's `invoice_template` and the `invoice_email` context (§8.3, §8.4; DR-96).
  The Payments area's `GET /api/events/{id}/payments-attention/`, `GET
  /api/events/{id}/payments-totals/` and the `?registration__event=` filters of invoices and
  payments (§8.11; DR-171, DR-173).
- **Registration window:** the event's `registration_start`/`registration_end` as instants
  (written with an offset) and its `time_zone`, on the event and in `GET /api/eventlist` (§5,
  §8.3; DR-97).
- **Invoice pay page:** `GET /api/invoices/pay/{token}` and its `order` and `capture` posts, open
  to anyone and throttled (`invoice_pay`), with the shapes in §5 (§9.7; DR-95).
- **Validation messages:** the Event's `registration_error_messages` field, validated by the
  events serializer as `{ path: { keyword: message } }` with non-empty strings (§7.1, §8.8,
  DR-34).
- **Other endpoints:** `POST /api/reports/{id}/render` (§8.7), `POST /api/invitations/{id}/send`
  (§8.4; its Jinja-render 400, §5), `GET /api/eventlist` (§4), `GET /api/customcharges/` and its
  filters, `POST /api/campers/{id}/cancel/` (§5; §15, DR-170).
- **Email:** the email templates (`EmailTemplate`; the event's `confirmation_template` and each
  registration type's `invitation_template`) and their save-time checks, the confirmation-failure
  report to `confirmation_email_from`, the unsubscribe link and the page's endpoint and the list
  (DR-154), the group email endpoints
  (recipient fields, recipients, send, test, duplicate, batches with cancel and retry), the
  outbox (`emailmessages`, the queue, retry and cancel) and email accounts, with the shapes in §5
  (§8.3, §8.8, §8.9; DR-44 to DR-48).
- **Server-rendered templates:** the Report's `variables_source` field, and
  `GET /api/events/{id}/templates/describe`, `POST …/templates/preview` and
  `GET …/templates/check` with the shapes in §5 (§8.7, §9.3, §9.6; DR-35, DR-36, DR-37).
- **Server-authoritative pricing:** the server recomputes and returns `serverPricingResults`,
  which the client adopts (§5, §11).
- **Nightly clean-up:** the task worker deletes registration drafts with no activity in the
  retention period (`CAMPHORIC_INCOMPLETE_RETENTION_DAYS`; §9.3; DR-76, DR-139, DR-140) and lapsed
  edit leases (DR-110).

### A.2 — Needs a backend change (coordinate)

- **Session keep-alive config (DR-26):** `SESSION_SAVE_EVERY_REQUEST = True` with a suitable
  `SESSION_COOKIE_AGE`, so normal activity and the proactive checks slide the session expiry.
  Confirm `GET /api/user` is cheap enough to poll and that hitting it refreshes the session.
- **Verify `POST /api/logout`** exists and behaves (clears the session, reports logged-out). A
  `LogoutView` appears to exist — confirm path/behavior (DR-9).

### A.3 — Future (with the plugin system, §14)

- `Plugin` and `PluginEvent` models + CRUD endpoints, and surfacing active plugins in the
  registration-config and admin-event payloads. Possibly server-side plugin hooks (open
  question, §14.10).

### A.4 — Explicitly **not** required (don't add speculatively)

- **Server-side table sort/ordering/pagination params** — not needed for V1; admin tables run
  client-side over the per-event set (DR-25). Becomes A.2 only if events ever reach many
  thousands of records.
- **Token/JWT auth** — not used; session auth + CSRF is the model (DR-26).

### A.5 — Client configuration (environment, not backend endpoints)

- **`VITE_API_PROXY`** — dev-server proxy target for `/api` (§2).
- **Google Maps API key** — a client env var for address autocomplete (DR-23) and the
  ShortAddress field's town suggestions (DR-188); optional (no key ⇒ plain address inputs, no
  suggestions).
- **PayPal client id** comes from event config (`paypal_client_id`), not a client env var.

> **Watch item (not a hard dependency):** the camper list (the largest) is fetched whole (DR-25).
> Measured at **~60 KB gzipped for 497 campers** (≈ **~85 KB at 700**) — comfortably fine. Only
> if events ever grew an order of magnitude larger would a lighter backend list projection
> (preferred over pagination) be worth it.


---

## Appendix B — Suggested Build Order

> **Non-normative.** This is suggested sequencing to help kick off implementation, not a
> requirement. The spec body defines *what* to build; this only proposes an order. Adjust
> freely.

The ordering front-loads the shared, highest-leverage pieces (the form and pricing engines) and
the foundations everything else depends on. Each step lands with its own tests (§11, DR-28) — the
Playwright e2e in step 6 is the *final* coverage layer, not the point at which testing begins.

1. **Scaffold & foundations.** Vite + TypeScript + Mantine (CSS Modules + PostCSS) + ESLint/
   Prettier + the dev `/api` proxy. App bootstrap: the CSRF → user gate (§3) before the router
   mounts. Routing shell with the public/admin split and the auth guard (§4, §6).
2. **Data layer.** The imported `api-types` module (§5, DR-27) and the `createEntityHooks`
   factory over TanStack Query (§5); the global error/notification plumbing (DR-10) and the
   session lifecycle — logout, reactive 401, proactive monitoring/re-auth (DR-9, DR-26).
3. **Shared engines (highest leverage).** The form engine — rjsf v6 + `@rjsf/mantine` + the
   custom fields/widgets/templates (§9.1); and the pricing engine `calculatePrice` with its
   shared parity fixtures wired into CI (§9.2, DR-14). The templating/markdown pipeline (§9.3).
4. **Public registration flow.** Steps 1–3 — form (live pricing, localStorage persistence) →
   payment (check / PayPal / deposits) → confirmation (§7). This exercises the form + pricing +
   templating engines end-to-end early.
5. **Admin application.** The event-admin shell (navigation, §8.2), then the sections, simplest
   first: home/settings (§8.3) → reports (§8.7) → registrations (§8.4) → campers (§8.5) →
   lodging (§8.6, the most custom — tree + assignment). Introduce headless TanStack Table (DR-19)
   and `match-sorter` (DR-20) with the first list.
6. **Cross-cutting hardening.** Accessibility, responsive targets (DR-17), error boundaries,
   the Playwright e2e over registration→payment→confirmation (the final coverage layer on top of
   the unit/component tests written in each prior step — DR-28), and bundle posture
   (lazy-load Monaco — admin/reports only).
7. **Deferred / future (not V1):** the plugin system (§14) and the items in §13 (deposits UI,
   invitation link, dual-pricing exploration) and `TODO.md`.

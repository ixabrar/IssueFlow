# IssueFlow — Bug & Issue Tracker

A full-stack bug and issue tracker built with the **MERN** stack (MongoDB, Express, React, Node.js).
Teams create projects, raise issues with human-readable keys (`PAY-1`, `WEB-12`), filter and search
them, discuss them in comments, and watch progress on a dashboard.

Built as a 72-hour take-home assessment for the Software Developer Intern role at Frigga Cloud.

---

## Table of contents

- [Features](#features)
- [Technologies](#technologies)
- [Architecture](#architecture)
- [Setup & installation](#setup--installation)
- [Running the app](#running-the-app)
- [Seeding demo data](#seeding-demo-data)
- [Testing](#testing)
- [Screenshots](#screenshots)
- [API reference](#api-reference)
- [AI development experience (Code0 VS Code extension)](#ai-development-experience-code0-vs-code-extension)
- [Known limitations](#known-limitations)

---

## Features

**Authentication**
- Register / sign in with JWT (7-day expiry), bcrypt password hashing
- Password policy (8–72 chars, at least one letter and one number), email normalisation and uniqueness
- Protected routes on both API and client; `401` for missing/invalid/expired tokens

**Projects**
- Create, view, rename and delete projects with a short key (`PAY`, `WEB`, …)
- Membership: owner + members, project picker restricted to what you can see
- Per-project status and priority counts, issue totals

**Issues**
- Stable human-readable keys assigned at creation (`MOB-1`, `MOB-2`, …) from an atomic per-project counter
- Create, view, edit, delete; status (`open → in progress → in review → resolved → closed`) and priority (`critical / high / medium / low`)
- Resolving or closing **requires a resolution note** — enforced by the API (422) and collected in a client-side modal
- Search across title and description, filter by status/priority, sort by newest/oldest/updated/priority
- Page-based pagination with honest metadata (`page`, `total`, `pages`, `hasNext`, `hasPrev`)
- Labels (free-form tags) and optional assignee

**Comments**
- Threaded discussion per issue: post, list, delete your own

**Dashboard**
- Totals: issues, open, in progress, projects
- Breakdowns by status and by priority
- Per-project summaries and a "recently updated" feed

**Quality**
- Server-side validation on every write endpoint (`express-validator`), field-level errors returned as `422`
- Consistent JSON error envelope, malformed JSON body → `400`, unknown route → JSON `404`
- Access control: other users' projects/issues answer `404`, not `403` (no existence leak)
- 65 automated tests (Jest + Supertest) and a PowerShell end-to-end smoke script

---

## Technologies

| Layer | Tech |
| --- | --- |
| Database | MongoDB 7, Mongoose 8 |
| API | Node.js 18+, Express 4, express-validator 7 |
| Auth | JSON Web Tokens, bcryptjs |
| Frontend | React 18, React Router 6, Vite 6 |
| Styling | Hand-written CSS (no UI framework) |
| Testing | Jest 29, Supertest 7, mongodb-memory-server 10 |
| Tooling | nodemon, concurrently-by-hand (two terminals) |

---

## Architecture

![IssueFlow system architecture](docs/screenshots/architecture.png)

The diagram above is generated from [`docs/architecture.html`](docs/architecture.html) — open it in any browser to view or edit the source.

```
issueflow/
├── server/                  # Express REST API (port 5000)
│   ├── src/
│   │   ├── index.js         # entry point: env check, DB connect, listen
│   │   ├── app.js           # express app factory (used by tests too)
│   │   ├── db.js            # mongoose connection
│   │   ├── routes/          # one file per resource: routes + handlers + validation together
│   │   │   ├── auth.js      #   register / login / me
│   │   │   ├── users.js     #   member picker
│   │   │   ├── projects.js  #   CRUD, members, per-project stats
│   │   │   ├── issues.js    #   CRUD, comments, key assignment
│   │   │   └── dashboard.js #   aggregated overview
│   │   ├── models/          # User, Project, Issue (schemas, virtuals, indexes, hooks)
│   │   ├── middleware/      # auth guard, validation runner, error handler
│   │   └── utils/           # ApiError, asyncHandler, token, constants (enums)
│   ├── scripts/
│   │   ├── seed.js          # idempotent demo data (3 projects, 17 issues, comments)
│   │   └── smoke.ps1        # end-to-end HTTP smoke test
│   └── tests/               # auth / projects / issues suites + shared helpers
├── client/                  # React SPA (port 5173)
│   └── src/
│       ├── App.jsx          # routes, public/protected split
│       ├── AuthContext.jsx  # token storage, /auth/me hydration, sign in/out
│       ├── api.js           # fetch wrapper, ApiError, JSON + 401 handling
│       ├── components/      # Layout, Modal, Spinner, EmptyState, badges, ProtectedRoute
│       └── pages/           # Login, Register, Dashboard, Projects, ProjectDetail, IssueDetail
└── docs/
    ├── architecture.html     # editable source of the diagram above
    └── screenshots/          # screenshots used in this README
```

**Design decisions worth knowing**

- **Flat server layout.** Each route file owns its handlers and its validation next to its routes, so a
  feature is read top-to-bottom in one place. Shared pieces live in `middleware/`, `models/`, `utils/`.
- **Issue keys are denormalised.** `MOB-3` is written once at creation from an atomic
  `Project.issueSeq` increment (`findOneAndUpdate` with `$inc`), never recomputed on read — so keys stay
  stable even if issues are reordered or fields change.
- **`app.js` exports a factory** so tests spin up a fresh app without binding a port.
- **Enums are centralised** in `utils/constants.js` and mirrored in the client's label helpers, so the
  API and UI can't drift apart on status/priority wording.

---

## Setup & installation

**Prerequisites:** Node.js ≥ 18, npm ≥ 9, MongoDB ≥ 6 running locally (or a connection string to one).

```bash
# 1. Clone the repo
git clone <your-repo-url>.git
cd issueflow

# 2. Install dependencies for both apps
cd server && npm install
cd ../client && npm install

# 3. Configure the server
cd ../server
copy .env.example .env        # Windows: `cp .env.example .env` on macOS/Linux
#    then edit .env and set a long random JWT_SECRET
```

`server/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/issueflow
JWT_SECRET=change-me-to-a-long-random-string
JWT_EXPIRES_IN=7d
CLIENT_ORIGIN=http://localhost:5173
NODE_ENV=development
```

The client needs no env file for local development (it defaults to `http://localhost:5000`).
To point it elsewhere, create `client/.env` with `VITE_API_URL=http://localhost:5000`.

---

## Running the app

Open **two terminals**:

```bash
# Terminal 1 — API (with auto-reload)
cd issueflow/server
npm run dev          # → http://localhost:5000

# Terminal 2 — client
cd issueflow/client
npm run dev          # → http://localhost:5173
```

Open <http://localhost:5173>. The header shows **API online** once the health check passes.

Production build:

```bash
cd client && npm run build     # outputs client/dist
cd ../server && npm start      # serves the API; host dist/ with any static server or nginx
```

---

## Seeding demo data

```bash
cd server
node scripts/seed.js
```

Creates (idempotently — safe to re-run) the demo account plus three projects with 17 issues and comments:

| | |
| --- | --- |
| **Email** | `demo@issueflow.dev` |
| **Password** | `Password1` |
| **Projects** | `PAY` Payments API, `WEB` Web Checkout, `INF` Infrastructure |

To start clean: drop the database first (`mongosh --eval "db.getSiblingDB('issueflow').dropDatabase()"`,
or delete the `issueflow` DB in Compass) and run the seeder again.

---

## Testing

```bash
cd server
npm test
```

**3 suites · 65 tests · all passing** (Jest + Supertest + `mongodb-memory-server`).

| Suite | Covers |
| --- | --- |
| `auth.test.js` | register, email normalisation, password policy, login, identical 401s, token validation (`/auth/me`), error envelope for unknown routes and malformed JSON |
| `projects.test.js` | create/list/get/patch/delete, key normalisation and validation, invisible projects → 404, status/priority counts, issue counters, membership add/remove, role enforcement, `issueSeq` never leaked |
| `issues.test.js` | create + reporter recording, `PROJECT-N` key numbering, concurrent key uniqueness, filters, literal (non-regex) search, pagination honesty, limit clamping, priority **severity** sort, internal fields hidden, comments, access control |

The test database is an in-memory MongoDB (`mongodb-memory-server`) wiped between tests, so the suite
never touches your local data.

**End-to-end smoke test** (PowerShell, needs the API running):

```powershell
cd server
pwsh -File scripts/smoke.ps1     # or .\scripts\smoke.ps1 in Windows PowerShell
```

Walks the whole HTTP surface: register → duplicate 409 → bad login 401 → project create → 422 on bad
input → 12 issues → filters → pagination without overlap → patch → comment → resolve-without-note 422 →
dashboard → cross-user isolation 404 → anonymous 401 → malformed JSON 400 → unknown route 404.

---

## Screenshots

| Login | Dashboard |
| --- | --- |
| ![Login](docs/screenshots/login.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Projects | Project detail |
| --- | --- |
| ![Projects](docs/screenshots/projects.png) | ![Project detail](docs/screenshots/project-detail.png) |

| Issue detail |
| --- |
| ![Issue detail](docs/screenshots/issue-detail.png) |

---

## API reference

Base URL: `http://localhost:5000/api`. All bodies are JSON. Authenticated routes need
`Authorization: Bearer <token>`.

| Method | Route | Notes |
| --- | --- | --- |
| GET | `/health` | `{ success: true, message: "IssueFlow API is healthy" }` |
| POST | `/auth/register` | `{ name, email, password }` → `201` + token |
| POST | `/auth/login` | `{ email, password }` → token |
| GET | `/auth/me` | current profile |
| GET | `/users` | searchable member list |
| GET/POST | `/projects` | list mine / create (`name`, `key`, `description?`) |
| GET/PATCH/DELETE | `/projects/:id` | detail incl. counts + members, update, delete (owner) |
| POST/DELETE | `/projects/:id/members[/:userId]` | manage membership |
| GET/POST | `/issues?project=<id>` | list with `q`, `status`, `priority`, `sort`, `page`, `limit` / create |
| GET/PATCH/DELETE | `/issues/:id` | detail (with comments), update, delete |
| POST/DELETE | `/issues/:id/comments[/:commentId]` | add / remove a comment |
| GET | `/dashboard/overview` | totals, status/priority breakdowns, per-project summaries, recent issues |

**Response envelope**

```jsonc
// success
{ "success": true, "data": { "issue": { /* ... */ } } }

// error
{
  "success": false,
  "message": "Validation failed",
  "errors": [{ "field": "title", "message": "Title must be between 3 and 200 characters" }]
}
```

Status codes: `200/201` ok · `400` malformed JSON · `401` no/invalid token · `404` not found or not yours ·
`409` duplicate · `422` validation · `500` unexpected.

---

## AI development experience (Code0 VS Code extension)

> **Note for reviewers:** the four activities below are the ones I actually ran with the
> [Code0 extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) against this
> repository. Each records what I asked, how it helped, what I independently verified, and the final
> outcome. Nothing ships that I can't explain line by line.

### 1. Tracing the issue-creation flow before changing it

**Code0 feature:** repository chat / function trace · **Category:** application understanding

**What I asked:**
> "Trace how POST /api/issues flows end to end — from the Express route through middleware to the
> Mongoose model."

**How it helped:**
Instead of guessing the call order, I had the full chain in one pass: `app.js` (CORS, JSON parsing) →
`router.use(requireAuth)` → `createRules` (express-validator) → `validate` (422 with per-field errors)
→ `requireProjectAccess` (404 for missing *and* invisible projects) → `createIssue` (atomic `$inc` on
`Project.issueSeq` → `Issue.create` → two `pre('save')` hooks → populated re-fetch → 201). It also
surfaced the error path in `middleware/error.js`, which maps Mongoose `ValidationError` to 422 and
duplicate-key 11000 to 409.

**What I independently verified:**
- Opened every file it named and read the actual lines — confirmed `requireAuth` is registered with
  `router.use()` before the route, and that `requireProjectAccess` reads the project from
  `req.body.project` (creation has no `:projectId` param).
- Confirmed the two `pre('save')` hooks exist and run on `create()`: `syncPriorityRank` and
  `requireResolutionOnClose`.
- Ran `npm test` (all suites passing) to confirm the trace matched observed behaviour — the
  key-assignment and resolution-note tests exercise exactly this path.

**Final outcome:**
Read-only step. I used this map as the basis for later changes and it's why the atomic `$inc` lives in
one spot instead of being duplicated.

### 2. Investigating a priority-sort bug report

**Code0 feature:** Bug Hunter specialist · **Category:** debugging

**What I asked:**
> "BUG: sorting issues by priority returns medium ahead of critical. Find the real cause and propose
> the smallest fix."

**How it helped:**
It traced the whole chain in one pass — sort spec (`utils/constants.js`: `{ priorityRank: -1,
createdAt: -1 }`), rank map (`models/Issue.js`: `PRIORITY_RANK`), and the `pre('save')` sync hook —
and correctly identified that the *only* way medium could outrank critical is a stored
`priorityRank: 0` on the critical issue, i.e. data the hook never touched.

**What I independently verified (and rejected):**
- Checked every write path: all three issue mutations call `issue.save()`, and creation uses
  `Issue.create()` — both run `save` hooks. No `insertMany`/`updateOne` bypass exists anywhere.
- Checked the seed script — it creates users and projects only; every issue in the demo DB was
  created through the API.
- Ran the suite: the regression test "sorts priority severity, not alphabetically" passes, so the
  reported bug **does not reproduce** against this codebase.
- Its proposed fix (a backfill migration) imported `PRIORITY_RANK` from `models/Issue.js`, which does
  not export it — the script as written would not run.

**Final outcome:**
No code change. The report describes a stale-data scenario that cannot occur in an app whose writes
all flow through `.save()`. I documented the reasoning and kept the existing test as the guard; if the
app ever gains bulk-import paths, the backfill-plus-export suggestion is the right fix.

### 3. Writing tests for search escaping and pagination clamping

**Code0 feature:** Test Writer specialist · **Category:** testing

**What I asked:**
> "Write tests for issue search escaping and pagination clamping (page=0, limit=9999, q containing
> regex chars)."

**How it helped:**
It produced a draft test file quickly and, more usefully, made me think about which inputs are
actually risky: page values below 1, absurd limits, and query strings full of regex metacharacters.

**What I independently verified (and corrected):**
I did not paste its output in. Reviewing it against the real codebase I found five problems:
- It used placeholder helpers (`outsider.token`, a bare `bearer()`); the suite's real helpers are
  `registerUser`, `bearer`, `createProject`, `createIssue`, `listIssues` in `tests/helpers.js`.
- It seeded data in `beforeAll`, but `setup.js` wipes every collection in `afterEach` — from the
  second assertion on, its tests would have run against an empty database.
- It asserted `body.data._id`; the project payload is `body.data.project`.
- Its `q=qux+quux` was not URL-encoded, so `+` would decode to a space and the test would fail for
  the wrong reason.
- Two of its three cases duplicated tests already in the suite ("treats regex metacharacters…",
  "clamps an absurd limit…").

**Final outcome:**
I kept only the genuinely missing coverage and wrote three tests in the suite's existing style:
`page=0`/negative pages clamping to page 1, non-numeric `page`/`limit` falling back to defaults, and
titles containing `c++` / `[eviction]` being *findable* as literal text (the existing test only
proved `.*` returned nothing). Suite went from 65 to 68 tests, all passing via `npm test`.

### 4. Security review of the authentication flow

**Code0 feature:** Security Reviewer specialist · **Category:** application understanding / security

**What I asked:**
> "Review the auth flow — JWT issuance, the login 401, and route guards."

**How it helped:**
It produced a complete map of the auth surface in one pass: register/login → `signToken` (`{ sub }`,
7-day expiry, `JWT_SECRET` guard), the intentionally identical 401 for unknown email vs wrong
password, the guard order (`requireAuth` → validators → `requireProjectAccess` → handler), and the
error funnel that maps each failure to its status code.

**What I independently verified:**
- Read `routes/auth.js` in full: `loginRules` (lines 30–33) and both 401 throws (lines 64 and 66–67)
  carry the identical message — its anti-enumeration claim is correct.
- Read `utils/token.js`: `signToken` signs `{ sub: String(userId) }` with `JWT_SECRET` (throws when
  unset) and `JWT_EXPIRES_IN || '7d'` — matches its description exactly.
- Confirmed `models/User.js` hashes with bcrypt cost 12 in a `pre('save')` hook (line 53) and keeps
  the hash out of queries with `select: false`, opted back in only by login's
  `.select('+password')`.
- Confirmed `router.use(requireAuth)` is registered before the individual routes, so a route added to
  this router later can't accidentally skip auth. Every line number it cited matched the files.

**Final outcome:**
No changes — the review confirmed the design rather than finding a defect: identical 401s, 404 (not
403) for invisible projects so private projects never leak their existence, and guards ordered so
authentication precedes validation. I used it as a checklist against the existing auth tests
(`tests/auth.test.js` covers valid, missing, malformed, and wrong-secret tokens → 401) and as my
study notes for explaining the auth flow in review.

---

## Known limitations

Honest list of what is **not** in this build:

1. **No password reset or email verification.** Accounts are local only; there is no mail service.
2. **Token in `localStorage`.** Simple and adequate for a demo, but vulnerable to XSS — a production app
   would use httpOnly cookies with CSRF protection and refresh tokens.
3. **No rate limiting or lockout** on `/auth/login`; a brute-force attempt would not be slowed down.
4. **Issue keys can skip numbers.** The `issueSeq` counter is incremented before the issue document is
   written, so a failed create (or a deleted issue) leaves a permanent gap — keys stay unique and stable,
   but are not contiguous. This is a deliberate trade: uniqueness under concurrency beats density.
5. **Page-based pagination only.** No cursor pagination; very deep pages re-scan from offset.
6. **No real-time updates.** Two browsers viewing the same project need a refresh to see each other's
   changes (no websockets).
7. **No file attachments, no issue editing history** (only `updatedAt`), and comments cannot be edited —
   only deleted.
8. **Membership is manual.** Owners add existing users by email; there are no invitations, roles beyond
   `member`/`admin`, or per-project permissions.
9. **No client-side test suite.** Coverage is API-level (65 tests) plus the manual smoke script; React
   components are verified by hand, not automated.
10. **Single-database, single-instance.** No clustering, caching layer, or horizontal scaling concerns
    addressed.

---

## License

MIT — feel free to use this as a starting point.

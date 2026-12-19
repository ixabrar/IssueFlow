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

> **Note for reviewers:** the tasks below describe how the
> [Code0 extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) was used during
> development. Every snippet it produced was read, run and — where it changed behaviour — corrected by
> me; nothing ships that I can't explain.

**1. Scaffolding validation chains for the auth and project routes**
Asked Code0 to draft `express-validator` chains for register/login/create-project and the middleware
that turns failed chains into field-level `422` responses. It produced working chains, but its first
pass used `.optional({ values: ['null'] })` (an array), which the installed express-validator version
rejects — it takes a single string. I fixed the signature, tightened the messages to name the exact
constraint, and added the "same 401 for unknown email and wrong password" rule it had missed.

**2. Debugging `sort=priority` returning alphabetical order**
The API sorted `critical, high, low, medium`. I pasted the sort spec and the Mongoose query into Code0
and asked why severity was ignored. It correctly explained that Mongo sorts strings lexicographically
and proposed either a `$switch` in an aggregation or a mirrored numeric field. I chose the numeric
`priorityRank` (`select: false`, kept in sync by a `pre('save')` hook, indexed with the project), added
a regression test that asserts `critical` comes first, and re-ran the smoke script to confirm the fix
end to end.

**3. Generating the Jest + Supertest test harness**
Asked Code0 for a test setup that uses `mongodb-memory-server` so tests never touch local data. It wrote
the global setup and teardown; I extended it to prefer a system `mongod` when one is on `PATH` (avoids
re-downloading a binary on every machine) and added the shared `registerUser / createProject /
createIssue / listIssues` helpers so each test reads as one scenario. From there I wrote the behavioural
tests myself — the ones that caught real bugs, like priority sorting and the `memberCount` virtual
reporting a fabricated `0` when the field wasn't selected.

**4. Building the issue list UI with filters and pagination**
Asked Code0 for the React page: search box, status/priority/sort selects, list rows, and pager wired to
`/api/issues`. It produced the structure, but rendered raw enum values (`in progress` as
`in_progress`) and didn't clamp the `limit` the server sends. I extracted shared `statusLabel /
priorityLabel` helpers into `components/badges.jsx` so the API and UI can't drift, and verified against
the API that `limit` is clamped to 100 with honest `pages`/`hasNext` metadata.

**5. Replacing `window.prompt` with an accessible resolution modal**
While walking the resolve flow in the browser I hit a native `window.prompt` for the resolution note —
it blocks, can't be styled, and the earlier failure mode silently reverted the status select. I gave
Code0 the existing `Modal` component and the `IssueDetail` handler and asked for the refactor to
controlled modal state with client-side validation. It delivered the state machine and form; I verified
the empty-note case errors inline without hitting the API, that saving updates the status and shows the
resolution block, and that Escape/backdrop click cancel cleanly.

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

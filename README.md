# ReFind: campus Lost & Found (Laravel)

ReFind helps students at Universitas Multimedia Nusantara (UMN) report lost and found items, see where a found item is kept, and claim it. Building Management verifies each claim and arranges the pickup. It is a course project for IS556 Web Design and Development and IS301 User Experience. Every account, report and photo in this repository and on the demo is synthetic.

- **Live demo:** <https://refind-stable.vercel.app> (synthetic data)
- **Current release:** Stable 1.11.0, tag `refind-laravel-stable-1.11.0` (8 December 2026)

## Features

**Students**
- Report a lost or found item with photos, campus area, place and time.
- **Explore:** search, filters and photo search.
- **Item page:** status timeline and a *Where it is now* row.
- **Claim a found item** with three questions:
  - when it was lost;
  - where it was lost;
  - marks only the owner would know.

  Optional private photos are visible to Building Management only.
- **My Activity:** active reports, claims and closed reports. A sent claim opens the Claims tab with that claim highlighted.
- History, notifications, profile, settings and self-registration.

**Finders**
- When reporting, they answer *Where is it now?*: still with them, left at a security post or desk (with its name), or handed to Building Management.
- Cards then show *Stored at*.

**Building Management**
- **Review Queue › Claims:** the claimant's answers sit next to the finder's private clue. The decisions are approve, request more info, or reject.
- **Reports:** manual status and *Update where it is now*, including desk intake.
- **Pickups:** schedule, reschedule, cancel, mark returned, or release.

**Matching**
- Rule-based match suggestions score category, area, shared words and date (threshold 55).
- A score is only a suggestion. Building Management makes every ownership decision.

## Stack

| Layer | Technology |
|---|---|
| Server | PHP 8.5, Laravel 13 (routing, middleware, controllers, services, Blade, query builder, PHPUnit) |
| Database | MariaDB 10.11 locally; MySQL 8.4 on the hosted demo |
| Browser | HTML, CSS, jQuery 3 and Bootstrap 5. The pages and JSON contracts are the same as in the native PHP ReFind 1.0 |
| Hosting | Vercel (FrankenPHP container from `Dockerfile.vercel`); private Vercel Blob for photos |
| Photo search | Image embeddings (Gemini), stored per photo in `item_photo_embeddings` |

## How a request flows

```
browser ── HTTPS + X-CSRF-Token ──> routes/web.php (*.html pages, /api/*.php)
        ──> middleware: HTTP method, role, CSRF and Origin, security headers
        ──> controller ──> service / repository (rules, validation, bound queries)
        ──> WriteCoordinator (one transaction with row locks) ──> database
photos: /api/photos.php, /api/avatar.php ──> MediaController ──> private storage (disk or Vercel Blob)
```

## Repository layout

| Path | Contents |
|---|---|
| `routes/web.php` | Page routes and the 20 API routes, each with its allowed methods and access rule |
| `app/Http/Controllers`, `app/Http/Middleware` | 11 controllers; method, role, CSRF and security-header middleware |
| `app/Services`, `app/Repositories` | Reports, matching, claims, review, pickups, accounts, notifications |
| `app/Foundation` | Write coordinator (transactions and locks), upload staging and media journal |
| `resources/views` | Blade views for every page |
| `public/` | CSS, JavaScript and template images (the only folder served directly) |
| `database/` | `core-schema.sql` (final schema), `seed-reference.sql`, `views.sql`, `updates/` for existing databases |
| `tools/` | Workspace control, verification suites, schema and data tools, `cloud-seed.py` for the hosted demo |
| `docs/` | Schema, CSRF contract, framework evidence, photo search, UI/UX records, release notes |

## Security

- **Passwords:** stored with `password_hash()` (bcrypt). A password change invalidates older sessions.
- **Sessions:** a 64-hex token rotated at login, with idle and absolute expiry. Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.
- **CSRF:** a per-session token in `X-CSRF-Token` on every POST, plus an Origin check.
- **Access control:** every API route carries an access rule, and the services check ownership of reports and claims.
- **Queries:** every query uses bound parameters.
- **Uploads:**
  - type is checked from the file contents (JPEG, PNG or WebP), at most 250 KB and 1200 px;
  - files are renamed at random and stored outside `public/`;
  - they are served only after an authorization check.
- **Login throttling:** 5 attempts per email and IP, and 30 per IP, in 15 minutes.
- **Security headers:** Content-Security-Policy (self only), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, and `no-store` for data.

## Database

- **Final schema:** 16 application tables, 3 Laravel tables (`sessions`, `cache`, `cache_locks`) and 2 views, with 29 foreign keys.
- **Fresh installs:** use `database/core-schema.sql`, `seed-reference.sql` and `views.sql`.
- **Existing databases:**
  - `tools/schema-final.php` moves one to the final schema;
  - files in `database/updates/` add later reference data, such as `20261208-perpustakaan-area.sql`, applied with `tools/area-perpustakaan.php` or `tools/cloud-seed.py --apply-update`.
- **Reference:** see [docs/FINAL_SCHEMA.md](docs/FINAL_SCHEMA.md).

## Running and testing

**Local development**
- Uses the workspace tooling in `tools/workspace/`.
- Needs a portable PHP and MariaDB runtime and per-profile settings. These are kept outside this repository and are not in Git.

**Checks**
- **CI:** `python tools/ci-static-checks.py` checks syntax and asset provenance, and runs in GitHub Actions together with the unit tests.
- **Full regression:** `python -B tools/verify-candidate.py --browser` runs on the disposable development profile. It covers PHPUnit, the HTTP and concurrency suites, the security probes, the photo-search suites, the browser suites, and an exact restore of the test data.
- **Latest run:** 29/29 steps passed on 1.11.0.

**Hosted demo**
- Built from `Dockerfile.vercel` with `REFIND_RUNTIME=vercel`.
- **Configuration** comes from environment variables:
  - `APP_KEY`, `APP_URL`;
  - `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SSL_CA_PEM`;
  - `BLOB_READ_WRITE_TOKEN`;
  - `GEMINI_API_KEY`.
- **Seeding:** `tools/cloud-seed.py` seeds the hosted database.
- **Deploys:** merging into `main` redeploys the demo.

## Releases

| Version | Date | Highlights |
|---|---|---|
| 1.0.0 | 21 Nov 2026 | Every endpoint of the native PHP ReFind moved to Laravel 13, keeping its URLs and JSON contracts |
| 1.4.0 | 27 Nov 2026 | Photo search |
| 1.5.0 | 28 Nov 2026 | Final database: custody, claim history, tables for serverless hosting |
| 1.9.0 | 4 Dec 2026 | UI refinements; hosted on Vercel |
| 1.10.0 | 4 Dec 2026 | *Stored at* and the three-question claim (IS301 research) |
| 1.11.0 | 8 Dec 2026 | Usability-test fixes: Perpustakaan as its own campus area, land on Claims after sending, claim marks hint, Claims count on phones |

## Licence

A course project by Kelompok 5 (IS556) and Kelompok 3 (IS301), Universitas Multimedia Nusantara. `composer.json` marks it proprietary. All rights reserved.

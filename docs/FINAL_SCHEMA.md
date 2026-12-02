# ReFind Laravel: final database schema

**Status:** final schema for IS556 Assignment 4 ("a final database that aligns with deployment requirements"). Built on branch `schema/final-db`, 28 November 2026. The schema freezes on Wed 2 Dec 2026.
**Source of truth:** `database/core-schema.sql` (a fresh install), `database/views.sql` and `database/seed-reference.sql`. An existing database moves to the final schema with `tools/schema-final.php up`.
**Deployment target:** a hosted demo on Vercel (serverless) with synthetic data only.

## 1. What changed and why

The schema before this change was the native ReFind schema (14 tables) carried over unchanged. The user-flow walkthroughs of 27–28 Nov (`evidence\ux-walkthrough-20261127\TRIAGE.md`) found three gaps that only the database could close. The owner approved them on 28 Nov:

| Decision | Change | Why |
|---|---|---|
| **SD-01 Custody** | `items` gets `custody_status` (`WITH_FINDER`, `AT_OTHER_DESK`, `AT_BM_DESK`), `custody_location` (up to 120 characters), `custody_received_at` (UTC) and `custody_received_by_user_id` (the BM user who received it). A CHECK keeps custody values on FOUND items only. | Finders couldn't say whether they still hold an item. BM couldn't record desk intake or a storage spot. Owners couldn't tell where an item physically is. The IS301 research found 20 of 64 respondents didn't know where items are stored. Walkthrough findings `gemini-A-19`, `gemini-B-07`. |
| **SD-03 Claim history** | New table `claim_messages`: one row per event in a claim's conversation (submitted, resubmitted, more info requested, approved, rejected, withdrawn, pickup released), with the sender, the sender's role and the text. | A resubmission overwrote the student's original ownership answer, so BM lost the earlier story. The student also lost sight of BM's question. The claim keeps its single record (the native rule that a resubmission reuses the same claim), and this table keeps the history. Findings `gemini-A-25`, `gemini-B-20`. |
| **SD-02 Deployment** | `users.avatar_path`, `item_photos.file_path` and `claim_photos.file_path` widen to 512 characters. New tables `item_photo_embeddings`, `sessions`, `cache` and `cache_locks`. | On serverless hosting the local disk doesn't persist: photos move to object storage (longer keys), photo-search vectors need a database home instead of local index files, and sessions, rate limits and locks need a shared store instead of local files. Finding `gemini-C-18`, plus deployment notes in walkthrough A and B. |

**Not changed (owner decision, 28 Nov):**
- **SD-04, a separate pickup spot:** the pickup area and notes cover it.
- **SD-05, a "Released" claim status:** release still ends a claim as `REJECTED` with a "Pickup released:" note, as in the native workflow contract.
- **SD-06, ID-check fields at handover:** extra private data.
- **SD-07, dismissing a suggested match:** a UI fix covers the main case.
- **SD-08 to SD-11:** already supported by the existing schema.

All changes are additive: new nullable columns, new tables and wider text columns. No existing row or value changes. **NULL means "not recorded"**: for example, a Found item reported before 28 Nov has `custody_status` NULL, not a guessed value.

## 2. Tables

**Reference data** (filled by `seed-reference.sql`):

| Table | Holds |
|---|---|
| `buildings` | Campus buildings. |
| `campus_locations` | Areas and spots on campus (optionally in a building), used for where an item was lost/found and for pickup areas. |
| `location_floors` | Floors of a location. |
| `categories` | Item categories, with display order. |
| `item_statuses` | Report lifecycle statuses (code, name, order). |

**People and reports:**

| Table | Holds |
|---|---|
| `users` | Students and Building Management: name, email, optional student ID, password hash, role, active flag, **avatar path (512)**. |
| `items` | Lost and Found reports: reporter, category, where and when, description, private verification clue, contact preference, status, timestamps, **custody status, custody location, received at, received by**. |
| `item_photos` | Photos of a report: public item photos or private ownership photos, **file path (512)**. |
| `item_matches` | Suggested and confirmed Lost/Found pairs, with a rule-based score. The score is a suggestion, not ownership. |
| `item_status_history` | Every status change of a report, with who and a note. |

**Claims and return:**

| Table | Holds |
|---|---|
| `claims` | A student's claim on a Found item: the current ownership answer, status (`PENDING`, `NEED_MORE_INFO`, `APPROVED`, `REJECTED`, `WITHDRAWN`) and BM's latest review note. One claim per student per item. |
| **`claim_messages`** (new) | The claim's history: each submission, resubmission, BM question or decision, withdrawal or pickup release, in order. `backfilled = 1` marks rows created from existing claims during the migration. |
| `claim_photos` | Private supporting photos for a claim, **file path (512)**. |
| `handovers` | The pickup for an approved claim: area, scheduled time, completion, BM handler, notes, status. |
| `notifications` | In-app notifications per user. |

**Deployment** (new, used once the app runs serverless):

| Table | Holds |
|---|---|
| **`item_photo_embeddings`** | One photo-search vector per public item photo and model: `photo_id`, `model_key` (for example `gemini:gemini-embedding-2:768:jpeg-white-v1`), the file path and its SHA-256 (so a replaced file is never matched with an old vector), dimensions and the packed float32 vector. A CHECK ties the vector's size to its dimensions. It mirrors the local index files in `state\<profile>\visual\`. |
| **`sessions`**, **`cache`**, **`cache_locks`** | Laravel's standard database session, cache and lock tables (definitions copied from Laravel 13's own stubs). They hold sign-in sessions and the per-minute photo-search and sign-in limits. |

**Local tooling only** (not part of the hosted app): `_workspace_owner` and `_write_operations` (workspace ownership and the write audit), created by the local provisioning tools.

**Views:** `v_items_overview` and `v_pending_claims` (`views.sql`), unchanged.

## 3. Relationships

```mermaid
erDiagram
    users ||--o{ items : reports
    users ||--o{ items : "receives (custody)"
    categories ||--o{ items : classifies
    item_statuses ||--o{ items : "current status"
    campus_locations ||--o{ items : "lost/found at"
    location_floors ||--o{ items : "on floor"
    buildings ||--o{ campus_locations : contains
    campus_locations ||--o{ location_floors : has
    items ||--o{ item_photos : has
    item_photos ||--o{ item_photo_embeddings : "indexed as"
    items ||--o{ item_matches : "lost side"
    items ||--o{ item_matches : "found side"
    items ||--o{ item_status_history : logs
    items ||--o{ claims : "claimed by"
    users ||--o{ claims : submits
    claims ||--o{ claim_messages : "history"
    users ||--o{ claim_messages : sends
    claims ||--o{ claim_photos : "evidence"
    claims ||--o| handovers : "pickup"
    campus_locations ||--o{ handovers : "pickup area"
    users ||--o{ notifications : receives
```

## 4. Integrity rules in the database

- **Custody on FOUND items only:** `chk_item_custody_found`. MariaDB doesn't allow a column with an `ON DELETE SET NULL` key inside a CHECK, so the receiver column is guarded by the app.
- **Custody receiver:** deleting a BM user clears it (`ON DELETE SET NULL`).
- **Claim history:** deleting a claim deletes its history; deleting a sender keeps the message with no sender.
- **Photo vectors:** deleting a photo deletes its vectors, and a vector's byte length must equal 4 × its dimensions.
- **Existing rules are unchanged:** one claim per student per item, a primary photo only among public photos, a floor requires a location, and so on.

## 5. Moving an existing database

- **Command:** `tools/schema-final.php` (profiles `phase8-dev` and `demo` only; refuses while that profile's web server runs).

| Action | What it does |
|---|---|
| `status` | Shows which parts are applied: `old`, `partial` or `final`. |
| `up` | Saves a receipt (old table definitions and a data digest), applies every part (each one only if missing) and backfills `claim_messages`. It then proves the data digest is unchanged. |
| `down [--discard-new-data]` | Restores the exact old table definitions and proves the digest. It refuses while new columns or tables hold real data, unless told to discard it. It always refuses if a widened value wouldn't fit the old width. |
| `digest` | SHA-256 per table over the pre-migration columns, ordered by primary key. |
| `selftest` | On two scratch databases, proves: the migrated schema equals a fresh install; data is unchanged by up and down; the backfill counts; that a second up does nothing; the custody CHECK; that down refuses new data; and that down restores the old definitions exactly. |

- **Snapshots:** they include `claim_messages` and `item_photo_embeddings` where those tables exist. A snapshot saved before the migration restores with: `down` → restore → `up`.
- **Demo reset:** `tools/demo-data.php restore-baseline` explains this sequence if its baseline predates the final schema.

## 6. Verification (28 Nov 2026)

| Check | Result |
|---|---|
| `schema-final.php selftest` | All checks passed. |
| Test (`phase8-dev`) migration | up, down, up again: the data digest equalled the pre-migration digest every time. The old definitions came back exactly after down. A pre-migration snapshot and a migrated snapshot both restored. 12 claims gave 20 history rows (12 submissions, 8 BM notes). Record: `evidence\schema-final-20261128\test-migration.json`. |
| Full regression on migrated Test | Passed all 29 steps of `verify-candidate.py --browser`: PHPUnit on the migrated clean snapshot `f8e0bace…`, the static checks and grant audit, and the HTTP, security, photo-search and browser suites. Test's state was restored identical afterwards. A first run stopped at the 2 GiB memory floor (environment); the rerun passed. Evidence: `evidence\phase8\candidate-20261128T042953Z`; log: `evidence\schema-final-20261128\full_regression-2.log`. |
| Stable (`demo`) | Migrated with the Stable 1.5.0 promotion (28 Nov, tag `refind-laravel-stable-1.5.0` on `0e93c31`). The data digest over the original columns was unchanged; 23 claims and 17 review notes gave 40 history rows; every unaltered table and all private media were identical. Then 59 HTTP, 13 photo-search, 26 navigation and 24 page checks passed. Evidence: `evidence\stable\promotion-1.5.0-20261128T060039Z`. |

## 7. Not wired yet (after the freeze)

The tables exist, and the application doesn't use the new parts yet:

- **Custody:** a 3-choice selector on the Found report form, BM's "received at desk" control with a storage spot, and showing custody to the owner. It needs write grants for the app user (a new grant stage for `phase8-dev` and `demo`).
- **Claim history:** writing a row on each claim event in `ClaimService` and `PickupService`, and a history thread on Claim details and BM Claims.
- **Serverless:** object storage for photos, the database session and cache drivers, photo search reading `item_photo_embeddings` (with a one-time import from the local index), and indexing on upload instead of the background indexer.

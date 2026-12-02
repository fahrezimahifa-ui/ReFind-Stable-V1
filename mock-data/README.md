# ReFind 1:1 Demo Mock Data (`Stable 1.8.0`)

This folder contains the complete, sanitized **1:1 synthetic demo dataset** used in ReFind Stable 1.8.0 so anyone cloning the repository can reproduce the exact same four-week campus Lost & Found experience — including all reports, matches, claims, messages, pickup handovers, notifications, and photos.

## What is included

| Component | Path | Contents |
|---|---|---|
| Sanitized SQL dataset | `mock-data/demo-seed.sql` | 14 synthetic accounts (13 active + 1 inactive), 68 reports (Lost & Found), 66 item/evidence photos, 45 matches, 203 status history rows, 23 claims, 40 claim messages, 5 claim proof photos, 12 handovers, 244 notifications |
| EXIF-stripped media | `mock-data/media/` | 74 JPEGs (`3` avatars, `5` claim proof photos, `3` evidence photos, `63` item photos; ~5.6 MiB total; zero EXIF metadata) |
| Portable loader | `mock-data/load-mock-data.py` | Zero-dependency Python 3 script to load the schema, reference data, views, mock rows, and media files |
| Photo attributions | `mock-data/MEDIA_ATTRIBUTIONS.md` | Full source & Creative Commons attribution table for all 30 real-object photos and 44 procedurally rendered synthetic images |

> **Privacy & security note:** All original local password hashes, session files, runtime state, private credentials, and API keys are **excluded**. Every active synthetic account in `demo-seed.sql` uses a freshly generated bcrypt hash for the public demo password below. Cached thumbnails (`thumbs/`) are also omitted and generated automatically on first request.

## Public Demo Accounts

All **13 active synthetic accounts** share one public demo password:

- **Password:** `ReFindDemo2026!`

| Email | Display Name | Role | Suggested Tour |
|---|---|---|---|
| `student@refind.test` | Demo Student | `STUDENT` | Primary student storyline: reports, active claims, scheduled pickups, notifications, profile avatar |
| `bm@refind.test` | Demo Building Manager | `BUILDING_MANAGEMENT` | Full BM queue: pending claims, resubmitted claims, pickup scheduling & completion, all reports, profile avatar |
| `finder@refind.test` | Demo Finder | `STUDENT` | Finder perspective with multiple found reports and avatar |
| `rina@refind.test` | Demo Rina | `STUDENT` | Student reports & claims |
| `bayu@refind.test` | Demo Bayu | `STUDENT` | Student reports & claims |
| `citra@refind.test` | Demo Citra | `STUDENT` | Student reports & claims |
| `newstudent@refind.test` | Demo New Student | `STUDENT` | Fresh student perspective (empty-state & first-report experience) |
| `nadia@refind.test` | Nadia Aulia | `STUDENT` | Round-2 photo-search & real-object reports |
| `raka@refind.test` | Raka Pratama | `STUDENT` | Round-2 photo-search & real-object reports |
| `sinta@refind.test` | Sinta Maharani | `STUDENT` | Round-2 photo-search & real-object reports |
| `dimas@refind.test` | Dimas Saputra | `STUDENT` | Round-2 photo-search & real-object reports |
| `ayu@refind.test` | Ayu Lestari | `STUDENT` | Round-2 photo-search & real-object reports |
| `kevin@refind.test` | Kevin Wijaya | `STUDENT` | Round-2 photo-search & real-object reports |

*(Row `4`, `inactive@refind-poc.invalid`, is a disabled synthetic account kept intentionally inactive with a separate locked hash.)*

## How to load the 1:1 mock data

### Option 1 — Portable Python loader (recommended)

Create an empty UTF-8 (`utf8mb4`) MariaDB/MySQL database, then run:

```bash
python mock-data/load-mock-data.py \
  --database refind_demo \
  --user root \
  --host 127.0.0.1 \
  --port 3306 \
  --media-dir /path/to/private/refind \
  --verify
```

*(Pass `--defaults-extra-file /path/to/client.ini` or set `MYSQL_PWD` in the environment instead of typing a password on the command line. Pass `--data-only` if `core-schema.sql`, `seed-reference.sql`, and `views.sql` are already loaded.)*

### Option 2 — Plain `mysql` CLI

```bash
mysql -u root -p --default-character-set=utf8mb4 refind_demo < database/core-schema.sql
mysql -u root -p --default-character-set=utf8mb4 refind_demo < database/seed-reference.sql
mysql -u root -p --default-character-set=utf8mb4 refind_demo < database/views.sql
mysql -u root -p --default-character-set=utf8mb4 refind_demo < mock-data/demo-seed.sql
```

Then copy `mock-data/media/{avatars,claims,evidence,items}` into the application's private media root (`app/private/refind/`).

## Optional: Visual Photo Search index

Photo search (`docs/VISUAL_SEARCH.md`) uses Google Gemini embeddings (`gemini-embedding-2`) and requires your own Gemini API key configured privately outside Git. Once configured, build the visual index for the 63 mock item photos with `tools/visual-index.php`. All other ReFind features (reporting, browsing, rule-based matching, claims, BM review, pickup handovers, notifications, profiles, themes, and animations) work completely offline with zero external API keys.

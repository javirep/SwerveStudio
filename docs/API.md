# Swerve Studio API

Create licensors, series and titles. All endpoints take and return JSON. The app's Ingest page (`/titles-tracker/ingest`, tabs Title / Series / Licensor) uses the same rules.

## Authentication

Either:

- **API key** (scripts, integrations): `Authorization: Bearer <STUDIO_API_KEY>`. The key is the `STUDIO_API_KEY` environment variable (in `.env` locally, and in Vercel → Settings → Environment Variables for the live site). Anyone with the key can create records, so keep it out of chats, code and commits.
- **Signed-in session** with the **editor** or **admin** role (for the app itself).

Requests must send `Content-Type: application/json`.

## Endpoints

| Method | Path | Creates |
|---|---|---|
| POST | `/api/licensors` | a licensor |
| POST | `/api/series` | a series (+ its genres) |
| POST | `/api/titles` | a title (+ its genres) |

A successful create returns **201** with `{ "data": { ...the saved row } }`.

### POST /api/licensors

| Field | Rules |
|---|---|
| `name` | required, unique |
| `code` | optional, 2–10 letters/digits, unique, saved upper-case |

### POST /api/series

| Field | Rules |
|---|---|
| `name` | required |
| `id` | optional Series GUID (generated when missing) |
| `licensor_id` / `licensor` | the licensor's id, or its name or code (e.g. `"MEID"`) |
| `genres` | Roku genre names, in order (array or comma-separated) |
| `synopsis` / `short_synopsis` | max 250 / 110 characters |
| `rating` | G, PG, PG13, TV-G, TV-PG, TV-14 |
| `release_date` | YYYY-MM-DD |
| `country` | ISO 2-letter code |
| `sling_id` | 12 digits, unique; generated when missing |
| `tms_id`, `main_cast`, `tags`, `default_art_filename`, `background_art_filename`, `vertical_art_filename`, `box_art_filename`, `hero_art_filename` | optional |

### POST /api/titles

| Field | Rules |
|---|---|
| `title` | required |
| `id` | optional Title GUID (generated when missing) |
| `type` | Movie, Series, Event, Live Event |
| `series_id` | must be an existing series |
| `season_number`, `episode_number` | whole numbers |
| `licensor_id` / `licensor` | id, name or code; defaults to the series' licensor |
| `genres` | Roku genre names |
| `synopsis` / `short_synopsis` | max 250 / 110 characters |
| `rating` | as for series |
| `duration_minutes` | number |
| `release_date` | YYYY-MM-DD |
| `country_of_origin` | ISO 2-letter code |
| `ad_break_frames` | timecodes `HH:MM:SS;FF` (array or comma-separated) |
| `sling_id` | 12 digits, unique; generated when missing |
| `asset_filename`, `file_path` | generated when missing, with the Master Tracker formulas (from licensor, series, season and episode) |
| `deal_id` | id of a deal in the deals table |
| `sling_category` | MMA, Bare Knuckle, Boxing, Movies / Documentries, Pub Sports, Other Sports, Podcasts |
| `women` | true / false |
| `tags`, `main_cast`, `original_video_filename`, `original_captions_filename`, `original_art_filename`, `textless_art_filename`, `vertical_art_filename`, `tms_id`, `analytics_category` | optional |

## Errors

`{ "error": "...", "details": ... }` with:

- **400**: invalid fields; `details` maps each field to what's wrong. Unknown fields are rejected too, to catch typos.
- **401**: no or wrong API key / not signed in.
- **403**: signed in without the editor role.
- **409**: already exists (same id, name, code or Sling ID).
- **415**: body isn't sent as JSON.

## Example

```bash
curl -X POST https://swervestudio.vercel.app/api/titles \
  -H "Authorization: Bearer $STUDIO_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"Episode 12","type":"Series","series_id":"<series GUID>","season_number":1,"episode_number":12,"genres":["news"]}'
```

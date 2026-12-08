# Swerve Studio API

Create, update and delete licensors, series and titles. All endpoints take and return JSON. The app's Ingest page (`/titles-tracker/ingest`, tabs Title / Series / Licensor) uses the same rules.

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
| PATCH | `/api/licensors/:id`, `/api/series/:id`, `/api/titles/:id` | updates the fields sent |
| DELETE | `/api/licensors/:id`, `/api/series/:id`, `/api/titles/:id` | soft delete |

A successful create returns **201** with `{ "data": { ...the saved row } }`; updates and deletes return **200**.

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

### Files in Wasabi

Before a title is saved, its files are checked in Wasabi (bucket `swerve-titles`):

- **Video, captions and thumbnail** must end up at `<file_path><asset_filename>.mp4`, `.srt` and `.jpg`.
  - When they're already there, nothing changes.
  - When they're elsewhere in the licensor's folder (the first part of `file_path`), under the asset filename or under `original_video_filename` / `original_captions_filename` / `original_art_filename`, they're **moved** there.
  - An original filename without an extension gets the expected one. A `.png` or `.jpeg` thumbnail is converted to `.jpg`.
- **Textless and vertical art** (`textless_art_filename`, `vertical_art_filename`) must exist somewhere in the licensor's folder and are never moved.
  - When not sent, they default to the series' `background_art_filename` and `vertical_art_filename`.
  - When Wasabi has the file with different capitalization, the real filename is saved.

Names are matched regardless of capitalization. A file found in several places outside the title's folder is an error, since it's unclear which to use.

If any file is missing, the title isn't saved and nothing is moved: **400** with `details` naming each missing file (under `original_video_filename`, `original_captions_filename`, `original_art_filename`, `textless_art_filename`, `vertical_art_filename`). The response of a successful create includes `files_moved`: `[{ "from": "...", "to": "..." }]`.

Only the licensor's folder is searched, not the whole bucket, because listing the whole bucket takes minutes.

## Updating (PATCH)

Send only the fields to change, with the same rules as when creating. An empty value (`""` or `null`) clears a field; `genres` replaces the whole list. Deleted records can't be updated (404).

Fields used in file names can't change, because the files in Wasabi would need renaming. Sending one is a **400**, unless its value is unchanged:

- **Titles:** `series_id`, `season_number`, `episode_number`, `licensor_id`/`licensor`, `asset_filename` and `file_path`. `title` is also locked unless the title is an episode, since episodes are named SxxEyy. A renamed title keeps its old name under Previous names.
- **Series:** `name` and `licensor_id`/`licensor`, once the series has any title (active, deleted or archived).
- **Licensors:** `name` and `code`, once the licensor has any title.
- **Always:** `id` and `sling_id`.

## Deleting (DELETE)

This is a soft delete: the record gets `deleted_at` and `deleted_by` and disappears from the app and the API, but stays in the database. To restore it, clear `deleted_at` in Supabase. Deleted names, codes and Sling IDs stay taken.

A series can't be deleted while it has titles, and a licensor can't be deleted while it has series or titles (**409**). Delete those first.

## Errors

`{ "error": "...", "details": ... }` with:

- **400**: invalid fields; `details` maps each field to what's wrong. Unknown fields are rejected too, to catch typos.
- **401**: no or wrong API key / not signed in.
- **403**: signed in without the editor role.
- **404**: no record with this id, or it was deleted.
- **409**: already exists (same id, name, code or Sling ID), or the record is still in use (delete).
- **415**: body isn't sent as JSON.

## Example

```bash
curl -X POST https://swervestudio.vercel.app/api/titles \
  -H "Authorization: Bearer $STUDIO_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"Episode 12","type":"Series","series_id":"<series GUID>","season_number":1,"episode_number":12,"genres":["news"]}'
```

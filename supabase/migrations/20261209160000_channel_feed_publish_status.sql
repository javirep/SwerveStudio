-- Last publish of each channel's MRSS feed (written by lib/frequency-feeds.ts publishFeed).
alter table public.channels
  add column if not exists feed_published_at timestamptz,   -- last successful upload to S3
  add column if not exists feed_items int,                  -- items in that upload
  add column if not exists feed_checked_at timestamptz,     -- last publish attempt
  add column if not exists feed_error text;                 -- why the last attempt didn't upload, null when it did

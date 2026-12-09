-- Frequency linear channels, each licensor's primary channel, and the titles sent to a channel's MRSS feed.
--   channels               one row per Frequency channel; feed_file is its MRSS file in S3 (swervetitles/metaFiles/Frequency/)
--   licensors.primary_channel_id   the channel (and so the feed) a licensor's titles are sent to
--   frequency_feed_items   titles sent to a channel's feed; Frequency ingests them from there

-- ── Channels ──────────────────────────────────────────────────────────────
create table if not exists public.channels (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique check (slug ~ '^[a-z0-9-]+$'),   -- same as the Schedule page's /schedule/<slug>
  name                  text not null unique,                                -- Frequency's channel name
  frequency_channel_id  int  not null unique,                                -- Frequency's linear channel id (EPG file id)
  feed_file             text check (feed_file ~ '^[a-z0-9-]+\.xml$'),        -- MRSS file name, null: no feed
  feed_enabled          boolean not null default false,                      -- Swerve Studio writes the feed (false: someone else does, or none yet)
  feed_category         text,                                                -- Frequency category for its items, e.g. News/Politics
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint channels_feed_needs_file check (not feed_enabled or feed_file is not null)
);
alter table public.channels enable row level security;

drop trigger if exists channels_set_updated_at on public.channels;
create trigger channels_set_updated_at
  before update on public.channels
  for each row execute function public.set_updated_at();

alter table public.licensors add column if not exists primary_channel_id uuid references public.channels (id) on delete set null;

-- ── Titles in a channel's feed ───────────────────────────────────────────
-- A title stays in the feed once sent, so Frequency never sees it disappear.
create table if not exists public.frequency_feed_items (
  title_id      uuid primary key references public.titles (id) on delete cascade,
  channel_id    uuid not null references public.channels (id) on delete restrict,
  requested_at  timestamptz not null default now(),
  requested_by  text
);
create index if not exists frequency_feed_items_channel_idx on public.frequency_feed_items (channel_id, requested_at desc);
alter table public.frequency_feed_items enable row level security;

grant select on public.channels, public.frequency_feed_items to service_role;
grant insert, update on public.channels to service_role;
grant insert, update, delete on public.frequency_feed_items to service_role;
grant update (primary_channel_id) on public.licensors to service_role;

-- ── Seed ─────────────────────────────────────────────────────────────────
-- Trey's job writes meidastouch-network.xml and swerve-sports-talk.xml, so those stay disabled here.
insert into public.channels (slug, name, frequency_channel_id, feed_file, feed_enabled, feed_category) values
  ('meidas-touch', 'Meidas Touch Network', 1742, 'meidastouch-network.xml', false, 'News/Politics'),
  ('swerve-sports-talk', 'Swerve Sports Talk', 1724, 'swerve-sports-talk.xml', false, 'Sports'),
  ('bulwark', 'The Bulwark', 1743, null, false, 'News/Politics'),
  ('don-lemon', 'The Don Lemon Channel', 1741, 'don-lemon-channel.xml', true, 'News/Politics'),
  ('prof-g', 'The Prof G Channel', 1562, null, false, null)
on conflict (slug) do nothing;

update public.licensors l set primary_channel_id = c.id
from public.channels c
join (values
  ('Meidas Touch Network', 'meidas-touch'),
  ('Swerve', 'swerve-sports-talk'),
  ('Bulwark', 'bulwark'),
  ('Don Lemon', 'don-lemon'),
  ('Prof G Media', 'prof-g')
) as m (licensor, channel) on m.channel = c.slug
where l.name = m.licensor and l.primary_channel_id is null;

-- Frequency's workflow: Not in Frequency → In MRSS feed → In Frequency.
update public.platform_statuses s set position = 3
from public.platforms p where p.id = s.platform_id and p.slug = 'frequency' and s.code = 'in_frequency';
insert into public.platform_statuses (platform_id, code, label, position)
select id, 'in_feed', 'In MRSS feed', 2 from public.platforms where slug = 'frequency'
on conflict (platform_id, code) do nothing;

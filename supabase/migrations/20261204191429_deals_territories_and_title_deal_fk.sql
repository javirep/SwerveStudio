-- Deals: drop unused columns; territories become an array of country codes on the deal itself.
-- Titles: deal_id now references deals.id (it held the Deal Database sheet's old ids, which were
-- relinked to the new deal ids before this migration; values with no matching deal were cleared).

-- ── Territories ───────────────────────────────────────────────────────────
alter table public.deals add column if not exists territories text[] not null default '{}';

-- WW wins over specific countries (a deal is either worldwide or a list of countries).
update public.deals d set territories = case
  when d.worldwide then array['WW']
  else coalesce((select array_agg(t.country_code::text order by t.country_code) from public.deal_territories t where t.deal_id = d.id), '{}')
end;

alter table public.deals
  add constraint deals_territories_check check (
    territories <@ array['US', 'CA', 'GB', 'MX', 'BR', 'WW']
    and (not 'WW' = any (territories) or cardinality(territories) = 1)
  );

drop table if exists public.deal_territories;

-- ── Removed columns ───────────────────────────────────────────────────────
alter table public.deals
  drop column if exists worldwide,
  drop column if exists category,
  drop column if exists status,
  drop column if exists titles,
  drop column if exists amendments,
  drop column if exists invoice_url,
  drop column if exists amended,
  drop column if exists terrestrial_rights,
  drop column if exists for_terrestrial,
  drop column if exists quarter_applied,
  drop column if exists payment_terms,
  drop column if exists contact;

-- ── titles.deal_id -> deals.id ────────────────────────────────────────────
alter table public.titles alter column deal_id type uuid using deal_id::uuid;
alter table public.titles
  add constraint titles_deal_id_fkey foreign key (deal_id) references public.deals (id) on delete set null;
create index if not exists titles_deal_id_idx on public.titles (deal_id);

alter table public.archived_titles alter column deal_id type uuid using deal_id::uuid;
alter table public.archived_titles
  add constraint archived_titles_deal_id_fkey foreign key (deal_id) references public.deals (id) on delete set null;
create index if not exists archived_titles_deal_id_idx on public.archived_titles (deal_id);

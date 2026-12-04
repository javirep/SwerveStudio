-- Deals: licensing contracts with licensors (replaces the "Deal Database" Google Sheet).
-- The sheet's old deal ids (e.g. 0052-01-25) are not carried over.

-- ── Deals ─────────────────────────────────────────────────────────────────
create table if not exists public.deals (
  id                        uuid primary key default gen_random_uuid(),
  licensor_id               uuid not null references public.licensors (id) on delete restrict,
  -- The contracting party exactly as named on the contract, e.g. "Main Events (Sports Scene Dist.)".
  counterparty              text,
  category                  text not null default 'content',
  status                    text,
  titles                    text,            -- titles/shows the deal covers, as written in the contract
  contract_url              text,            -- Drive link, or the contract's file name when there's no link
  amendments                text,            -- amendment link or note
  invoice_url               text,
  amended                   boolean not null default false,
  date_signed               date,
  start_date                date,
  end_date                  date,
  worldwide                 boolean not null default false,  -- "WW"; specific countries are in deal_territories
  deal_type                 text,
  cogs_allowance_pct        numeric(5,2),
  branded_rights            boolean not null default false,
  unbranded_rights          boolean not null default false,
  third_party_linear_rights boolean not null default false,
  terrestrial_rights        boolean not null default false,
  for_terrestrial           boolean not null default false,
  quarter_applied           text,
  payment_terms             text,
  mg_fee_amount             numeric(12,2),
  contact                   text,
  notes                     text,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint deals_category_check        check (category in ('content', 'podcast')),
  constraint deals_status_check          check (status in ('Current', 'Expired')),
  constraint deals_deal_type_check       check (deal_type in ('Rev Share', 'Advance (MG)', 'Fee-Based', 'Free')),
  constraint deals_cogs_check            check (cogs_allowance_pct between 0 and 100),
  constraint deals_mg_fee_check          check (mg_fee_amount >= 0),
  constraint deals_quarter_applied_check check (quarter_applied ~ '^Q[1-4] [0-9]{4}$'),
  constraint deals_dates_check           check (end_date is null or start_date is null or end_date >= start_date)
);

create index if not exists deals_licensor_id_idx on public.deals (licensor_id);
create index if not exists deals_end_date_idx on public.deals (end_date);

drop trigger if exists deals_set_updated_at on public.deals;
create trigger deals_set_updated_at
  before update on public.deals
  for each row execute function public.set_updated_at();

alter table public.deals enable row level security;

-- ── Territories (ISO country codes; worldwide is deals.worldwide) ────────
create table if not exists public.deal_territories (
  deal_id      uuid    not null references public.deals (id) on delete cascade,
  country_code char(2) not null references public.countries (code),
  primary key (deal_id, country_code)
);
create index if not exists deal_territories_country_idx on public.deal_territories (country_code);
alter table public.deal_territories enable row level security;

-- ── Advances paid against a deal ─────────────────────────────────────────
create table if not exists public.deal_advances (
  id         uuid primary key default gen_random_uuid(),
  deal_id    uuid not null references public.deals (id) on delete cascade,
  paid_on    date,
  amount     numeric(12,2) not null check (amount > 0),
  notes      text,
  created_at timestamptz not null default now()
);
create index if not exists deal_advances_deal_id_idx on public.deal_advances (deal_id);
alter table public.deal_advances enable row level security;

-- The app reads with the service role (default privileges already grant SELECT; explicit for clarity).
grant select on public.deals, public.deal_territories, public.deal_advances to service_role;

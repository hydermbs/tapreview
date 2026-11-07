-- TapReview Dhoraji: core schema (Phase 1 customer flow + tables used by the Phase 2 admin).
-- Enum values mirror src/domain.ts; change both together.

create extension if not exists pgcrypto;

create type merchant_category as enum ('cafe', 'sweets', 'salon', 'clinic', 'restaurant', 'retail', 'other');
create type merchant_status as enum ('draft', 'active', 'paused', 'churned');
create type stand_status as enum ('in_vault', 'assigned', 'deployed', 'retired');
create type event_type as enum ('scan', 'rating', 'google_click', 'whatsapp_click');
create type scan_source as enum ('nfc', 'qr', 'unknown');
create type agent_role as enum ('admin', 'agent');
create type invoice_kind as enum ('setup', 'monthly');
create type invoice_status as enum ('due', 'paid', 'overdue', 'waived');
create type payment_method as enum ('cash', 'easypaisa', 'jazzcash', 'bank');

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table agents (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role agent_role not null default 'agent',
  created_at timestamptz not null default now()
);

create table merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  category merchant_category not null,
  branch_note text,
  owner_display_name text not null,
  owner_photo_url text,
  logo_url text,
  whatsapp_e164 text not null check (whatsapp_e164 ~ '^92[0-9]{10}$'),
  google_place_id text,
  google_review_url text check (google_review_url is null or google_review_url ~ '^https://'),
  status merchant_status not null default 'draft',
  paused_at timestamptz,
  monthly_fee_pkr integer not null default 2000 check (monthly_fee_pkr >= 0),
  billing_day smallint not null default 1 check (billing_day between 1 and 28),
  created_by uuid references agents (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint active_merchant_has_review_target
    check (status = 'draft' or google_place_id is not null or google_review_url is not null),
  constraint paused_merchant_has_paused_at
    check (status <> 'paused' or paused_at is not null)
);

create trigger merchants_updated_at before update on merchants
  for each row execute function set_updated_at();

create table stands (
  id text primary key check (id ~ '^[A-Z]{2,6}-STAND-[0-9]{3,5}$'),
  merchant_id uuid references merchants (id) on delete set null,
  status stand_status not null default 'in_vault',
  nfc_encoded boolean not null default false,
  location_note text,
  deployed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint bound_stand_has_merchant
    check (status in ('in_vault', 'retired') or merchant_id is not null)
);

create index stands_merchant_id_idx on stands (merchant_id);

create table events (
  id bigint generated always as identity primary key,
  event_id uuid not null unique,
  type event_type not null,
  session_id uuid not null,
  stand_id text not null references stands (id),
  merchant_id uuid not null references merchants (id),
  source scan_source not null default 'unknown',
  stars smallint check (stars between 1 and 5),
  tags text[] not null default '{}' check (cardinality(tags) <= 6),
  details text check (length(details) <= 240),
  ua_hash text not null,
  created_at timestamptz not null default now()
);

create index events_stand_created_idx on events (stand_id, created_at);
create index events_merchant_created_idx on events (merchant_id, created_at);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants (id) on delete cascade,
  kind invoice_kind not null,
  period date check (period is null or extract(day from period) = 1),
  amount_pkr integer not null check (amount_pkr >= 0),
  status invoice_status not null default 'due',
  method payment_method,
  due_date date not null,
  paid_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  constraint paid_invoice_has_payment check (status <> 'paid' or (paid_at is not null and method is not null)),
  constraint monthly_invoice_has_period check (kind = 'setup' or period is not null)
);

-- One setup invoice per merchant, one monthly invoice per merchant per month.
create unique index invoices_setup_unique on invoices (merchant_id) where kind = 'setup';
create unique index invoices_monthly_unique on invoices (merchant_id, period) where kind = 'monthly';

-- Reporting views. Days and weeks are in Pakistan time.
create view stand_daily_stats with (security_invoker = true) as
select
  stand_id,
  merchant_id,
  (created_at at time zone 'Asia/Karachi')::date as day,
  count(*) filter (where type = 'scan') as scans,
  count(*) filter (where type = 'rating') as ratings,
  count(*) filter (where type = 'rating' and stars = 1) as stars_1,
  count(*) filter (where type = 'rating' and stars = 2) as stars_2,
  count(*) filter (where type = 'rating' and stars = 3) as stars_3,
  count(*) filter (where type = 'rating' and stars = 4) as stars_4,
  count(*) filter (where type = 'rating' and stars = 5) as stars_5,
  count(*) filter (where type = 'google_click') as google_clicks,
  count(*) filter (where type = 'whatsapp_click') as whatsapp_clicks
from events
group by stand_id, merchant_id, day;

create view merchant_weekly_stats with (security_invoker = true) as
select
  merchant_id,
  date_trunc('week', created_at at time zone 'Asia/Karachi')::date as week_start,
  count(*) filter (where type = 'scan') as scans,
  count(*) filter (where type = 'rating') as ratings,
  count(*) filter (where type = 'rating' and stars >= 4) as positive_ratings,
  count(*) filter (where type = 'google_click') as google_clicks,
  count(*) filter (where type = 'whatsapp_click') as whatsapp_clicks,
  round(
    count(*) filter (where type = 'google_click')::numeric
      / nullif(count(*) filter (where type = 'rating' and stars >= 4), 0),
    3
  ) as google_click_rate
from events
group by merchant_id, week_start;

-- RLS: the Express server uses the service role (bypasses RLS). No anon access at all.
-- Authenticated agent policies are added with the Phase 2 admin portal.
alter table agents enable row level security;
alter table merchants enable row level security;
alter table stands enable row level security;
alter table events enable row level security;
alter table invoices enable row level security;

revoke all on agents, merchants, stands, events, invoices from anon;
revoke all on stand_daily_stats, merchant_weekly_stats from anon;

-- Phase 2: agent/admin portal. All writes that touch more than one row go through these functions so they
-- run in one transaction. They raise SQLSTATE 'TR409' when a stand is in the wrong state
-- (mapped to StandNotAvailableError in src/repositories/supabase.ts).

alter table stands add column assigned_at timestamptz;

update stands set assigned_at = coalesce(deployed_at, created_at) where merchant_id is not null and assigned_at is null;

create index stands_status_idx on stands (status);

create view admin_stand_overview with (security_invoker = true) as
select
  s.id,
  s.status,
  s.location_note,
  s.nfc_encoded,
  s.merchant_id,
  m.name as merchant_name,
  inv.status as setup_status,
  coalesce(scans.scan_count, 0) as scan_count,
  scans.last_scan_at,
  s.created_at,
  s.assigned_at,
  s.deployed_at
from stands s
left join merchants m on m.id = s.merchant_id
left join invoices inv on inv.merchant_id = s.merchant_id and inv.kind = 'setup'
left join lateral (
  select count(*) as scan_count, max(e.created_at) as last_scan_at
  from events e
  where e.stand_id = s.id and e.type = 'scan'
) scans on true;

create or replace function admin_dashboard_stats() returns json
language sql stable security invoker set search_path = public as $$
  select json_build_object(
    'deployed_stands', (select count(*) from stands where status = 'deployed'),
    'provisioning_queue', (select count(*) from stands where status = 'assigned'),
    'stands_in_vault', (select count(*) from stands where status = 'in_vault'),
    'active_merchants', (select count(*) from merchants where status = 'active'),
    'mrr_pkr', (select coalesce(sum(monthly_fee_pkr), 0) from merchants where status = 'active')
  );
$$;

create or replace function provision_merchant(
  p_name text,
  p_category merchant_category,
  p_branch_note text,
  p_owner_display_name text,
  p_whatsapp_e164 text,
  p_google_place_id text,
  p_google_review_url text,
  p_stand_id text,
  p_location_note text,
  p_monthly_fee_pkr integer,
  p_billing_day integer,
  p_setup_method payment_method,
  p_agent_id uuid,
  p_today date,
  p_setup_fee_pkr integer
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_merchant_id uuid;
begin
  insert into merchants (
    name, category, branch_note, owner_display_name, whatsapp_e164, google_place_id, google_review_url,
    status, monthly_fee_pkr, billing_day, created_by
  ) values (
    p_name, p_category, p_branch_note, p_owner_display_name, p_whatsapp_e164, p_google_place_id, p_google_review_url,
    'active', p_monthly_fee_pkr, p_billing_day, p_agent_id
  ) returning id into v_merchant_id;

  -- The status condition makes the bind atomic: a second agent binding the same stand finds no row.
  update stands
     set merchant_id = v_merchant_id,
         status = 'assigned',
         assigned_at = now(),
         location_note = coalesce(nullif(p_location_note, ''), location_note)
   where id = p_stand_id and status = 'in_vault';
  if not found then
    raise exception 'stand % is not available', p_stand_id using errcode = 'TR409';
  end if;

  insert into invoices (merchant_id, kind, amount_pkr, status, method, due_date, paid_at)
  values (
    v_merchant_id, 'setup', p_setup_fee_pkr,
    case when p_setup_method is null then 'due'::invoice_status else 'paid'::invoice_status end,
    p_setup_method, p_today,
    case when p_setup_method is null then null else now() end
  );

  return v_merchant_id;
end;
$$;

-- Returns false when the merchant does not exist or is draft/churned. Re-applying the same status keeps paused_at,
-- so pausing twice does not restart the grace period.
create or replace function set_merchant_status(p_merchant_id uuid, p_status merchant_status, p_at timestamptz) returns boolean
language plpgsql security invoker set search_path = public as $$
begin
  if p_status not in ('active', 'paused') then
    raise exception 'status % cannot be set here', p_status using errcode = '22023';
  end if;
  update merchants
     set status = p_status,
         paused_at = case when p_status = 'paused' then coalesce(case when status = 'paused' then paused_at end, p_at) end
   where id = p_merchant_id and status in ('active', 'paused');
  return found;
end;
$$;

create or replace function mark_stand_deployed(p_stand_id text, p_at timestamptz) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update stands set status = 'deployed', deployed_at = p_at where id = p_stand_id and status = 'assigned';
  if found or exists (select 1 from stands where id = p_stand_id and status = 'deployed') then
    return;
  end if;
  raise exception 'stand % is not assigned', p_stand_id using errcode = 'TR409';
end;
$$;

-- Functions are executable by PUBLIC by default and PostgREST exposes them; only the server (service role) may call them.
revoke execute on function admin_dashboard_stats() from public, anon, authenticated;
revoke execute on function provision_merchant(text, merchant_category, text, text, text, text, text, text, text, integer, integer, payment_method, uuid, date, integer) from public, anon, authenticated;
revoke execute on function set_merchant_status(uuid, merchant_status, timestamptz) from public, anon, authenticated;
revoke execute on function mark_stand_deployed(text, timestamptz) from public, anon, authenticated;

revoke all on admin_stand_overview from anon, authenticated;

-- Explicit grants for the server, rather than relying on Supabase's default privileges.
grant execute on function admin_dashboard_stats() to service_role;
grant execute on function provision_merchant(text, merchant_category, text, text, text, text, text, text, text, integer, integer, payment_method, uuid, date, integer) to service_role;
grant execute on function set_merchant_status(uuid, merchant_status, timestamptz) to service_role;
grant execute on function mark_stand_deployed(text, timestamptz) to service_role;
grant select on admin_stand_overview to service_role;
grant select, insert, update on agents, merchants, stands, invoices to service_role;
grant select, insert on events to service_role;
revoke all on agents, merchants, stands, events, invoices from authenticated;
revoke all on stand_daily_stats, merchant_weekly_stats from authenticated;

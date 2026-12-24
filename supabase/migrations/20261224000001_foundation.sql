-- Foundation: accounts, candidates, companies, and the consent gate between them.
--
-- Two schemas:
--   public   reachable through the API. Nothing is granted by default.
--   private  never exposed. Matches, reviews and logs are reached only through
--            the security definer functions at the end of this file.

-- 1. Remove Supabase's permissive defaults ----------------------------------

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
-- Postgres lets everyone run new functions unless this is revoked globally.
alter default privileges for role postgres
  revoke execute on functions from public;

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- 2. Types ------------------------------------------------------------------

create type public.account_side as enum ('candidate', 'employer');
create type public.candidate_status as enum ('onboarding', 'active', 'paused', 'deleting');
create type public.profile_status as enum ('draft', 'approved');
create type public.company_status as enum ('unverified', 'verified', 'suspended');
create type public.role_status as enum ('draft', 'awaiting_verification', 'live', 'paused', 'closed');
create type public.consent_purpose as enum
  ('store_conversation', 'matching', 'team_reads_conversation', 'keep_voice');
create type public.match_state as enum (
  'proposed', 'admin_rejected', 'offered', 'candidate_declined', 'candidate_accepted',
  'presented', 'employer_declined', 'expired', 'introduced', 'interviewing',
  'offer_made', 'hired', 'closed', 'withdrawn'
);

-- 3. People -----------------------------------------------------------------

create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  side public.account_side not null,
  created_at timestamptz not null default now()
);

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.accounts (user_id) on delete cascade,
  status public.candidate_status not null default 'onboarding',
  created_at timestamptz not null default now()
);

-- Kept apart from everything used in matching.
create table public.candidate_identity (
  candidate_id uuid primary key references public.candidates (id) on delete cascade,
  full_name text check (char_length(full_name) between 1 and 120),
  email text not null,
  phone text check (char_length(phone) <= 20),
  updated_at timestamptz not null default now()
);

create table public.candidate_profiles (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  version integer not null check (version > 0),
  status public.profile_status not null default 'draft',
  headline text,
  summary text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (candidate_id, version),
  check ((status = 'approved') = (approved_at is not null))
);

-- Things said in confidence. Only the candidate, and Sana acting as them, can read these.
create table public.candidate_private_notes (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.candidate_private_notes (candidate_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose public.consent_purpose not null,
  wording_version text not null check (char_length(wording_version) between 1 and 40),
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create unique index consents_one_active on public.consents (user_id, purpose)
  where withdrawn_at is null;

-- 4. Companies --------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  status public.company_status not null default 'unverified',
  created_at timestamptz not null default now()
);

create table public.company_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members (user_id);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  status public.role_status not null default 'draft',
  created_at timestamptz not null default now()
);
create index on public.roles (company_id);

-- A candidate can block a company before it has registered, so the typed name is kept.
create table public.company_blocks (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  company_name text not null check (char_length(btrim(company_name)) between 1 and 160),
  created_at timestamptz not null default now()
);
create index on public.company_blocks (candidate_id);

-- 5. Matching and logs, never exposed ---------------------------------------

create table private.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table private.matches (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.roles (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  state public.match_state not null default 'proposed',
  current_card_id uuid,
  accepted_card_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (role_id, candidate_id)
);
create index on private.matches (candidate_id);

-- The exact anonymised card. A change means a new card, never an edit.
create table private.match_cards (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches (id) on delete cascade,
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (match_id, id)
);
alter table private.matches
  add foreign key (id, current_card_id) references private.match_cards (match_id, id)
    deferrable initially deferred,
  add foreign key (id, accepted_card_id) references private.match_cards (match_id, id)
    deferrable initially deferred;

create table private.match_reviews (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches (id) on delete cascade,
  card_id uuid not null references private.match_cards (id) on delete cascade,
  reviewer uuid references auth.users (id) on delete set null,
  approved boolean not null,
  reason text not null check (char_length(btrim(reason)) >= 10),
  created_at timestamptz not null default now()
);
create index on private.match_reviews (match_id);
create index on private.match_reviews (card_id);

create table private.match_events (
  id bigint generated always as identity primary key,
  match_id uuid not null references private.matches (id) on delete cascade,
  from_state public.match_state,
  to_state public.match_state not null,
  actor uuid,
  reason text,
  created_at timestamptz not null default now()
);
create index on private.match_events (match_id);

create table private.access_log (
  id bigint generated always as identity primary key,
  actor uuid,
  candidate_id uuid references public.candidates (id) on delete cascade,
  action text not null,
  context jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on private.access_log (candidate_id);

create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (key, window_start)
);

-- 6. Row-level security on every table --------------------------------------

alter table public.accounts enable row level security;
alter table public.candidates enable row level security;
alter table public.candidate_identity enable row level security;
alter table public.candidate_profiles enable row level security;
alter table public.candidate_private_notes enable row level security;
alter table public.consents enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.roles enable row level security;
alter table public.company_blocks enable row level security;
-- No policies on the private tables, so even an accidental grant shows nothing.
alter table private.admin_users enable row level security;
alter table private.matches enable row level security;
alter table private.match_cards enable row level security;
alter table private.match_reviews enable row level security;
alter table private.match_events enable row level security;
alter table private.access_log enable row level security;
alter table private.rate_limits enable row level security;

create function private.my_candidate_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.candidates where user_id = auth.uid();
$$;

create function private.is_member(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_members
    where company_id = p_company and user_id = auth.uid()
  );
$$;

-- An admin counts as one only after entering a two-factor code in this session.
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (select 1 from private.admin_users where user_id = auth.uid());
$$;

grant execute on function private.my_candidate_id(), private.is_member(uuid) to authenticated;

grant select on public.accounts, public.candidates, public.candidate_identity,
  public.candidate_profiles, public.candidate_private_notes, public.consents,
  public.companies, public.company_members, public.roles, public.company_blocks
  to authenticated;
grant update (full_name, phone) on public.candidate_identity to authenticated;
grant delete on public.candidate_private_notes, public.company_blocks to authenticated;
grant insert (candidate_id, company_name) on public.company_blocks to authenticated;

create policy "own account" on public.accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own candidate" on public.candidates for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read own identity" on public.candidate_identity for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "edit own identity" on public.candidate_identity for update to authenticated
  using (candidate_id = (select private.my_candidate_id()))
  with check (candidate_id = (select private.my_candidate_id()));
create policy "own profiles" on public.candidate_profiles for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "read own notes" on public.candidate_private_notes for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "delete own notes" on public.candidate_private_notes for delete to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "own consents" on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read own blocks" on public.company_blocks for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "add own blocks" on public.company_blocks for insert to authenticated
  with check (candidate_id = (select private.my_candidate_id()));
create policy "remove own blocks" on public.company_blocks for delete to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "own company" on public.companies for select to authenticated
  using (private.is_member(id));
create policy "colleagues" on public.company_members for select to authenticated
  using (private.is_member(company_id));
create policy "own roles" on public.roles for select to authenticated
  using (private.is_member(company_id));

-- 7. Match rules ------------------------------------------------------------

-- "Acme (Pvt.) Ltd" and "acme" are the same company to someone trying to avoid it.
create function private.company_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
    regexp_replace(lower(p_name),
      '\m(pvt|private|ltd|limited|llc|inc|smc|co|company)\M', '', 'g'),
    '[^[:alnum:]]', '', 'g');
$$;

create function private.is_blocked(p_candidate uuid, p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_blocks b
    join public.companies c on c.id = p_company
    where b.candidate_id = p_candidate
      and (lower(btrim(b.company_name)) = lower(btrim(c.name))
        or (private.company_key(b.company_name) <> ''
          and private.company_key(b.company_name) = private.company_key(c.name)))
  );
$$;

-- Always lock the candidate before the match. Blocking a company and withdrawing
-- consent do the same, so an introduction and a block cannot cross or deadlock.
create function private.lock_match(p_match uuid) returns private.matches
language plpgsql security definer set search_path = '' as $$
declare m private.matches%rowtype;
begin
  perform 1 from public.candidates
    where id = (select candidate_id from private.matches where id = p_match) for update;
  select * into m from private.matches where id = p_match for update;
  if not found then
    raise exception 'match not found' using errcode = 'P0002';
  end if;
  return m;
end;
$$;

-- The only place a match changes state. Callers check who is acting; this checks
-- that the step is allowed and that consent, review and verification still hold.
create function private.transition_match(
  p_match uuid, p_to public.match_state, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m private.matches%rowtype;
  v_company public.companies%rowtype;
  v_role_status public.role_status;
  v_candidate public.candidates%rowtype;
  v_allowed boolean;
begin
  m := private.lock_match(p_match);

  v_allowed := case m.state
    when 'proposed' then p_to in ('offered', 'admin_rejected', 'withdrawn')
    when 'offered' then p_to in ('candidate_accepted', 'candidate_declined', 'expired', 'withdrawn')
    when 'candidate_accepted' then p_to in ('presented', 'withdrawn')
    when 'presented' then p_to in ('introduced', 'employer_declined', 'expired', 'withdrawn')
    when 'introduced' then p_to in ('interviewing', 'closed', 'withdrawn')
    when 'interviewing' then p_to in ('offer_made', 'closed', 'withdrawn')
    when 'offer_made' then p_to in ('hired', 'closed', 'withdrawn')
    else false
  end;
  if not v_allowed then
    raise exception 'cannot move match from % to %', m.state, p_to using errcode = 'P0001';
  end if;

  -- Every step that shows one side to the other re-checks all the conditions.
  if p_to in ('offered', 'candidate_accepted', 'presented', 'introduced') then
    -- Locked so that none of these can change until this step is finished.
    select * into v_candidate from public.candidates where id = m.candidate_id;
    select status into v_role_status from public.roles where id = m.role_id for share;
    select c.* into v_company from public.companies c
      join public.roles r on r.company_id = c.id where r.id = m.role_id for share of c;

    if v_candidate.status <> 'active' then
      raise exception 'candidate is not active' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.candidate_profiles
        where candidate_id = m.candidate_id and status = 'approved') then
      raise exception 'profile is not approved' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.consents
        where user_id = v_candidate.user_id and purpose = 'matching' and withdrawn_at is null) then
      raise exception 'no consent for matching' using errcode = 'P0001';
    end if;
    if v_company.status <> 'verified' then
      raise exception 'company is not verified' using errcode = 'P0001';
    end if;
    if v_role_status <> 'live' then
      raise exception 'role is not live' using errcode = 'P0001';
    end if;
    if private.is_blocked(m.candidate_id, v_company.id) then
      raise exception 'match is not available' using errcode = 'P0001';
    end if;
    -- The latest review of this exact card must be an approval.
    if not coalesce((select approved from private.match_reviews
        where match_id = m.id and card_id = m.current_card_id
        order by created_at desc, id limit 1), false) then
      raise exception 'match has not been reviewed' using errcode = 'P0001';
    end if;
  end if;

  if p_to in ('presented', 'introduced')
      and m.accepted_card_id is distinct from m.current_card_id then
    raise exception 'candidate has not accepted this card' using errcode = 'P0001';
  end if;

  update private.matches set state = p_to, updated_at = now() where id = m.id;
  insert into private.match_events (match_id, from_state, to_state, actor, reason)
    values (m.id, m.state, p_to, auth.uid(), p_reason);
end;
$$;

-- Blocking a company ends anything already under way with it.
create function private.after_block() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  -- Wait for any introduction in progress, then act on its result.
  perform 1 from public.candidates where id = new.candidate_id for update;
  for v_match in
    select m.id from private.matches m
    join public.roles r on r.id = m.role_id
    where m.candidate_id = new.candidate_id
      and m.state in ('proposed', 'offered', 'candidate_accepted', 'presented',
        'introduced', 'interviewing', 'offer_made')
      and private.is_blocked(new.candidate_id, r.company_id)
  loop
    perform private.transition_match(v_match, 'withdrawn', 'company blocked');
  end loop;
  return new;
end;
$$;
create trigger after_block after insert on public.company_blocks
  for each row execute function private.after_block();

-- 8. What signed-in people can do -------------------------------------------

create function public.choose_side(p_side public.account_side) returns public.account_side
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_side public.account_side;
  v_candidate uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.accounts (user_id, side) values (v_user, p_side)
    on conflict (user_id) do nothing;
  select side into v_side from public.accounts where user_id = v_user;
  if v_side = 'candidate' then
    insert into public.candidates (user_id) values (v_user)
      on conflict (user_id) do nothing returning id into v_candidate;
    if v_candidate is not null then
      insert into public.candidate_identity (candidate_id, email)
        select v_candidate, email from auth.users where id = v_user;
    end if;
  end if;
  return v_side; -- The first choice stands.
end;
$$;

create function public.give_consent(p_purpose public.consent_purpose, p_wording text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_candidate_id() is null then
    raise exception 'not a candidate' using errcode = '42501';
  end if;
  insert into public.consents (user_id, purpose, wording_version)
    values (auth.uid(), p_purpose, p_wording)
    on conflict (user_id, purpose) where withdrawn_at is null do nothing;
end;
$$;

create function public.withdraw_consent(p_purpose public.consent_purpose) returns void
language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  perform 1 from public.candidates where user_id = auth.uid() for update;
  update public.consents set withdrawn_at = now()
    where user_id = auth.uid() and purpose = p_purpose and withdrawn_at is null;
  if p_purpose = 'matching' then
    for v_match in
      select id from private.matches
      where candidate_id = private.my_candidate_id()
        and state in ('proposed', 'offered', 'candidate_accepted', 'presented')
    loop
      perform private.transition_match(v_match, 'withdrawn', 'consent withdrawn');
    end loop;
  end if;
end;
$$;

create function public.my_offers()
returns table (match_id uuid, state public.match_state, role_title text,
  company_name text, card_id uuid, card jsonb)
language sql stable security definer set search_path = '' as $$
  select m.id, m.state, r.title, c.name, k.id, k.content
  from private.matches m
  join public.roles r on r.id = m.role_id
  join public.companies c on c.id = r.company_id
  join private.match_cards k on k.id = m.current_card_id
  where m.candidate_id = private.my_candidate_id()
    -- Only roles the candidate was actually offered.
    and exists (select 1 from private.match_events e
      where e.match_id = m.id and e.to_state = 'offered');
$$;

create function public.answer_offer(p_match uuid, p_card uuid, p_accept boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_current uuid;
begin
  if not exists (select 1 from private.matches
      where id = p_match and candidate_id = private.my_candidate_id()) then
    raise exception 'match not found' using errcode = 'P0002';
  end if;
  v_current := (private.lock_match(p_match)).current_card_id;
  if not p_accept then
    perform private.transition_match(p_match, 'candidate_declined', p_reason);
    return;
  end if;
  if p_card is null or p_card is distinct from v_current then
    raise exception 'the card has changed' using errcode = 'P0001';
  end if;
  perform private.transition_match(p_match, 'candidate_accepted', p_reason);
  update private.matches set accepted_card_id = p_card where id = p_match;
  perform private.transition_match(p_match, 'presented');
end;
$$;

create function public.withdraw_from_match(p_match uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.matches
      where id = p_match and candidate_id = private.my_candidate_id()) then
    raise exception 'match not found' using errcode = 'P0002';
  end if;
  perform private.transition_match(p_match, 'withdrawn', p_reason);
end;
$$;

-- Employers never see a candidate id, only the match and its card.
create function public.role_shortlist(p_role uuid)
returns table (match_id uuid, state public.match_state, card jsonb)
language sql stable security definer set search_path = '' as $$
  select m.id, m.state, k.content
  from private.matches m
  join public.roles r on r.id = m.role_id
  join private.match_cards k on k.id = m.accepted_card_id
  where m.role_id = p_role
    and private.is_member(r.company_id)
    and m.state in ('presented', 'introduced', 'interviewing', 'offer_made', 'hired');
$$;

create function public.answer_card(p_match uuid, p_accept boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.matches m join public.roles r on r.id = m.role_id
      where m.id = p_match and private.is_member(r.company_id)
        and m.accepted_card_id is not null) then
    raise exception 'match not found' using errcode = 'P0002';
  end if;
  if not p_accept and char_length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'a reason is required' using errcode = 'P0001';
  end if;
  perform private.transition_match(p_match,
    case when p_accept then 'introduced' else 'employer_declined' end::public.match_state, p_reason);
end;
$$;

-- The only way an employer can obtain a name or contact detail. Every use is logged.
create function public.introduced_contact(p_match uuid)
returns table (full_name text, email text, phone text)
language plpgsql security definer set search_path = '' as $$
declare v_candidate uuid;
begin
  select m.candidate_id into v_candidate
  from private.matches m join public.roles r on r.id = m.role_id
  where m.id = p_match
    and private.is_member(r.company_id)
    and m.state in ('introduced', 'interviewing', 'offer_made', 'hired');
  if not found then
    raise exception 'match not found' using errcode = 'P0002';
  end if;
  insert into private.access_log (actor, candidate_id, action, context)
    values (auth.uid(), v_candidate, 'introduced_contact', jsonb_build_object('match_id', p_match));
  return query select i.full_name, i.email, i.phone
    from public.candidate_identity i where i.candidate_id = v_candidate;
end;
$$;

-- 9. Admins -----------------------------------------------------------------

create function public.review_match(p_match uuid, p_card uuid, p_approve boolean, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_current uuid;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  v_current := (private.lock_match(p_match)).current_card_id;
  if p_card is null or p_card is distinct from v_current then
    raise exception 'the card has changed' using errcode = 'P0001';
  end if;
  insert into private.match_reviews (match_id, card_id, reviewer, approved, reason)
    values (p_match, p_card, auth.uid(), p_approve, p_reason);
  perform private.transition_match(p_match,
    case when p_approve then 'offered' else 'admin_rejected' end::public.match_state, p_reason);
end;
$$;

-- Lets the app send an admin to the two-factor step. Says nothing about anyone else.
create function public.am_i_listed_as_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admin_users where user_id = auth.uid());
$$;

create function public.admin_overview()
returns table (candidates bigint, employers bigint, companies_waiting bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.accounts where side = 'candidate'),
    (select count(*) from public.accounts where side = 'employer'),
    (select count(*) from public.companies where status = 'unverified');
end;
$$;

grant execute on function
  public.choose_side(public.account_side),
  public.give_consent(public.consent_purpose, text),
  public.withdraw_consent(public.consent_purpose),
  public.my_offers(),
  public.answer_offer(uuid, uuid, boolean, text),
  public.withdraw_from_match(uuid, text),
  public.role_shortlist(uuid),
  public.answer_card(uuid, boolean, text),
  public.introduced_contact(uuid),
  public.review_match(uuid, uuid, boolean, text),
  public.am_i_listed_as_admin(),
  public.admin_overview()
  to authenticated;

-- 10. Server only -----------------------------------------------------------

-- Counts one attempt and says whether it is within the limit. Keys are hashed by the caller.
create function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  delete from private.rate_limits where window_start < now() - interval '1 day';
  insert into private.rate_limits as r (key, window_start) values (p_key, v_window)
    on conflict (key, window_start) do update set hits = r.hits + 1
    returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

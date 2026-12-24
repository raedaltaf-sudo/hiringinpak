-- Milestone 2: conversations with Sana, the profile she writes, and its approval.

create extension if not exists pg_cron;

create type public.message_author as enum ('candidate', 'agent');
create type public.item_kind as enum ('experience', 'skill', 'education', 'goal', 'language');
create type public.item_source as enum ('conversation', 'cv', 'candidate');

-- People can now talk before giving an email. Approval requires one.
alter table public.candidate_identity alter column email drop not null;

create function private.sync_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.candidate_identity i set email = new.email, updated_at = now()
    from public.candidates c where c.id = i.candidate_id and c.user_id = new.id;
  return new;
end;
$$;
create trigger sync_candidate_email after update of email on auth.users
  for each row when (new.email is distinct from old.email) execute function private.sync_email();

-- 1. Conversation -----------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null unique references public.candidates (id) on delete cascade,
  -- Set when Sana suggests reviewing the profile.
  ready_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key, -- Chosen by the sender's phone, so sending twice is harmless.
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  position bigint generated always as identity,
  author public.message_author not null,
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  reply_to uuid unique references public.messages (id) on delete cascade,
  claim uuid,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((author = 'agent') = (reply_to is not null))
);
create index on public.messages (conversation_id, position);

-- Text read from a CV, after personal details are removed. The file itself is never stored.
create table public.cv_texts (
  candidate_id uuid primary key references public.candidates (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 40000),
  created_at timestamptz not null default now()
);

create table public.handoffs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index on public.handoffs (candidate_id);

-- 2. Profile ----------------------------------------------------------------

create table public.profile_items (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.candidate_profiles (id) on delete cascade,
  position bigint generated always as identity,
  kind public.item_kind not null,
  body text not null check (char_length(btrim(body)) between 1 and 400),
  quote text check (char_length(quote) <= 600),
  source public.item_source not null,
  -- A line the candidate wrote themselves has no quote. Every other line needs one.
  check ((source = 'candidate') = (quote is null))
);
create unique index profile_items_once on public.profile_items (profile_id, kind, lower(body));

create table public.profile_preferences (
  profile_id uuid primary key references public.candidate_profiles (id) on delete cascade,
  salary_min_minor bigint check (salary_min_minor > 0),
  salary_max_minor bigint check (salary_max_minor >= salary_min_minor),
  salary_currency text check (salary_currency in ('PKR', 'USD')),
  salary_period text check (salary_period in ('month', 'year', 'hour')),
  salary_basis text check (salary_basis in ('net', 'gross', 'unknown')),
  salary_quote text check (char_length(salary_quote) <= 600),
  notice_days integer check (notice_days between 0 and 365),
  arrangements text[] not null default '{}' check (arrangements <@ array['remote', 'hybrid', 'office']),
  areas text[] not null default '{}' check (cardinality(areas) <= 20),
  shifts text[] not null default '{}' check (shifts <@ array['day', 'uk_hours', 'us_hours', 'night']),
  other text check (char_length(other) <= 600),
  check ((salary_min_minor is null) = (salary_currency is null)
    and (salary_min_minor is null) = (salary_period is null)
    and (salary_min_minor is null) = (salary_basis is null))
);

alter table public.candidate_profiles
  add check (char_length(headline) <= 160), add check (char_length(summary) <= 1200);
create unique index one_draft on public.candidate_profiles (candidate_id) where status = 'draft';
create unique index company_blocks_once on public.company_blocks (candidate_id, lower(btrim(company_name)));

-- 3. Cost records. No message content. --------------------------------------

create table private.ai_calls (
  id bigint generated always as identity primary key,
  conversation_id uuid references public.conversations (id) on delete set null,
  purpose text not null,
  provider text not null,
  model text not null,
  prompt_version text not null,
  outcome text not null,
  input_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_micros bigint not null default 0,
  duration_ms integer not null,
  created_at timestamptz not null default now()
);
create index on private.ai_calls (created_at);

-- 4. Access -----------------------------------------------------------------

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.cv_texts enable row level security;
alter table public.handoffs enable row level security;
alter table public.profile_items enable row level security;
alter table public.profile_preferences enable row level security;
alter table private.ai_calls enable row level security;

create function private.my_conversation_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.conversations where candidate_id = private.my_candidate_id();
$$;
create function private.is_my_profile(p_profile uuid, p_draft_only boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.candidate_profiles
    where id = p_profile and candidate_id = private.my_candidate_id()
      and (status = 'draft' or not p_draft_only));
$$;
grant execute on function private.my_conversation_id(), private.is_my_profile(uuid, boolean) to authenticated;

grant select on public.conversations, public.cv_texts, public.handoffs,
  public.profile_items, public.profile_preferences to authenticated;
grant select (id, conversation_id, position, author, body, reply_to, created_at) on public.messages to authenticated;
grant update (ready_at) on public.conversations to authenticated;
grant insert (candidate_id, body), update (candidate_id, body), delete on public.cv_texts to authenticated;
grant insert (candidate_id, reason) on public.handoffs to authenticated;
grant insert (candidate_id, body) on public.candidate_private_notes to authenticated;
grant insert (profile_id, kind, body, quote, source), update (body, quote, source), delete
  on public.profile_items to authenticated;
grant insert, update on public.profile_preferences to authenticated;
grant update (headline, summary) on public.candidate_profiles to authenticated;

create policy "own conversation" on public.conversations for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "mark own conversation ready" on public.conversations for update to authenticated
  using (candidate_id = (select private.my_candidate_id()))
  with check (candidate_id = (select private.my_candidate_id()));
create policy "own messages" on public.messages for select to authenticated
  using (conversation_id = (select private.my_conversation_id()));
create policy "own cv text" on public.cv_texts for all to authenticated
  using (candidate_id = (select private.my_candidate_id()))
  with check (candidate_id = (select private.my_candidate_id()));
create policy "read own handoffs" on public.handoffs for select to authenticated
  using (candidate_id = (select private.my_candidate_id()));
create policy "ask for a person" on public.handoffs for insert to authenticated
  with check (candidate_id = (select private.my_candidate_id()));
create policy "add own notes" on public.candidate_private_notes for insert to authenticated
  with check (candidate_id = (select private.my_candidate_id()));
create policy "edit own draft" on public.candidate_profiles for update to authenticated
  using (candidate_id = (select private.my_candidate_id()) and status = 'draft')
  with check (candidate_id = (select private.my_candidate_id()) and status = 'draft');
create policy "read own items" on public.profile_items for select to authenticated
  using (private.is_my_profile(profile_id, false));
create policy "add to own draft" on public.profile_items for insert to authenticated
  with check (private.is_my_profile(profile_id, true));
create policy "change own draft items" on public.profile_items for update to authenticated
  using (private.is_my_profile(profile_id, true)) with check (private.is_my_profile(profile_id, true));
create policy "remove own draft items" on public.profile_items for delete to authenticated
  using (private.is_my_profile(profile_id, true));
create policy "read own preferences" on public.profile_preferences for select to authenticated
  using (private.is_my_profile(profile_id, false));
create policy "add own preferences" on public.profile_preferences for insert to authenticated
  with check (private.is_my_profile(profile_id, true));
create policy "change own preferences" on public.profile_preferences for update to authenticated
  using (private.is_my_profile(profile_id, true)) with check (private.is_my_profile(profile_id, true));

-- 5. Talking ----------------------------------------------------------------

create function public.start_conversation(p_wording text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if public.choose_side('candidate') <> 'candidate' then
    raise exception 'employer account' using errcode = '42501';
  end if;
  perform public.give_consent('store_conversation', p_wording);
  insert into public.conversations (candidate_id) values (private.my_candidate_id())
    on conflict (candidate_id) do nothing;
  select private.my_conversation_id() into v_id;
  return v_id;
end;
$$;

-- Saves a message. Sending the same id and text again changes nothing.
create function public.send_message(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_conversation uuid := private.my_conversation_id();
  v_existing public.messages%rowtype;
begin
  if v_conversation is null then
    raise exception 'no conversation' using errcode = 'P0002';
  end if;
  perform 1 from public.conversations where id = v_conversation for update;
  select * into v_existing from public.messages where id = p_id;
  if found then
    if v_existing.conversation_id = v_conversation and v_existing.author = 'candidate' and v_existing.body = p_body then
      return;
    end if;
    raise exception 'message id already used' using errcode = '23505';
  end if;
  if not exists (select 1 from public.consents
      where user_id = auth.uid() and purpose = 'store_conversation' and withdrawn_at is null) then
    raise exception 'no consent' using errcode = '42501';
  end if;
  if char_length(p_body) > 4000 then
    raise exception 'message too long' using errcode = '22001';
  end if;
  -- One question and answer at a time.
  if exists (select 1 from public.messages m where m.conversation_id = v_conversation and m.author = 'candidate'
      and not exists (select 1 from public.messages r where r.reply_to = m.id)) then
    raise exception 'still answering' using errcode = '55006';
  end if;
  insert into public.messages (id, conversation_id, author, body) values (p_id, v_conversation, 'candidate', p_body);
end;
$$;

-- Lets exactly one server request answer a message. A claim expires if that request dies.
create function public.claim_turn(p_message uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_claim uuid := gen_random_uuid();
begin
  update public.messages m set claim = v_claim, claimed_at = now()
    where m.id = p_message and m.conversation_id = private.my_conversation_id() and m.author = 'candidate'
      and (m.claimed_at is null or m.claimed_at < now() - interval '2 minutes')
      and not exists (select 1 from public.messages r where r.reply_to = m.id);
  return case when found then v_claim end;
end;
$$;

-- Only the server can speak as Sana, and only for the claim it holds.
create function public.save_reply(p_message uuid, p_claim uuid, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.messages (id, conversation_id, author, body, reply_to)
    select gen_random_uuid(), conversation_id, 'agent', p_body, id
    from public.messages where id = p_message and claim = p_claim
    on conflict (reply_to) do nothing;
  return found;
end;
$$;

create function public.release_turn(p_message uuid, p_claim uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages set claim = null, claimed_at = null where id = p_message and claim = p_claim;
$$;

create function public.record_ai_call(p_message uuid, p_purpose text, p_provider text, p_model text,
  p_prompt_version text, p_outcome text, p_input integer, p_cached integer, p_output integer,
  p_cost_micros bigint, p_ms integer) returns void
language sql security definer set search_path = '' as $$
  insert into private.ai_calls (conversation_id, purpose, provider, model, prompt_version, outcome,
    input_tokens, cached_tokens, output_tokens, cost_micros, duration_ms)
  values ((select conversation_id from public.messages where id = p_message), p_purpose, p_provider, p_model,
    p_prompt_version, p_outcome, p_input, p_cached, p_output, p_cost_micros, p_ms);
$$;

create function public.ai_spend_today() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cost_micros), 0)::bigint from private.ai_calls where created_at >= date_trunc('day', now());
$$;

-- Someone talked first, then proved they own an email that already has an account.
-- Moves the conversation there, unless that account already has one of its own.
create function public.adopt_conversation(p_from uuid, p_to uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u join public.candidates c on c.user_id = u.id
      where u.id = p_from and u.is_anonymous)
    or not exists (select 1 from auth.users where id = p_to and not is_anonymous)
    or exists (select 1 from public.accounts where user_id = p_to and side <> 'candidate')
    or exists (select 1 from public.candidates c where c.user_id = p_to and (c.status <> 'onboarding'
      or exists (select 1 from public.conversations v where v.candidate_id = c.id))) then
    return false;
  end if;
  insert into public.accounts (user_id, side) values (p_to, 'candidate') on conflict do nothing;
  delete from public.candidates where user_id = p_to;
  delete from public.consents t where t.user_id = p_to and t.withdrawn_at is null
    and exists (select 1 from public.consents f where f.user_id = p_from and f.purpose = t.purpose and f.withdrawn_at is null);
  update public.consents set user_id = p_to where user_id = p_from;
  update public.candidates set user_id = p_to where user_id = p_from;
  update public.candidate_identity i set email = u.email, updated_at = now()
    from public.candidates c, auth.users u where c.id = i.candidate_id and c.user_id = p_to and u.id = p_to;
  delete from auth.users where id = p_from;
  return true;
end;
$$;

-- 6. Profile ----------------------------------------------------------------

-- The draft being worked on. Changing an approved profile starts a new copy.
create function public.current_draft() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_candidate uuid := private.my_candidate_id();
  v_last public.candidate_profiles%rowtype;
  v_new uuid;
begin
  if v_candidate is null then
    raise exception 'not a candidate' using errcode = '42501';
  end if;
  perform 1 from public.candidates where id = v_candidate for update;
  select * into v_last from public.candidate_profiles where candidate_id = v_candidate order by version desc limit 1;
  if v_last.status = 'draft' then
    return v_last.id;
  end if;
  insert into public.candidate_profiles (candidate_id, version, headline, summary)
    values (v_candidate, coalesce(v_last.version, 0) + 1, v_last.headline, v_last.summary) returning id into v_new;
  insert into public.profile_items (profile_id, kind, body, quote, source)
    select v_new, kind, body, quote, source from public.profile_items where profile_id = v_last.id order by position;
  insert into public.profile_preferences
    select v_new, salary_min_minor, salary_max_minor, salary_currency, salary_period, salary_basis, salary_quote,
      notice_days, arrangements, areas, shifts, other from public.profile_preferences where profile_id = v_last.id;
  insert into public.profile_preferences (profile_id) values (v_new) on conflict do nothing;
  return v_new;
end;
$$;

create function public.approve_profile(p_profile uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_candidate uuid := private.my_candidate_id();
begin
  perform 1 from public.candidates where id = v_candidate for update;
  if not private.is_my_profile(p_profile, true) then
    raise exception 'no draft to approve' using errcode = 'P0002';
  end if;
  if not exists (select 1 from auth.users where id = auth.uid() and not is_anonymous and email is not null) then
    raise exception 'email needed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profile_items where profile_id = p_profile and kind in ('experience', 'skill')) then
    raise exception 'profile is empty' using errcode = 'P0001';
  end if;
  update public.candidate_identity set full_name = btrim(p_name), updated_at = now() where candidate_id = v_candidate;
  update public.candidate_profiles set status = 'approved', approved_at = now() where id = p_profile;
  update public.candidates set status = 'active' where id = v_candidate and status = 'onboarding';
  delete from public.cv_texts where candidate_id = v_candidate;
end;
$$;

create function public.my_access_log() returns table (action text, happened_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select action, created_at from private.access_log where candidate_id = private.my_candidate_id() order by id;
$$;

-- 7. Admin: people who asked for a person -----------------------------------

create function public.admin_handoffs()
returns table (id uuid, reason text, email text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.access_log (actor, candidate_id, action, context)
    select auth.uid(), h.candidate_id, 'admin_read_help_request', jsonb_build_object('handoff_id', h.id)
    from public.handoffs h where h.resolved_at is null;
  return query select h.id, h.reason, i.email, h.created_at
    from public.handoffs h join public.candidate_identity i on i.candidate_id = h.candidate_id
    where h.resolved_at is null order by h.created_at;
end;
$$;

create function public.admin_resolve_handoff(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.handoffs set resolved_at = now() where id = p_id and resolved_at is null;
end;
$$;

grant execute on function public.start_conversation(text), public.send_message(uuid, text),
  public.claim_turn(uuid), public.current_draft(), public.approve_profile(uuid, text),
  public.my_access_log(), public.admin_handoffs(), public.admin_resolve_handoff(uuid)
  to authenticated;
grant execute on function public.save_reply(uuid, uuid, text), public.release_turn(uuid, uuid),
  public.record_ai_call(uuid, text, text, text, text, text, integer, integer, integer, bigint, integer),
  public.ai_spend_today(), public.adopt_conversation(uuid, uuid) to service_role;

-- 8. Clean-up ---------------------------------------------------------------

-- Conversations never saved with an email go after 30 quiet days. CV text goes after 7 days.
create function private.clean_up() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users u where u.is_anonymous and u.created_at < now() - interval '30 days'
    and not exists (select 1 from public.candidates c
      join public.conversations v on v.candidate_id = c.id
      join public.messages m on m.conversation_id = v.id
      where c.user_id = u.id and m.created_at > now() - interval '30 days');
  delete from public.cv_texts where created_at < now() - interval '7 days';
  delete from private.rate_limits where window_start < now() - interval '1 day';
$$;
select cron.schedule('clean-up', '17 21 * * *', 'select private.clean_up()');

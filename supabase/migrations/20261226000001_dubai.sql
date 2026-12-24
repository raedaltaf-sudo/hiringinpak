-- Dubai first: dirhams, full package or basic pay, and the two visa facts a job depends on.

-- Salaries in rupees belonged to the earlier market. A converted figure would be one nobody said.
update public.profile_preferences set salary_min_minor = null, salary_max_minor = null, salary_currency = null,
  salary_period = null, salary_basis = null, salary_quote = null where salary_min_minor is not null;

alter table public.profile_preferences
  drop constraint profile_preferences_salary_currency_check,
  drop constraint profile_preferences_salary_basis_check,
  add constraint profile_preferences_salary_currency_check check (salary_currency in ('AED', 'USD')),
  add constraint profile_preferences_salary_basis_check check (salary_basis in ('total', 'basic', 'unknown')),
  -- Never the kind of visa, which can reveal nationality or marriage.
  add column visa text check (visa in ('needs_sponsor', 'own_visa')),
  add column in_uae boolean;

-- The same as before, with the two new columns copied.
create or replace function public.current_draft() returns uuid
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
      notice_days, arrangements, areas, shifts, other, visa, in_uae from public.profile_preferences where profile_id = v_last.id;
  insert into public.profile_preferences (profile_id) values (v_new) on conflict do nothing;
  return v_new;
end;
$$;

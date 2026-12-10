-- DentistryUSA: two kinds of user account, dentists and patients. Run after 003_dentist_portal.sql.
-- Safe to run again: every step checks what is already there.
--
-- Everyone signs in through Supabase Auth, with an emailed link or a password.
-- What they can do depends on the kind of account, chosen once per email:
--   * dentist: the portal at /account/. Access to a listing still comes from an
--     approved claim or the listing's team (owns_npi), as in 002 and 003.
--   * patient: their own details, their appointments across every dentist,
--     and the dentists they saved. Booking still works without an account; a
--     signed-in patient's bookings are linked to their account.
-- One email is one kind of account. Someone who is both (a dentist who is also
-- a patient somewhere) uses a second email for the other one. Admins stay a
-- separate list (public.admins) and can have either kind.
--
-- Passwords: people can also log in with a password. Supabase may let someone
-- sign up with a password without opening any email (when "Confirm email" is
-- off), so a confirmed email alone no longer proves who someone is:
--   * private.signed_in_email(): the account's email, as Supabase confirmed it.
--     Enough for a patient account and for bookings made from it.
--   * private.verified_email(): the same email, only once it was proven by an
--     emailed link (sign-in link, confirmation link or password reset): this
--     session came from such a link, or it started after an earlier one did
--     (private.email_proofs). Needed to manage a listing (owns_npi) and for a
--     patient account to pick up bookings made before it existed.
--   * A link only proves the email the account had when the link was opened:
--     changing the email (which Supabase applies at once when "Confirm email"
--     is off) needs a new link.
--   * Someone may have put another person's email on an account with a
--     password of their own (by signing up first, or by changing an account's
--     email) before that person ever opened a link. So each time a link proves
--     an email for an account for the first time, any password set before is
--     cleared (unless the link was the sign-up or email-change confirmation
--     itself), and sessions from before the proof are not trusted. The owner
--     then sets their own password.
--
-- As before, signed-in users reach the tables only through functions that
-- check who is asking.

-- ---------------------------------------------------------------- tables

create table if not exists public.accounts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('dentist', 'patient')),
  created_at timestamptz not null default now()
);
comment on table public.accounts is 'One row per signed-in user: a dentist (or office staff) account or a patient account.';

-- The patient's own details, used to fill in the booking form. Optional until
-- they book; the same limits as public.appointments.
create table if not exists public.patients (
  user_id       uuid primary key references public.accounts (user_id) on delete cascade,
  first_name    text not null default '' check (char_length(first_name) <= 60),
  last_name     text not null default '' check (char_length(last_name) <= 60),
  date_of_birth date check (date_of_birth >= date '1900-01-01'),
  phone         text not null default '' check (phone = '' or phone ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$'),
  insurance     text not null default '' check (char_length(insurance) <= 80),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.patients is 'Patient accounts: name, date of birth, phone and insurance carrier, for booking.';

drop trigger if exists patients_touch on public.patients;
create trigger patients_touch before update on public.patients
  for each row execute function private.touch_updated_at();

-- Dentists a patient saved from a profile.
create table if not exists public.saved_dentists (
  user_id  uuid not null references public.patients (user_id) on delete cascade,
  npi      text not null references public.dentists (npi) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, npi)
);

-- The patient account an appointment belongs to (null: booked without one).
alter table public.appointments add column if not exists patient_id uuid
  references public.patients (user_id) on delete set null;
create index if not exists appointments_patient on public.appointments (patient_id, starts_at desc)
  where patient_id is not null;

alter table public.accounts       enable row level security;
alter table public.patients       enable row level security;
alter table public.saved_dentists enable row level security;
revoke all on public.accounts, public.patients, public.saved_dentists from anon, authenticated;

-- Emails a user proved by opening an emailed link. Changing the email needs a new proof.
create table if not exists private.email_proofs (
  user_id   uuid not null references auth.users (id) on delete cascade,
  email     text not null,
  proven_at timestamptz not null default now(),
  primary key (user_id, email)
);

-- When each account's email last changed. A link opened before that proves nothing.
create table if not exists private.email_changes (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  changed_at timestamptz not null
);

-- Not reachable through the API (the private schema is closed); row level
-- security as well, so only the functions here (run as the owner) read or write them.
alter table private.email_proofs  enable row level security;
alter table private.email_changes enable row level security;

create or replace function private.note_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.email_changes (user_id, changed_at) values (new.id, now())
  on conflict (user_id) do update set changed_at = excluded.changed_at;
  return new;
end $$;
revoke all on function private.note_email_change() from public;

drop trigger if exists dusa_email_change on auth.users;
create trigger dusa_email_change after update of email on auth.users
  for each row when (lower(old.email) is distinct from lower(new.email))
  execute function private.note_email_change();

-- ---------------------------------------------------------------- who is signed in, and how

-- The ways of signing in that open an emailed link (Supabase's "amr" in the token).
create or replace function private.link_methods() returns text[]
language sql immutable set search_path = '' as $$
  select array['otp', 'magiclink', 'email/signup', 'recovery', 'invite', 'email_change']
$$;
revoke all on function private.link_methods() from public;

-- The signed-in user's email, lower case, if Supabase has confirmed it.
create or replace function private.signed_in_email() returns text
language sql stable set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;
revoke all on function private.signed_in_email() from public;

-- How this session signed in: the token's "amr" list of {method, timestamp}.
create or replace function private.session_amr() returns table (method text, at timestamptz)
language sql stable set search_path = '' as $$
  select m ->> 'method', to_timestamp((m ->> 'timestamp')::double precision)
  from jsonb_array_elements(case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
                                 then (select auth.jwt()) -> 'amr' else '[]'::jsonb end) m
  where m ->> 'timestamp' ~ '^[0-9]+(\.[0-9]+)?$'
$$;
revoke all on function private.session_amr() from public;

-- The emailed-link method this session started from, if it did, and only if
-- the link was opened after the account's email last changed.
create or replace function private.session_link_method() returns text
language sql stable set search_path = '' as $$
  select a.method from private.session_amr() a
  where a.method = any (private.link_methods())
    and a.at >= date_trunc('second', coalesce((select c.changed_at from private.email_changes c
                                                where c.user_id = (select auth.uid())), '-infinity'))
  order by a.at desc limit 1
$$;
revoke all on function private.session_link_method() from public;

-- When this session signed in.
create or replace function private.session_started() returns timestamptz
language sql stable set search_path = '' as $$
  select max(a.at) from private.session_amr() a
$$;
revoke all on function private.session_started() from public;

-- As in 002, and only once an emailed link proved the address (a password
-- alone does not): this session came from the link, or began after the proof.
-- Every listing check (owns_npi and the rest) goes through this.
create or replace function private.verified_email() returns text
language sql stable set search_path = '' as $$
  select e.email from (select private.signed_in_email() as email) e
  where e.email is not null
    and (private.session_link_method() is not null
         or exists (select 1 from private.email_proofs p
                    where p.user_id = (select auth.uid()) and p.email = e.email
                      and p.proven_at <= private.session_started()))
$$;
revoke all on function private.verified_email() from public;

-- A session that may use the account: proven (above), or an account no link
-- has proven yet (it sees only what it made itself). Once an emailed link
-- proves the account, sessions from before that are shut out.
create or replace function private.trusted_session() returns boolean
language sql stable set search_path = '' as $$
  select private.signed_in_email() is not null
     and (private.verified_email() is not null
          or not exists (select 1 from private.email_proofs p where p.user_id = (select auth.uid())))
$$;
revoke all on function private.trusted_session() from public;

-- ---------------------------------------------------------------- helpers

-- The signed-in user's kind of account, or null (signed out, or not chosen yet).
create or replace function private.account_kind() returns text
language sql stable set search_path = '' as $$
  select a.kind from public.accounts a where a.user_id = (select auth.uid())
$$;
revoke all on function private.account_kind() from public;

-- Whether an email manages a listing, or has a claim waiting for review.
-- Such an email is a dentist's, and cannot be a patient account.
create or replace function private.is_listing_email(p_email text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.claims c
                 where lower(c.email) = lower(p_email) and c.status in ('pending', 'approved'))
      or exists (select 1 from public.listing_team t where t.email = lower(p_email))
$$;
revoke all on function private.is_listing_email(text) from public;

-- Whether an email belongs to a patient account that an emailed link proved
-- (an unproven one may be someone else's sign-up, and must not block a claim).
create or replace function private.is_patient_email(p_email text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from auth.users u
                 join public.accounts a on a.user_id = u.id
                 join private.email_proofs p on p.user_id = u.id and p.email = lower(u.email)
                 where lower(u.email) = lower(p_email) and u.email_confirmed_at is not null
                   and a.kind = 'patient')
$$;
revoke all on function private.is_patient_email(text) from public;

-- As in 003, and never for a patient account.
create or replace function public.owns_npi(p_npi text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.account_kind() is distinct from 'patient'
     and exists (select 1 from public.claims c
                 where c.npi = p_npi and c.status = 'approved'
                   and (lower(c.email) = private.verified_email()
                        or exists (select 1 from public.listing_team t
                                   where t.npi = p_npi and t.email = private.verified_email())))
$$;

create or replace function public.is_listing_owner(p_npi text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.account_kind() is distinct from 'patient'
     and exists (select 1 from public.claims c
                 where c.npi = p_npi and c.status = 'approved' and lower(c.email) = private.verified_email())
$$;

-- ---------------------------------------------------------------- keeping the two kinds apart

-- A claim cannot be approved, and a team member cannot be added, for an email
-- that is a patient account.
create or replace function private.no_patient_listing_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_patient_email(new.email) then
    raise exception 'That email is a patient account on DentistryUSA. Please use a different email for the practice.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.no_patient_listing_email() from public;

drop trigger if exists claims_not_patient on public.claims;
create trigger claims_not_patient before insert or update of status, email on public.claims
  for each row when (new.status = 'approved')
  execute function private.no_patient_listing_email();

drop trigger if exists listing_team_not_patient on public.listing_team;
create trigger listing_team_not_patient before insert or update of email on public.listing_team
  for each row execute function private.no_patient_listing_email();

-- A booking made by a signed-in patient with their own email belongs to their
-- account (also when they book for a child or someone else under that email).
create or replace function private.link_appointment_to_patient() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.patient_id is null and private.account_kind() = 'patient' and private.trusted_session()
     and lower(new.email) = private.signed_in_email() then
    new.patient_id := (select auth.uid());
  end if;
  return new;
end $$;
revoke all on function private.link_appointment_to_patient() from public;

drop trigger if exists appointments_link_patient on public.appointments;
create trigger appointments_link_patient before insert on public.appointments
  for each row execute function private.link_appointment_to_patient();

-- ---------------------------------------------------------------- anyone signed in

-- Who is signed in and what kind of account they have. Pages use it to send
-- people to the right place: kind null means "choose dentist or patient".
create or replace function public.my_user() returns json
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null then json_build_object('signed_in', false)
  else json_build_object(
    'signed_in', true,
    'email', (select lower(u.email) from auth.users u where u.id = (select auth.uid())),
    'email_confirmed', private.signed_in_email() is not null,
    'email_proven', private.verified_email() is not null,
    'trusted', private.trusted_session(),   -- false: this session is from before the email was proven; log in again
    'kind', private.account_kind(),
    'is_admin', public.is_admin(),
    'listing_email', coalesce(private.is_listing_email(private.signed_in_email()), false))
  end
$$;

-- Choose the kind of account, once. Choosing the kind already held does nothing.
-- A patient account picks up earlier bookings made with the same email once an
-- emailed link has proven it (now, or later through remember_email_proof).
create or replace function public.choose_account(p_kind text) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text := private.signed_in_email();
  v_kind  text := private.account_kind();
begin
  if v_uid is null or v_email is null or not private.trusted_session() then
    raise exception 'Please log in again.' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('dentist', 'patient') then
    raise exception 'Please choose a dentist or a patient account.' using errcode = 'P0001';
  end if;
  if v_kind is not null then
    if v_kind <> p_kind then
      raise exception 'This email already has a % account. Please sign in with a different email for a % account.',
        v_kind, p_kind using errcode = 'P0001';
    end if;
    return public.my_user();
  end if;
  if p_kind = 'patient' and private.is_listing_email(v_email) then
    raise exception 'This email manages a listing or has a claim waiting, so it is a dentist account. Please use a different email as a patient.'
      using errcode = 'P0001';
  end if;

  -- Save an emailed-link proof first (it may also clear a password set before it).
  perform public.remember_email_proof();
  if private.account_kind() is not null then
    return public.my_user();
  end if;
  insert into public.accounts (user_id, kind) values (v_uid, p_kind);

  if p_kind = 'patient' then
    insert into public.patients (user_id) values (v_uid);
    perform private.claim_past_bookings();
  end if;
  return public.my_user();
end $$;

-- For a patient whose email is proven: link bookings made with that email
-- before (or without) the account, and fill in empty details from the latest
-- one they made for themselves.
create or replace function private.claim_past_bookings() returns int
language plpgsql volatile set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text := private.verified_email();
  v_last  public.appointments%rowtype;
  v_n     int;
begin
  if v_email is null or private.account_kind() is distinct from 'patient' then
    return 0;
  end if;
  update public.appointments a set patient_id = v_uid
  where lower(a.email) = v_email and a.patient_id is null;
  get diagnostics v_n = row_count;
  select * into v_last from public.appointments a
  where lower(a.email) = v_email and a.booked_for = 'self'
  order by a.created_at desc limit 1;
  if v_last.id is not null then
    update public.patients p
    set first_name = v_last.first_name, last_name = v_last.last_name,
        date_of_birth = v_last.date_of_birth, phone = v_last.phone
    where p.user_id = v_uid and p.first_name = '' and p.last_name = '' and p.date_of_birth is null and p.phone = '';
  end if;
  return v_n;
end $$;
revoke all on function private.claim_past_bookings() from public;

-- Called by the pages after every sign-in. When this session came from an
-- emailed link, remember that the email is proven, so a later password log-in
-- keeps access to the listing; a patient account then picks up past bookings.
-- A new proof clears a password set before it (see the top).
-- password_cleared tells the page to say so.
drop function if exists public.remember_email_proof();
create function public.remember_email_proof() returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_email   text := private.signed_in_email();
  v_method  text := private.session_link_method();
  v_cleared boolean := false;
begin
  if v_email is not null and v_method is not null
     and not exists (select 1 from private.email_proofs p where p.user_id = v_uid and p.email = v_email) then
    -- New proof of this email for this account. Unless the link was the
    -- confirmation of a sign-up or of an email change (which only the inbox's
    -- owner can complete), whoever set the password may not be the owner.
    if v_method not in ('email/signup', 'email_change') then
      update auth.users u set encrypted_password = null
      where u.id = v_uid and coalesce(u.encrypted_password, '') <> '';
      v_cleared := found;
      -- A patient account on a dentist's email was set up before the owner proved it.
      if private.account_kind() = 'patient' and private.is_listing_email(v_email) then
        delete from public.accounts a where a.user_id = v_uid;
      end if;
    end if;
    insert into private.email_proofs (user_id, email) values (v_uid, v_email);
  end if;
  perform private.claim_past_bookings();
  return json_build_object('proven', private.verified_email() is not null, 'password_cleared', v_cleared);
end $$;

-- ---------------------------------------------------------------- the dentist portal

-- As in 003, and it also opens for a dentist who logged in with a password
-- and has not opened an emailed link yet. They see no listings or claims
-- until the email is proven; needs_proof says there is something waiting
-- for them (a claim or a team invite), so the page asks them to confirm.
create or replace function public.portal_listings() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  v_email  text := private.signed_in_email();
  v_proven text := private.verified_email();   -- null until an emailed link proved it
begin
  if v_email is null or not private.trusted_session() then
    raise exception 'Please sign in again.' using errcode = 'P0001';
  end if;
  return json_build_object(
    'email', v_email,
    'needs_proof', v_proven is null and private.is_listing_email(v_email),
    'pending', (select coalesce(json_agg(json_build_object('npi', c.npi, 'dentist', d.name, 'city', d.city, 'url', d.url,
                                                           'created_at', c.created_at) order by c.created_at desc), '[]'::json)
                from public.claims c join public.dentists d on d.npi = c.npi
                where lower(c.email) = v_proven and c.status = 'pending'),
    'listings', (select coalesce(json_agg(json_build_object('npi', d.npi, 'dentist', d.name, 'credential', d.credential,
                                                            'specialty', d.specialty, 'city', d.city, 'url', d.url,
                                                            'role', x.role, 'photo_path', lp.photo_path)
                                          order by d.name), '[]'::json)
                 from (select c.npi, case when lower(c.email) = v_proven then 'owner' else 'team' end as role
                       from public.claims c
                       where c.status = 'approved' and private.account_kind() is distinct from 'patient'
                         and (lower(c.email) = v_proven
                              or exists (select 1 from public.listing_team t where t.npi = c.npi and t.email = v_proven))) x
                 join public.dentists d on d.npi = x.npi
                 left join public.listing_profiles lp on lp.npi = x.npi));
end $$;

-- ---------------------------------------------------------------- patient accounts

create or replace function private.require_patient() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not private.trusted_session() or private.account_kind() is distinct from 'patient' then
    raise exception 'Please log in to your patient account.' using errcode = 'P0001';
  end if;
  return (select auth.uid());
end $$;
revoke all on function private.require_patient() from public;

-- What the patient's account page shows: their details, their appointments
-- (each with its private link, so /appointment/#<token> moves or cancels it),
-- and their saved dentists.
create or replace function public.my_patient() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_patient();
begin
  return (select json_build_object(
    'email', private.signed_in_email(), 'now', now(),
    'profile', json_build_object('first_name', p.first_name, 'last_name', p.last_name,
                                 'date_of_birth', p.date_of_birth, 'phone', p.phone, 'insurance', p.insurance),
    'appointments', (select coalesce(json_agg(row_to_json(x) order by x.starts_at desc), '[]'::json)
      from (select a.id, a.cancel_token as token, a.npi, a.starts_at,
                   (extract(epoch from a.ends_at - a.starts_at) / 60)::int as minutes,
                   coalesce(pr.timezone, 'America/New_York') as timezone,
                   a.status, a.cancelled_by, a.reason, a.patient_type, a.booked_for,
                   a.first_name, a.last_name, a.attendance,
                   a.status = 'booked' and a.starts_at > now() as can_change,
                   a.status = 'booked' and a.starts_at <= now() and a.starts_at > now() - interval '90 days'
                     and a.attendance is distinct from 'no_show' and r.id is null as can_review,
                   r.rating,
                   d.name || case when d.credential <> '' then ', ' || d.credential else '' end as dentist,
                   d.specialty, d.phone, d.address, d.city, d.url
            from public.appointments a
            join public.dentists d on d.npi = a.npi
            left join public.practices pr on pr.npi = a.npi
            left join public.reviews r on r.appointment_id = a.id
            where a.patient_id = v_uid
            order by a.starts_at desc
            limit 500) x),
    'saved', (select coalesce(json_agg(json_build_object(
                'npi', d.npi,
                'dentist', d.name || case when d.credential <> '' then ', ' || d.credential else '' end,
                'specialty', d.specialty, 'city', d.city, 'phone', d.phone, 'url', d.url,
                'books_online', coalesce(pr.booking_enabled, false)
                                and exists (select 1 from public.claims c where c.npi = d.npi and c.status = 'approved'),
                'saved_at', s.saved_at) order by s.saved_at desc), '[]'::json)
              from public.saved_dentists s
              join public.dentists d on d.npi = s.npi
              left join public.practices pr on pr.npi = s.npi
              where s.user_id = v_uid))
  from public.patients p where p.user_id = v_uid);
end $$;

create or replace function public.save_patient_profile(p_first_name text, p_last_name text, p_dob date,
                                                       p_phone text, p_insurance text default '')
returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_patient();
  v_first text := btrim(coalesce(p_first_name, ''));
  v_last  text := btrim(coalesce(p_last_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ins   text := btrim(coalesce(p_insurance, ''));
begin
  if char_length(v_first) > 60 or char_length(v_last) > 60 then
    raise exception 'First and last name can be up to 60 characters each.' using errcode = 'P0001';
  end if;
  if p_dob is not null and (p_dob < date '1900-01-01' or p_dob > current_date) then
    raise exception 'Please enter a valid date of birth.' using errcode = 'P0001';
  end if;
  if char_length(v_phone) = 11 and left(v_phone, 1) = '1' then
    v_phone := substr(v_phone, 2);
  end if;
  if v_phone <> '' and v_phone !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' then
    raise exception 'Please enter a 10-digit US phone number.' using errcode = 'P0001';
  end if;
  if char_length(v_ins) > 80 then
    raise exception 'The insurance name can be up to 80 characters.' using errcode = 'P0001';
  end if;
  update public.patients
  set first_name = v_first, last_name = v_last, date_of_birth = p_dob, phone = v_phone, insurance = v_ins
  where user_id = v_uid;
  return public.my_patient();
end $$;

-- Save or unsave a dentist. Up to 100 saved.
create or replace function public.save_dentist(p_npi text, p_saved boolean default true) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_patient();
begin
  if not coalesce(p_saved, true) then
    delete from public.saved_dentists s where s.user_id = v_uid and s.npi = p_npi;
    return false;
  end if;
  if not exists (select 1 from public.dentists d where d.npi = p_npi) then
    raise exception 'We could not find that dentist.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.saved_dentists s where s.user_id = v_uid) >= 100 then
    raise exception 'You can save up to 100 dentists.' using errcode = 'P0001';
  end if;
  insert into public.saved_dentists (user_id, npi) values (v_uid, p_npi) on conflict do nothing;
  return true;
end $$;

-- Close the patient account: their details and saved dentists are deleted.
-- Their appointments stay with the practices (as for any booking) but are no
-- longer linked to the account. The sign-in itself stays; signing in again
-- can start a new account.
create or replace function public.delete_patient_account() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_patient();
begin
  delete from public.accounts a where a.user_id = v_uid;   -- cascades to patients and saved_dentists
  return true;
end $$;

-- ---------------------------------------------------------------- existing users

-- Until now everyone signed in with an emailed link: their open sessions say so.
-- (proven_at is the session's start, so those sessions stay trusted.)
do $$
begin
  if to_regclass('auth.mfa_amr_claims') is not null and to_regclass('auth.sessions') is not null then
    insert into private.email_proofs (user_id, email, proven_at)
    select u.id, lower(u.email), min(c.created_at)
    from auth.users u
    join auth.sessions s on s.user_id = u.id
    join auth.mfa_amr_claims c on c.session_id = s.id
    where u.email_confirmed_at is not null and c.authentication_method = any (private.link_methods())
    group by u.id, lower(u.email)
    on conflict do nothing;
  end if;
end $$;

-- Everyone who already manages a listing gets a dentist account.
insert into public.accounts (user_id, kind)
select u.id, 'dentist' from auth.users u
where u.email_confirmed_at is not null
  and (exists (select 1 from public.claims c where lower(c.email) = lower(u.email) and c.status = 'approved')
       or exists (select 1 from public.listing_team t where t.email = lower(u.email)))
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------- who may call what

revoke all on function
  public.my_user(), public.choose_account(text), public.remember_email_proof(), public.my_patient(),
  public.save_patient_profile(text, text, date, text, text), public.save_dentist(text, boolean),
  public.delete_patient_account()
  from public, anon, authenticated;

grant execute on function
  public.my_user(), public.choose_account(text), public.remember_email_proof(), public.my_patient(),
  public.save_patient_profile(text, text, date, text, text), public.save_dentist(text, boolean),
  public.delete_patient_account()
  to authenticated;
-- owns_npi and is_listing_owner keep their grants (create or replace does not change them).

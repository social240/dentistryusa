-- DentistryUSA: the dentist portal (/account/). Run after 002_dentist_account.sql.
-- Safe to run again: every step checks what is already there.
--
-- What it adds:
--   * Profile details the dentist writes (photo, about, languages, insurance,
--     services, education, website). They show on the public profile.
--   * Booking rules: new patients on or off, which visit reasons to offer, and
--     time off (no open times while the office is closed).
--   * Front-desk tools: mark a visit completed or a no-show, move an appointment,
--     and a private note on each appointment.
--   * Reviews: a patient can rate a visit that took place, from their private
--     appointment link. The dentist can reply in public and report a review to
--     us; admins can hide it.
--   * Insights: profile views and phone and website clicks per day. A visitor is
--     counted by a salted hash, never by their IP address.
--   * Team: the owner can give office staff (other emails) access to the listing.
-- As in 002, signed-in users reach the tables only through functions that check
-- who is asking.

-- ---------------------------------------------------------------- helpers

-- Today in Florida (the site's days, for counts and limits).
create or replace function private.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/New_York')::date
$$;
revoke all on function private.today() from public;

-- A list from the browser: trimmed, no blanks, no repeats (ignoring case),
-- at most p_max items of at most p_len characters.
create or replace function private.clean_list(p json, p_max int, p_len int, p_what text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  v text[];
begin
  if p is null or json_typeof(p) = 'null' then
    return '{}';
  end if;
  if json_typeof(p) <> 'array' then
    raise exception 'Please check the % list.', p_what using errcode = 'P0001';
  end if;
  select coalesce(array_agg(s.x order by s.i), '{}') into v
  from (select distinct on (lower(btrim(t.e))) btrim(t.e) as x, t.i
        from json_array_elements_text(p) with ordinality as t(e, i)
        where btrim(t.e) <> ''
        order by lower(btrim(t.e)), t.i) s;
  if cardinality(v) > p_max then
    raise exception 'You can list up to % %.', p_max, p_what using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v) y where char_length(y) > p_len) then
    raise exception 'Each item under % can be up to % characters.', p_what, p_len using errcode = 'P0001';
  end if;
  return v;
end $$;
revoke all on function private.clean_list(json, int, int, text) from public;

-- ---------------------------------------------------------------- tables

alter table public.practices add column if not exists accepting_new boolean not null default true;
alter table public.practices add column if not exists reasons text[];   -- null: every reason
alter table public.practices drop constraint if exists practices_reasons_check;
alter table public.practices add constraint practices_reasons_check
  check (reasons is null or (cardinality(reasons) between 1 and 8 and reasons <@ private.visit_reasons()));

alter table public.appointments add column if not exists attendance text;
alter table public.appointments add column if not exists attendance_at timestamptz;
alter table public.appointments add column if not exists practice_note text not null default '';
alter table public.appointments drop constraint if exists appointments_attendance_check;
alter table public.appointments add constraint appointments_attendance_check check (attendance in ('completed', 'no_show'));
alter table public.appointments drop constraint if exists appointments_practice_note_check;
alter table public.appointments add constraint appointments_practice_note_check check (char_length(practice_note) <= 1000);

-- What the dentist writes about the practice. Shown on the public profile.
create table if not exists public.listing_profiles (
  npi           text primary key references public.dentists (npi) on delete cascade,
  photo_path    text check (photo_path ~ '^[0-9]{10}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  practice_name text not null default '' check (char_length(practice_name) <= 120),
  about         text not null default '' check (char_length(about) <= 1500),
  education     text not null default '' check (char_length(education) <= 600),
  languages     text[] not null default '{}' check (cardinality(languages) <= 15),
  insurances    text[] not null default '{}' check (cardinality(insurances) <= 60),
  services      text[] not null default '{}' check (cardinality(services) <= 40),
  website       text not null default '' check (char_length(website) <= 200),
  updated_at    timestamptz not null default now()
);

-- Days or hours the office is closed: no open times then.
create table if not exists public.time_off (
  id         bigint generated always as identity primary key,
  npi        text not null references public.practices (npi) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  label      text not null default '' check (char_length(label) <= 80),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at - starts_at <= interval '120 days')
);
create index if not exists time_off_npi on public.time_off (npi, ends_at);

-- One review per appointment, written from the patient's private link.
create table if not exists public.reviews (
  id             bigint generated always as identity primary key,
  appointment_id bigint not null unique references public.appointments (id) on delete cascade,
  npi            text not null references public.dentists (npi) on delete cascade,
  rating         int not null check (rating between 1 and 5),
  comment        text not null default '' check (char_length(comment) <= 1000),
  author         text not null check (char_length(author) between 1 and 70),   -- first name and last initial
  reply          text not null default '' check (char_length(reply) <= 1000),
  replied_at     timestamptz,
  reported_at    timestamptz,
  hidden         boolean not null default false,
  created_at     timestamptz not null default now()
);
create index if not exists reviews_npi on public.reviews (npi, created_at desc);

-- Profile views and clicks, one row per listing, day, kind and visitor.
create table if not exists public.listing_hits (
  npi     text not null references public.dentists (npi) on delete cascade,
  day     date not null,
  kind    text not null check (kind in ('view', 'call', 'website')),
  visitor text not null,   -- private.client_ip_hash(), or 'unknown'
  primary key (npi, day, kind, visitor)
);

-- Office staff the owner lets in. They sign in with this email, like the owner.
create table if not exists public.listing_team (
  npi      text not null references public.dentists (npi) on delete cascade,
  email    text not null check (char_length(email) <= 254 and email ~ '^[^@[:space:]A-Z]+@[^@[:space:]A-Z]+\.[^@[:space:]A-Z]+$'),
  added_at timestamptz not null default now(),
  primary key (npi, email)
);

alter table public.listing_profiles enable row level security;
alter table public.time_off         enable row level security;
alter table public.reviews          enable row level security;
alter table public.listing_hits     enable row level security;
alter table public.listing_team     enable row level security;
revoke all on public.listing_profiles, public.time_off, public.reviews, public.listing_hits, public.listing_team
  from anon, authenticated;

-- ---------------------------------------------------------------- who owns what

-- The owner (the approved claim's email) or someone on their team, signed in
-- with a confirmed email. Team access ends when the claim does.
create or replace function public.owns_npi(p_npi text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.claims c
                 where c.npi = p_npi and c.status = 'approved'
                   and (lower(c.email) = private.verified_email()
                        or exists (select 1 from public.listing_team t
                                   where t.npi = p_npi and t.email = private.verified_email())))
$$;

-- Only the owner: managing the team.
create or replace function public.is_listing_owner(p_npi text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.claims c
                 where c.npi = p_npi and c.status = 'approved' and lower(c.email) = private.verified_email())
$$;

-- The visit reasons a listing offers online.
create or replace function private.reasons_for(p_npi text) returns text[]
language sql stable set search_path = '' as $$
  select coalesce((select pr.reasons from public.practices pr where pr.npi = p_npi), private.visit_reasons())
$$;
revoke all on function private.reasons_for(text) from public;

-- ---------------------------------------------------------------- open times and booking

-- As in 001, and no times during time off.
create or replace function public.get_open_slots(p_npi text, p_ignore bigint default null)
returns table (starts_at timestamptz, minutes int, timezone text)
language sql stable security definer set search_path = '' as $$
  with p as (
    select pr.npi, pr.slot_minutes, pr.min_notice_hours, pr.days_ahead, pr.timezone
    from public.practices pr
    where pr.npi = p_npi and pr.booking_enabled
      and exists (select 1 from public.claims c where c.npi = pr.npi and c.status = 'approved')
  ),
  days as (
    select p.*, (now() at time zone p.timezone)::date + g as d
    from p, generate_series(0, p.days_ahead) as g
  ),
  slots as (
    select days.npi, days.slot_minutes, days.min_notice_hours, days.timezone,
           (t at time zone days.timezone) as s
    from days
    join public.weekly_hours h on h.npi = days.npi and h.weekday = extract(dow from days.d)::int
    cross join lateral generate_series(days.d + h.start_time,
                                       days.d + h.end_time - make_interval(mins => days.slot_minutes),
                                       make_interval(mins => days.slot_minutes)) as t
  )
  select sl.s, sl.slot_minutes, sl.timezone
  from slots sl
  where sl.s >= now() + make_interval(hours => sl.min_notice_hours)
    and not exists (
      select 1 from public.appointments a
      where a.npi = sl.npi and a.status = 'booked' and a.id is distinct from p_ignore
        and tstzrange(a.starts_at, a.ends_at) && tstzrange(sl.s, sl.s + make_interval(mins => sl.slot_minutes)))
    and not exists (
      select 1 from public.time_off o
      where o.npi = sl.npi
        and tstzrange(o.starts_at, o.ends_at) && tstzrange(sl.s, sl.s + make_interval(mins => sl.slot_minutes)))
  order by sl.s
$$;

-- As in 002, plus the reasons offered and whether new patients can book.
create or replace function public.booking_slots(p_npi text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'claimed', exists (select 1 from public.claims c where c.npi = p_npi and c.status = 'approved'),
    'enabled', coalesce((select pr.booking_enabled
                                and exists (select 1 from public.claims c where c.npi = pr.npi and c.status = 'approved')
                         from public.practices pr where pr.npi = p_npi), false),
    'timezone', coalesce((select pr.timezone from public.practices pr where pr.npi = p_npi), 'America/New_York'),
    'minutes', (select pr.slot_minutes from public.practices pr where pr.npi = p_npi),
    'days_ahead', (select pr.days_ahead from public.practices pr where pr.npi = p_npi),
    'reasons', private.reasons_for(p_npi),
    'accepting_new', coalesce((select pr.accepting_new from public.practices pr where pr.npi = p_npi), true),
    'slots', coalesce((select json_agg(o.starts_at order by o.starts_at) from public.get_open_slots(p_npi) o), '[]'::json))
$$;

-- As in 001, and the reason must be one the listing offers, and a new patient
-- can book only while the listing takes new patients.
create or replace function public.book_appointment(
  p_npi text, p_starts_at timestamptz, p_reason text, p_patient_type text,
  p_first_name text, p_last_name text, p_dob date, p_phone text, p_email text,
  p_booked_for text default 'self', p_note text default '')
returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_minutes int;
  v_tz      text;
  v_id      bigint;
  v_token   uuid;
  v_first   text := btrim(coalesce(p_first_name, ''));
  v_last    text := btrim(coalesce(p_last_name, ''));
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_phone   text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_note    text := btrim(coalesce(p_note, ''));
  v_iphash  text := private.client_ip_hash();
begin
  if p_reason is null or not (p_reason = any (private.visit_reasons())) then
    raise exception 'Please choose a reason for the visit.' using errcode = 'P0001';
  end if;
  if not (p_reason = any (private.reasons_for(p_npi))) then
    raise exception 'This dentist does not take online bookings for that reason. Please choose another one or call the office.' using errcode = 'P0001';
  end if;
  if p_patient_type is null or p_patient_type not in ('new', 'existing') then
    raise exception 'Please say whether you have visited this dentist before.' using errcode = 'P0001';
  end if;
  if p_patient_type = 'new' and not coalesce((select pr.accepting_new from public.practices pr where pr.npi = p_npi), true) then
    raise exception 'This dentist is not taking new patients online right now. Please call the office.' using errcode = 'P0001';
  end if;
  if char_length(v_first) not between 1 and 60 or char_length(v_last) not between 1 and 60 then
    raise exception 'Please enter the patient''s first and last name.' using errcode = 'P0001';
  end if;
  if p_dob is null or p_dob < date '1900-01-01' or p_dob > current_date then
    raise exception 'Please enter a valid date of birth.' using errcode = 'P0001';
  end if;
  if char_length(v_phone) = 11 and left(v_phone, 1) = '1' then
    v_phone := substr(v_phone, 2);
  end if;
  if v_phone !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' then
    raise exception 'Please enter a 10-digit US phone number.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 100 then
    raise exception 'The note can be up to 100 characters.' using errcode = 'P0001';
  end if;

  select o.minutes, o.timezone into v_minutes, v_tz
  from public.get_open_slots(p_npi) o where o.starts_at = p_starts_at;
  if v_minutes is null then
    raise exception 'That time is no longer available. Please pick another one.' using errcode = 'P0001', hint = 'slot_unavailable';
  end if;

  -- Limits that keep one person from filling a calendar.
  if exists (select 1 from public.appointments a
             where a.npi = p_npi and lower(a.email) = v_email and a.status = 'booked' and a.starts_at > now()
               and lower(a.first_name) = lower(v_first) and a.date_of_birth = p_dob) then
    raise exception 'This patient already has an upcoming appointment with this dentist.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.appointments a
      where lower(a.email) = v_email and a.status = 'booked' and a.starts_at > now()) >= 5 then
    raise exception 'This email already has 5 upcoming appointments.' using errcode = 'P0001';
  end if;
  if v_iphash is not null and (select count(*) from public.appointments a
      where a.ip_hash = v_iphash and a.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many bookings from this connection. Please try again later.' using errcode = 'P0001';
  end if;

  insert into public.appointments (npi, starts_at, ends_at, reason, patient_type, booked_for,
                                   first_name, last_name, date_of_birth, phone, email, note, ip_hash)
  values (p_npi, p_starts_at, p_starts_at + make_interval(mins => v_minutes), p_reason, p_patient_type,
          case when p_booked_for = 'someone_else' then 'someone_else' else 'self' end,
          v_first, v_last, p_dob, v_phone, v_email, v_note, v_iphash)
  returning id, cancel_token into v_id, v_token;

  return json_build_object('id', v_id, 'token', v_token, 'starts_at', p_starts_at,
                           'minutes', v_minutes, 'timezone', v_tz);
exception
  when exclusion_violation then
    raise exception 'That time was just taken. Please pick another one.' using errcode = 'P0001', hint = 'slot_unavailable';
end $$;

-- ---------------------------------------------------------------- the patient's link: reviews

-- As in 001, plus whether the visit can be reviewed and the review itself.
create or replace function public.get_appointment(p_token uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'npi', a.npi, 'status', a.status, 'starts_at', a.starts_at,
    'minutes', (extract(epoch from a.ends_at - a.starts_at) / 60)::int,
    'timezone', coalesce(pr.timezone, 'America/New_York'),
    'first_name', a.first_name, 'reason', a.reason, 'patient_type', a.patient_type,
    'cancelled_by', a.cancelled_by,
    'can_change', a.status = 'booked' and a.starts_at > now(),
    'attendance', a.attendance,
    'can_review', a.status = 'booked' and a.starts_at <= now() and a.starts_at > now() - interval '90 days'
                  and a.attendance is distinct from 'no_show' and r.id is null,
    'review', case when r.id is null then null
                   else json_build_object('rating', r.rating, 'comment', r.comment, 'reply', r.reply,
                                          'hidden', r.hidden, 'created_at', r.created_at) end,
    'dentist', d.name || case when d.credential <> '' then ', ' || d.credential else '' end,
    'phone', d.phone, 'address', d.address, 'city', d.city, 'url', d.url)
  from public.appointments a
  join public.dentists d on d.npi = a.npi
  left join public.practices pr on pr.npi = a.npi
  left join public.reviews r on r.appointment_id = a.id
  where a.cancel_token = p_token
$$;

create or replace function public.submit_review(p_token uuid, p_rating int, p_comment text default '') returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id      bigint;
  v_npi     text;
  v_first   text;
  v_last    text;
  v_comment text := btrim(coalesce(p_comment, ''));
begin
  select a.id, a.npi, a.first_name, a.last_name into v_id, v_npi, v_first, v_last
  from public.appointments a
  where a.cancel_token = p_token and a.status = 'booked' and a.starts_at <= now()
    and a.attendance is distinct from 'no_show';
  if v_id is null then
    raise exception 'You can review a visit after it has taken place.' using errcode = 'P0001';
  end if;
  if (select a.starts_at from public.appointments a where a.id = v_id) < now() - interval '90 days' then
    raise exception 'Reviews can be written up to 90 days after the visit.' using errcode = 'P0001';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Please choose from 1 to 5 stars.' using errcode = 'P0001';
  end if;
  if char_length(v_comment) > 1000 then
    raise exception 'Your review can be up to 1,000 characters.' using errcode = 'P0001';
  end if;
  insert into public.reviews (appointment_id, npi, rating, comment, author)
  values (v_id, v_npi, p_rating, v_comment, left(v_first, 60) || ' ' || upper(left(v_last, 1)) || '.');
  return public.get_appointment(p_token);
exception
  when unique_violation then
    raise exception 'You have already reviewed this visit.' using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------- the public profile

-- What the dentist wrote, the rating and the latest reviews, for a claimed
-- listing (null otherwise). p_track: count this as a profile view.
create or replace function public.profile_view(p_npi text, p_track boolean default false) returns json
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.claims c where c.npi = p_npi and c.status = 'approved') then
    return null;
  end if;
  if coalesce(p_track, false) then
    insert into public.listing_hits (npi, day, kind, visitor)
    values (p_npi, private.today(), 'view', coalesce(private.client_ip_hash(), 'unknown'))
    on conflict do nothing;
    delete from public.listing_hits h where h.npi = p_npi and h.day < private.today() - 400;
  end if;
  return (select json_build_object(
    'photo_path', lp.photo_path, 'practice_name', coalesce(lp.practice_name, ''),
    'about', coalesce(lp.about, ''), 'education', coalesce(lp.education, ''),
    'languages', coalesce(lp.languages, '{}'), 'insurances', coalesce(lp.insurances, '{}'),
    'services', coalesce(lp.services, '{}'), 'website', coalesce(lp.website, ''),
    'accepting_new', coalesce((select pr.accepting_new from public.practices pr where pr.npi = p_npi), true),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.npi = p_npi and not r.hidden),
    'review_count', (select count(*) from public.reviews r where r.npi = p_npi and not r.hidden),
    'reviews', (select coalesce(json_agg(json_build_object('rating', x.rating, 'comment', x.comment, 'author', x.author,
                                                           'reply', x.reply, 'created_at', x.created_at)
                                         order by x.created_at desc), '[]'::json)
                from (select r.* from public.reviews r where r.npi = p_npi and not r.hidden
                      order by r.created_at desc limit 10) x))
    from (select 1) one
    left join public.listing_profiles lp on lp.npi = p_npi);
end $$;

-- A click on the phone number or website of a claimed listing.
create or replace function public.track_click(p_npi text, p_kind text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_kind not in ('call', 'website')
     or not exists (select 1 from public.claims c where c.npi = p_npi and c.status = 'approved') then
    return false;
  end if;
  insert into public.listing_hits (npi, day, kind, visitor)
  values (p_npi, private.today(), p_kind, coalesce(private.client_ip_hash(), 'unknown'))
  on conflict do nothing;
  return true;
end $$;

-- ---------------------------------------------------------------- the portal (signed in)

-- Every listing the signed-in user can manage, and their claims still waiting.
create or replace function public.portal_listings() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  v_email text := private.verified_email();
begin
  if v_email is null then
    raise exception 'Please sign in again.' using errcode = 'P0001';
  end if;
  return json_build_object(
    'email', v_email,
    'pending', (select coalesce(json_agg(json_build_object('npi', c.npi, 'dentist', d.name, 'city', d.city, 'url', d.url,
                                                           'created_at', c.created_at) order by c.created_at desc), '[]'::json)
                from public.claims c join public.dentists d on d.npi = c.npi
                where lower(c.email) = v_email and c.status = 'pending'),
    'listings', (select coalesce(json_agg(json_build_object('npi', d.npi, 'dentist', d.name, 'credential', d.credential,
                                                            'specialty', d.specialty, 'city', d.city, 'url', d.url,
                                                            'role', x.role, 'photo_path', lp.photo_path)
                                          order by d.name), '[]'::json)
                 from (select c.npi, case when lower(c.email) = v_email then 'owner' else 'team' end as role
                       from public.claims c
                       where c.status = 'approved'
                         and (lower(c.email) = v_email
                              or exists (select 1 from public.listing_team t where t.npi = c.npi and t.email = v_email))) x
                 join public.dentists d on d.npi = x.npi
                 left join public.listing_profiles lp on lp.npi = x.npi));
end $$;

-- Everything the portal shows for one listing.
create or replace function public.portal_data(p_npi text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_npi(p_npi) then
    raise exception 'You do not have access to this listing.' using errcode = 'P0001';
  end if;
  return (select json_build_object(
    'npi', d.npi, 'dentist', d.name, 'credential', d.credential, 'specialty', d.specialty, 'city', d.city,
    'address', d.address, 'phone', d.phone, 'url', d.url, 'now', now(), 'today', private.today(),
    'role', case when public.is_listing_owner(p_npi) then 'owner' else 'team' end,
    'owner_email', (select lower(c.email) from public.claims c where c.npi = p_npi and c.status = 'approved'),
    'settings', json_build_object(
      'booking_enabled', coalesce(pr.booking_enabled, false), 'slot_minutes', coalesce(pr.slot_minutes, 30),
      'min_notice_hours', coalesce(pr.min_notice_hours, 2), 'days_ahead', coalesce(pr.days_ahead, 28),
      'timezone', coalesce(pr.timezone, 'America/New_York'), 'accepting_new', coalesce(pr.accepting_new, true),
      'reasons', private.reasons_for(p_npi), 'all_reasons', private.visit_reasons()),
    'hours', (select coalesce(json_agg(json_build_object('weekday', h.weekday, 'start', to_char(h.start_time, 'HH24:MI'),
                                                         'end', to_char(h.end_time, 'HH24:MI'))
                                       order by h.weekday, h.start_time), '[]'::json)
              from public.weekly_hours h where h.npi = p_npi),
    'profile', (select json_build_object('photo_path', lp.photo_path, 'practice_name', lp.practice_name, 'about', lp.about,
                                         'education', lp.education, 'languages', lp.languages, 'insurances', lp.insurances,
                                         'services', lp.services, 'website', lp.website, 'updated_at', lp.updated_at)
                from public.listing_profiles lp where lp.npi = p_npi),
    'time_off', (select coalesce(json_agg(json_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
                                                            'label', o.label) order by o.starts_at), '[]'::json)
                 from public.time_off o where o.npi = p_npi and o.ends_at > now() - interval '60 days'),
    'appointments', (select coalesce(json_agg(row_to_json(a) order by a.starts_at), '[]'::json)
                     from (select ap.id, ap.starts_at, (extract(epoch from ap.ends_at - ap.starts_at) / 60)::int as minutes,
                                  ap.status, ap.cancelled_by, ap.reason, ap.patient_type, ap.booked_for,
                                  ap.first_name, ap.last_name, ap.date_of_birth, ap.phone, ap.email, ap.note,
                                  ap.practice_note, ap.attendance, ap.created_at, ap.rescheduled_at, ap.cancelled_at,
                                  (select r.rating from public.reviews r where r.appointment_id = ap.id) as rating
                           from public.appointments ap
                           where ap.npi = p_npi and ap.starts_at > now() - interval '400 days'
                           order by ap.starts_at desc
                           limit 3000) a),
    'reviews', (select coalesce(json_agg(json_build_object('id', r.id, 'rating', r.rating, 'comment', r.comment,
                                                           'author', r.author, 'reply', r.reply, 'replied_at', r.replied_at,
                                                           'hidden', r.hidden, 'reported', r.reported_at is not null,
                                                           'created_at', r.created_at, 'appointment_id', r.appointment_id)
                                         order by r.created_at desc), '[]'::json)
                from public.reviews r where r.npi = p_npi),
    'stats', (select coalesce(json_agg(json_build_object('day', s.day, 'kind', s.kind, 'n', s.n) order by s.day), '[]'::json)
              from (select h.day, h.kind, count(*) as n from public.listing_hits h
                    where h.npi = p_npi and h.day > private.today() - 180
                    group by h.day, h.kind) s),
    'team', (select coalesce(json_agg(json_build_object('email', t.email, 'added_at', t.added_at) order by t.added_at), '[]'::json)
             from public.listing_team t where t.npi = p_npi))
  from public.dentists d
  left join public.practices pr on pr.npi = d.npi
  where d.npi = p_npi);
end $$;

-- Booking settings, hours, new patients and visit reasons, saved together.
-- save_practice (002) checks ownership and the settings, and saves the hours.
create or replace function public.save_availability(p_npi text, p_enabled boolean, p_slot_minutes int, p_min_notice_hours int,
                                                    p_days_ahead int, p_timezone text, p_hours json,
                                                    p_accepting_new boolean, p_reasons text[]) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_all     text[] := private.visit_reasons();
  v_reasons text[];
begin
  perform public.save_practice(p_npi, p_enabled, p_slot_minutes, p_min_notice_hours, p_days_ahead, p_timezone, p_hours);
  if exists (select 1 from unnest(coalesce(p_reasons, '{}')) r where not (r = any (v_all))) then
    raise exception 'Please choose visit reasons from the list.' using errcode = 'P0001';
  end if;
  select array_agg(r order by array_position(v_all, r)) into v_reasons
  from (select distinct unnest(coalesce(p_reasons, '{}')) as r) x;
  if v_reasons is null then
    raise exception 'Choose at least one visit reason patients can book online.' using errcode = 'P0001';
  end if;
  update public.practices
     set accepting_new = coalesce(p_accepting_new, true),
         reasons = case when cardinality(v_reasons) = cardinality(v_all) then null else v_reasons end
   where npi = p_npi;
  return json_build_object('npi', p_npi, 'booking_enabled', coalesce(p_enabled, false));
end $$;

-- The public profile details. p_profile: {photo_path, practice_name, about,
-- education, languages[], insurances[], services[], website}
create or replace function public.save_profile(p_npi text, p_profile json) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_photo text := nullif(btrim(coalesce(p_profile ->> 'photo_path', '')), '');
  v_name  text := btrim(coalesce(p_profile ->> 'practice_name', ''));
  v_about text := btrim(coalesce(p_profile ->> 'about', ''));
  v_edu   text := btrim(coalesce(p_profile ->> 'education', ''));
  v_site  text := btrim(coalesce(p_profile ->> 'website', ''));
  v_lang  text[];
  v_ins   text[];
  v_srv   text[];
begin
  if not public.owns_npi(p_npi) then
    raise exception 'You can only change a listing you manage.' using errcode = 'P0001';
  end if;
  if char_length(v_name) > 120 then
    raise exception 'The practice name can be up to 120 characters.' using errcode = 'P0001';
  end if;
  if char_length(v_about) > 1500 then
    raise exception 'The About text can be up to 1,500 characters.' using errcode = 'P0001';
  end if;
  if char_length(v_edu) > 600 then
    raise exception 'Education and training can be up to 600 characters.' using errcode = 'P0001';
  end if;
  v_lang := private.clean_list(p_profile -> 'languages', 15, 40, 'languages');
  v_ins  := private.clean_list(p_profile -> 'insurances', 60, 80, 'insurance plans');
  v_srv  := private.clean_list(p_profile -> 'services', 40, 60, 'services');
  if v_site <> '' then
    if v_site !~* '^https?://' then
      v_site := 'https://' || v_site;
    end if;
    if char_length(v_site) > 200 or v_site !~* '^https?://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(:[0-9]{1,5})?(/[^[:space:]]*)?$' then
      raise exception 'Please enter a website address like www.yourpractice.com.' using errcode = 'P0001';
    end if;
  end if;
  if v_photo is not null and (v_photo !~ ('^' || p_npi || '/[0-9a-f-]{36}\.(jpg|png|webp)$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'listing-photos' and o.name = v_photo)) then
    raise exception 'The photo did not upload. Please try again.' using errcode = 'P0001';
  end if;
  insert into public.listing_profiles (npi, photo_path, practice_name, about, education, languages, insurances, services, website, updated_at)
  values (p_npi, v_photo, v_name, v_about, v_edu, v_lang, v_ins, v_srv, v_site, now())
  on conflict (npi) do update
    set photo_path = excluded.photo_path, practice_name = excluded.practice_name, about = excluded.about,
        education = excluded.education, languages = excluded.languages, insurances = excluded.insurances,
        services = excluded.services, website = excluded.website, updated_at = now();
  return json_build_object('npi', p_npi, 'website', v_site);
end $$;

-- Time off, as dates (and optional times) in the practice's time zone. Without a
-- start time it starts at midnight; without an end time it runs to the end of the
-- last day. Booked appointments in that time are not cancelled: the answer says
-- how many there are.
create or replace function public.add_time_off(p_npi text, p_from date, p_from_time time, p_to date, p_to_time time,
                                               p_label text default '') returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
  v_label text := btrim(coalesce(p_label, ''));
  v_id    bigint;
begin
  if not public.owns_npi(p_npi) then
    raise exception 'You can only change a listing you manage.' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null then
    raise exception 'Please choose the first and last day.' using errcode = 'P0001';
  end if;
  if char_length(v_label) > 80 then
    raise exception 'The label can be up to 80 characters.' using errcode = 'P0001';
  end if;
  insert into public.practices (npi) values (p_npi) on conflict (npi) do nothing;
  v_tz := (select pr.timezone from public.practices pr where pr.npi = p_npi);
  v_start := (p_from + coalesce(p_from_time, time '00:00')) at time zone v_tz;
  v_end := case when p_to_time is null then ((p_to + 1) + time '00:00') at time zone v_tz
                else (p_to + p_to_time) at time zone v_tz end;
  if v_end <= v_start then
    raise exception 'The time off must end after it starts.' using errcode = 'P0001';
  end if;
  if v_end <= now() then
    raise exception 'That time has already passed.' using errcode = 'P0001';
  end if;
  if v_end - v_start > interval '120 days' then
    raise exception 'Time off can be up to 120 days at a time.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.time_off o where o.npi = p_npi and o.ends_at > now()) >= 100 then
    raise exception 'You have 100 upcoming time-off entries. Remove some first.' using errcode = 'P0001';
  end if;
  insert into public.time_off (npi, starts_at, ends_at, label) values (p_npi, v_start, v_end, v_label)
  returning id into v_id;
  return json_build_object('id', v_id, 'starts_at', v_start, 'ends_at', v_end,
    'booked', (select count(*) from public.appointments a
               where a.npi = p_npi and a.status = 'booked'
                 and tstzrange(a.starts_at, a.ends_at) && tstzrange(v_start, v_end)));
end $$;

create or replace function public.delete_time_off(p_id bigint) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.time_off o where o.id = p_id and public.owns_npi(o.npi);
  return found;
end $$;

-- Open times to move an appointment to (the appointment's own time counts as free).
create or replace function public.portal_open_slots(p_id bigint) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  v_npi text;
begin
  select a.npi into v_npi from public.appointments a
  where a.id = p_id and a.status = 'booked' and a.starts_at > now() and public.owns_npi(a.npi);
  if v_npi is null then
    raise exception 'This appointment can no longer be moved.' using errcode = 'P0001';
  end if;
  return (select json_build_object(
    'enabled', pr.booking_enabled, 'timezone', pr.timezone, 'days_ahead', pr.days_ahead,
    'slots', coalesce((select json_agg(o.starts_at order by o.starts_at) from public.get_open_slots(v_npi, p_id) o), '[]'::json))
    from public.practices pr where pr.npi = v_npi);
end $$;

create or replace function public.portal_reschedule(p_id bigint, p_new_start timestamptz) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_npi     text;
  v_minutes int;
begin
  select a.npi into v_npi from public.appointments a
  where a.id = p_id and a.status = 'booked' and a.starts_at > now() and public.owns_npi(a.npi);
  if v_npi is null then
    raise exception 'This appointment can no longer be moved.' using errcode = 'P0001';
  end if;
  select o.minutes into v_minutes from public.get_open_slots(v_npi, p_id) o where o.starts_at = p_new_start;
  if v_minutes is null then
    raise exception 'That time is no longer open. Please pick another one.' using errcode = 'P0001', hint = 'slot_unavailable';
  end if;
  update public.appointments
     set starts_at = p_new_start, ends_at = p_new_start + make_interval(mins => v_minutes), rescheduled_at = now()
   where id = p_id;
  return json_build_object('id', p_id, 'starts_at', p_new_start, 'minutes', v_minutes);
exception
  when exclusion_violation then
    raise exception 'That time was just taken. Please pick another one.' using errcode = 'P0001', hint = 'slot_unavailable';
end $$;

-- Completed or no-show (null clears it), from an hour before the visit on.
create or replace function public.portal_set_attendance(p_id bigint, p_attendance text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_attendance is not null and p_attendance not in ('completed', 'no_show') then
    raise exception 'Choose completed or no-show.' using errcode = 'P0001';
  end if;
  update public.appointments a
     set attendance = p_attendance, attendance_at = case when p_attendance is null then null else now() end
   where a.id = p_id and a.status = 'booked' and a.starts_at <= now() + interval '1 hour' and public.owns_npi(a.npi);
  if not found then
    raise exception 'You can mark a visit from an hour before it starts.' using errcode = 'P0001';
  end if;
  return true;
end $$;

-- The office's private note on an appointment. Patients never see it.
create or replace function public.portal_note(p_id bigint, p_note text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if char_length(v_note) > 1000 then
    raise exception 'The note can be up to 1,000 characters.' using errcode = 'P0001';
  end if;
  update public.appointments a set practice_note = v_note where a.id = p_id and public.owns_npi(a.npi);
  return found;
end $$;

-- A public reply to a review (empty removes it).
create or replace function public.portal_reply_review(p_id bigint, p_reply text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reply text := btrim(coalesce(p_reply, ''));
begin
  if char_length(v_reply) > 1000 then
    raise exception 'The reply can be up to 1,000 characters.' using errcode = 'P0001';
  end if;
  update public.reviews r
     set reply = v_reply, replied_at = case when v_reply = '' then null else now() end
   where r.id = p_id and public.owns_npi(r.npi);
  return found;
end $$;

-- Ask DentistryUSA to look at a review. It stays up until an admin hides it.
create or replace function public.portal_report_review(p_id bigint) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.reviews r set reported_at = coalesce(r.reported_at, now())
   where r.id = p_id and public.owns_npi(r.npi);
  return found;
end $$;

-- The owner adds or removes office staff. Anyone on the team can remove themselves.
create or replace function public.add_team_member(p_npi text, p_email text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not public.is_listing_owner(p_npi) then
    raise exception 'Only the listing owner can add people.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  if v_email = private.verified_email() then
    raise exception 'That is your own email. You already have access.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.listing_team t where t.npi = p_npi) >= 10 then
    raise exception 'A listing can have up to 10 team members.' using errcode = 'P0001';
  end if;
  insert into public.listing_team (npi, email) values (p_npi, v_email) on conflict do nothing;
  return true;
end $$;

create or replace function public.remove_team_member(p_npi text, p_email text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not (public.is_listing_owner(p_npi) or (v_email = private.verified_email() and public.owns_npi(p_npi))) then
    raise exception 'Only the listing owner can remove people.' using errcode = 'P0001';
  end if;
  delete from public.listing_team t where t.npi = p_npi and t.email = v_email;
  return found;
end $$;

-- ---------------------------------------------------------------- admins: reviews

-- Reported reviews first, then the newest.
create or replace function public.admin_reviews() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = 'P0001';
  end if;
  return (select coalesce(json_agg(row_to_json(t)), '[]'::json)
          from (select r.id, r.npi, r.rating, r.comment, r.author, r.reply, r.hidden, r.reported_at, r.created_at,
                       d.name as dentist, d.city, d.url
                from public.reviews r join public.dentists d on d.npi = r.npi
                order by (r.reported_at is not null and not r.hidden) desc, r.created_at desc
                limit 200) t);
end $$;

create or replace function public.admin_hide_review(p_id bigint, p_hidden boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = 'P0001';
  end if;
  update public.reviews set hidden = coalesce(p_hidden, true), reported_at = null where id = p_id;
  return found;
end $$;

-- ---------------------------------------------------------------- profile photos (Supabase Storage)

-- Public to read, 2 MB at most, images only. Files live under the listing's NPI:
-- <npi>/<uuid>.jpg. Only someone who manages that listing can add or remove one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Listing managers add photos" on storage.objects;
drop policy if exists "Listing managers see photos" on storage.objects;
drop policy if exists "Listing managers remove photos" on storage.objects;
create policy "Listing managers add photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and public.owns_npi((storage.foldername(name))[1]));
create policy "Listing managers see photos" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and public.owns_npi((storage.foldername(name))[1]));
create policy "Listing managers remove photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and public.owns_npi((storage.foldername(name))[1]));

-- ---------------------------------------------------------------- who may call what
-- New functions are callable by everyone unless revoked; revoke first, then grant.

revoke all on function
  public.is_listing_owner(text), public.submit_review(uuid, int, text), public.profile_view(text, boolean),
  public.track_click(text, text), public.portal_listings(), public.portal_data(text),
  public.save_availability(text, boolean, int, int, int, text, json, boolean, text[]),
  public.save_profile(text, json), public.add_time_off(text, date, time, date, time, text),
  public.delete_time_off(bigint), public.portal_open_slots(bigint), public.portal_reschedule(bigint, timestamptz),
  public.portal_set_attendance(bigint, text), public.portal_note(bigint, text),
  public.portal_reply_review(bigint, text), public.portal_report_review(bigint),
  public.add_team_member(text, text), public.remove_team_member(text, text),
  public.admin_reviews(), public.admin_hide_review(bigint, boolean)
  from public, anon, authenticated;

-- Patients and visitors (no account).
grant execute on function public.submit_review(uuid, int, text), public.profile_view(text, boolean),
  public.track_click(text, text)
  to anon, authenticated;

-- Signed-in dentists, their team, and admins (each function checks who is asking).
grant execute on function
  public.is_listing_owner(text), public.portal_listings(), public.portal_data(text),
  public.save_availability(text, boolean, int, int, int, text, json, boolean, text[]),
  public.save_profile(text, json), public.add_time_off(text, date, time, date, time, text),
  public.delete_time_off(bigint), public.portal_open_slots(bigint), public.portal_reschedule(bigint, timestamptz),
  public.portal_set_attendance(bigint, text), public.portal_note(bigint, text),
  public.portal_reply_review(bigint, text), public.portal_report_review(bigint),
  public.add_team_member(text, text), public.remove_team_member(text, text),
  public.admin_reviews(), public.admin_hide_review(bigint, boolean)
  to authenticated;
-- booking_slots, book_appointment, get_appointment, get_open_slots and owns_npi
-- keep their grants (create or replace does not change them).

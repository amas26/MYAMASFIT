-- MYAMASFIT starter schema for Supabase.
-- Run this file once in Supabase > SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'client'
    check (role in ('client', 'trainer', 'nutritionist', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_users (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  category text not null default 'Stërvitje' check (char_length(category) <= 60),
  description text not null default '' check (char_length(description) <= 500),
  duration_weeks integer not null check (duration_weeks between 1 and 104),
  price_cents integer not null default 0 check (price_cents >= 0),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.professionals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  specialty text not null check (specialty in ('trainer', 'nutritionist')),
  bio text not null default '' check (char_length(bio) <= 500),
  hourly_rate_cents integer not null default 0 check (hourly_rate_cents >= 0),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  city text not null check (char_length(city) <= 80),
  address text not null default '' check (char_length(address) <= 180),
  description text not null default '' check (char_length(description) <= 500),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  professional_id uuid references public.professionals(id) on delete set null,
  booking_type text not null check (booking_type in ('plan', 'professional')),
  booking_date date not null check (booking_date >= current_date),
  note text check (char_length(note) <= 800),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint booking_target_matches_type check (
    (booking_type = 'plan' and professional_id is null)
    or (booking_type = 'professional' and plan_id is null)
  )
);

create index if not exists bookings_user_id_created_at_idx
  on public.bookings (user_id, created_at desc);
create index if not exists bookings_status_idx on public.bookings (status);

create or replace function public.is_myamasfit_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_myamasfit_admin() from public;
grant execute on function public.is_myamasfit_admin() to anon, authenticated;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  requested_role text;
begin
  requested_role := new.raw_user_meta_data ->> 'role';
  if requested_role is null or requested_role not in ('trainer', 'nutritionist') then
    requested_role := 'client';
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    requested_role
  );
  return new;
end;
$$;

drop trigger if exists myamasfit_auth_user_created on auth.users;
create trigger myamasfit_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role
    and auth.uid() is not null
    and not public.is_myamasfit_admin() then
    raise exception 'Only an administrator can change account roles';
  end if;
  return new;
end;
$$;

drop trigger if exists myamasfit_profile_role_protected on public.profiles;
create trigger myamasfit_profile_role_protected
  before update of role on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.plans enable row level security;
alter table public.professionals enable row level security;
alter table public.gyms enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "Profiles visible to owner and admins" on public.profiles;
create policy "Profiles visible to owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_myamasfit_admin());
drop policy if exists "Profiles updateable by owner and admins" on public.profiles;
create policy "Profiles updateable by owner and admins"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_myamasfit_admin())
  with check (id = (select auth.uid()) or public.is_myamasfit_admin());

drop policy if exists "Admins can see own admin membership" on public.admin_users;
create policy "Admins can see own admin membership"
  on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or public.is_myamasfit_admin());

drop policy if exists "Published plans are public" on public.plans;
create policy "Published plans are public"
  on public.plans for select to anon, authenticated
  using (is_published or public.is_myamasfit_admin());
drop policy if exists "Admins manage plans" on public.plans;
create policy "Admins manage plans"
  on public.plans for all to authenticated
  using (public.is_myamasfit_admin())
  with check (public.is_myamasfit_admin());

drop policy if exists "Published professionals are public" on public.professionals;
create policy "Published professionals are public"
  on public.professionals for select to anon, authenticated
  using (is_published or public.is_myamasfit_admin());
drop policy if exists "Admins manage professionals" on public.professionals;
create policy "Admins manage professionals"
  on public.professionals for all to authenticated
  using (public.is_myamasfit_admin())
  with check (public.is_myamasfit_admin());

drop policy if exists "Published gyms are public" on public.gyms;
create policy "Published gyms are public"
  on public.gyms for select to anon, authenticated
  using (is_published or public.is_myamasfit_admin());
drop policy if exists "Admins manage gyms" on public.gyms;
create policy "Admins manage gyms"
  on public.gyms for all to authenticated
  using (public.is_myamasfit_admin())
  with check (public.is_myamasfit_admin());

drop policy if exists "Members see own bookings and admins see all" on public.bookings;
create policy "Members see own bookings and admins see all"
  on public.bookings for select to authenticated
  using (user_id = (select auth.uid()) or public.is_myamasfit_admin());
drop policy if exists "Members create own pending bookings" on public.bookings;
create policy "Members create own pending bookings"
  on public.bookings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and (
      (booking_type = 'plan' and exists (
        select 1 from public.plans where id = plan_id and is_published
      ))
      or (booking_type = 'professional' and exists (
        select 1 from public.professionals where id = professional_id and is_published
      ))
    )
  );
drop policy if exists "Admins manage bookings" on public.bookings;
create policy "Admins manage bookings"
  on public.bookings for all to authenticated
  using (public.is_myamasfit_admin())
  with check (public.is_myamasfit_admin());

grant select, update on public.profiles to authenticated;
grant select on public.admin_users to authenticated;
grant select on public.plans, public.professionals, public.gyms to anon, authenticated;
grant insert, update, delete on public.plans, public.professionals, public.gyms to authenticated;
grant select, insert, update, delete on public.bookings to authenticated;

-- After creating and confirming your own account, promote it from SQL Editor:
-- insert into public.admin_users (user_id)
-- select id from auth.users where lower(email) = lower('YOUR_EMAIL@example.com')
-- on conflict (user_id) do nothing;
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where lower(email) = lower('YOUR_EMAIL@example.com'));

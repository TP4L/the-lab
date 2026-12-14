-- THE LAB platform: knowledge, evidence, people.
-- Knowledge is readable by anyone. Evidence and people are visible only to
-- the members of the organization they belong to.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ---------------------------------------------------------------- people
create type public.member_role as enum ('owner', 'coach', 'athlete');

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  display_name text not null,
  is_minor boolean not null default false,
  consent_on_file boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, display_name)
);

create table public.members (
  org_id uuid not null references public.orgs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.member_role not null,
  display_name text,
  athlete_id uuid references public.athletes on delete set null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index members_user_idx on public.members (user_id);

-- Invite codes are stored hashed. Nobody reads this table through the API.
create table public.invites (
  code_hash text primary key,
  org_id uuid not null references public.orgs on delete cascade,
  role public.member_role not null,
  athlete_id uuid references public.athletes on delete cascade,
  created_by uuid,
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid,
  used_at timestamptz
);

-- People allowed to change the method itself.
create table public.editors (
  user_id uuid primary key references auth.users on delete cascade
);

-- ------------------------------------------------------------- knowledge
create type public.entry_status as enum ('draft', 'reviewed', 'published', 'retired');

create table public.families (
  id text primary key,
  name text not null,
  blurb text,
  summary text,
  position int not null default 0
);

create table public.situations (
  id text primary key,
  family_id text not null references public.families,
  title text not null,
  data jsonb not null,
  position int not null default 0,
  status public.entry_status not null default 'published',
  version int not null default 1,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index situations_family_idx on public.situations (family_id);

create table public.situation_versions (
  situation_id text not null,
  version int not null,
  title text,
  data jsonb not null,
  status public.entry_status not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  primary key (situation_id, version)
);

create table public.activities (
  id text primary key,
  kind text not null check (kind in ('drill', 'name')),
  name text not null,
  data jsonb not null
);

create table public.projects (
  id int primary key,
  name text not null unique,
  data jsonb not null
);

-- A video or link attached to any entity (a situation, activity, project...).
create table public.media (
  id uuid primary key default gen_random_uuid(),
  entity_key text not null,
  url text not null check (url ~ '^https://'),
  title text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index media_entity_idx on public.media (entity_key);

-- -------------------------------------------------------------- evidence
create table public.records (
  id text primary key,
  org_id uuid not null references public.orgs on delete cascade,
  athlete_id uuid not null references public.athletes on delete cascade,
  situation_id text not null,
  session_date date,
  data jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index records_org_idx on public.records (org_id);
create index records_athlete_idx on public.records (athlete_id);

create table public.notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  entity_key text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, entity_key)
);

-- A coach's personal wording of a situation, or a situation of their own.
create table public.situation_overrides (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  situation_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, situation_id)
);

-- ------------------------------------------------------- helper functions
-- These run with the table owner's rights so policies can ask about
-- membership without reading the members table through its own policy.
create function private.is_staff(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m
                 where m.org_id = org and m.user_id = (select auth.uid())
                   and m.role in ('owner', 'coach'));
$$;

create function private.is_owner(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m
                 where m.org_id = org and m.user_id = (select auth.uid()) and m.role = 'owner');
$$;

create function private.my_athlete(org uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.athlete_id from public.members m
  where m.org_id = org and m.user_id = (select auth.uid());
$$;

create function private.is_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editors e where e.user_id = (select auth.uid()));
$$;

grant usage on schema private to anon, authenticated;
grant execute on all functions in schema private to anon, authenticated;

-- Keep a copy of every earlier version of a situation.
create function private.keep_situation_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.data is distinct from old.data or new.status is distinct from old.status
     or new.title is distinct from old.title then
    insert into public.situation_versions (situation_id, version, title, data, status, changed_by)
    values (old.id, old.version, old.title, old.data, old.status, old.updated_by)
    on conflict do nothing;
    new.version := old.version + 1;
    new.updated_at := now();
    new.updated_by := (select auth.uid());
  end if;
  return new;
end $$;
create trigger situations_versioning before update on public.situations
  for each row execute function private.keep_situation_version();

-- ------------------------------------------------------- invite functions
-- Create a one-time code. Owners can invite anyone; coaches can invite athletes.
create function public.create_invite(org uuid, new_role public.member_role, for_athlete uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare code text;
begin
  if not (private.is_owner(org) or (new_role = 'athlete' and private.is_staff(org))) then
    raise exception 'Not allowed to invite for this organization';
  end if;
  if new_role = 'athlete' and not exists
     (select 1 from public.athletes a where a.id = for_athlete and a.org_id = org) then
    raise exception 'Choose the athlete this invite is for';
  end if;
  code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
  insert into public.invites (code_hash, org_id, role, athlete_id, created_by)
  values (encode(extensions.digest(code, 'sha256'), 'hex'), org, new_role,
          case when new_role = 'athlete' then for_athlete end, (select auth.uid()));
  return code;
end $$;

-- Use a code. The first owner of an organization also becomes an editor.
create function public.redeem_invite(code text, name text)
returns table (org_id uuid, role public.member_role)
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
  select * into inv from public.invites i
   where i.code_hash = encode(extensions.digest(upper(trim(code)), 'sha256'), 'hex')
     and i.used_at is null and i.expires_at > now()
   for update;
  if not found then raise exception 'That code is not valid or has been used'; end if;
  insert into public.members (org_id, user_id, role, display_name, athlete_id)
  values (inv.org_id, (select auth.uid()), inv.role, nullif(trim(name), ''), inv.athlete_id)
  on conflict on constraint members_pkey do update
    set role = excluded.role, athlete_id = excluded.athlete_id,
        display_name = coalesce(excluded.display_name, public.members.display_name);
  if inv.role = 'owner' then
    insert into public.editors (user_id) values ((select auth.uid())) on conflict do nothing;
  end if;
  update public.invites i set used_by = (select auth.uid()), used_at = now()
   where i.code_hash = inv.code_hash;
  return query select inv.org_id, inv.role;
end $$;

revoke execute on function public.create_invite(uuid, public.member_role, uuid) from public, anon;
revoke execute on function public.redeem_invite(text, text) from public, anon;
grant execute on function public.create_invite(uuid, public.member_role, uuid) to authenticated;
grant execute on function public.redeem_invite(text, text) to authenticated;

-- --------------------------------------------------------------- policies
alter table public.orgs enable row level security;
alter table public.athletes enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.editors enable row level security;
alter table public.families enable row level security;
alter table public.situations enable row level security;
alter table public.situation_versions enable row level security;
alter table public.activities enable row level security;
alter table public.projects enable row level security;
alter table public.media enable row level security;
alter table public.records enable row level security;
alter table public.notes enable row level security;
alter table public.situation_overrides enable row level security;

-- people
create policy orgs_read on public.orgs for select to authenticated
  using (exists (select 1 from public.members m where m.org_id = orgs.id and m.user_id = (select auth.uid())));

create policy members_read on public.members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_staff(org_id));
create policy members_remove on public.members for delete to authenticated
  using (private.is_owner(org_id) and user_id <> (select auth.uid()));

create policy athletes_read on public.athletes for select to authenticated
  using (private.is_staff(org_id) or id = private.my_athlete(org_id));
create policy athletes_add on public.athletes for insert to authenticated
  with check (private.is_staff(org_id));
create policy athletes_change on public.athletes for update to authenticated
  using (private.is_staff(org_id)) with check (private.is_staff(org_id));
create policy athletes_remove on public.athletes for delete to authenticated
  using (private.is_owner(org_id));

create policy editors_read on public.editors for select to authenticated
  using (user_id = (select auth.uid()));
-- invites: no policies, so only the two functions above can touch it.

-- knowledge
create policy families_read on public.families for select to anon, authenticated using (true);
create policy families_write on public.families for all to authenticated
  using (private.is_editor()) with check (private.is_editor());

create policy situations_read on public.situations for select to anon, authenticated
  using (status = 'published' or private.is_editor());
create policy situations_add on public.situations for insert to authenticated
  with check (private.is_editor());
create policy situations_change on public.situations for update to authenticated
  using (private.is_editor()) with check (private.is_editor());

create policy versions_read on public.situation_versions for select to authenticated
  using (private.is_editor());

create policy activities_read on public.activities for select to anon, authenticated using (true);
create policy activities_write on public.activities for all to authenticated
  using (private.is_editor()) with check (private.is_editor());

create policy projects_read on public.projects for select to anon, authenticated using (true);
create policy projects_write on public.projects for all to authenticated
  using (private.is_editor()) with check (private.is_editor());

create policy media_read on public.media for select to anon, authenticated using (true);
create policy media_add on public.media for insert to authenticated with check (private.is_editor());
create policy media_remove on public.media for delete to authenticated using (private.is_editor());

-- evidence
create policy records_read on public.records for select to authenticated
  using (private.is_staff(org_id) or athlete_id = private.my_athlete(org_id));
create policy records_add on public.records for insert to authenticated
  with check (private.is_staff(org_id)
    and exists (select 1 from public.athletes a where a.id = athlete_id and a.org_id = records.org_id));
create policy records_change on public.records for update to authenticated
  using (private.is_staff(org_id))
  with check (private.is_staff(org_id)
    and exists (select 1 from public.athletes a where a.id = athlete_id and a.org_id = records.org_id));
create policy records_remove on public.records for delete to authenticated
  using (private.is_staff(org_id));

create policy notes_own on public.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy overrides_own on public.situation_overrides for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

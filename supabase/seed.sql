-- Load the method into the database from the generated data files.
-- Run in the SQL editor after the migration. Safe to run again: it never
-- overwrites a situation a person has edited (updated_by is set).
--
-- Change the address below if the data lives on another branch.
create extension if not exists http with schema extensions;

do $$
declare
  base text := 'https://raw.githubusercontent.com/TP4L/the-lab/claude/laughing-goodall-5m7w7a/public/data/';
  sit jsonb;
  cat jsonb;
begin
  select rtrim(regexp_replace(content, '^[^=]*=', ''), E';\n ')::jsonb into sit
    from extensions.http_get(base || 'situations.js');
  select rtrim(regexp_replace(content, '^[^=]*=', ''), E';\n ')::jsonb into cat
    from extensions.http_get(base || 'catalogue.js');

  insert into public.families (id, name, blurb, summary, position)
  select f->>'id', f->>'name', f->>'blurb', f->>'summary', n
    from jsonb_array_elements(sit->'families') with ordinality as t(f, n)
  on conflict (id) do update
    set name = excluded.name, blurb = excluded.blurb, summary = excluded.summary, position = excluded.position;

  insert into public.situations (id, family_id, title, data, position)
  select s->>'id', s->>'fam', s->>'title', s, n
    from jsonb_array_elements(sit->'situations') with ordinality as t(s, n)
  on conflict (id) do update
    set family_id = excluded.family_id, title = excluded.title, data = excluded.data, position = excluded.position
    where public.situations.updated_by is null;

  insert into public.activities (id, kind, name, data)
  select d->>'id', 'drill', d->>'name', d from jsonb_array_elements(cat->'drills') d
  union all
  select d->>'id', 'name', d->>'name', d from jsonb_array_elements(cat->'names') d
  on conflict (id) do update set name = excluded.name, data = excluded.data;

  insert into public.projects (id, name, data)
  select (n - 1)::int, p->>'name', p
    from jsonb_array_elements(cat->'projects') with ordinality as t(p, n)
  on conflict (id) do update set name = excluded.name, data = excluded.data;

  if not exists (select 1 from public.orgs) then
    insert into public.orgs (name) values ('THE LAB');
  end if;
end $$;

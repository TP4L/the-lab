# THE LAB platform

One database behind every product. The Studio reads the method from it and
writes sessions back to it once a person signs in.

## Layers

| Layer | Tables | Who can read | Who can write |
|---|---|---|---|
| Knowledge | `families`, `situations`, `situation_versions`, `activities`, `projects`, `media` | Anyone (published entries) | Editors |
| Evidence | `records`, `notes`, `situation_overrides` | Coaches of the organization; an athlete reads their own records; notes and personal wording are private to their author | Coaches (records); each person (own notes and wording) |
| People | `orgs`, `members`, `athletes`, `invites`, `editors` | Members of the organization | Owner (members, deleting athletes); coaches (adding athletes) |

Every table has row-level security. The rules live in
`supabase/migrations/0001_platform.sql`.

## Roles

- **Owner**: everything a coach can do, plus inviting coaches, removing members
  and deleting an athlete with all their records. The first owner is also an
  editor.
- **Coach**: logs records, adds athletes, invites an athlete to their own page.
- **Athlete**: reads their own records and nothing else.
- **Editor**: may change the method for everyone. Each change keeps the earlier
  version in `situation_versions`.

People join with a one-time invite code. Codes are stored hashed, work once and
expire after 14 days.

## Set up

1. Create a Supabase project.
2. Run `supabase/migrations/0001_platform.sql`, then `supabase/seed.sql`.
3. Create the first owner invite in the SQL editor (pick your own code):
   ```sql
   insert into public.invites (code_hash, org_id, role)
   select encode(extensions.digest(upper('YOUR-CODE'), 'sha256'), 'hex'), id, 'owner'
   from public.orgs limit 1;
   ```
4. Copy `public/config.example.js` to `public/config.js` and fill in the project
   address and publishable key.
5. In Supabase, Authentication, URL Configuration: set the site address to
   where the Studio is served, so confirmation emails link back to it.
6. Open the Studio, choose Account, create an account, and enter the code.

## Privacy

- Athlete names and records are visible only inside their organization.
- An athlete can be marked as a minor, with a flag for guardian consent on file.
- Deleting an athlete deletes every record about them.
- Notes are private to the person who wrote them.

## Tested

The migration, seed and permission rules were run against a local PostgreSQL
with four test users (owner, coach, athlete, outsider). The Studio's account,
record, note, media and publishing flows were run against an in-memory stand-in
for the database. The migration and seed are applied to the hosted project; the Studio has not yet been run against it in a browser.

-- Run this whole script in the Supabase SQL Editor as the project owner.
begin;

create table if not exists public.premium_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  premium boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Resolve the address only when the admin assigns a grant. Later changes
-- to the account email must never transfer Premium to another account.
create or replace function public.clipforge_bind_grant()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  select u.id into strict new.user_id
    from auth.users as u
    where lower(u.email) = new.email and u.deleted_at is null;
  return new;
exception
  when no_data_found then
    raise exception 'No ClipForge account found. Have the recipient sign up first.';
  when too_many_rows then
    raise exception 'Multiple accounts match this email. Check Authentication > Users.';
end;
$$;

revoke all on function public.clipforge_bind_grant() from public, anon, authenticated;
drop trigger if exists clipforge_resolve_grant on public.premium_grants;
create trigger clipforge_resolve_grant
  before insert or update of email, user_id on public.premium_grants
  for each row execute function public.clipforge_bind_grant();

alter table public.premium_grants enable row level security;
revoke all on table public.premium_grants from public, anon, authenticated;
grant select (user_id, premium, expires_at) on public.premium_grants to authenticated;

drop policy if exists clipforge_read_active_grant on public.premium_grants;
create policy clipforge_read_active_grant on public.premium_grants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and premium
    and (expires_at is null or expires_at > now())
  );
commit;

-- Examples only. Run one separately after replacing the email.
-- Lifetime (use now() + interval '30 days' instead of null for a month)
-- insert into public.premium_grants (email, premium, expires_at)
-- values ('creator@example.com', true, null)
-- on conflict (user_id) do update
-- set premium = true, expires_at = excluded.expires_at;
--
-- Revoke a manual grant without affecting Stripe
-- delete from public.premium_grants where user_id = (
--   select id from auth.users where lower(email) = lower('creator@example.com')
-- );

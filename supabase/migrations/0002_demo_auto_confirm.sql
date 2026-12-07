-- DEMO / LOCAL TESTING ONLY.
-- Marks every new account as email-confirmed at creation so no confirmation email is needed.
-- Do NOT keep this in production: it lets anyone register with an email address they do not own.
-- To undo:  drop trigger if exists auto_confirm_new_user on auth.users;

create or replace function public.auto_confirm_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;

drop trigger if exists auto_confirm_new_user on auth.users;
create trigger auto_confirm_new_user before insert on auth.users
  for each row execute function public.auto_confirm_new_user();

-- Confirm accounts that already exist and are still waiting for a confirmation email.
update auth.users set email_confirmed_at = now() where email_confirmed_at is null;

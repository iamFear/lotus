-- Aplicada en el proyecto `lotus` el 2026-12-04 (copia fiel de lo que corre en la base).
-- Nombres sin dígitos ni símbolos (la API de Auth es pública) y sincronía de profiles.email.

alter table public.profiles drop constraint if exists profiles_first_name_chars;
alter table public.profiles drop constraint if exists profiles_last_name_chars;
alter table public.profiles add constraint profiles_first_name_chars check (first_name !~ '[0-9<>&"`{}\[\]|;:@#$%^*=+~/\\[:cntrl:]]');
alter table public.profiles add constraint profiles_last_name_chars  check (last_name  !~ '[0-9<>&"`{}\[\]|;:@#$%^*=+~/\\[:cntrl:]]');

create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();

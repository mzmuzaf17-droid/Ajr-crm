-- Login brute-force protection: 10 wrong passwords for a phone -> 15 minute lock. Server-only (app_private).
create table app_private.login_attempts (
  phone_e164 text primary key,
  failed int not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz
);
alter table app_private.login_attempts enable row level security;

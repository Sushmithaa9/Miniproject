-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- The app keeps all its data (reports, villages, sensors, users, alerts, outbox) in one row of this table.
create table if not exists app_state (
  id         int primary key,
  data       jsonb       not null,
  updated_at timestamptz not null default now()
);

-- Lock the table: with row level security on and no policies, the public (anon) key cannot read or write it.
-- Only the server, using the secret service_role key, can.
alter table app_state enable row level security;

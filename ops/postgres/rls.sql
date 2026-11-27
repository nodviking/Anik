-- Row level security for the unit database. The API sets app.officer_id for each transaction from the verified session.
-- The same rule as backend/app/auth/permissions.py: officers see cases they are members of; supervisors see their unit.
create table if not exists officers (id text primary key, unit_id text not null, roles text[] not null);
create table if not exists cases (id text primary key, unit_id text not null, title text not null, severity text, status text not null);
create table if not exists case_members (case_id text references cases(id), officer_id text references officers(id), role text not null, removed_at timestamptz, primary key (case_id, officer_id));
create table if not exists break_glass (case_id text references cases(id), officer_id text references officers(id), granted_by text not null, reason text not null, until timestamptz not null);
create table if not exists records_meta (case_id text references cases(id), file_id text not null, dataset_version int not null, parquet_path text not null);
create table if not exists findings (id text, case_id text references cases(id), statement text not null, status text not null, author text not null, verifier text, primary key (case_id, id));
create table if not exists boards (id text, case_id text references cases(id), state jsonb not null, primary key (case_id, id));
create table if not exists audit (seq bigserial primary key, at timestamptz not null default now(), officer_id text, case_id text, device text, event text not null, detail jsonb, prev_hash text not null, hash text not null);

create or replace function app_officer() returns text language sql stable as $$ select current_setting('app.officer_id', true) $$;
create or replace function can_see(c text) returns boolean language sql stable as $$
  select exists (select 1 from case_members m where m.case_id = c and m.officer_id = app_officer() and m.removed_at is null)
      or exists (select 1 from break_glass g where g.case_id = c and g.officer_id = app_officer() and g.until > now())
      or exists (select 1 from officers o join cases k on k.unit_id = o.unit_id where o.id = app_officer() and k.id = c and 'SV' = any(o.roles))
$$;

alter table cases enable row level security;          create policy cases_read on cases for select using (can_see(id));
alter table records_meta enable row level security;   create policy rm_read on records_meta for select using (can_see(case_id));
alter table findings enable row level security;       create policy f_rw on findings using (can_see(case_id)) with check (can_see(case_id));
alter table boards enable row level security;         create policy b_rw on boards using (can_see(case_id)) with check (can_see(case_id));
alter table audit enable row level security;
create policy audit_insert on audit for insert with check (true);
create policy audit_read on audit for select using (exists (select 1 from officers o where o.id = app_officer() and ('AD' = any(o.roles) or 'AU' = any(o.roles))) or can_see(case_id));
-- the audit log is append only
revoke update, delete on audit from public;

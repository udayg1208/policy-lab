-- Policy Lab schema. Safe to run on a new Supabase project.
-- The web app and the MCP server both connect as the database owner from the server.
-- Row level security is on with no policies, so Supabase's public API keys can read and write nothing.

create table public.policies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  description text not null default '' check (length(description) <= 500),
  current_version int not null default 1,
  published_version int,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index policies_name_key on public.policies (lower(name));

-- Every edit adds a row here. Rules are never changed in place.
create table public.policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.policies(id) on delete cascade,
  version int not null check (version > 0),
  department text not null,
  rules jsonb not null,
  change_note text not null default '',
  status text not null default 'draft' check (status in ('draft', 'approved', 'published', 'superseded')),
  created_by text not null check (created_by in ('web', 'mcp', 'seed')),
  approved_by text,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (policy_id, version),
  check (status not in ('approved', 'published') or approved_at is not null)
);
create unique index one_published_version_per_policy on public.policy_versions (policy_id) where status = 'published';

create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  description text not null default '',
  is_default boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index datasets_name_key on public.datasets (lower(name));
create unique index one_default_dataset on public.datasets (is_default) where is_default;

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references public.datasets(id) on delete cascade,
  position int not null,
  reference text not null,
  date date not null,
  vendor text not null,
  category text not null,
  department text not null,
  employee text not null default '',
  amount_minor bigint not null check (amount_minor > 0),
  unique (dataset_id, reference),
  unique (dataset_id, position)
);

create table public.simulations (
  id uuid primary key default gen_random_uuid(),
  policy_version_id uuid not null references public.policy_versions(id) on delete cascade,
  dataset_id uuid not null references public.datasets(id) on delete cascade,
  source text not null check (source in ('web', 'mcp', 'seed')),
  engine_version text not null,
  fingerprint text not null,
  total_count int not null,
  allowed_count int not null,
  approval_count int not null,
  blocked_count int not null,
  out_of_scope_count int not null,
  total_minor bigint not null,
  allowed_minor bigint not null,
  approval_minor bigint not null,
  blocked_minor bigint not null,
  created_at timestamptz not null default clock_timestamp(),
  check (total_count = allowed_count + approval_count + blocked_count),
  check (total_minor = allowed_minor + approval_minor + blocked_minor)
);
create index simulations_created_at_idx on public.simulations (created_at desc);
create index simulations_version_idx on public.simulations (policy_version_id);
create index simulations_dataset_idx on public.simulations (dataset_id);

create table public.simulation_results (
  simulation_id uuid not null references public.simulations(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  position int not null,
  decision text not null check (decision in ('allowed', 'approval_required', 'blocked')),
  rule_id text not null,
  rule_type text not null,
  rule_label text not null,
  explanation text not null,
  approvers jsonb not null default '[]',
  matched_rules jsonb not null,
  primary key (simulation_id, position)
);
create index simulation_results_transaction_idx on public.simulation_results (transaction_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  source text not null check (source in ('web', 'mcp', 'seed')),
  action text not null,
  entity_type text not null check (entity_type in ('policy', 'simulation', 'dataset')),
  entity_id uuid not null,
  summary text not null,
  details jsonb not null default '{}'
);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);

create function public.reject_audit_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit log is append-only.';
end $$;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.reject_audit_change();

alter table public.policies enable row level security;
alter table public.policy_versions enable row level security;
alter table public.datasets enable row level security;
alter table public.transactions enable row level security;
alter table public.simulations enable row level security;
alter table public.simulation_results enable row level security;
alter table public.audit_log enable row level security;

do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then
    revoke all on public.policies, public.policy_versions, public.datasets, public.transactions,
      public.simulations, public.simulation_results, public.audit_log from anon, authenticated;
    revoke execute on function public.reject_audit_change() from public, anon, authenticated;
  end if;
end $$;

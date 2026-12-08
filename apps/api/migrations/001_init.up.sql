create table users (
  id bigserial primary key,
  public_slug text unique not null,
  kind text not null default 'anonymous' check (kind in ('anonymous', 'linked')),
  status text not null default 'active' check (status in ('active', 'disabled', 'deleted')),
  storage_bytes bigint not null default 0,
  recovery_hash text unique,
  recovery_rotated_at timestamptz,
  created_ip_hash text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table user_identities (
  id bigserial primary key,
  user_id bigint not null references users(id),
  provider text not null,
  subject text not null,
  openid text,
  unionid text,
  created_at timestamptz not null default now(),
  unique (provider, subject)
);

create table sessions (
  id text primary key,
  user_id bigint not null references users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_refreshed_at timestamptz not null default now(),
  user_agent text,
  ip_hash text
);

create table assets (
  id bigserial primary key,
  public_id text unique not null,
  user_id bigint not null references users(id),
  object_key text unique not null,
  url text not null,
  file_name text not null,
  mime text not null,
  size_bytes bigint not null,
  width int,
  height int,
  sha256 text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  deleted_at timestamptz,
  purge_after timestamptz,
  purged_at timestamptz
);

create index assets_user_list on assets (user_id, status, created_at desc);
create unique index assets_user_sha on assets (user_id, sha256) where status = 'ready';
create index assets_pending_created on assets (created_at) where status = 'pending';

create table upload_counters (
  user_id bigint not null references users(id),
  day date not null,
  count int not null default 0,
  bytes bigint not null default 0,
  primary key (user_id, day)
);

create table ip_counters (
  day date not null,
  ip_hash text not null,
  owners_created int not null default 0,
  uploads int not null default 0,
  bytes bigint not null default 0,
  primary key (day, ip_hash)
);

create table global_counters (
  day date primary key,
  uploads int not null default 0,
  bytes bigint not null default 0
);

create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table restore_attempts (
  ip_hash text not null,
  at timestamptz not null
);

create index restore_attempts_ip_at on restore_attempts (ip_hash, at);

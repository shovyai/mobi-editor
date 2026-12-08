create table wx_accounts (
  owner_id bigint not null references users(id),
  appid text not null,
  last_pushed_at timestamptz,
  push_count int not null default 0,
  primary key (owner_id, appid)
);

create table wx_push_log (
  id bigserial primary key,
  owner_id bigint not null references users(id),
  appid_hash text not null,
  at timestamptz not null default now(),
  images int not null default 0,
  errcode int,
  reached boolean not null default false
);

create index wx_push_log_owner_at on wx_push_log (owner_id, at);
create index wx_push_log_appid_at on wx_push_log (appid_hash, at);

create table wx_image_cache (
  appid text not null,
  sha256 text not null,
  url text,
  cover_media_id text,
  created_at timestamptz not null default now(),
  primary key (appid, sha256)
);

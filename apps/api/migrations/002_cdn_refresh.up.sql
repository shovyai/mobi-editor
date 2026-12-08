alter table assets add column cdn_refreshed_at timestamptz;

create table cdn_refresh_queue (
  url text primary key,
  attempts int not null default 0,
  next_at timestamptz not null default now(),
  last_error text
);

create index cdn_refresh_queue_due on cdn_refresh_queue (next_at);

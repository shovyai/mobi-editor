drop table if exists cdn_refresh_queue;
alter table assets drop column if exists cdn_refreshed_at;

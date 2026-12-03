alter table public.academia_lessons add column cloudflare_stream_uid text;
alter table public.academia_lessons add constraint academia_lessons_cloudflare_stream_uid_check
  check (cloudflare_stream_uid is null or (
    cloudflare_stream_uid ~ '^[0-9a-f]{32}$' and safevideo_media_id is null
  ));

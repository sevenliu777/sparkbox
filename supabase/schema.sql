-- 闪念箱 (SparkBox) V2.0 Supabase 云同步建表脚本
-- 在 Supabase Dashboard -> SQL Editor 中粘贴并点击 Run 即可

create table if not exists public.sparkbox_notes (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  is_pinned boolean not null default false,
  reminder_at timestamptz,
  reminder_status text not null default 'none',
  repeat_rule text not null default 'none',
  completed_at timestamptz,
  deleted_at timestamptz,
  attachments jsonb not null default '[]'::jsonb,
  sort_order double precision not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

create index if not exists idx_sparkbox_notes_user_updated
  on public.sparkbox_notes (user_id, updated_at desc);

grant select, insert, update, delete on public.sparkbox_notes to authenticated;

alter table public.sparkbox_notes enable row level security;

drop policy if exists "Users manage own sparkbox notes" on public.sparkbox_notes;
create policy "Users manage own sparkbox notes"
  on public.sparkbox_notes
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.sparkbox_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);

create index if not exists idx_sparkbox_tags_user_order
  on public.sparkbox_tags (user_id, sort_order asc, created_at asc);

grant select, insert, update, delete on public.sparkbox_tags to authenticated;

alter table public.sparkbox_tags enable row level security;

drop policy if exists "Users manage own sparkbox tags" on public.sparkbox_tags;
create policy "Users manage own sparkbox tags"
  on public.sparkbox_tags
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 创建图片附件存储桶（支持按用户目录隔离上传、覆盖 upsert 与读取）
insert into storage.buckets (id, name, public)
values ('sparkbox-media', 'sparkbox-media', true)
on conflict (id) do nothing;

drop policy if exists "Users upload own sparkbox media" on storage.objects;
create policy "Users upload own sparkbox media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'sparkbox-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users update own sparkbox media" on storage.objects;
create policy "Users update own sparkbox media"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'sparkbox-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'sparkbox-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users delete own sparkbox media" on storage.objects;
create policy "Users delete own sparkbox media"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'sparkbox-media'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users read sparkbox media" on storage.objects;
create policy "Users read sparkbox media"
  on storage.objects
  for select
  using (bucket_id = 'sparkbox-media');

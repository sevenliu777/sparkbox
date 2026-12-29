import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

import { tr } from '@/i18n';
import type { SupabaseConfig } from '@/types';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function isSupabaseConfigured(config: SupabaseConfig): boolean {
  return Boolean(config.url.trim() && config.anonKey.trim());
}

export function getSupabaseClient(config: SupabaseConfig): SupabaseClient | null {
  const url = config.url.trim();
  const anonKey = config.anonKey.trim();
  if (!url || !anonKey) return null;

  const signature = `${url}|${anonKey}`;
  if (cachedClient && cachedKey === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  cachedKey = signature;
  return cachedClient;
}

export function resetSupabaseClientCache(): void {
  cachedClient = null;
  cachedKey = '';
}

export async function getCurrentSupabaseUser(config: SupabaseConfig): Promise<User | null> {
  const client = getSupabaseClient(config);
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}

function localizeAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('email not confirmed')) {
    return tr(
      '该邮箱尚未完成验证：请检查收件箱点击确认链接（注意核对邮箱是否拼写正确），或在 Supabase 控制台关闭「Confirm email」。',
      'Email not confirmed yet. Check your inbox for the verification link, or disable "Confirm email" in your Supabase Auth settings.'
    );
  }
  if (lower.includes('rate limit')) {
    return tr(
      '触发 Supabase 免费发信频率限制（每小时限 2 封）：请前往 Supabase 控制台关闭「Confirm email」，即可免验证直接注册登录。',
      'Supabase free email rate limit reached. Disable "Confirm email" in Supabase Auth settings to sign up instantly.'
    );
  }
  if (lower.includes('invalid login credentials')) {
    return tr('邮箱或密码不正确，请核对后重试。', 'Invalid email or password. Please check and try again.');
  }
  if (lower.includes('user already registered')) {
    return tr(
      '该邮箱已注册，请切换到「登录已有账号」直接登录。',
      'This email is already registered. Switch to "Sign In" instead.'
    );
  }
  if (lower.includes('password should be at least')) {
    return tr('密码长度至少需要 6 位。', 'Password must be at least 6 characters.');
  }
  return message;
}

export async function signInSupabase(
  config: SupabaseConfig,
  email: string,
  password: string
): Promise<{ ok: boolean; user?: User; error?: string }> {
  const client = getSupabaseClient(config);
  if (!client) {
    return {
      ok: false,
      error: tr(
        '请先填写 Supabase Project URL 和 Anon Key',
        'Please enter your Supabase Project URL and Anon / Publishable Key first.'
      ),
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { ok: false, error: localizeAuthError(error.message) };
    return { ok: true, user: data.user ?? undefined };
  } catch {
    return {
      ok: false,
      error: tr(
        '登录请求失败，请检查网络和 Supabase URL',
        'Sign-in request failed. Check your network and Supabase URL.'
      ),
    };
  }
}

export async function signUpSupabase(
  config: SupabaseConfig,
  email: string,
  password: string
): Promise<{ ok: boolean; user?: User; needsEmailConfirm?: boolean; error?: string }> {
  const client = getSupabaseClient(config);
  if (!client) {
    return {
      ok: false,
      error: tr(
        '请先填写 Supabase Project URL 和 Anon Key',
        'Please enter your Supabase Project URL and Anon / Publishable Key first.'
      ),
    };
  }

  try {
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) return { ok: false, error: localizeAuthError(error.message) };
    const needsEmailConfirm = !data.session;
    return { ok: true, user: data.user ?? undefined, needsEmailConfirm };
  } catch {
    return {
      ok: false,
      error: tr(
        '注册请求失败，请检查网络和 Supabase URL',
        'Sign-up request failed. Check your network and Supabase URL.'
      ),
    };
  }
}

export async function signOutSupabase(config: SupabaseConfig): Promise<void> {
  const client = getSupabaseClient(config);
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // Ignore
  }
}

export const SUPABASE_SCHEMA_SQL = `-- SparkBox Supabase Cloud Sync Schema
-- Paste into Supabase Dashboard -> SQL Editor and click Run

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

-- Media attachment bucket with per-user folder RLS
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
`;

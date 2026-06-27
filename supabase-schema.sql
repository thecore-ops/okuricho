create table if not exists public.gift_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('received', 'sent')),
  person text not null,
  record_date date not null,
  occasion text not null,
  relationship text,
  item text not null,
  amount integer not null default 0,
  return_needed text,
  due_date date,
  preference text,
  returned boolean not null default false,
  sent_kind text check (sent_kind is null or sent_kind in ('return', 'original', 'seasonal')),
  linked_record_id uuid references public.gift_records(id) on delete set null,
  delivery_method text,
  address text,
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.gift_records enable row level security;

grant select, insert, update, delete
on table public.gift_records
to authenticated;

revoke all
on table public.gift_records
from anon;

create policy "Users can view their own gift records"
on public.gift_records for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own gift records"
on public.gift_records for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own gift records"
on public.gift_records for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own gift records"
on public.gift_records for delete
to authenticated
using ((select auth.uid()) = user_id);

create index if not exists gift_records_user_date_idx
on public.gift_records (user_id, record_date desc);

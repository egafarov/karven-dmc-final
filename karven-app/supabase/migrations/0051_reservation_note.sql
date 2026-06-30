-- 0051: reservation notes with co-work visibility scoping.
-- In joint-office operations, private notes must be protected. Each note has a visibility:
--   private = only the author can read it
--   office  = anyone in the author's office can read it
--   shared  = anyone who can see the reservation (lead + segment offices) can read it
-- Admin/Master/Finance can read all notes in the tenant. Notes are append-only by staff;
-- the author (or Admin/Master) may delete their own. No edit (keeps an honest trail).
create table if not exists public.reservation_note (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  office_id uuid not null references public.office(id),
  body text not null,
  visibility text not null default 'office' check (visibility in ('private','office','shared')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists reservation_note_idx on public.reservation_note (reservation_id, created_at desc);

alter table public.reservation_note enable row level security;

create policy reservation_note_select on public.reservation_note for select
  using (tenant_id = private.auth_tenant_id() and (
    private.auth_role() in ('admin','master','finance')
    or created_by = auth.uid()
    or (visibility = 'office'  and office_id = private.auth_office_id())
    or (visibility = 'shared'  and reservation_id in (select id from public.reservation))
  ));

-- insert: only as yourself, in your own office, on a reservation you can see
create policy reservation_note_insert on public.reservation_note for insert
  with check (tenant_id = private.auth_tenant_id()
    and created_by = auth.uid()
    and office_id = private.auth_office_id()
    and reservation_id in (select id from public.reservation));

-- delete: the author, or Admin/Master
create policy reservation_note_delete on public.reservation_note for delete
  using (tenant_id = private.auth_tenant_id()
    and (created_by = auth.uid() or private.auth_role() in ('admin','master')));

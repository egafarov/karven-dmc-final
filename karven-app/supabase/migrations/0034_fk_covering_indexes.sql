-- 0034: add a covering index for every foreign key that lacks one (performance advisory).
-- office_id is now referenced by every RLS policy (0032/0033), so unindexed FKs are the main
-- performance gap. Idempotent: only creates an index where no existing index left-prefixes the FK.
do $$
declare r record;
begin
  for r in
    with fks as (
      select c.conrelid::regclass::text as tbl,
             (select array_agg(a.attname order by k.ord)
                from unnest(c.conkey) with ordinality k(attnum,ord)
                join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum) as cols,
             c.conrelid
      from pg_constraint c
      join pg_namespace n on n.oid=c.connamespace
      where c.contype='f' and n.nspname='public'
    )
    select tbl, cols[1] as col from fks
    where array_length(cols,1)=1
      and not exists (
        select 1 from pg_index i
        join pg_attribute a on a.attrelid=conrelid and a.attname=cols[1]
        where i.indrelid=conrelid and i.indkey[0]=a.attnum
      )
  loop
    execute format('create index if not exists %I on public.%I (%I)',
      'ix_'||replace(r.tbl,'.','_')||'_'||r.col, r.tbl, r.col);
  end loop;
end $$;

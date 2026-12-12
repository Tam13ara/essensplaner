-- ============================================================
--  Essensplaner – Einrichtung der Datenbank (Supabase)
--  Einmal im SQL Editor einfügen und auf „Run“ tippen.
--  Das Skript kann bei Bedarf gefahrlos erneut ausgeführt werden.
-- ============================================================

-- 1. Tabelle für Plan, Rezepte, Einkaufsliste und Bewertungen
create table if not exists public.planer_daten (
  coll       text        not null,
  id         text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (coll, id),
  constraint planer_coll_erlaubt check (coll in ('recipes', 'meals', 'shopping', 'ratings'))
);

-- 2. Zugriff: nur angemeldete Familienmitglieder, sonst niemand
alter table public.planer_daten enable row level security;

revoke all on public.planer_daten from anon;
grant select, insert, update, delete on public.planer_daten to authenticated;

drop policy if exists "Familie liest"      on public.planer_daten;
drop policy if exists "Familie ergaenzt"   on public.planer_daten;
drop policy if exists "Familie aendert"    on public.planer_daten;
drop policy if exists "Familie loescht"    on public.planer_daten;

create policy "Familie liest"    on public.planer_daten for select to authenticated using (true);
create policy "Familie ergaenzt" on public.planer_daten for insert to authenticated with check (true);
create policy "Familie aendert"  on public.planer_daten for update to authenticated using (true) with check (true);
create policy "Familie loescht"  on public.planer_daten for delete to authenticated using (true);

-- 3. Live-Aktualisierung: Änderungen erscheinen sofort auf allen Geräten
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'planer_daten'
  ) then
    alter publication supabase_realtime add table public.planer_daten;
  end if;
end $$;

-- 4. Speicher für Rezept-Fotos und PDFs (privat, höchstens 10 MB pro Datei)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rezepte', 'rezepte', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "Familie sieht Rezeptdateien"     on storage.objects;
drop policy if exists "Familie laedt Rezeptdateien hoch" on storage.objects;
drop policy if exists "Familie loescht Rezeptdateien"    on storage.objects;

create policy "Familie sieht Rezeptdateien"
  on storage.objects for select to authenticated using (bucket_id = 'rezepte');
create policy "Familie laedt Rezeptdateien hoch"
  on storage.objects for insert to authenticated with check (bucket_id = 'rezepte');
create policy "Familie loescht Rezeptdateien"
  on storage.objects for delete to authenticated using (bucket_id = 'rezepte');

-- ============================================================
--  MIGRATION v182 — Carburant, Phase 1 : pompes ↔ types.
--
--  Suite du plan carburant multi-types (v180 = Phase 0, le catalogue).
--  Chaque "machine" a DEUX côtés (voir le code existant : e${n}/g${n}
--  côte à côte, hint actuel "chaque machine a une pompe essence + une
--  gasoil") — on généralise ces deux côtés en pointant chacun vers
--  n'importe quel type du catalogue carburant (products, catégorie
--  'carburant'), au lieu de rester figé Essence/Gasoil. Une machine
--  pourra demain être Essence+Super95 ou Super95+Gasoil, par exemple.
--
--  Phase 1 : nouvelle table seule, zéro impact — rien ne la lit encore
--  (la saisie du jour, phase 2, continue de fonctionner sur
--  ess_*/gas_* comme avant). Backfill : chaque machine existante est
--  réglée côté A = Essence, côté B = Gasoil, pour correspondre
--  exactement au comportement actuel.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v181).
-- ============================================================

begin;

create table public.station_machines (
  id bigint generated always as identity primary key,
  organisation_id bigint not null default current_org_id() references public.organisations(id),
  station_id bigint not null references public.stations(id),
  numero integer not null check (numero between 1 and 10),
  cote text not null check (cote in ('a', 'b')),
  produit_id bigint references public.products(id),
  created_at timestamptz not null default now(),
  unique (station_id, numero, cote)
);
create index idx_station_machines_station on public.station_machines (station_id);

alter table public.station_machines enable row level security;
create policy p_station_machines_sel on public.station_machines for select using (auth.role() = 'authenticated');
create policy p_station_machines_ins on public.station_machines for insert
  with check (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy p_station_machines_upd on public.station_machines for update
  using (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy p_station_machines_del on public.station_machines for delete
  using (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy tenant_isolation on public.station_machines as restrictive for all
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());

insert into public.station_machines (organisation_id, station_id, numero, cote, produit_id)
select s.organisation_id, s.id, gs.n, 'a', pe.id
from public.stations s
cross join lateral generate_series(1, greatest(1, least(10, coalesce(s.nombre_machines, 4)))) as gs(n)
join public.products pe on pe.organisation_id = s.organisation_id and pe.categorie = 'carburant' and pe.nom = 'Essence'
on conflict (station_id, numero, cote) do nothing;

insert into public.station_machines (organisation_id, station_id, numero, cote, produit_id)
select s.organisation_id, s.id, gs.n, 'b', pg.id
from public.stations s
cross join lateral generate_series(1, greatest(1, least(10, coalesce(s.nombre_machines, 4)))) as gs(n)
join public.products pg on pg.organisation_id = s.organisation_id and pg.categorie = 'carburant' and pg.nom = 'Gasoil'
on conflict (station_id, numero, cote) do nothing;

commit;

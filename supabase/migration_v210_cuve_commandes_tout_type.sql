-- ============================================================
--  MIGRATION v210 — Dette technique, Lot 3, sous-point 3 : cuve et commandes
--  fournisseur pour tout type de carburant additionnel, et correctif du bug latent.
--
--  Bug confirmé (pas seulement côté client) : recompute_daily_stock() impute
--  aujourd'hui tout produit qui n'est pas littéralement 'gasoil' à la cuve essence —
--  "v_champ := case when p_produit = 'gasoil' then 'gas_stock' else 'ess_stock' end".
--  Jamais déclenché en pratique (Orders.jsx ne permet de commander qu'essence/gasoil
--  aujourd'hui) mais latent dès qu'un 3ème type existerait. Essence/gasoil INTACTS —
--  copie verbatim de la branche existante, pas une réécriture.
-- ============================================================

begin;

create table public.station_cuves (
  id bigint generated always as identity primary key,
  organisation_id bigint not null default current_org_id() references public.organisations(id),
  station_id bigint not null references public.stations(id),
  produit text not null,
  capacite numeric not null,
  seuil numeric,
  unique (station_id, produit)
);
alter table public.station_cuves enable row level security;
create policy p_station_cuves_sel on public.station_cuves for select using (auth.role() = 'authenticated');
create policy p_station_cuves_ins on public.station_cuves for insert
  with check (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy p_station_cuves_upd on public.station_cuves for update
  using (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy p_station_cuves_del on public.station_cuves for delete
  using (is_admin() or (my_permissions() && array['manage_stations_config']));
create policy tenant_isolation on public.station_cuves as restrictive for all
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());

create or replace function public.recompute_daily_stock(p_station_id bigint, p_produit text, p_report_date date)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare v_champ text; v_max numeric; v_actuel numeric; v_cuve_actuelle numeric; v_extra jsonb;
begin
  if p_produit = 'gasoil' then
    select max(r.cuve_apres) into v_max
      from order_receptions r join fuel_orders o on o.id = r.order_id
      where r.station_id = p_station_id and r.report_date = p_report_date
        and o.station_id = p_station_id and o.produit = p_produit and r.cuve_apres is not null;
    if v_max is null then return; end if;
    select gas_stock into v_actuel from public.daily_reports where station_id = p_station_id and report_date = p_report_date;
    if v_actuel is not null and v_actuel >= v_max then return; end if;
    insert into public.daily_reports (station_id, report_date, gas_stock) values (p_station_id, p_report_date, v_max)
      on conflict (station_id, report_date) do update set gas_stock = greatest(coalesce(public.daily_reports.gas_stock, v_max), v_max);
    return;
  end if;
  if p_produit = 'essence' then
    select max(r.cuve_apres) into v_max
      from order_receptions r join fuel_orders o on o.id = r.order_id
      where r.station_id = p_station_id and r.report_date = p_report_date
        and o.station_id = p_station_id and o.produit = p_produit and r.cuve_apres is not null;
    if v_max is null then return; end if;
    select ess_stock into v_actuel from public.daily_reports where station_id = p_station_id and report_date = p_report_date;
    if v_actuel is not null and v_actuel >= v_max then return; end if;
    insert into public.daily_reports (station_id, report_date, ess_stock) values (p_station_id, p_report_date, v_max)
      on conflict (station_id, report_date) do update set ess_stock = greatest(coalesce(public.daily_reports.ess_stock, v_max), v_max);
    return;
  end if;

  -- Tout autre produit : jamais essence/gasoil, suivi générique dans
  -- carburant_extra[p_produit].cuve — exige une cuve configurée, sinon échoue
  -- explicitement plutôt que d'imputer silencieusement à l'essence.
  if not exists (select 1 from public.station_cuves where station_id = p_station_id and produit = p_produit) then
    raise exception 'Cuve non configurée pour % à la station % — créez-la dans station_cuves avant de réceptionner.', p_produit, p_station_id;
  end if;
  select max(r.cuve_apres) into v_max
    from order_receptions r join fuel_orders o on o.id = r.order_id
    where r.station_id = p_station_id and r.report_date = p_report_date
      and o.station_id = p_station_id and o.produit = p_produit and r.cuve_apres is not null;
  if v_max is null then return; end if;
  select carburant_extra into v_extra from public.daily_reports where station_id = p_station_id and report_date = p_report_date;
  v_cuve_actuelle := (v_extra -> p_produit ->> 'cuve')::numeric;
  if v_cuve_actuelle is not null and v_cuve_actuelle >= v_max then return; end if;
  insert into public.daily_reports (station_id, report_date, carburant_extra)
    values (p_station_id, p_report_date, jsonb_build_object(p_produit, jsonb_build_object('cuve', v_max)))
  on conflict (station_id, report_date) do update set carburant_extra =
    coalesce(public.daily_reports.carburant_extra, '{}'::jsonb) ||
    jsonb_build_object(p_produit,
      coalesce(public.daily_reports.carburant_extra -> p_produit, '{}'::jsonb) ||
      jsonb_build_object('cuve', greatest(coalesce((public.daily_reports.carburant_extra -> p_produit ->> 'cuve')::numeric, v_max), v_max))
    );
end;
$function$;

commit;

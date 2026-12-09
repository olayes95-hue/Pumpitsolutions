-- ============================================================
--  MIGRATION v199 — Seuil de rentabilité porté en SQL (source unique), pour être
--  exploité à la fois par Finance.jsx et par la Prévision de commande.
--
--  Mirrors calculerSeuilMois(moisStr) de Finance.jsx ligne à ligne — évite de dupliquer
--  cette formule en JS dans Prevision.jsx (pattern de bug déjà coûteux cette session :
--  la même formule copiée dans plusieurs fichiers, désynchronisée).
--
--  SECURITY INVOKER (pas definer) : ne lit que des vues/tables déjà protégées par RLS,
--  comme le fait déjà le JS côté client — aucune élévation de privilège nécessaire.
-- ============================================================

begin;

create or replace function public.seuil_rentabilite_mois(p_station_id bigint, p_mois text)
returns numeric language plpgsql stable security invoker set search_path = public as $$
declare
  v_org bigint; v_loyer_sous_contrat boolean; v_superette_reelle boolean; v_taux_superette numeric; v_marge_unitaire numeric;
  v_litres numeric; v_comm_carb numeric; v_comm_gaz_lub numeric; v_ventes_superette numeric; v_comm_superette numeric;
  v_autres_produits numeric; v_tot_manuel numeric; v_tot_auto numeric; v_perte numeric; v_remb numeric;
  v_loyer_fixe numeric; v_loyer_auto numeric; v_loyer_retenu numeric; v_tot_charges numeric; v_marge_effective numeric;
begin
  select organisation_id, loyer_sous_contrat into v_org, v_loyer_sous_contrat from stations where id = p_station_id;
  select superette_commission_reelle, taux_superette, marge_unitaire into v_superette_reelle, v_taux_superette, v_marge_unitaire
    from settings where organisation_id = v_org;

  select litres_carburant, commission_carburant, ventes_superette into v_litres, v_comm_carb, v_ventes_superette
    from v_ventes_mensuelles where station_id = p_station_id and mois = p_mois;
  if v_litres is null then return null; end if;

  select coalesce(sum(commission_gaz + commission_lubrifiant + commission_gaz_promo), 0) into v_comm_gaz_lub
    from v_commission_reelle_mensuelle where station_id = p_station_id and mois = p_mois;

  if v_superette_reelle then
    select coalesce(sum(commission_superette), 0) into v_comm_superette
      from v_commission_superette_mensuelle where station_id = p_station_id and mois = p_mois;
  else
    v_comm_superette := coalesce(v_ventes_superette, 0) * coalesce(v_taux_superette, 0) / 100;
  end if;

  select coalesce(sum(montant), 0) into v_autres_produits from charges
    where station_id = p_station_id and mois = p_mois and categorie = 'AUTRES_PRODUITS';
  select coalesce(sum(montant), 0) into v_tot_manuel from charges
    where station_id = p_station_id and mois = p_mois and categorie not in ('AUTRES_PRODUITS','IMPOT_RESULTAT')
      and not (categorie = 'LOYER' and v_loyer_sous_contrat);
  select coalesce(sum(montant), 0) into v_tot_auto from expenses
    where station_id = p_station_id and to_char(report_date,'YYYY-MM') = p_mois and categorie != 'SUPERETTE'
      and not (categorie = 'LOYER' and v_loyer_sous_contrat);
  select coalesce(sum(perte_montant), 0) into v_perte from v_pertes_mensuelles where station_id = p_station_id and mois = p_mois;
  select coalesce(sum(montant), 0) into v_remb from client_remboursements
    where station_id = p_station_id and to_char(report_date,'YYYY-MM') = p_mois;

  select coalesce(sum(montant), 0) into v_loyer_fixe from charges
    where station_id = p_station_id and mois = p_mois and categorie = 'LOYER';
  select coalesce(loyer_total, 0) into v_loyer_auto from v_loyer_mensuel where station_id = p_station_id and mois = p_mois;
  v_loyer_retenu := case when v_loyer_sous_contrat then (case when v_loyer_fixe > 0 then v_loyer_fixe else coalesce(v_loyer_auto, 0) end) else 0 end;

  v_tot_charges := v_tot_auto + v_tot_manuel + v_perte - v_remb + v_loyer_retenu;
  v_marge_effective := case when v_litres > 0 then v_comm_carb / v_litres else coalesce(v_marge_unitaire, 0) end;
  if v_marge_effective <= 0 then return null; end if;

  return greatest(0, (v_tot_charges - v_comm_gaz_lub - v_comm_superette - v_autres_produits) / v_marge_effective);
end;
$$;

revoke execute on function public.seuil_rentabilite_mois(bigint, text) from anon;

commit;

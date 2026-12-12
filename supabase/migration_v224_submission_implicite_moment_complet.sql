-- ============================================================
--  MIGRATION v224 — enregistrer_saisie_jour() marque aussi un autre moment
--  "fait" quand ses champs obligatoires sont bien remplis, même si ce n'est
--  pas lui qui a été explicitement envoyé.
--
--  Signalé par l'utilisateur : le chef de piste remplit parfois le 16h ET le
--  soir dans la foulée, sans cliquer "Envoyer" sur le 16h — il passe
--  directement à l'onglet Soir et envoie une seule fois. Les données du 16h
--  (relevés compteurs e1..eN/g1..gN) sont bien enregistrées dans la même
--  ligne daily_reports (déjà le cas avant cette migration, aucun changement
--  là-dessus) — mais submissions n'enregistrait QUE p_moment (ici 'soir'),
--  jamais 'apres-midi'. Résultat : la coche "16h" du Journal/Aujourd'hui à
--  faire restait à tort non cochée, alors que les relevés étaient bien là.
--
--  Même raisonnement appliqué symétriquement au matin (e1_m..eN_m/g1_m..gN_m)
--  — un chef de piste pourrait tout aussi bien remplir matin+16h d'un coup et
--  n'envoyer qu'au 16h.
--
--  N'affecte que submissions (traçabilité "ce moment a été envoyé") — ne
--  change rien à l'écriture de daily_reports, déjà correcte.
-- ============================================================

begin;

create or replace function public.enregistrer_saisie_jour(p_station_id bigint, p_report_date date, p_moment text, p_payload jsonb, p_set_matin boolean, p_snapshot jsonb default '[]'::jsonb, p_expenses jsonb default '[]'::jsonb, p_deliveries jsonb default '[]'::jsonb, p_deposits jsonb default '[]'::jsonb, p_superette_cogs numeric default null::numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row public.daily_reports%rowtype; v_full jsonb; v_row_json jsonb;
  v_nb int; v_matin_complet boolean := true; v_16h_complet boolean := true; i int;
begin
  if not (public.is_admin() or (p_station_id = public.my_station() and p_report_date >= current_date - public.jours_correction_gerant())) then
    raise exception 'Non autorisé : vous ne pouvez pas enregistrer la saisie pour cette station ou cette date.';
  end if;

  v_full := p_payload || jsonb_build_object('station_id', p_station_id, 'report_date', p_report_date, 'created_by', auth.uid());
  v_row := jsonb_populate_record(null::public.daily_reports, v_full);

  insert into public.daily_reports (
    station_id, report_date, created_by, lubrifiant_stock, lubrifiant_vendu, note,
    ess_litres, ess_pu, ess_bon, ess_espece, gas_litres, gas_pu, gas_bon, gas_espece,
    gaz_espece, superette_espece, lubrifiant_espece, mobile_money, gaz_promo_stock, gaz_promo_vendu, gaz_promo_espece,
    carburant_extra,
    e1, e2, e3, e4, e5, e6, e7, e8, e9, e10,
    g1, g2, g3, g4, g5, g6, g7, g8, g9, g10,
    e1_m, e2_m, e3_m, e4_m, e5_m, e6_m, e7_m, e8_m, e9_m, e10_m,
    g1_m, g2_m, g3_m, g4_m, g5_m, g6_m, g7_m, g8_m, g9_m, g10_m,
    total_bon_cumul, ess_stock, gas_stock,
    gaz_stock_3, gaz_stock_6, gaz_stock_12, gaz_stock_38,
    gaz_vendu_3, gaz_vendu_6, gaz_vendu_12, gaz_vendu_38,
    ess_stock_matin, gas_stock_matin
  ) values (
    v_row.station_id, v_row.report_date, v_row.created_by, v_row.lubrifiant_stock, v_row.lubrifiant_vendu, v_row.note,
    v_row.ess_litres, v_row.ess_pu, v_row.ess_bon, v_row.ess_espece, v_row.gas_litres, v_row.gas_pu, v_row.gas_bon, v_row.gas_espece,
    v_row.gaz_espece, v_row.superette_espece, v_row.lubrifiant_espece, v_row.mobile_money, v_row.gaz_promo_stock, v_row.gaz_promo_vendu, v_row.gaz_promo_espece,
    v_row.carburant_extra,
    v_row.e1, v_row.e2, v_row.e3, v_row.e4, v_row.e5, v_row.e6, v_row.e7, v_row.e8, v_row.e9, v_row.e10,
    v_row.g1, v_row.g2, v_row.g3, v_row.g4, v_row.g5, v_row.g6, v_row.g7, v_row.g8, v_row.g9, v_row.g10,
    v_row.e1_m, v_row.e2_m, v_row.e3_m, v_row.e4_m, v_row.e5_m, v_row.e6_m, v_row.e7_m, v_row.e8_m, v_row.e9_m, v_row.e10_m,
    v_row.g1_m, v_row.g2_m, v_row.g3_m, v_row.g4_m, v_row.g5_m, v_row.g6_m, v_row.g7_m, v_row.g8_m, v_row.g9_m, v_row.g10_m,
    v_row.total_bon_cumul, v_row.ess_stock, v_row.gas_stock,
    v_row.gaz_stock_3, v_row.gaz_stock_6, v_row.gaz_stock_12, v_row.gaz_stock_38,
    v_row.gaz_vendu_3, v_row.gaz_vendu_6, v_row.gaz_vendu_12, v_row.gaz_vendu_38,
    v_row.ess_stock_matin, v_row.gas_stock_matin
  )
  on conflict (station_id, report_date) do update set
    created_by = excluded.created_by,
    lubrifiant_stock = excluded.lubrifiant_stock,
    lubrifiant_vendu = excluded.lubrifiant_vendu,
    note = excluded.note,
    ess_litres = excluded.ess_litres, ess_pu = excluded.ess_pu, ess_bon = excluded.ess_bon, ess_espece = excluded.ess_espece,
    gas_litres = excluded.gas_litres, gas_pu = excluded.gas_pu, gas_bon = excluded.gas_bon, gas_espece = excluded.gas_espece,
    gaz_espece = excluded.gaz_espece, superette_espece = excluded.superette_espece, lubrifiant_espece = excluded.lubrifiant_espece,
    mobile_money = excluded.mobile_money, gaz_promo_stock = excluded.gaz_promo_stock, gaz_promo_vendu = excluded.gaz_promo_vendu, gaz_promo_espece = excluded.gaz_promo_espece,
    carburant_extra = excluded.carburant_extra,
    e1 = excluded.e1, e2 = excluded.e2, e3 = excluded.e3, e4 = excluded.e4, e5 = excluded.e5,
    e6 = excluded.e6, e7 = excluded.e7, e8 = excluded.e8, e9 = excluded.e9, e10 = excluded.e10,
    g1 = excluded.g1, g2 = excluded.g2, g3 = excluded.g3, g4 = excluded.g4, g5 = excluded.g5,
    g6 = excluded.g6, g7 = excluded.g7, g8 = excluded.g8, g9 = excluded.g9, g10 = excluded.g10,
    e1_m = excluded.e1_m, e2_m = excluded.e2_m, e3_m = excluded.e3_m, e4_m = excluded.e4_m, e5_m = excluded.e5_m,
    e6_m = excluded.e6_m, e7_m = excluded.e7_m, e8_m = excluded.e8_m, e9_m = excluded.e9_m, e10_m = excluded.e10_m,
    g1_m = excluded.g1_m, g2_m = excluded.g2_m, g3_m = excluded.g3_m, g4_m = excluded.g4_m, g5_m = excluded.g5_m,
    g6_m = excluded.g6_m, g7_m = excluded.g7_m, g8_m = excluded.g8_m, g9_m = excluded.g9_m, g10_m = excluded.g10_m,
    total_bon_cumul = excluded.total_bon_cumul,
    ess_stock = excluded.ess_stock, gas_stock = excluded.gas_stock,
    gaz_stock_3 = excluded.gaz_stock_3, gaz_stock_6 = excluded.gaz_stock_6, gaz_stock_12 = excluded.gaz_stock_12, gaz_stock_38 = excluded.gaz_stock_38,
    gaz_vendu_3 = excluded.gaz_vendu_3, gaz_vendu_6 = excluded.gaz_vendu_6, gaz_vendu_12 = excluded.gaz_vendu_12, gaz_vendu_38 = excluded.gaz_vendu_38,
    ess_stock_matin = case when p_set_matin then excluded.ess_stock_matin else public.daily_reports.ess_stock_matin end,
    gas_stock_matin = case when p_set_matin then excluded.gas_stock_matin else public.daily_reports.gas_stock_matin end
  returning to_jsonb(public.daily_reports.*) into v_row_json;

  insert into public.stock_declarations_snapshot (station_id, categorie, produit, report_date, stock_theorique_a_la_declaration, stock_declare, ecart_initial)
  select p_station_id, 'lubrifiant', x.produit, p_report_date, x.stock_theorique_a_la_declaration, x.stock_declare, x.ecart_initial
  from jsonb_to_recordset(p_snapshot) as x(produit text, stock_theorique_a_la_declaration numeric, stock_declare numeric, ecart_initial numeric)
  on conflict (station_id, categorie, produit, report_date) do update set
    stock_theorique_a_la_declaration = excluded.stock_theorique_a_la_declaration,
    stock_declare = excluded.stock_declare,
    ecart_initial = excluded.ecart_initial;

  delete from public.expenses where report_date = p_report_date and station_id = p_station_id;
  insert into public.expenses (report_date, station_id, categorie, montant, motif, justificatif, photo_path, non_cash, poles, client_id, created_by)
  select p_report_date, p_station_id, coalesce(x.categorie, 'AUTRE'), x.montant, x.motif, true, x.photo_path,
    coalesce(x.non_cash, false), coalesce(x.poles, '[]'::jsonb), x.client_id, auth.uid()
  from jsonb_to_recordset(p_expenses) as x(categorie text, montant numeric, motif text, photo_path text, non_cash boolean, poles jsonb, client_id bigint);

  delete from public.deliveries where report_date = p_report_date and station_id = p_station_id;
  insert into public.deliveries (report_date, station_id, type, quantite, unite, pu_achat, montant, fournisseur, supplier_id, note, created_by)
  select p_report_date, p_station_id, coalesce(x.type, 'autre'), x.quantite, x.unite, x.pu_achat, x.montant, x.fournisseur, x.supplier_id, x.note, auth.uid()
  from jsonb_to_recordset(p_deliveries) as x(type text, quantite numeric, unite text, pu_achat numeric, montant numeric, fournisseur text, supplier_id bigint, note text);

  delete from public.deposits where report_date = p_report_date and station_id = p_station_id;
  insert into public.deposits (report_date, station_id, pole, montant, periode_debut, periode_fin, deposit_date, photo_path, created_by)
  select p_report_date, p_station_id, coalesce(x.pole, 'carburant'), x.montant, x.periode_debut, x.periode_fin, x.periode_fin, x.photo_path, auth.uid()
  from jsonb_to_recordset(p_deposits) as x(pole text, montant numeric, periode_debut date, periode_fin date, photo_path text);

  delete from public.stock_movements
    where station_id = p_station_id and date_mouvement = p_report_date and source = 'vente' and categorie in ('gaz', 'lubrifiant');

  delete from public.stock_movements
    where station_id = p_station_id and date_mouvement = p_report_date and source = 'vente' and categorie = 'superette';
  if p_superette_cogs is not null and p_superette_cogs <> 0 then
    insert into public.stock_movements (station_id, categorie, type, valeur, source, note, date_mouvement, created_by)
      values (p_station_id, 'superette', 'sortie', p_superette_cogs, 'vente', 'coût de revient', p_report_date, auth.uid());
  end if;

  insert into public.submissions (report_date, station_id, moment, created_by)
    values (p_report_date, p_station_id, p_moment, auth.uid());

  -- Marque aussi "matin" / "16h" comme faits si leurs relevés obligatoires sont bien tous
  -- remplis dans cette même saisie, même quand ce n'est pas le moment explicitement envoyé
  -- (chef de piste qui remplit deux moments d'affilée sans cliquer "Envoyer" sur le premier).
  select least(10, greatest(1, coalesce(nombre_machines, 4))) into v_nb from public.stations where id = p_station_id;
  for i in 1..v_nb loop
    if (v_row_json->>('e'||i||'_m')) is null or (v_row_json->>('g'||i||'_m')) is null then v_matin_complet := false; end if;
    if (v_row_json->>('e'||i)) is null or (v_row_json->>('g'||i)) is null then v_16h_complet := false; end if;
  end loop;

  if p_moment <> 'matin' and v_matin_complet and not exists (
    select 1 from public.submissions where report_date = p_report_date and station_id = p_station_id and moment = 'matin'
  ) then
    insert into public.submissions (report_date, station_id, moment, created_by) values (p_report_date, p_station_id, 'matin', auth.uid());
  end if;
  if p_moment <> 'apres-midi' and v_16h_complet and not exists (
    select 1 from public.submissions where report_date = p_report_date and station_id = p_station_id and moment = 'apres-midi'
  ) then
    insert into public.submissions (report_date, station_id, moment, created_by) values (p_report_date, p_station_id, 'apres-midi', auth.uid());
  end if;
end;
$function$;

commit;

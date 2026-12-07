-- ============================================================
--  MIGRATION v189 — Bug latent corrigé : doublons possibles sur la saisie vendeuse supérette.
--
--  enregistrer_vente_superette_jour (migration_v122) est SECURITY INVOKER et fait, pour
--  remplacer la journée précédente avant de réinsérer :
--    delete from stock_movements where station_id = p_station_id and categorie = 'superette' and ref = p_ref;
--  Or la policy p_mvt_del de stock_movements est `using (is_admin())` — ADMIN UNIQUEMENT.
--  Pour une vendeuse (non-admin), ce delete ne supprime donc silencieusement RIEN (RLS le
--  bloque sans lever d'erreur — un DELETE qui ne correspond à aucune ligne visible n'échoue
--  jamais), puis l'insert qui suit ajoute quand même les nouvelles lignes À CÔTÉ des
--  anciennes. Concrètement : si la vendeuse ressaisit le même jour deux fois (ex. pour
--  corriger une quantité), ses mouvements de stock de ce jour-là se dupliquent au lieu d'être
--  remplacés — aucun doublon trouvé en production à ce jour (vérifié), mais la prochaine
--  correction du même jour y serait exposée.
--
--  Corrigé en reprenant le même schéma que enregistrer_saisie_jour (celui du gérant) :
--  SECURITY DEFINER + vérification explicite d'autorisation en première ligne du corps de
--  fonction (is_admin() ou p_station_id = my_station()), plutôt que d'élargir la policy
--  p_mvt_del elle-même — ça aurait permis à n'importe quel utilisateur de sa station de
--  supprimer directement n'importe quelle ligne de stock_movements par un appel Supabase
--  direct, une surface d'écriture plus large que nécessaire pour ce correctif.
--
--  Corps de fonction inchangé à part l'ajout de la vérification — vérifié verbatim contre la
--  définition vivante en production avant d'écrire cette migration.
-- ============================================================

begin;

create or replace function public.enregistrer_vente_superette_jour(
  p_station_id bigint, p_report_date date, p_superette_espece numeric,
  p_sales jsonb default '[]'::jsonb, p_mouvements jsonb default '[]'::jsonb, p_ref text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or p_station_id = my_station()) then
    raise exception 'Non autorisé : vous ne pouvez pas enregistrer la vente supérette pour cette station.';
  end if;

  insert into public.daily_reports (station_id, report_date, superette_espece, created_by)
    values (p_station_id, p_report_date, p_superette_espece, auth.uid())
    on conflict (station_id, report_date) do update set
      superette_espece = excluded.superette_espece, created_by = excluded.created_by;

  delete from public.superette_sales where station_id = p_station_id and report_date = p_report_date;
  insert into public.superette_sales (station_id, report_date, product_id, nom, quantite, prix_vente, montant, created_by)
  select p_station_id, p_report_date, (x.product_id)::bigint, x.nom, x.quantite, x.prix_vente, x.montant, auth.uid()
  from jsonb_to_recordset(p_sales) as x(product_id bigint, nom text, quantite numeric, prix_vente numeric, montant numeric);

  delete from public.stock_movements where station_id = p_station_id and categorie = 'superette' and ref = p_ref;
  insert into public.stock_movements (station_id, categorie, type, source, produit, quantite, note, ref, date_mouvement, created_by)
  select p_station_id, 'superette', x.type, x.source, x.produit, x.quantite, x.note, p_ref, p_report_date, auth.uid()
  from jsonb_to_recordset(p_mouvements) as x(type text, source text, produit text, quantite numeric, note text);

  insert into public.submissions (report_date, station_id, moment, created_by)
    values (p_report_date, p_station_id, 'superette', auth.uid());
end;
$$;

commit;

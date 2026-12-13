-- Permet aux ventes caisse (Stock.jsx) de compter comme "déjà détaillées" dans la
-- réconciliation CA supérette (chargerVentesADetailler, Submit.jsx > "CA supérette à
-- détailler") sans jamais être effacées par le delete-puis-insert (jusqu'ici non scopé) de
-- enregistrer_vente_superette_jour() quand la vendeuse utilise ensuite la grille de Submit.jsx
-- le même jour. Demande explicite de l'utilisateur.
--
-- Testé en transaction annulée : une ligne superette_sales origine='caisse' insérée avant,
-- survit intacte à un appel enregistrer_vente_superette_jour() pour le même jour (qui
-- n'insère/ne supprime que ses propres lignes origine='saisie_jour').
alter table public.superette_sales add column if not exists origine text not null default 'saisie_jour';
alter table public.superette_sales drop constraint if exists superette_sales_origine_check;
alter table public.superette_sales add constraint superette_sales_origine_check check (origine in ('saisie_jour', 'caisse'));

create or replace function public.enregistrer_vente_superette_jour(p_station_id bigint, p_report_date date, p_superette_espece numeric, p_sales jsonb DEFAULT '[]'::jsonb, p_mouvements jsonb DEFAULT '[]'::jsonb, p_ref text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (is_admin() or p_station_id = my_station()) then
    raise exception 'Non autorisé : vous ne pouvez pas enregistrer la vente supérette pour cette station.';
  end if;

  insert into public.daily_reports (station_id, report_date, superette_espece, created_by)
    values (p_station_id, p_report_date, p_superette_espece, auth.uid())
    on conflict (station_id, report_date) do update set
      superette_espece = excluded.superette_espece, created_by = excluded.created_by;

  delete from public.superette_sales where station_id = p_station_id and report_date = p_report_date and origine = 'saisie_jour';
  insert into public.superette_sales (station_id, report_date, product_id, nom, quantite, prix_vente, montant, created_by, origine)
  select p_station_id, p_report_date, (x.product_id)::bigint, x.nom, x.quantite, x.prix_vente, x.montant, auth.uid(), 'saisie_jour'
  from jsonb_to_recordset(p_sales) as x(product_id bigint, nom text, quantite numeric, prix_vente numeric, montant numeric);

  delete from public.stock_movements where station_id = p_station_id and categorie = 'superette' and ref = p_ref;
  insert into public.stock_movements (station_id, categorie, type, source, produit, quantite, note, ref, date_mouvement, created_by)
  select p_station_id, 'superette', x.type, x.source, x.produit, x.quantite, x.note, p_ref, p_report_date, auth.uid()
  from jsonb_to_recordset(p_mouvements) as x(type text, source text, produit text, quantite numeric, note text);

  insert into public.submissions (report_date, station_id, moment, created_by)
    values (p_report_date, p_station_id, 'superette', auth.uid());
end;
$function$;

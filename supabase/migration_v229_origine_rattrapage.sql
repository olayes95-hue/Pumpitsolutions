-- Ajoute 'rattrapage' aux origines valides de superette_sales — le détail fait a posteriori
-- depuis "Mes dernières entrées/sorties" ou le nouveau panneau "Jours à rattraper" de Stock.jsx
-- compte maintenant lui aussi dans la réconciliation CA supérette, avec une origine distincte
-- de 'caisse' (vente en temps réel) pour un audit futur si besoin.
alter table public.superette_sales drop constraint if exists superette_sales_origine_check;
alter table public.superette_sales add constraint superette_sales_origine_check check (origine in ('saisie_jour', 'caisse', 'rattrapage'));

import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !key) {
  console.warn('⚠️ VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY manquants. Copie .env.example en .env.')
}

// PAS de `lock` personnalisé ici : ça ferait basculer le SDK sur son ancien chemin de
// verrouillage déprécié (qui enveloppe CHAQUE opération d'auth dans le lock fourni). Testé
// et ça a cassé le chargement en prod (tout restait bloqué indéfiniment) — la version actuelle
// du SDK gère déjà les rafraîchissements sans ce verrou par défaut (chemin "lockless").
export const supabase = createClient(url || 'http://localhost', key || 'anon')
export const BORDEREAUX_BUCKET = 'bordereaux'

// supabase.functions.invoke() : dès que la fonction répond en non-2xx (y compris une erreur
// gérée, ex. "Permission requise"), le SDK renvoie `error.message` générique ("Edge Function
// returned a non-2xx status code") et avale le vrai message — il faut relire le corps de la
// réponse via `error.context`. Constaté en prod : l'utilisateur ne voyait que le message
// générique, jamais la raison réelle (admin-create-agent, même bug déjà présent sur
// admin-update-email). À utiliser à la place de `error.message` partout où un edge function
// est appelé : `fail(await edgeErrorMessage(error) || data?.error)`.
export async function edgeErrorMessage(error) {
  if (!error) return ''
  try { const body = await error.context?.json(); if (body?.error) return body.error } catch { /* corps non-JSON ou déjà consommé */ }
  return error.message || String(error)
}

import { createContext, useContext, useEffect, useState } from 'react'

// Visionneuse de photo intégrée à l'appli — demande explicite de l'utilisateur : jusqu'ici
// PhotoLink/PhotoImage/PhotoThumb (lib/photos.jsx) ouvraient chacun un nouvel onglet/fenêtre.
// Un seul provider, monté une fois à la racine (main.jsx), partagé par toute l'appli via
// usePhotoViewer() — pas de prop-drilling à travers les ~10 pages qui affichent des photos.
const PhotoViewerContext = createContext(null)

export function PhotoViewerProvider({ children }) {
  const [state, setState] = useState(null)   // null | { url, title }
  const openPhoto = (url, title) => url && setState({ url, title })
  const closePhoto = () => setState(null)

  useEffect(() => {
    if (!state) return
    const onKey = (e) => { if (e.key === 'Escape') closePhoto() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state])

  return (
    <PhotoViewerContext.Provider value={openPhoto}>
      {children}
      {state && (
        <div role="dialog" aria-modal="true" onClick={closePhoto}
          style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(10,12,16,.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'var(--sp-6)' }}>
          <div style={{ position: 'absolute', top: 'var(--sp-5)', right: 'var(--sp-5)', display: 'flex', gap: 'var(--sp-3)' }}>
            <a href={state.url} download onClick={e => e.stopPropagation()} target="_blank" rel="noreferrer"
              style={{ width: 40, height: 40, borderRadius: 'var(--radius-full)', background: 'rgba(255,255,255,.12)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', font: '600 20px/1 var(--font-ui)' }}
              title="Télécharger / ouvrir dans un onglet">⭳</a>
            <button type="button" onClick={closePhoto}
              style={{ width: 40, height: 40, borderRadius: 'var(--radius-full)', border: 0, background: 'rgba(255,255,255,.12)', color: '#FFFFFF', cursor: 'pointer', font: '600 20px/1 var(--font-ui)' }}
              aria-label="Fermer" title="Fermer (Échap)">×</button>
          </div>
          {state.title && <div style={{ color: '#FFFFFF', font: 'var(--fw-semibold) 15px/1.3 var(--font-ui)', marginBottom: 'var(--sp-4)', textAlign: 'center' }}>{state.title}</div>}
          <img src={state.url} alt={state.title || 'Photo'} onClick={e => e.stopPropagation()}
            style={{ maxWidth: '90vw', maxHeight: '80vh', objectFit: 'contain', borderRadius: 'var(--radius-2)', boxShadow: '0 20px 60px rgba(0,0,0,.5)' }} />
        </div>
      )}
    </PhotoViewerContext.Provider>
  )
}

// Retourne openPhoto(url, title?) — hors provider (ne devrait jamais arriver, monté à la
// racine), se rabat sur un nouvel onglet plutôt que de planter.
export function usePhotoViewer() {
  const ctx = useContext(PhotoViewerContext)
  return ctx || ((url) => url && window.open(url, '_blank', 'noopener'))
}

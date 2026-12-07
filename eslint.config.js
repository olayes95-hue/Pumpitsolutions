import js from '@eslint/js'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettierConfig from 'eslint-config-prettier'

// Lot 1 (PLAN_DETTE_TECHNIQUE.md) : config volontairement en avertissements ("warn"), pas en
// erreur ("error"), au démarrage — la CI ne doit pas bloquer les PR sur un passif de centaines
// d'avertissements accumulés avant l'arrivée du linter. À resserrer en erreur, fichier par
// fichier au fur et à mesure qu'il est modifié, pas en un seul passage global.
// downgrade() ramène tout rule-set "recommended" (qui déclare ses propres règles en "error")
// à "warn" — sans ça, les configs recommandées des plugins réintroduisent le blocage qu'on
// vient justement de désactiver.
function downgrade(rules) {
  return Object.fromEntries(Object.entries(rules).map(([k, v]) => {
    const sev = Array.isArray(v) ? v[0] : v
    if (sev === 'error' || sev === 2) return [k, Array.isArray(v) ? ['warn', ...v.slice(1)] : 'warn']
    return [k, v]
  }))
}

export default [
  { ignores: ['dist/**', 'node_modules/**', '.archify/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { window: 'readonly', document: 'readonly', navigator: 'readonly', console: 'readonly', process: 'readonly', fetch: 'readonly', URL: 'readonly', FormData: 'readonly', localStorage: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly' },
    },
    plugins: { react, 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...downgrade(react.configs.recommended.rules),
      ...downgrade(reactHooks.configs.recommended.rules),
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      // Texte français en dur dans le JSX : l'apostrophe littérale est la norme dans tout le
      // projet (ex. "l'écart"), pas une erreur à corriger — règle pensée pour l'anglais.
      'react/no-unescaped-entities': 'off',
      // Pattern établi et intentionnel dans tout le projet : `useEffect(() => { load() }, [])`
      // avec un `load()` async qui appelle `setState`. Le désactiver évite des centaines
      // d'avertissements sur un choix déjà fait, pas une dette à corriger au Lot 1.
      'react-hooks/set-state-in-effect': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-undef': 'warn',
      'react-hooks/rules-of-hooks': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': 'warn',
      'no-empty': 'warn',
      'no-constant-condition': 'warn',
      'no-useless-escape': 'warn',
      'no-irregular-whitespace': 'warn',
      'no-sparse-arrays': 'warn',
    },
    settings: { react: { version: 'detect' } },
  },
  {
    files: ['tests/**/*.{js,jsx}', 'src/**/__tests__/**/*.{js,jsx}'],
    languageOptions: { globals: { describe: 'readonly', it: 'readonly', test: 'readonly', expect: 'readonly', beforeEach: 'readonly', afterEach: 'readonly', vi: 'readonly' } },
  },
  {
    files: ['*.config.js', 'vite.config.js', 'vitest.config.js', 'eslint.config.js'],
    languageOptions: { globals: { process: 'readonly', __dirname: 'readonly', module: 'readonly' } },
  },
  prettierConfig,
]

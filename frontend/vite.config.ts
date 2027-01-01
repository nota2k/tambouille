import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    // Un DOM simulé : les composants et les vues sont montés pour de vrai, avec
    // leur store et leur routeur. Seul le réseau est remplacé, à l'adaptateur
    // d'axios (voir `src/__tests__/harness.ts`).
    environment: 'happy-dom',
    // Lues à l'import par `media.ts`, `keycloak.ts` et le client d'API. Fixées
    // ici pour qu'un `.env` local ne change pas le résultat des tests.
    env: {
      VITE_API_BASE_URL: 'http://api.test/api',
      VITE_R2_PUBLIC_URL: 'https://media.test',
      VITE_GOOGLE_CLIENT_ID: 'google-client-test',
      VITE_KEYCLOAK_ISSUER: 'https://realm.test/realms/club',
      VITE_KEYCLOAK_CLIENT_ID: 'tambouille-test',
      VITE_SITE_URL: 'https://site.test',
    },
    environmentOptions: {
      // Aucun test ne doit sortir sur le réseau : ni script tiers, ni iframe.
      happyDOM: {
        settings: {
          disableJavaScriptFileLoading: true,
          disableCSSFileLoading: true,
          disableIframePageLoading: true,
          handleDisabledFileLoadingAsSuccess: true,
        },
      },
    },
    include: ['src/**/__tests__/*.spec.ts'],
    setupFiles: ['src/__tests__/setup.ts'],
    coverage: {
      provider: 'v8',
      // Tout le code écrit à la main, y compris les fichiers qu'aucun test
      // n'importe : sans `include`, ceux-là disparaîtraient du calcul.
      include: ['src/**/*.{ts,vue}'],
      exclude: ['**/__tests__/**'],
      reporter: ['text', 'json-summary'],
      // Le seuil de l'ADR-0007. La CI passe par `npm run test:cov`.
      thresholds: { lines: 90 },
    },
  },
})

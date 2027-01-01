import { createReadStream, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

/**
 * Livre les polices et l'icône du site avec le backoffice, sans les copier dans
 * le dépôt. Le reste de `public/` (`.htaccess`, `robots.txt`) ne doit pas suivre :
 * le backoffice a les siens.
 */
function sharedPublicFiles(): Plugin {
  const files = [
    'favicon.ico',
    ...readdirSync(path('./public/fonts')).map((name) => `fonts/${name}`),
  ]
  const types: Record<string, string> = {
    ico: 'image/x-icon',
    woff: 'font/woff',
    woff2: 'font/woff2',
  }

  return {
    name: 'tambouille:shared-public-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files.find((name) => req.url?.split('?')[0] === `/${name}`)
        if (!file) return next()
        res.setHeader('Content-Type', types[file.split('.').pop()!] ?? 'application/octet-stream')
        createReadStream(path(`./public/${file}`)).pipe(res)
      })
    },
    generateBundle() {
      for (const file of files) {
        this.emitFile({
          type: 'asset',
          fileName: file,
          source: readFileSync(path(`./public/${file}`)),
        })
      }
    },
  }
}

// Le backoffice : un second site, construit à part dans `dist-admin/`. Son code
// vit dans `src/admin/` ; `admin/` ne porte que sa page d'entrée et ses fichiers
// statiques.
export default defineConfig({
  root: path('./admin'),
  envDir: path('.'),
  publicDir: path('./admin/public'),
  // À part : les deux serveurs de développement peuvent tourner ensemble, et se
  // disputeraient sinon le même cache de dépendances.
  cacheDir: path('./node_modules/.vite-admin'),
  plugins: [vue(), tailwindcss(), sharedPublicFiles()],
  resolve: {
    alias: {
      '@': path('./src'),
    },
  },
  build: {
    outDir: '../dist-admin',
    emptyOutDir: true,
    // Livrées par le greffon, donc absentes au moment où la feuille est lue : sans
    // cela, chaque construction signalerait les huit polices comme introuvables.
    rolldownOptions: { external: [/^\/fonts\//] },
  },
  server: {
    port: 5174,
    // L'API n'accepte que l'adresse déclarée : un autre port serait refusé.
    strictPort: true,
    fs: { allow: ['..'] },
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})

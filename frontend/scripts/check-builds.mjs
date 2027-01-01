// Contrôle les deux sites construits, à la fin de `npm run build` : rien du
// backoffice chez les visiteurs, et un backoffice complet.
//
// Le repère est une classe Tailwind posée sur la racine d'`AdminApp` : elle
// laisse une trace dans le code comme dans la feuille de style. Ne pas l'écrire
// ici en entier : Tailwind lit aussi ce fichier, et la mettrait dans le site.
// Il ne couvre pas les autres modules de `src/admin/` : pour eux, un greffon de
// `vite.config.ts` arrête la construction du site.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const MARKER = 'tb-admin'
const root = fileURLToPath(new URL('..', import.meta.url))
const errors = []

/** Les fichiers texte d'un site construit, avec leur chemin depuis `frontend/`. */
function readSite(folder) {
  const path = join(root, folder)
  if (!existsSync(path)) {
    errors.push(`${folder} : dossier absent`)
    return []
  }
  return readdirSync(path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.(woff2?|ico)$/.test(entry.name))
    .map((entry) => {
      const file = join(entry.parentPath, entry.name)
      return { name: relative(root, file), text: readFileSync(file, 'utf8') }
    })
}

const site = readSite('dist')
const admin = readSite('dist-admin')

for (const { name, text } of site) {
  if (['.js', '.css', '.html'].includes(extname(name)) && text.includes(MARKER)) {
    errors.push(`${name} : contient du code ou du style du backoffice (« ${MARKER} »)`)
  }
}

// Sans le repère dans le backoffice, son absence du site ne prouverait rien.
for (const extension of ['.js', '.css']) {
  if (!admin.some(({ name, text }) => extname(name) === extension && text.includes(MARKER))) {
    errors.push(`dist-admin : aucun fichier ${extension} ne porte le repère « ${MARKER} »`)
  }
}

// Ce qui n'appartient qu'au site public.
for (const { name, text } of admin) {
  for (const word of ['googletagmanager', 'ROBOT_APERCU']) {
    if (text.includes(word)) errors.push(`${name} : contient « ${word} »`)
  }
}

const required = [
  'dist/index.html',
  'dist-admin/index.html',
  'dist-admin/.htaccess',
  'dist-admin/robots.txt',
  'dist-admin/favicon.ico',
  'dist-admin/fonts/rambla-400-latin.woff2',
]
for (const name of required) {
  if (!existsSync(join(root, name))) errors.push(`${name} : fichier absent`)
}

const htaccess = admin.find(({ name }) => name === join('dist-admin', '.htaccess'))
for (const header of ['X-Robots-Tag', 'X-Frame-Options', 'Referrer-Policy']) {
  if (htaccess && !htaccess.text.includes(header)) {
    errors.push(`${htaccess.name} : en-tête ${header} absent`)
  }
}

if (errors.length > 0) {
  console.error(`Sites construits refusés :\n${errors.map((error) => `  - ${error}`).join('\n')}`)
  process.exit(1)
}
console.log('Sites construits : dist et dist-admin sont conformes.')

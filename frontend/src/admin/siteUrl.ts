/** Une adresse du site public : il vit sur un autre domaine que le backoffice. */
export function siteUrl(path: string): string {
  return `${import.meta.env.VITE_SITE_URL}${path}`
}

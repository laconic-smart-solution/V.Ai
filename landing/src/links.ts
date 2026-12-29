/** Addresses of the other ctu sites, from .env. A link that is not set is left out of the page. */
function publicUrl(value: string | undefined): string | undefined {
  const url = value?.trim()
  return url && /^https?:\/\//.test(url) ? url : undefined
}

export const LINKS = {
  download: publicUrl(import.meta.env.VITE_DOWNLOADS_URL),
  app: publicUrl(import.meta.env.VITE_APP_URL),
  pricing: publicUrl(import.meta.env.VITE_PRICING_URL),
  guide: publicUrl(import.meta.env.VITE_INSTALLATION_GUIDE_URL),
  privacy: publicUrl(import.meta.env.VITE_PRIVACY_URL),
  terms: publicUrl(import.meta.env.VITE_TERMS_URL),
  api: publicUrl(import.meta.env.VITE_API_BASE_URL)?.replace(/\/$/, ''),
}

// Runs after both Vite builds. Writes one finished HTML file per language and a 404 page into dist,
// so the text is there for search engines and before the script loads.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { loadEnv } from 'vite'
import { CONTENT, LANGS, PATHS, render } from '../dist-ssr/entry-server.js'

const site = (loadEnv('production', process.cwd(), 'VITE_').VITE_SITE_URL ?? '').replace(/\/$/, '')
const template = await readFile('dist/index.html', 'utf8')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function page(lang, title, head, body, name) {
  return template
    .replace('<html lang="en">', `<html lang="${lang}">`)
    .replace('<title>C2U</title>', () => `<title>${esc(title)}</title>`)
    .replace('<!--head-->', () => head)
    .replace('<div id="root"></div>', () => `<div id="root" data-page="${name}">${body}</div>`)
}

for (const lang of LANGS) {
  const { meta, faq } = CONTENT[lang]
  const tags = [
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="C2U" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ]
  if (site) {
    tags.push(
      `<link rel="canonical" href="${site}${PATHS[lang]}" />`,
      `<meta property="og:url" content="${site}${PATHS[lang]}" />`,
      `<meta property="og:image" content="${site}/og.png" />`,
      ...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${site}${PATHS[l]}" />`),
      `<link rel="alternate" hreflang="x-default" href="${site}/" />`,
    )
  }
  const questions = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }
  tags.push(`<script type="application/ld+json">${JSON.stringify(questions).replace(/</g, '\\u003c')}</script>`)
  const folder = `dist${PATHS[lang]}`
  await mkdir(folder, { recursive: true })
  await writeFile(`${folder}index.html`, page(lang, meta.title, tags.join('\n    '), render(lang), 'home'))
}

await writeFile('dist/404.html', page('en', CONTENT.en.missing.title, '<meta name="robots" content="noindex" />', render('en', true), '404'))
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ''}`)
if (site) {
  const urls = LANGS.map((l) => `<url><loc>${site}${PATHS[l]}</loc></url>`).join('')
  await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`)
} else console.warn('VITE_SITE_URL is not set: no canonical address, share image or sitemap.')
await rm('dist-ssr', { recursive: true, force: true })
console.log(`Wrote ${LANGS.length} languages and 404.html`)

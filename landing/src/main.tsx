import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { App, NotFound } from './App'
import { langFromPath } from './content'
import './index.css'

const root = document.getElementById('root')!
const lang = langFromPath(location.pathname)
const missing = root.dataset.page === '404'
const page = <StrictMode>{missing ? <NotFound lang={lang} /> : <App lang={lang} />}</StrictMode>

// The build writes the finished HTML; the dev server starts from an empty page.
// 404.html is written in English only, so it is drawn again in the visitor's language.
if (root.dataset.page && !missing) hydrateRoot(root, page)
else {
  document.documentElement.lang = lang
  createRoot(root).render(page)
}

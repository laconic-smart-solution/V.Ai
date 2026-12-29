import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { App, NotFound } from './App'
import type { Lang } from './content'

export { CONTENT, LANGS, PATHS } from './content'

export function render(lang: Lang, missing = false): string {
  return renderToString(<StrictMode>{missing ? <NotFound lang={lang} /> : <App lang={lang} />}</StrictMode>)
}

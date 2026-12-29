# C2U marketing page

The public page for the product, in English (`/`), Simplified Chinese (`/zh/`) and Traditional Chinese (`/zh-tw/`).
Vite, React, TypeScript and Tailwind. The build writes finished HTML for each language, so search engines get the text.

```bash
yarn
yarn dev
```

- All text is in `src/content.ts`, once for each language.
- Links to the other sites come from `.env` (see `.env.example`). They are built in, so build again after a change.
- The approval table in `src/Rules.tsx` repeats `frontend/src/features/chat/permissionRules.json`. Update it when the rules change.
- `public/logo.svg`, `mark.svg` and `favicon.svg` are the logo; colours are at the top of `src/index.css`.

## Deploy on Windows

On the server, from a clone of the repository, after `git pull` and with `landing/.env` filled in:

```bat
landing\deploy\windows\deploy.bat
```

It installs, builds, and starts or reloads the page with PM2 as `laconic-ai-landing` on port 4514 (`LANDING_PORT`
overrides it). Apache must proxy the public address to `http://127.0.0.1:4514/`. The page expects to be at the root
of its address, not in a subfolder.

# ctu admin

The administration site: overview, users, workspaces, usage, plans and audit log. It is its own project, so
neither the website in `frontend/` nor the desktop app contains admin pages. Vite, React, TypeScript and Tailwind.

```bash
yarn
yarn dev        # http://localhost:3002, sends /api/v1 to the backend on port 8000
yarn typecheck
yarn lint
yarn test
yarn test:e2e   # needs the backend running and the user audrey (AUDITOR)
yarn build
```

- Anyone can open the sign-in page. What they see after that depends on their permissions, which the backend checks
  on every request.
- The look, the sign-in and the read-only chat view started as copies of the files with the same path in
  `frontend/src`. Copy a change over when both sites need it, above all in `src/features/chat/`,
  `src/stores/sessionEvents.ts` and `src/index.css`.
- `src/api/schema.d.ts` is generated: `yarn gen:api`.

## Deploy on Windows

1. Give the site its own address. Apache sends `/api/v1/` of that address to the backend and the rest to port 4515,
   like the main website. No CORS setting is needed, because the browser only talks to one address.

   ```apache
   ProxyPreserveHost On
   ProxyPass        "/api/v1/" "http://BACKEND_HOST:8000/api/v1/"
   ProxyPassReverse "/api/v1/" "http://BACKEND_HOST:8000/api/v1/"
   ProxyPass        "/"        "http://ADMIN_HOST:4515/"
   ProxyPassReverse "/"        "http://ADMIN_HOST:4515/"
   ```

2. For the installation guide and pricing links, set them in `admin/.env.production.local`.
3. On the server, from a clone of the repository, after `git pull`:

   ```bat
   admin\deploy\windows\deploy.bat
   ```

It installs, builds, and starts or reloads the site with PM2 as `laconic-ai-admin` on port 4515 (`ADMIN_PORT`
overrides it).

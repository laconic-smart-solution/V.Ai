# ctu quotation

Plans for ctu, an enterprise quotation with one custom line, and credit bought on its own.

The text, plans and prices come from the workspace API (`GET /api/v1/pricing`). Admins edit them in the
admin site (`admin/`) under **Plans**. Set `VITE_API_BASE_URL` in `.env` (see `.env.example`), and deploy the API
before this page, because an older API has no prices to serve.

```bash
yarn
yarn dev
```

When the page currency is not THB, the page shows the THB rate from `GET /api/v1/billing/exchange-rate`, and
checkouts are sent to Payni in THB. This needs `PAYNI_FX_API_CODE` in the API's `.env`, with the same value as
`FX_API_CODE` on the Payni server, and the page currency in Payni's `FX_SYNC_CURRENCIES`. Without the code, no rate
is shown and Payni gets the page currency. With the code but no rate, checkout is refused.

The quotation file is separate from this page. It is written with the current prices from the same API:

```bash
yarn quotation
```

That writes `ctu-quotation.pdf` in this folder.

## Deploy on Windows

On the server, from a clone of the repository, after `git pull`:

```bat
pricing\deploy\windows\deploy.bat
```

It installs, builds, and starts or reloads the page with PM2 as `laconic-ai-pricing` on port 4512 (`PRICING_PORT` overrides it). `ecosystem.config.cjs` is the PM2 process file. Apache must proxy the public address to `http://127.0.0.1:4512/`.

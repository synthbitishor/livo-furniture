# Livo Furniture Nepal — 3D Storefront, Backend API & Admin CMS

Official Livo Furniture Nepal online catalogue (`365` products across 6 catalogues) with **flat 10% OFF** on every product, **interactive 3D product showcase & viewer**, **server-side SEO + Google Image Sitemap**, **REST Backend API**, and **Admin CMS** — configured for **Vercel + GitHub**.

## Run Locally
```bash
node server.mjs
```
- **Storefront:** http://localhost:3000
- **Admin CMS:** http://localhost:3000/admin (`admin@livofurniture.com` / `livo2026`)

## Deploy on Vercel with GitHub
- `vercel.json` routes static assets from `public/`, `/admin` to `/admin.html`, and `/api/*`, `/product/:slug`, `/category/:slug`, `/sitemap.xml`, `/robots.txt`, and `/` to the Vercel Serverless Function `api/index.mjs`.
- **Optional Environment Variables (Vercel Project Settings):**
  - `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `JWT_SECRET` — customize Admin CMS login credentials.
  - `KV_REST_API_URL` & `KV_REST_API_TOKEN` *(or Upstash Redis integration in Vercel Marketplace — Free Tier)* — permanent cloud database persistence for CMS edits, orders & inquiries across serverless cold starts.

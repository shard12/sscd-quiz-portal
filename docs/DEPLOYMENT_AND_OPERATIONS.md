# Deployment, Backup, Restore & Troubleshooting

## 1. GitHub Setup
```bash
git init
git add .
git commit -m "Initial commit: SSCD Quiz Portal"
git branch -M main
git remote add origin https://github.com/<your-org>/sscd-quiz-portal.git
git push -u origin main
```

## 2. Cloudflare Pages Deployment
1. Connect your GitHub repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Set build configuration:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node version environment variable:** `NODE_VERSION = 22`
3. Add environment variables in **Settings → Environment variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. SPA routing (`/login`, `/student`, `/admin/*`) is handled natively by Cloudflare via `wrangler.jsonc` (`"not_found_handling": "single-page-application"`) without a catch-all `_redirects` rule (which triggers Cloudflare Error `100324`).

## 3. Database Backup, Export & Restore
### Export / Backup
- **Using `pg_dump` (Supabase Direct Connection):**
  ```bash
  pg_dump "$SUPABASE_DB_URL" --format=custom --file=sscd_backup_$(date +%F).dump
  ```
- **CSV / Excel Export from UI:**
  - Export student rosters from **Students → Export CSV**.
  - Export exam results from **Results & Reports → CSV / Excel / Consolidated PDF**.

### Restore
```bash
pg_restore --dbname="$SUPABASE_DB_URL" --clean --if-exists sscd_backup_YYYY-MM-DD.dump
```

## 4. Troubleshooting
- **App shows "Sandbox Mode (Local DB)":** `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is missing or still uses placeholder text in `.env`. Restart the Vite server after editing `.env`.
- **PDF.js worker fails to load:** Ensure `pdfjs-dist` worker assets are served cleanly and `dist/` is built via `npm run build`.
- **OCR slow on large images:** Compress scanned question paper images to ~150–200 DPI PNG/JPEG before uploading.
- **Duplicate USN error during CSV import:** Check the CSV preview panel; duplicate USNs (case-insensitive) are automatically flagged and excluded.

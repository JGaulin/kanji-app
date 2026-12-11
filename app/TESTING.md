# Testing Guide

All commands run from the `app/` folder.

## 1. Automated tests (Mac)

| Command | What it does |
|---|---|
| `npm test` | Logic tests (Vitest) — fast, run often |
| `npm run test:watch` | Same, re-runs on every save |
| `npm run test:e2e` | Taps through the real built app in WebKit (Safari engine) at iPhone size |
| `npm run test:all` | Both. Should pass before testing on the phone. |

## 2. Mac browser

`npm run dev` → open http://localhost:5173. Use Safari → Develop → Enter Responsive Design Mode
for iPhone size. The yellow **Dev panel** lets you fake the date, seed cards, make all due,
inspect, and wipe data.

## 3. Real iPhone (home Wi-Fi, no internet hosting)

### One-time setup: trust the Mac's certificate on the iPhone
1. On the Mac, run: `open "$(mkcert -CAROOT)"` — a Finder window opens.
2. **AirDrop `rootCA.pem`** to your iPhone (do **not** send `rootCA-key.pem` — keep it private).
3. iPhone: tap the "Profile Downloaded" prompt → **Settings → General → VPN & Device Management**
   → tap the *mkcert* profile → **Install**.
4. iPhone: **Settings → General → About → Certificate Trust Settings** → turn **on** the
   *mkcert* certificate.

(Optional, Mac browsers trust it too: run `mkcert -install` in Terminal and enter your password.)

### Every time
iPhone and Mac must be on the same Wi-Fi.

| Command | Use for |
|---|---|
| `npm run dev:phone` | Live mode — phone updates as code changes (dev service worker disabled so updates are never stale; use preview mode to test offline) |
| `npm run preview:phone` | Final-build mode — exactly what will be deployed; use to test offline |

Open **https://Joshuas-Laptop.local:5173** in Safari on the iPhone → Share → **Add to Home Screen**.
It installs as **"Kanji DEV"** (icon with a yellow band), separate from the final app.

### Troubleshooting
- *"This connection is not private"* → certificate trust step 4 not done.
- *Page won't load* → check same Wi-Fi; try `https://<Mac IP>:5173` (shown in the terminal);
  Mac firewall may need to allow Node.
- *Certificate expired / Mac renamed* → `npm run certs` to regenerate (CA stays trusted).
- Offline testing: use `preview:phone`, open the app once, then Airplane Mode + reopen.

## 4. Final deploy (once, at the end)
`npm run build` → upload `dist/` to Netlify / GitHub Pages / Cloudflare Pages.
Progress in "Kanji DEV" does not transfer automatically: **Export** in DEV → **Import** in the final app.

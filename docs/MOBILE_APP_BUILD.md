# KarNetra — Mobile & Desktop App Guide (Synced with Web)

KarNetra works as both a **web site** and an **installable cross-platform App**, sharing the exact same FastAPI backend database and real-time SSE sync stream (`/api/sync/stream`).

---

## Option 1: Instant App Install (Android, iOS, Windows, macOS — Recommended)
No Android Studio or Play Store required:
1. Start KarNetra (`uvicorn` on port `8000`, or run `npm run build` in `frontend/` and open `http://<YOUR_PC_LAN_IP>:8000` from your phone on the same Wi-Fi).
2. Click **"Install App"** in the site navigation bar / Dashboard header (or Chrome/Edge address bar install icon; on iOS Safari tap **Share → Add to Home Screen**).
3. KarNetra opens as a standalone App with offline Service Worker caching, IndexedDB inspection queue, and real-time sync across all users.

---

## Option 2: Build an Android APK via Capacitor (Optional)
1. Set your backend API URL in `frontend/.env`:
   ```env
   VITE_API_BASE_URL=https://your-karnetra-server.example.com
   ```
   *(For local Wi-Fi testing, use `http://<YOUR_PC_LAN_IP>:8000`.)*
2. Install Capacitor & build the web bundle:
   ```powershell
   cd frontend
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npm run build
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
3. In Android Studio, select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Every update made in the APK or on the Web site hits the same FastAPI server and broadcasts live via `/api/sync/stream`.

---

## Option 3: 1-Command App Update & APK Release (Already Configured)
Whenever you modify the UI or add features and want all existing APK & Web/PWA users to receive the update:
```powershell
.\scripts\release-apk.ps1 -Version "1.0.1" -Notes "Bug fixes and new map layer"
```
This automatically:
1. Increments `version_code` in `app_release.json`, `frontend/package.json`, and `frontend/android/app/build.gradle` (signed with the same `debug.keystore` so Android installs cleanly *over* the previous APK without deleting user logins/offline queue).
2. Builds the new Android APK and publishes it to `frontend/public/downloads/KarNetra.apk` (`/api/public/download-apk`).
3. Rebuilds the Web/PWA bundle so PWA users see **"Reload New Web/PWA Build"** and APK users see **"New App Update vX.Y.Z · Download Update APK ↓"** inside the app.
- Commissioners can also click the **`v1.0.0`** button in the Dashboard header to check updates or publish/upload a new `.apk` directly via the **KarNetra App Updates** modal (`POST /api/dashboard/app-release`).

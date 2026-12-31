# Android Build & Release Guide (Capacitor)

This guide builds the **Private Chat** Android application (`com.privatechat.app`) using Capacitor while keeping your existing Render website unchanged.

---

## 1. Prerequisites

- **Node.js 20+** and **npm** (already installed)
- **Android Studio** (latest stable)
  - Installs **JDK 17/21** and the **Android SDK** automatically
  - Set `ANDROID_HOME` environment variable (e.g. `C:\Users\<You>\AppData\Local\Android\Sdk`)

---

## 2. Configure Production Render Backend URL

Edit `frontend/.env.android` and replace with your actual deployed Render backend URL:

```env
VITE_API_BASE_URL=https://YOUR-BACKEND.onrender.com
VITE_WS_BASE_URL=wss://YOUR-BACKEND.onrender.com
```

This file is only used by `npm run build:android` (`vite build --mode android`), so your Render web deployment stays untouched.

---

## 3. Generate Launcher Icons (Optional, Recommended)

Your app logo is saved at `frontend/resources/icon.jpg`.

In **Android Studio**:
1. Open `frontend/android`.
2. Right-click `app` → **New** → **Image Asset**.
3. Set **Icon Type** to `Launcher Icons (Adaptive and Legacy)`.
4. Select `frontend/resources/icon.jpg` as the source image, adjust padding/background (`#0A1F44`), and click **Finish**.

---

## 4. Build Web Assets & Sync Android

```bash
cd frontend
npm run cap:sync
```

This runs:
1. `tsc -b && vite build --mode android`
2. `npx cap sync android`

---

## 5. Open in Android Studio & Build APKs / AAB

```bash
cd frontend
npx cap open android
```

Wait for Gradle sync to complete, then:

### Debug APK (for direct phone testing)
- Menu: **Build** → **Build Bundle(s) / APK(s)** → **Build APK(s)**
- Output: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`

### Release APK & Android App Bundle (AAB for Google Play)
- Menu: **Build** → **Generate Signed Bundle / APK...**
- Choose **Android App Bundle** (`.aab`) for Google Play or **APK** (`.apk`) for sideloading.
- Create or select your **keystore** (keep it safe and never commit it to Git).
- Output:
  - AAB: `frontend/android/app/build/outputs/bundle/release/app-release.aab`
  - APK: `frontend/android/app/build/outputs/apk/release/app-release.apk`

---

## 6. Push Notifications (When Ready)

Background push notifications on Android require Firebase Cloud Messaging (FCM):
1. Create a Firebase project and register package name `com.privatechat.app`.
2. Download `google-services.json` and place it at `frontend/android/app/google-services.json`.
3. Install `@capacitor/push-notifications` inside `frontend/` and run `npm run cap:sync`.
4. Add FCM sending on the FastAPI backend when a recipient is offline.

---

## 7. Backend CORS Verification

Ensure your Render backend allows Capacitor's Android WebView origin (`https://localhost`). This is already added in `backend/app/main.py`.

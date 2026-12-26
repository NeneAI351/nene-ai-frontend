# NENE AI Android

Version 0.1.2 (3) opens https://neneai.app/ in Android System WebView.
The launcher and verified root app link use MainActivity. No Chrome launch or
Custom Tabs fallback is configured. External HTTPS and email links may open
their handlers after a user gesture. The website and AI services need internet.

## Build and test

Use JDK 17, Gradle 8.13, Android SDK 36 and build tools 35.0.0.
Run these commands in the android directory.

```sh
node --test tests/downloads.test.cjs
gradle --no-daemon :app:lintDebug :app:assembleDebug :app:bundleRelease
```

The CI debug APK installs alongside the Play build with a separate app ID
and separate login state. The release bundle uses com.neneai.app and needs
the original upload key before Play accepts it. Keep the key and passwords
outside Git and build artifacts. Keep the website association for Android App
Links. The debug package cannot confirm production link handling.

## Checks on a physical phone before rollout

1. Launch from the icon, then relaunch with Chrome closed. Confirm NENE AI
   owns the window in Recents and has no address bar. Check keyboard, system
   bars, rotation, offline retry and missing or outdated WebView.
2. Sign in again after upgrading from the browser-based build. Browser data
   stays in the browser. Close and reopen and verify session persistence,
   existing wallet and My Creations. Test verification and reset links on
   a Play-signed install, including returning while already running.
3. Open a tool and press Back. Confirm the dashboard returns. Test file
   selection and cancellation, private playback and fullscreen exit. Save
   video, voice and editor exports, then play the downloaded files. Use a
   current Android System WebView supporting document-start scripts and web
   messages. Only the main NENE AI origin can request the system save dialog.
4. Check device memory on long videos and network interruption during saves.
   Test an upgrade over the closed track before production. Do not enable
   sales until Google Play Billing is independently implemented and tested.


- Real phone: sign-in/verification/reset, session persistence, file pickers,
  text/image/video/voice generation, previews, audio mix/sync, text placement,
  export, downloads, refresh, low storage, backgrounding and offline errors.
- Live backend/worker/private-storage checks, credit settlement, duplicate
  requests, account isolation, account deletion and content report moderation.
- Final SDK/permissions/privacy inventory, Data Safety, rating, listing assets,
  reviewer app access and applicable Play testing requirements.


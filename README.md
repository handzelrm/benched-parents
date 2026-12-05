# Sideline

One app for all your kids' team schedules and team chats, from TeamSnap, GameChanger and any team calendar link. Built for hockey families, works for any sport.

## Install on Android

1. On your Android phone, open the **[latest release](../../releases/latest)** and tap **`Sideline-<version>.apk`** under *Assets* to download it.
2. Open the downloaded file (from the download notification, or **Files → Downloads**).
3. If Android says it can't install apps from this source, tap **Settings**, turn on **Allow from this source** for your browser (or Files), then go back and tap **Install**.
4. If Google Play Protect asks, tap **More details → Install anyway**. Sideline isn't on the Play Store yet, so Play Protect doesn't know it.
5. Open **Sideline**, create an account (or try the sample data), and connect your teams.

**Updating:** download the newer APK from Releases and install it the same way. It replaces the old version and keeps your data.

Needs Android 7.0 or newer.

## iPhone

Not available yet. iPhone apps can't be installed from GitHub: Sideline for iPhone will come through Apple's TestFlight, and then the App Store.

## What it does

- **Today**: who has what next, with "leave by" times, overlap warnings, unread chats and the next 3 days.
- **Schedule**: every event from every team in one list, filtered by kid. RSVP to TeamSnap events.
- **Chats**: one inbox for team chats, with unread counts.
- **Game details**: jersey colour, locker room and rink or field for each game, from the team app or added by any parent.
- **Who's bringing what**: kid snack and tailgate sign-ups for each event, with suggested items (plates, utensils, tables, Gatorade…) to claim.
- **Carpool board**: ask for a ride or offer seats to other parents on the team.
- **Team links**: photo albums, game videos and fundraisers, shared as links (nothing is uploaded).
- **Family**: share kids and teams with a co-parent, a family profile other team parents can see, gear checklists, leave-by reminders, a home-screen widget, and fingerprint unlock.
- **Rinks**: ratings, tips and Wi-Fi for every rink your teams play at.

Privacy: [docs/privacy.html](docs/privacy.html). Delete your account: [docs/delete-account.html](docs/delete-account.html).

## Support

Sideline is free with no ads. If it helps your family, you can [buy the developer a coffee](https://buymeacoffee.com/handzelo).

## Build it yourself

Built with Expo (React Native + TypeScript).

1. `npm install`
2. Create a [Supabase](https://supabase.com) project. In its SQL Editor, run each file in `supabase/migrations` in order (`0001` → `0008`).
3. Copy `.env.example` to `.env` and fill in your project's URL and **publishable** key. Never use the secret or service_role key in the app.
4. Optional, for the TeamSnap API (RSVP): register an app with TeamSnap and add `EXPO_PUBLIC_TEAMSNAP_CLIENT_ID=...` to `.env` (redirect URI `sideline://oauth`). Without it, TeamSnap works through calendar links.
5. Run it: `npx expo run:android` or `npx expo run:ios`.

Release builds: `npx expo prebuild -p android`, then `cd android && ./gradlew assembleRelease` (APK) or `bundleRelease` (Play Store). Signing settings go in `~/.gradle/gradle.properties` as `SIDELINE_RELEASE_STORE_FILE`, `SIDELINE_RELEASE_STORE_PASSWORD`, `SIDELINE_RELEASE_KEY_ALIAS` and `SIDELINE_RELEASE_KEY_PASSWORD`; without them the build is debug-signed.

Checks: `npx tsc --noEmit`, `npx eslint src`, `npx jest`.

### How the integrations work

| | Schedules | RSVP | Chat |
|---|---|---|---|
| **TeamSnap API** | ✅ | ✅ | Opens TeamSnap |
| **TeamSnap / GameChanger calendar link** | ✅ | – | Opens the app |
| **Any .ics / webcal link** | ✅ | – | – |

GameChanger has no public API, so its schedules come from each team's "Sync to calendar" link. Sideline doesn't use any private APIs.

Every source is a `ProviderAdapter` (`src/providers/types.ts`); register new ones in `src/providers/index.ts`.

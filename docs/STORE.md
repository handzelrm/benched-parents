# Publishing Benched Parents

## Store listing

- **App name:** Benched Parents
- **Tagline:** All your kids' games in one place (sign-in screen, Play listing). It's 33 characters, over the App Store's 30-character subtitle limit: use "Every kid's games in one place" (30) there.
- **Short description (Play, 80 characters):** Every kid, team and game in one hub. Because you live on the sidelines now.
- **Full description:**

> You used to have hobbies. Now you have a folding chair, a cooler of orange slices, and a minivan that smells like cleats.
>
> Benched Parents is the hub for parents who spend every weekend at a field, court or rink. Put every kid, team, practice and game in one calendar, so you can stop juggling five apps and three group chats.
>
> What you get
> • One calendar for every kid and every team
> • Game and practice reminders, so you're never at the wrong field
> • Carpool and snack-duty sign-ups, because someone has to bring the juice boxes
> • Schedule changes in one place, not buried in a 47-message thread
> • Directions to every field, gym and rink
> • Shared access for the other parent, grandparents and anyone else on drive duty
>
> Perfect for parents who:
> • Have more than one kid in more than one sport
> • Have said "wait, which field?" in the car
> • Consider "lawn chair" a personal accessory
> • Haven't had a free Saturday since September
>
> Your kids play the game. You run the logistics. Benched Parents keeps the schedule straight, so all you have to do is show up and cheer.

Package name and bundle ID: `app.benchedparents` (changed from `app.sideline.family` before the first Play upload; it can never change once on Play). The link scheme stays `sideline://`, because it is registered with TeamSnap and Supabase; users never see it.

## Google sign-in (one-time setup)
"Continue with Google" on the sign-in and sign-up screens goes through Supabase: Google's page opens in a browser tab and comes back on `sideline://auth-callback?next=google`. No extra native code or SHA-1 fingerprints are needed.
1. Run `supabase/migrations/0009_username_fallback.sql` first: without it, a Google sign-up fails with "Database error saving new user". Google accounts start with a name like `user_3f9a1c2b7d` and the app asks them to pick a username.
2. Google Cloud console → APIs & Services → **OAuth consent screen** (Google Auth Platform): app name Benched Parents, user support email, the privacy policy URL, audience **External**, scopes only `email`, `profile`, `openid`. Then **Publish app** so anyone can sign in (with only these scopes Google doesn't need a full review).
3. **Credentials → Create credentials → OAuth client ID → Web application**. Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback` (Supabase shows the exact one on its Google provider page).
4. Supabase → Authentication → Sign In / Providers → **Google**: turn it on, paste the client ID and secret, save.
5. Keep `sideline://**` in Supabase → Authentication → URL Configuration → Redirect URLs.

Someone who already has an email account with the same Gmail address signs in to that same account with Google (Supabase links them).

## Before either store
1. Host `docs/privacy.html` and `docs/delete-account.html` at public URLs (GitHub Pages, Netlify drop, or Supabase Storage all work). Replace `CONTACT_EMAIL` in privacy.html first.
2. In Supabase → Authentication → URL Configuration, keep `sideline://**` in Redirect URLs.

## Google Play
Benched Parents uses no accessibility service, so the same build goes to your phone and to Play:

```bash
npx expo prebuild -p android --no-install
cd android && ./gradlew bundleRelease
```

Output: `android/app/build/outputs/bundle/release/app-release.aab`. Upload it with Play App Signing on; Play re-signs it.

**App content answers**
- Privacy policy: the hosted privacy.html URL.
- Account deletion: yes, in-app (Family → Account → Delete account) and the hosted delete-account.html URL.
- Ads: no. Target audience: 18+ (parents). Not a news or government app.
- Data safety:
  - Google sign-in adds nothing new: the name it sends is covered by **Name** (optional), the email by **Email address**.
  - Collected: **Email address** (account management), **User IDs / username** (account management, app functionality), **Other user-generated content** (rink ratings, Wi-Fi posts, carpool board posts and replies, game details, snack/tailgate sign-ups, team photo/video/donation links; app functionality; optional), **Name** (kids' first names when family sharing is on; parents' and kids' first names in a family profile; optional), **Other app activity** (carpool, team assignments and gear checklist when family sharing is on; which teams are connected, for the carpool board; reports and blocks; optional), **Phone number** (only when a parent shares it with one other parent on a carpool post; app functionality; optional).
  - Calendar: Benched Parents writes events to calendars it creates and reads only those; nothing from the calendar is collected.
  - Shared with third parties: none. (Supabase is a service provider, which Play doesn't count as sharing.)
  - Encrypted in transit: yes. Users can request deletion: yes.
  - Location: approximate location is read once if the parent sets home for drive times, and stays on the phone (not collected). Rink addresses are looked up with the phone's geocoder.
  - Not collected: location, contacts, messages, photos, health, financial, device IDs. Chats and schedules are processed on the phone only, so Play doesn't count them as collected.
- Notification access: Play doesn't review it as a restricted permission, but the in-app disclosure (shown before the settings screen) must stay.

**User-generated content**: rink Wi-Fi posts, carpool posts and replies, family profiles, game details, snack/tailgate sign-ups and team links (photos, videos, donations) are visible to other users.
- Wi-Fi posts: Report button (hidden for the reporter at once, for everyone after 3 reports); review in Supabase → wifi_reports, delete bad rows in rink_wifi.
- Carpool posts, replies and family profiles: flag button → Report (5 reasons) with "Also block". 3 reports from different parents hide it for everyone but its owner. Blocking hides both parents' posts, replies and profiles from each other; Family tab → Blocked parents to unblock. Review in Supabase → content_reports (kind, target_id, reason) and delete the row in carpool_posts, carpool_replies or family_profiles.
- Team links: flag button → Report (kind media_link; delete the row in team_media_links). Sign-ups and game details are short plain text; delete rows in event_signups or event_details if needed.
- Old carpool posts are deleted a week after their event (general ones after 30 days): the app asks once a day, and pg_cron runs it nightly if enabled (Database → Extensions → pg_cron, then re-run 0007).
- Play also expects terms that forbid abuse: add a line to the store listing or privacy page.

**Location permission**: approximate (coarse) only, foreground only, requested when the parent taps "Set home to where I am now" for leave-by reminders. Fine and background location are removed from the manifest. Declare it in Data safety as not collected (it stays on the phone).

**Home-screen widget**: "Benched Parents · Up next" (Android only).

**Testing**: a new personal developer account must run a closed test with 12 testers for 14 days before production access.

## iPhone (App Store)
Needs an Apple Developer account ($99/yr). In Xcode open `ios/Benched Parents.xcworkspace`, pick your team under Signing & Capabilities, set the bundle id `app.sideline.family`, then Product → Archive → Distribute → App Store Connect. TestFlight works before review.

What's different on iPhone: iOS doesn't let apps read other apps' notifications, so GameChanger/TeamSnap chat capture isn't available; Chats shows what TeamSnap's API provides. Opening a GameSheet export uses the share sheet (Share → Benched Parents) or Import file on the roster.

App Privacy answers: Contact Info → Email (linked to the user, app functionality); Identifiers → User ID (username). No tracking.

**Donations**: team donation links open the team's own fundraiser in the browser; no money passes through Benched Parents, so Play's Payments policy doesn't apply to them. "Support the developer" (Family tab near the top, and a one-line link at the bottom of Today; src/lib/config.ts `DONATION_URL`, empty hides it) opens Buy Me a Coffee, a tip for the app itself: it's shown on Android only, because Apple requires in-app purchase for tips to an app. Before turning it on for Play, check the current Payments policy: it may require Play Billing for tips to an app's developer, even voluntary ones that unlock nothing.

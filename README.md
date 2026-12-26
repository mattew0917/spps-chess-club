# SPPS Chess Club

SPPS Chess Club uses Firebase Authentication for email accounts, Cloudflare Workers for the website and API, and Cloudflare D1 for club records. Publishing from GitHub keeps the website in sync with the main branch.

## Account permissions

| Action | Guest | Member | Admin |
| --- | --- | --- | --- |
| View standings, handles, tournament records and the last ten Chess.com games between members | Yes | Yes | Yes |
| Browse openings, replay variations and use the Stockfish analysis board | Yes | Yes | Yes |
| Compare Maia predictions and play unrated practice games | Yes | Yes | Yes |
| View About Us | Yes | Yes | Yes |
| Edit About Us | — | — | Yes |
| View tournament pairings, standings, history and archived PGNs | Yes | Yes | Yes |
| Upload, replace or remove a game PGN | — | — | Yes |
| Enter a tournament during open signups | If enabled | Yes | Yes |
| Create tournaments, manage signups, pair rounds and change results | — | — | Yes |
| Delete a completed or cancelled tournament from History | — | — | Yes |
| Edit your own profile and see member photos and bios | — | Yes | Yes |
| Edit another active member’s profile and photo | — | — | Yes |
| Submit feedback | — | Yes | Yes |
| Read feedback, retry email and access email controls | — | — | Owner only |
| Grant or remove admin access | — | — | Owner only |
| Link a Chess.com username and sync games | — | Yes | Yes |
| See grades, full game histories and assignments | — | Yes | Yes |
| Review your games with Stockfish and request optional OpenAI coaching | — | Yes | Yes |
| Publish assignments for everyone or one member, review progress and import assignments | — | — | Yes |
| Manage invite codes and pause or restore memberships | — | — | Yes |

Everyone creates an account and verifies their email. Guests can enter an invitation code at any time to become members. Visitors who have not signed in see the account screen only. The server checks roles on every club request. The configured Firebase user ID identifies the permanent owner. The owner can grant additional admin roles in the club roster. Signing up first grants no extra privileges.

On a personal device, select **Remember me** during sign-in or registration to stay signed in across visits. Leave it unchecked for a tab-only session on a shared computer. Select **Sign out** in the account menu when finished. Firebase manages the session.

## Launch the site

You can do the setup in your browser. Keep passwords, private keys, exported assignments, live data and invite codes out of this repository. The three settings below belong in the Cloudflare dashboard.

### 1. Create Firebase accounts

1. In the [Firebase console](https://console.firebase.google.com/), choose **Create a project** or use your existing club project. Analytics is optional.
2. Open **Build → Authentication → Get started → Sign-in method**. Select **Email/Password**, enable the first switch, and save. Leave passwordless email links off.
3. Go to **Project settings → General → Your apps**. Register a web app using the **</>** button. Name it **SPPS Chess Club**. Leave the Firebase Hosting option unchecked.
4. Under **SDK setup and configuration**, select **Config**. Keep the values of `projectId` and `apiKey` handy. You only need the web app configuration. No service account key or Firestore database is needed.
5. In **Authentication → Users → Add user**, create your own account with an email inbox you control. Copy **User UID** from your row. This value identifies the admin. If you already created your own account, copy its UID instead.

### 2. Connect GitHub to Cloudflare

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages → Create application**. Choose a **Worker** and select **Import a repository** or **Connect to GitHub**.
2. Authorize Cloudflare for this repository and select **mattew0917/spps-chess-club**. This authorization is separate from the ChatGPT GitHub connection.
3. Use these settings. The Worker name must match the name in `wrangler.jsonc`.

| Setting | Value |
| --- | --- |
| Worker name | `spps-chess-club` |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Node version | 24 if the build environment asks. Set the build variable `NODE_VERSION` to `24` if needed. |

4. Choose **Save and Deploy**. Copy the resulting `workers.dev` URL. The first visit can show an account setup notice until step 3 is complete.
5. Check **Bindings** for the D1 database named **spps-chess-club** with binding **DB**. The configuration requests automatic database provisioning. If the first deploy reports a missing database or insufficient provisioning permissions, create **spps-chess-club** under **Storage & databases → D1 SQL database**. In `wrangler.jsonc` add the database UUID as `"database_id"` next to `"database_name"` in the existing DB entry and commit. Use the same database on subsequent deploys. Tables initialize on the first verified sign-in.

### 3. Set production variables

Open **Workers & Pages → spps-chess-club → Settings → Variables and Secrets**. Add these three runtime values. Do not use the build-only settings for these values. Paste the values without quotes or trailing commas.

| Name | Type | Value |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Text | Firebase web app `projectId` |
| `FIREBASE_WEB_API_KEY` | Text | Firebase web app `apiKey` |
| `ADMIN_UID` | Secret | The User UID for your own Firebase account |

Select **Deploy** to apply the settings. The Firebase web key is client configuration and is sent to the browser. Never substitute a service account or private key. Only the server reads the administrator UID setting.

In **Firebase Authentication → Settings → Authorized domains**, add the hostname of your Cloudflare site, without `https://` or a trailing slash. Add a custom domain here too if you connect one later.

### 4. Start the club

1. Visit the deployed URL and sign in with the account created in step 1. Open the verification email, follow the link, then choose **I’ve verified my email** on the club site.
2. Choose your grade and check that **Admin** appears on the dashboard. If you land on the guest page, check the production `ADMIN_UID`, confirm you selected the right Firebase project, and reload the page.
3. Select **Connect Chess.com** and enter your own public username. Account linking imports public game data and does not prove ownership of the handle.
4. In **Admin**, choose **Create invite code**. Copy it immediately. The code is reusable for 30 days, and only its hash is stored. Use **Replace code** if you lose it or **Revoke** to stop new joins. Existing memberships stay active.
5. Share the site link with guests. Give the separate code privately to members. After registration and email verification, they can enter it and choose their grade under **Join as a member**. They earn a rank after playing another member in a completed club tournament.
6. Before inviting the whole club, use a second account to check that guests can practice, private profile details stay hidden and an invite unlocks member features.

### Navigation and About Us

Hover over the desktop headings or use the arrows to reveal all four columns. Press the down arrow on a heading to focus the first link in that section. Escape closes the menu. On phones, tap the menu icon.

Guests and members can read **About Us → Our club**. The owner and admins can open **Edit page**, change the title, introduction and club details, then preview and save. Keep private information and invitation codes off this page. If someone else updates the page while you edit, copy your draft before loading their changes.

### Admin roles

1. As the owner, open **Club → Administration**. Find the active member in **Members**. Check their member number against **My profile** on their screen, as names and Chess.com handles are user-supplied.
2. Change **Member** to **Admin** and confirm **Make admin**. Change it back to **Member** to remove administrative access. Games and club membership stay intact.
3. Extra admins can manage ordinary members, invitations, tournaments, assignments, and About Us. Only the owner can change roles, read the feedback inbox and use the email controls. Admins cannot pause an owner or another admin.

Leave **ADMIN_UID** set to the owner's Firebase UID. Additional roles and About Us edits are stored in D1 and automatically appear in other open tabs on the next refresh.

### Tournaments

Go to **Tournaments → New tournament**. Enter a name, select a tournament format and choose the time control used for club Elo. You can preselect 2–64 members and start immediately or open signups. Enable **Allow guests to sign up** for an event to let guests enter under an alias. Admins can remove entrants before the start.

| Tournament format | Pairings | How to win |
| --- | --- | --- |
| Single elimination | Random bracket with automatic first-round byes. Winners advance. | Win the final, or share first place if final tiebreaks are off and the score is tied. |
| Round Robin | Each player meets everyone else once. The full schedule appears at the start. With an odd field, everyone sits out once for zero points. | Highest score, then Sonneborn–Berger (SB). |
| Swiss | The first round is random. After saving all results, an admin chooses **Pair round 2** and repeats for each new round. | Highest score, then Buchholz (BH). |

**Play tiebreak games in the final** is on by default for single elimination. Turn it off to let the finalists share first place if they finish the scheduled games level. Earlier knockout rounds always require a winner. Admins can also choose **Change** next to the rule on an open or live tournament before a final tiebreak game has been recorded. Turning the setting off while the final is tied after all scheduled games finishes the tournament immediately. Existing tournaments keep their original rules unless an admin changes them.

**Swiss rounds** defaults to the smallest number of rounds for which two raised to that power covers the roster. For example, 8 players get 3 rounds and 9–16 players get 4 rounds. You can choose a different count. At the start, rounds are capped at the number of distinct opponents, plus one bye round for odd-sized fields. The club pairing algorithm favors similar scores and balances starting colors when possible. Nobody plays an opponent twice. An odd field gives a full-point bye to one eligible player each round, favoring lower scores. No one gets a second bye. For unusually long events, the server keeps a backup schedule so it can finish without rematches.

- **Games per pairing** defaults to 1 and supports 1–15 games. For Round Robin or Swiss, set the default and choose **Customize by round** for exceptions. Each pairing stops when a player can no longer catch up. A tied series in either of these formats ends in a draw. Each completed pairing counts once for the standings, with 1 point for a win, ½ for a draw and 0 for a loss.
- On phones, switch between **Pairings** and **Standings**. W–D–L counts wins, draws and losses. SB adds the scores of opponents beaten and half the scores of opponents drawn. BH adds the scores of opponents played. Rest days and byes have no opponent. Players still tied share a place.
- Select a pairing and a game to save a result or correct one. Clearing a result also clears subsequent games in that pairing. In single elimination, changing who advances clears dependent results and attached PGNs. In Swiss and Round Robin, published pairings stay fixed when you correct a result. Removing a required result moves the event from **History** back to **Current**.
- The owner and admins can remove a completed or cancelled event from **Tournaments → History**. Choose the trash icon beside the event or **Delete** on its page. Check the name and confirm **Delete permanently**. This removes the tournament, registrations, bracket and results for everyone. It preserves imported Chess.com games and recalculates club Elo without that tournament.

### Tournament game records

Admins can select **Upload PGN** when entering the result or later in **History**. Pick one standard game file up to 64 KB or paste its moves. Confirm who played White and the result before saving. Uploading or removing notation by itself leaves the scores intact. To correct a conflicting game outcome, replace or remove its PGN too.

Only legal main-line moves and the starting position are saved from the file. The system generates fresh headers from the selected players and result. It discards original headers, variations and comments. A tournament can hold up to 1.65 million characters of combined pairing and notation data. The Worker retrieves individual game records on demand. All three tournament formats support game records.

From **Tournaments → History**, select a pairing and a game. Signed-in guests and members can copy or download the PGN and choose **Analyze game**. During play, only admins can open uploaded records. Deleting a tournament removes every attached PGN.

### Tournament Elo

The leaderboard uses the results saved by admins in completed club tournaments. Each player starts at 1000 and earns a rank after a match against another member in a completed tournament. Admins count as members. A guest entry remains unrated even if that person later joins the club. Byes, unfinished and cancelled tournaments, friendlies and all Chess.com imports are excluded.

- When the tournament finishes, the server replays completed tournaments in finish order, breaking timestamp ties by event ID. Within each tournament it rates every game in round and game order, including draws and tiebreaks. Standard Elo uses K = 32, with scores of 1, ½ or 0 for a win, draw or loss. Against an equal opponent a win earns 16 points. A draw scores half a point for each player, including a drawn game in a shared final. For example, if a player rated 1000 draws with a player rated 800, their new ratings are 992 and 808. Sharing first place awards no extra Elo. Each transfer is rounded to whole points.
- **All formats** ranks players across every tournament format. A format filter shows a separate Elo calculated from that format alone. Players with equal Elo share a rank. **Last change** shows the latest individual rated game.
- Corrections and deletions recalculate the affected ratings from the saved results. Reopening a finished tournament temporarily excludes every match in it. Its results count again when all results are recorded.
- Ratings follow the club account. Connecting, changing or disconnecting a Chess.com handle does not change club Elo.

### Assignments

In **Club → Assignments → New assignment**, use **Assign to** to select all members or one active player. The number after a name is the member ID. Admins can change the recipient in **Edit assignment**. Individual assignments are visible to that player and the admins. Only the recipient’s synced games count. Reassignment keeps the original start date and recalculates progress for the new player. The dashboard and notifications show deadlines for the signed-in player. Admins see everyone’s tasks in Assignments.

### Game review

Choose **Learn → Game review**. Review 1–50 recent games or choose **Pick games** to select specific games. You can filter by Rapid, Blitz, Bullet or Daily. Chess.com games come from your synced history. To review earlier games, import an older month. The club source lists rated member games in finished tournaments with an uploaded PGN.

Stockfish 18 runs on the player's device. A quick search evaluates each position in the recorded main line, up to depth 10 or 8,500 nodes per position. The report looks for a change in the evaluation, reads recorded endings such as timeouts, and highlights a move by each side. **Try** previews an alternative. **Analyze from here** opens the full board just before the move. Use **Game review** to return to the last report in the same tab. Reloading or signing out clears it. Short searches can miss deeper tactics.

**Optional OpenAI coaching** uses one request per batch when a member clicks **Get coaching**. In the Worker’s **Settings → Variables and Secrets**, add `OPENAI_API_KEY` as a **Secret** and deploy. Use a fresh key with Responses API access. Keep it out of GitHub and browser code. Delete the secret to disable this option. Local reviews remain available.

The Worker checks game ownership, then sends chess positions, selected moves, engine variations and scores, game format, side, outcome and ending type to OpenAI. Names, IDs, grades, contact information and original PGNs are excluded. The Worker uses the Responses API with `gpt-5.4-mini` and `store: false`. API usage is billed to the configured OpenAI project. The limit is three requests per member per day, resetting at midnight in Seoul, with a 15-second interval. Each attempt sent counts, including provider errors. D1 stores the counter and time of the last request. The coaching text stays in the active session. Check any suggested lines on the analysis board.

### Profiles and openings

Members and the admin choose a grade from 9 to 12. Anyone who previously selected a lower grade will be asked to choose again. Only members and the admin see the grade, for example **John (G10)**. The rating beside a name uses Rapid, then Blitz, Bullet or Daily when no format is selected. A specific format shows its own rating or **Unrated**.

An open tab checks for club changes about every 15 seconds while visible and when you return. Changes to player information and tournaments appear without reloading a study board. Chess.com data still comes from the usual sync. The Worker creates the new D1 tables and triggers automatically on the existing database.

Open the avatar menu, then **My profile → Edit profile**. Select **Upload photo** and choose a JPG, PNG or WebP up to 10 MB. Zoom and drag the preview (or use the arrow keys), then choose **Save changes**. The browser sends only a square 256-pixel JPEG. The Worker strips metadata and stores the cropped photo in D1. Choosing **Remove** or a built-in avatar and saving deletes the stored photo. Only active members see photos, display names, bios and favorite openings. Clearing the display name restores the Chess.com username or member label.

Admins can select an active player's name in **Administration → Members** or on the leaderboard, then choose **Edit profile**. This editor changes the member’s profile, including their grade and photo. It leaves sign-in credentials, Chess.com connections, ratings and roles unchanged.

Each profile has two records. **Club matches** shows every rated game in completed tournaments, including draws and tiebreak games. Dates refer to the tournament finish. **Chess.com games** summarizes all imported games, including friendlies. These views use separate sources. A tournament played on Chess.com can appear in both, but only the tournament result affects club Elo. Select **Import older games** to sync another available month. Guests see only the ten most recent Chess.com games between members after both players linked their accounts.

Search for an opponent in **Head-to-head** and select their row to filter game history. Win rate is wins divided by all games, including draws. Choose **All opponents** to clear the filter. Tournament games link to the event, and members can open the analysis board when a PGN is available.

Choose **Openings** to browse 24 guides. Each guide stops at the defining position of the opening. Choose **Browse** under its board for named continuations. Search for an opening, variation, ECO code or sequence such as **1. e4 c5**. Select a move to replay it, use the arrow keys with the board focused, or flip the board. For a variation, the notes describe the parent opening. Guests and members can select **Analyze position** to continue from the displayed move with Stockfish.

On **Learn → Analysis**, play a different legal move to create a branch. Click any move to switch lines, use the arrow keys to step through the selected path or select **Main line** to return. **Try** plays the suggested move as a variation. **Copy PGN** includes your branches so they can be imported again. Local study changes never edit the tournament record.

The board marks moves that follow a known opening sequence as **Book move**. Several first moves can be book moves. Each branch follows its own opening line from the standard starting position. You can still check the engine evaluation of a risky book move.

Stockfish evaluates the selected position and the previous move first. Move grades use a depth-11 search and the change in estimated winning chances. A separate live line searches to depth 15 and can disagree. Explanations use legal moves and the engine’s suggested continuation. These are club estimates and can miss tactics.

Turn on **Compare with Maia** to see the three most likely next moves for the side to play at a selected rating from 800 to 2500. Click a choice to try it or compare it with Stockfish’s suggestion for the same position. Maia 3 estimates move probabilities for two similarly rated players. The percentages are model predictions. Actual player choices and playing strength can vary.

Choose **Learn → Play Maia**, set a rating, choose a color and start a game. Maia samples legal moves from the predicted distribution. Turn **Explain Maia’s moves** on or off at any time. The board infers possible ideas from the position and opening notes. The browser remembers this setting independently of the analysis comparison. Use **Take back** to try a different move or **Analyze game** after the game ends to review it with Stockfish and copy the PGN. Practice games stay in this tab and do not affect club Elo, assignments or tournament records.

The speaker button beside **Flip** controls move sounds in openings, analysis and practice. Sounds start enabled and the browser remembers your choice. Web Audio plays the club’s supplied MP3s. Regular moves, castling and takebacks use `move-self.mp3`. Captures use `capture.mp3`. Checks and checkmates use `move-check.mp3`, including moves that also capture.

### Admin sign-in email

Sign in with the owner account. Open **Admin → Change sign-in email**, enter the new email twice, and confirm your current password. Open the verification link in the new mailbox, sign out, and sign back in with the same password. This updates the email on the existing Firebase account. Leave **ADMIN_UID** and **ADMIN_EMAIL** unchanged. The first identifies the owner and the second is the separate feedback destination.

### Feedback by email

The Worker creates the new D1 tables automatically. Members can open **Feedback** from the avatar menu or page footer. The owner can read messages under **Admin → Feedback inbox** even when email is unavailable. The inbox stores the category, message, author number, Chess.com handle if linked, and timestamps. Each member can send one message per minute and up to five in any 24 hours.

1. Create a sending-only key in [Resend](https://resend.com/api-keys). For initial testing with the default sender, use the email address of the Resend account as the sole recipient.
2. In **Cloudflare → Workers & Pages → spps-chess-club → Settings → Variables and Secrets**, add **RESEND_API_KEY** and **ADMIN_EMAIL** as runtime secrets. Select **Deploy**. For regular production sending, verify a sender domain in Resend and add **FEEDBACK_FROM** as a plain sender address on that domain, such as club@example.org. The Worker uses onboarding@resend.dev when this setting is absent.
3. Only the server chooses the recipient. Resend receives the message, category, member number and linked handle for email delivery. Never put a key or mail settings in client code or GitHub.
4. Open **Admin → Feedback inbox** to see delivery status. If a message is pending after configuring email, select **Send pending email**. An accepted message has been handed to Resend. Check Resend's email log for final delivery or bounces.

To diagnose missing mail, open **Admin → Feedback inbox** and check the masked address. **Send test email** sends one generic message to the configured feedback destination. Each successful test displays a unique subject and Resend email ID. The inbox also records the ID for newly accepted feedback. Older messages only have the acceptance time. Check the [Resend emails dashboard](https://resend.com/emails) and [request logs](https://resend.com/logs) in the team that issued the Worker’s key. Match the subject and time with a successful POST to /emails. In Gmail, search for **in:anywhere subject:"SPPS Chess Club"** to include spam and trash.

### Bring over assignments

On the previous private site, open the admin avatar menu and choose **Export assignments**. On the new site, open **Admin → Import assignments → Choose export file** and select `spps-assignments.json`. Review the count and confirm. The upload preserves titles, instructions, game targets, formats and dates. It skips matching titles with the same start time. This export contains no user accounts or game records. Keep the file private.

The new database starts with fresh memberships and progress. Users register again and reconnect their own Chess.com accounts. Recent games import on connection and older archives can be loaded from profiles. Chess.com games and ratings are separate from tournament Elo. Assignment progress counts games against any opponent in the specified format and time window after linking.

### Updating and testing

Once connected, changes on the production branch trigger Cloudflare builds. GitHub Pages alone cannot run the Worker. No GitHub Actions secret is required for Cloudflare's native Git integration.

For local development, use Node.js 24. Create an untracked `.dev.vars` with the same three runtime settings for a test Firebase project. Add localhost to that project's authorized domains if needed.

```sh
npm ci
npm test
npm run build
npm run test:maia
npm run check:worker
npm run dev
```

At build time, `scripts/maia.mjs` downloads the [pinned Maia 3 5M ONNX export](https://huggingface.co/bqrio/maia3-onnx/tree/923df9a2e9396b54a09b168bb858ebbd5e5b76bc), verifies its SHA-256 and copies the runtime files into `public/engine/maia3/`. The first build requires access to Hugging Face. Maia runs on the player’s device in a Web Worker using ONNX Runtime Web. The browser downloads about 33 MB from the club site on first use. No Maia account or API key is needed. `npm run test:maia` checks the actual model’s rating-dependent predictions.

The tests use SQLite, local D1, simulated Chess.com and OpenAI responses, local token signing keys and a real Stockfish WebAssembly search. They also simulate pointer movement and cancellation on the board. The production login flow requires an actual Firebase project and deployed Worker.

## Official setup references

- [Firebase web app configuration](https://firebase.google.com/docs/web/setup)
- [Firebase email and password accounts](https://firebase.google.com/docs/auth/web/password-auth)
- [Cloudflare Workers Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Cloudflare runtime variables](https://developers.cloudflare.com/workers/configuration/environment-variables/)
- [D1 provisioning](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/)
- [Cloudflare runtime secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Resend email on Cloudflare Workers](https://resend.com/docs/send-with-cloudflare-workers)
- [Resend’s default sender restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
- [Asset and engine credits](public/credits.txt)

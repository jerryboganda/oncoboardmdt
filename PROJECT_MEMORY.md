# OncoBoard MDT project memory

Updated 2026-12-11, Asia/Karachi. Follow `AGENTS.md` for delivery rules and `DESIGN_SYSTEM.md` for the interface. Keep credentials, enrollment codes, API tokens, patient records, and DICOM files out of this document and Git.

## Running and deploying

- Production is [mdt.polytronx.com](https://mdt.polytronx.com/app/). The Cloudflare Worker `oncoboard-proxy` forwards the site, `/app/`, `/api`, and `/ws` to Hostinger app `bouncy-midnightblue-goldfish-05.hostingersite.com`. Keep the Worker and its custom domain intact. Other sites on the hosting plan are outside this project.
- Production deploys from `jerryboganda/oncoboardmdt` on `main` via Hostinger’s GitHub integration. The build command is `npm run build`, and the start command is `npm start`. The build bundles `server.ts` into `server.js`. Check the exact commit and completion status in hPanel, then check HTTP health and the browser separately.
- `npm run dev` starts the complete app against local data. Use `LOCAL_SQLITE_PATH` on an isolated dev instance for fictional data. `npm run build` followed by `npm run start:live` starts a loopback frontend at `http://localhost:3000/app/` that proxies API reads, writes, and WebSockets to production. Writes in this mode affect live records. See [README.md](README.md).
- Production reported **SQLite** in Audit & Database. Commits `1aa8410` and `78afa02` added and deployed support for `SQLITE_PATH` so the database can live outside Hostinger’s per-deployment release directory. Do not switch engines or storage paths without preserving and checking the existing data. A healthy endpoint alone does not verify that the expected database was reopened.

## Production release runbook

1. Start from the current `origin/main`. Use an isolated worktree if the main checkout contains unrelated edits. Smoke-check the changed flow against isolated local data, then run `npm run build`. Use the repository's no-reply commit identity.
2. Push only the intended release to `origin/main`. On this workstation, the URL-scoped Git helper below selects the stored `jerryboganda` account regardless of the active GitHub CLI or Windows Git credential account. Before a release from a new checkout or after an authentication change, use `git push --dry-run origin HEAD:main` to check repository access. After the real push, compare `git rev-parse HEAD` with `git ls-remote origin refs/heads/main`.
3. Open the OncoBoard web app's **Deployments** in hPanel and match the full GitHub commit. Let the automatic deployment finish if it started. If checkout fails or no deployment starts, confirm GitHub exposes the expected SHA, then use **Deployments → Redeploy → Save and redeploy** with the existing settings. If the retry fails, check the GitHub integration for this repository and the exact clone-stage log before changing anything. Leave the previous deployment serving until the expected release completes.
4. Confirm the expected release is **Completed** and **Current** in hPanel. Check the public `/app/` and `/api/health`, then exercise the changed flow in the signed-in browser. An HTTP 200 or the presence of a new JavaScript bundle confirms serving, while the authenticated browser pass verifies the workflow. Keep those results distinct in the release report.
5. Before refreshing an authenticated browser, confirm a valid account can sign in again. The clinical app holds its token in memory, so a reload ends the browser session. Verify that the saved account has the right role and is active. For a browser transport error, compare the public URL in Chrome, direct Hostinger origin, and HTTP status from the terminal. Record the browser and failing URL. For HTTP 429, also capture the time, `CF-Ray`, and Hostinger request ID where present.

### Git credential setup for a new clone

Run these commands in Git Bash from the OncoBoard checkout after confirming the `jerryboganda` account is available in GitHub CLI. The configuration lives in the local Git repository and applies to its linked worktrees. The helper uses the credential at runtime and stores only the helper command in Git config.

```bash
gh auth status --hostname github.com
credential_key='credential.https://github.com/jerryboganda/oncoboardmdt.git'
git config --local "${credential_key}.username" jerryboganda
git config --local --replace-all "${credential_key}.helper" ''
git config --local --add "${credential_key}.helper" \
  '!f() { token=$(gh auth token --hostname github.com --user jerryboganda) || return; GH_TOKEN="$token" gh auth git-credential "$@"; }; f'
git push --dry-run origin HEAD:main
```

### 11 December 2026 clinician deletion release

- **GitHub push rejected.** At 02:58 PKT, HTTPS Git selected a different cached account and received HTTP 403. The push succeeded with the stored `jerryboganda` GitHub CLI credential scoped to that command. The repository now selects that account for this remote through the local helper above. A plain dry-run push succeeded with the other account still active in GitHub CLI.
- **Hostinger checkout failed.** The automatic deployment for `0befc62` failed at 02:59 PKT with `ERROR: Failed to clone the repository`, before dependency installation or compilation. GitHub exposed the expected SHA on `main`. A manual redeploy started at 03:01:40 PKT with the same settings and commit. The clone succeeded and Hostinger marked the deployment complete about 26 seconds later. The provider did not expose a more specific cause for the first clone failure.
- **Live verification hit authentication and transport limits.** Reloading the production app returned Chrome to sign-in. The available saved account was deactivated. The in-app browser also returned `ERR_QUIC_PROTOCOL_ERROR` for the public hostname. Chrome reached public sign-in, and terminal checks confirmed HTTP 200 for the public app, new bundle and health endpoint, HTTP 200 for origin health, and HTTP 401 for an unauthenticated request to the new delete endpoint. The authenticated production walkthrough remains open.
- **Local verification completed.** The Clinicians icons and delete confirmation rendered at desktop and 390×844 in both themes with no captured browser console errors. A disposable account deleted through the local API disappeared from the directory, lost its active session, failed sign-in and could not be reactivated. Its email could be used for a new account. The self-delete request returned HTTP 403. The local and Hostinger builds passed with the existing Vite configuration and bundle-size warnings.

## Changes and verification

| Commit | Change | Evidence and limits |
| --- | --- | --- |
| `2ac8448` | Added the localhost-to-production launch configuration and docs. Fixed discussion history races and reconnect catch-up, rapid dossier tab switching, stale 401 responses clearing newer sessions, SQLite queue isolation, and fixed-interval WebSocket reconnect bursts. | `npm run build` passed. In two isolated local browser tabs, a fictional discussion message appeared without refresh and remained after reload and reopening. A rapid dossier tab round trip passed. Live sign-in rendered at 390×844 in both themes with no console errors. Hostinger marked the commit completed on December 11 at 01:56 PKT. |
| `7ed63a3` | Serialized DICOM uploads and quota checks on the case lock, made DICOM deletion and its audit entry atomic, checked case access before reading download bytes, and moved Vite’s development WebSocket onto the app’s HTTP listener. Included the pending project instructions and design previews. | `npm run build` passed. On isolated SQLite, two concurrent synthetic uploads returned 201 and 200 with the same file ID, the download matched byte for byte, and the file returned 404 after deletion. The local DICOM canvas rendered in both themes with no console errors. Hostinger marked the commit completed at 02:13 PKT. Both the public and direct Hostinger app and health routes returned 200 afterward. |
| `c0f6dcf`, `80b24fb` | Subsequent repository commits added client-side API request spacing and retries for edge 429 responses. The latest implementation uses 1.5 seconds between request starts and retry delays of 4, 10, and 25 seconds. | Confirmed in Git. These mitigations do not establish that the infrastructure limit was removed. Deployment and full clinical behaviour for these commits were not reverified while writing this note. |

## 11 December 2026 clinical usability walkthrough

The public app opened in Chrome. Its saved clinical account was deactivated and the project credential store had no active OncoBoard sign-in. Authenticated checks below used the release source on an isolated SQLite database with the seeded administrator/chair and coordinator. The browser checks covered desktop at 1440 × 900 and phone at 390 × 844, with both clinical themes on the screens changed in this pass.

| Workspace | Walkthrough and observed outcome |
| --- | --- |
| Sign-in and navigation | Opened the account dialog and switched between the seeded chair and coordinator. Opened each workspace from the phone drawer. Fixed the overlapping drawer and account dialog so opening the account closes the drawer and focus moves into the dialog. |
| Case Registry | Searched for a case that did not exist, reset the filters and opened a sample dossier. On a phone the old action cell began around 793 px from the left. The compact table puts diagnosis, urgency, status, role task and action in the visible row. The full desktop columns are still available at wider widths. |
| Case intake | Used the coordinator’s New Patient Case action on a phone, assigned a lead and registered a fictional case. The compact Top Bar gives the page title room and keeps the create action accessible. The form now uses “Urgency” and says which de-identified identifiers to enter. A new intake with an assigned lead now says “Intake Review Needed”. |
| Patient Dossier | Opened Clinical Overview, DICOM Imaging Studio, Pathology & Genomics, MDT Discussion and AI Diagnostic Assist. Sent a fictional case discussion message locally and saw it again after reopening the tab. Archived the fictional case, found it under Archived and restored it with the mobile row action. |
| Clinical Analytics | Changed the date range and organ board, then switched the turnaround and trend views. Opened the analytics workspace on desktop and phone. |
| Board Schedule and Live Board Room | Opened the schedule and used Enter Room. Opened Summary & NGS and Synced DICOM, exercised zoom in and zoom out, and inspected the vote, sign-off and discussion controls. |
| Clinicians | Filtered for Pending accounts and opened Edit Access and Delete Clinician. On a phone the old action cell started around 407 px from the left. The compact roster keeps the account status and all four available icons in view. Verified Delete cancellation and Escape in the two themes. |
| Audit & Database | Reached the audit screen and saw the fictional case registration in the trail. Opened the screen from both desktop navigation and the mobile drawer. |

No browser console errors were captured during these isolated workflow checks. Live role-specific verification, actual DICOM upload, external AI generation, vote submission and final sign-off remain open. The walkthrough used fictional data and made no production clinical writes.

## 11 December 2026 signed-in production administration pass

The master administrator’s existing Chrome tab was kept signed in. It was still running an earlier app bundle in memory. A separate fresh load selected the newer bundle; it did not inherit the signed-in session.

- Checked Clinicians and Audit & Database on the live account at 1440 × 900 and 390 × 844 in Clinical Light and Dark Radiology. Exercised the roster board and status filters, opened and cancelled clinician creation, editing and deletion, and navigated through Quick Jump. No production records were changed. The older tab showed the pre-existing off-screen roster actions and missing automatic dialog focus. The current app source already contains the compact roster and dialog focus fixes.
- The unassigned administrator could see a board shortcut even though clinical workspaces were unavailable. Updated the sidebar and Quick Jump to show actions for the account’s access and to label production account management “My Account”. The logo now opens the first available workspace.
- The live audit screen remained in a loading state during a phone check. Independent HTTP probes received intermittent public HTTP 429 while the direct origin served the current app. The current audit view now offers **Retry Audit Log** after a request fails, without reloading the session or hiding the independent database status. Verified error and retry against an isolated local administrator and SQLite database.
- The signed-in master administrator account has no clinical board assignment. This pass could not reach the live registry, patient dossier, analytics, board scheduling, or live clinical rooms under that account. The prior seeded walkthrough remains the evidence for those screens.

## Production access and real-time test history

- The configured owner was enrolled through localhost. Both the signed-in localhost and public production Clinicians rosters showed **Master Administrator** for that account. The administrator was unassigned clinically. Master Administrator access does not by itself provide access to case or meeting discussions.
- The production API exercise used a temporary Thoracic MDT Coordinator and temporary radiology chair. It created fictional case `QA-SYNC-A62E738F` and meeting `mtg-7e8e531c` through localhost. Message `msg-94b01836` reached an already-open public production WebSocket in **385 ms**. A fresh authenticated production API request returned the same ID and text. The fictional meeting and case were archived and both temporary accounts were deactivated.
- The API exercise verified persistence and WebSocket delivery. The equivalent test in a public production browser, with a localhost browser submission and an already-open production discussion, remains open. A two-browser-tab test did pass against the isolated local server. Keep those two results distinct.

## 11 December 2026 public routing incident

- Initial public and direct-origin probes returned HTTP 200 and referenced the same app bundle. Later requests to the public app, health and auth configuration returned HTTP 429 with empty bodies and no `Retry-After`. At 07:51 PKT the existing Worker hostname also returned 429 for health while direct Hostinger health returned 200. This narrows the incident to the path from the Worker to Hostinger and does not identify which Hostinger layer imposed the limit.
- The Worker changed from version `91366b4b` to `8b819784`. Its maintained source is [infra/oncoboard-proxy.js](infra/oncoboard-proxy.js). It can reuse successful anonymous app shell responses at Cloudflare for 30 seconds and immutable versioned JS/CSS responses according to their origin headers. Requests with credentials, cookies, ranges or upgrades, plus APIs and WebSockets, use the existing pass-through. A cold request still depends on Hostinger returning a successful response.
- After deployment, direct Hostinger health returned 200. Public cold loads from the terminal and Chrome still failed. Sample public app request at 07:50:52 PKT had `CF-Ray: a68130157c65447c-SIN` and Hostinger request ID `d19cd5b2ee1d5624dbd25295e40af165-nme-edge11`. The independent Worker hostname health failure carried Hostinger request ID `d2fad2ad875d39551bc1be181394ab57-nme-edge12`.
- The OncoBoard temporary hostname showed Hostinger CDN active, with its Manage control disabled. The opt-out list did not contain OncoBoard. The provider can trace those request IDs and confirm the supported site-level remedy for its rate limit. [Hostinger 429 troubleshooting](https://www.hostinger.com/support/hostinger-cdn-429-too-many-requests-errors/) · [Cloudflare Worker cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/).
- Rollback, if needed, is Cloudflare Workers & Pages → `oncoboard-proxy` → Deployments → `91366b4b`. Keep the Worker, its custom domain and the existing Hostinger app.

## Prior 429 incident and open checks

- **2026-12-11 follow-up sweep:** The public `/app/` failed to load in the in-app browser and returned HTTP 429. The public health probe also returned 429, while the direct Hostinger health probe and the running localhost health probe returned 200. The public app response at 02:30 PKT carried `CF-Ray: a67f592ccef8f4a9-SIN` and Hostinger request ID `f952802f8f862b70db7d80daee9d13ee-nme-edge13`. The direct Hostinger browser rendered the sign-in dialog at 390×844 in both themes with zero captured console errors. This did not verify the public-domain browser path. No new test case, meeting, message, or account was created in this sweep.
- During that follow-up, an uncommitted edit to `vite.live.config.ts` pointed localhost straight at the Hostinger origin. Keep the public hostname, direct origin, and localhost proxy targets explicit when comparing results. A successful localhost health check in that configuration cannot establish that the public route recovered.
- During the incident, `/api/health` on the direct Hostinger origin returned 200 while the Cloudflare public URL and localhost proxy returned an empty 429 with no `Retry-After`. Browser attempts to reactivate or create a QA account also returned 429. A sample proxied failure was `24096566bf3c3fb21cdc2c61e301f4c1-nme-edge13` at `2026-12-10 20:44:56 UTC`. The Hostinger request ID shows the request passed through its CDN and does not establish which layer imposed the limit. [Hostinger’s 429 guide](https://www.hostinger.com/support/hostinger-cdn-429-too-many-requests-errors/)
- At the last successful post-deploy HTTP check, both public and origin `/app/` and `/api/health` returned 200. Some Chromium checks independently returned `ERR_QUIC_PROTOCOL_ERROR`. A successful HTTP probe does not establish browser availability or a permanent 429 fix. If the symptom returns, compare the public URL, direct origin, and local proxy and record the UTC time, status, `CF-Ray`, and `x-hcdn-request-id`.
- To close the production no-refresh check, open the same fictional meeting discussion in both browsers with authorized Thoracic access. Send a unique message through localhost, verify it appears in the already-open production tab without navigation or refresh, and check it again through a fresh production read. Archive the test meeting and case and deactivate temporary accounts afterward.
- The complete authenticated production sweep, including all role-specific workflows, live DICOM mutations, and AI output, remains unverified. The public demo-request form is a preview and does not send requests.

## 11 December 2026 permanent redirect

- Hostinger's CDN kept returning empty 429 to the Cloudflare proxy path for hours while direct Hostinger returned 200. The Worker `oncoboard-proxy` now redirects every `mdt.polytronx.com` request (302, same path and query) to `https://bouncy-midnightblue-goldfish-05.hostingersite.com`. Source: [infra/oncoboard-proxy.js](infra/oncoboard-proxy.js).
- The Worker lives in Cloudflare, so `git push` and Hostinger redeploys do not change it. Users now work on the `hostingersite.com` address. Rollback to the caching proxy is Worker version `8b819784` in Cloudflare Deployments.
- Not verified here: Live Board Room WebSocket on the direct address; the marketing site `/` after redirect in a browser.

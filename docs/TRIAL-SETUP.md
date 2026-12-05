# Small-group trial setup

Use a dedicated trial deployment and fictional roster if test entries must stay separate from event data. Use committee iChat addresses only for participants who are expecting trial emails. Keep any roster outside the repository. The target is under 30 minutes from an empty deployment to a successful volunteer login, assigned post and saved tap. Record the elapsed time.

## Set up the trial

1. Open the HTTPS app. Confirm `/api/health` reports `"db":"ok"`. Check that the service and database are in Singapore. For a new deployment, follow [Deploy to Render](DEPLOY-RENDER.md).
2. Verify email delivery to one tester's iChat inbox before inviting the group. Gmail SMTP on Render requires a paid web service. Use an Admin-issued code during setup if a tester cannot receive mail, and record the delivery failure.
3. In **Setup → Days**, add or confirm the rehearsal day and its report and dismissal times. Confirm the names and room capacities of the stations the testers will use.
4. As CC, open **People → Roster import**. Download the template after confirming the days. Upload the tester roster, review the preview, fix any invalid rows, then import. [Roster import format](ROSTER_IMPORT.md)
5. In **Deployment**, give each tester a starting post. Add a break in **Breaks**. Create a small gift point in **Gifts** at one of the trial stations. Record the starting totals if the deployment already has trial entries.
6. Have one tester sign in on their phone, open **My Duty** and acknowledge the starting post. Verify a practice tap changed the correct station total.

## Run the trial

| Who                    | What to try                                                                       | What to record                                                                           |
| ---------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Volunteer              | Sign in, find My Duty, acknowledge a reassignment                                 | Time from opening the app to finding duty, and whether the link reached the right screen |
| Registration volunteer | Save individual and family taps, then undo the latest tap                         | Expected and actual registrations by category                                            |
| Room counter           | Record individuals and a group, then reconnect after a short network interruption | Save confirmation time and final room total                                              |
| IC or Admin            | Create a gift point, redeem until low stock, then undo                            | Expected and actual remaining stock and low-stock flag                                   |
| Admin                  | Compare dashboard totals and verify who is on break                               | Dashboard initial load and refresh delay on phone and laptop                             |
| CC                     | Reassign a tester and check their iChat inbox with them                           | Arrival time and whether the duty email link works                                       |

Use a real iPhone with Safari and an Android phone with Chrome. Check both light and dark mode. Use SP Wi-Fi and mobile data, and time tap-to-confirmation on SP Wi-Fi. The targets are 60 seconds for first sign-in and duty, 1 second at p95 for tap confirmation, 2 seconds for dashboard load, 15 seconds for dashboard refresh, and 3 minutes for a duty email. Capture role, browser, connection, station and exact steps for defects. Keep screenshots and notes free of contact details.

Record any fallback use as a separate count source. Stop and reconcile discrepancies before resuming digital counting. [One-page contingency guide](CONTINGENCY.md)

## Reproduce engineering checks

- Run `npm run check`, `npm run format:check`, and `npm run build`.
- Point Playwright at the built app with an isolated PostgreSQL database and the console email adapter. Run `npx playwright install webkit`, then set `E2E_MOBILE_MATRIX=1` and run `npm run e2e -- --project phone --project mobile-chrome`. The matrix uses WebKit with iPhone emulation and installed Chrome with Android emulation. [Playwright browsers](https://playwright.dev/docs/browsers)
- From the application root, set `TRIAL_DATABASE_URL` to a fresh, empty, local PostgreSQL database named `spoh_trial_<run>`. Run `npm run load:trial -w server`. It seeds 150 fictional sessions, exercises authenticated polling and 20 taps/s for 60 seconds, resends a subset of taps, and checks registration and footfall totals independently. It reports local API timing. Use the physical-device trial for Wi-Fi and device timing.
- Run `npm run load:counting -w server` separately on a running local test server for the five-device registration requirement. Use a token from a test account and record the result with the test evidence.

## Before Dry Run #2

Verify always-on hosting and the database recovery window before event week. Confirm continuous point-in-time recovery covers each event day. Check that the recovery window is active and that the CC can access it. Before the post-rehearsal reset, make a manual export from the Render database's **Recovery** page and verify the download is available in restricted storage. Paid Render databases have point-in-time recovery and can create logical exports. For restore practice, restore to a separate instance and verify it before switching any live connection. [Render backup and recovery](https://render.com/docs/postgresql-backups)

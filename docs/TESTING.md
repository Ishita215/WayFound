# What has been checked

Last full run: 1 January 2027, on macOS with Node 26, MongoDB 8.0 and Google Chrome.

## Automated

| Check | Command | Covers |
| --- | --- | --- |
| API tests | `npm test` | Registration, sessions, roles, ownership, private preferences, search, reports, reviews, claims, moderation, assistant rules |
| Journeys | `npx playwright test journeys` | The four journeys in the brief, plus profile, password reset, account deletion, community, moderation and the assistant |
| Pages | `npx playwright test routes` | 51 page views across all four roles: axe (WCAG 2.2 A and AA rules plus best practice) at 1280 and 320 pixels, no sideways scrolling at 1280, 768 and 320, one main heading, no script or security policy errors |
| Keyboard | same | Skip link, menu, search suggestions, focus after navigation, focus kept inside dialogs and returned afterwards |
| Links | same | Every internal link on nine public pages leads to a real page |

Browser tests use their own database (`everyone_e2e`), which is emptied at the start of each run.

One rule is relaxed: `target-size` ignores a map marker that sits under a map control, or beside the marker of the open
place. WCAG 2.5.8 allows this because the list opens the same places.

## Tried by hand against live services

Place import, city search and walking directions from OpenStreetMap's public servers, and the production build started
with production settings.

## Not checked yet

- **Claude and Ollama.** No key or model was available. The code compiles against the current SDK, and the assistant's
  tools are tested through the rule-based mode. Real answers, photo descriptions and AI report triage are untested.
- **A real microphone.** Voice was tested with a stand-in for the browser's speech service. Try it in Chrome, Edge or
  Safari. Firefox has no speech recognition, so it offers typing only.
- **Docker.** It is not installed on the development machine. The image's install, build and start steps were run by hand,
  but `docker compose up` was not.
- **Google login with a real Google account.** Tests replace Google's servers.
- **SMTP, Cloudinary and wheelchair routing.** These need accounts.
- **Other browsers and real phones.** Only Chrome was used, with emulated screen sizes.

## Before a public launch

- [ ] Test with disabled people and with real screen readers (NVDA, JAWS, VoiceOver, TalkBack). Automated tools find only
      some barriers.
- [ ] Independent security review
- [ ] Legal review of the privacy policy and terms, and the name and address of the operator. Accessibility needs can
      count as health data.
- [ ] Load test, database backups, monitoring and an error tracker
- [ ] Rate limits shared between servers, if more than one API instance runs (they are kept in memory now)
- [ ] Map services suited to production traffic (see the README)
- [ ] Confirm the right to use the character artwork

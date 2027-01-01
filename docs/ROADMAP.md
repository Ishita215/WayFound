# EVERYONE: roadmap and architecture

## What was here before

A static, single-page front end (`index.html`, `style.css`, `script.js`) with 300 PNG frames
(`male0001.png` to `male0300.png`) scrubbed on a canvas as the page scrolls. No backend, build step or routes.

What carried over: the scroll-driven character, the oversized type and the outlined marquee. They now open the
new homepage. The original files are untouched in the project root; `npm run frames` compresses them for the web.

## Architecture

```
client/   React 19, TypeScript, Vite, Tailwind, Framer Motion, Leaflet, TanStack Query
server/   Express 5, TypeScript, Mongoose, Zod
  src/models      Mongoose schemas and indexes
  src/routes      HTTP layer: validation, authorisation, response
  src/services    OpenStreetMap, geocoding, routing, media, mail, reputation, notifications
  src/ai          Provider adapters (Anthropic, Ollama), assistant, image analysis, report triage
shared/   Taxonomy used by both sides (features, categories, statuses, score rules)
e2e/      Playwright journeys and axe accessibility sweep
```

### Decisions worth knowing

| Decision | Why |
| --- | --- |
| Real places come from OpenStreetMap | It holds real `wheelchair`, `toilets:wheelchair`, `tactile_paving` tags. Nothing needs inventing. Every imported fact is labelled with its source and stays *unverified* until an administrator checks it. |
| A fifth marker, "Reported, not verified" | The brief has green, amber, red and grey. OSM data is neither verified nor absent, so showing it as either would mislead. |
| Scores only for verified places with 5+ known features | A score on thin data looks like certainty. |
| Database-backed sessions in httpOnly cookies | Revocable immediately (suspension, password reset), and unreadable by page scripts. |
| AI output lives in its own field with `reviewed: false` | It can never silently become a fact. Only an administrator's decision changes a feature. |
| The assistant works without a language model | A rule-based parser runs the same tools, and the interface says which mode is active. |

## Checklist

- [x] Phase 1: design system, navigation, homepage, public pages
- [x] Phase 2: database, API, authentication, roles, onboarding
- [x] Phase 3: map, search, details, filters, saved places, directions
- [x] Phase 4: reports, uploads, reviews, community, notifications
- [x] Phase 5: image analysis, assistant with voice, report triage, recommendations
- [x] Phase 6: business claims, accessibility management, analytics
- [x] Phase 7: moderation, verification, users, analytics, audit log
- [x] Phase 8: automated tests, accessibility sweep, Docker and deployment files
- [ ] Before a public launch: the open items in `docs/TESTING.md`

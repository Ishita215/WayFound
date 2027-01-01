# EVERYONE

**Accessibility isn't a privilege. It's a right.**

Find out how accessible a place is before you go, see who checked it and when, and report barriers. It includes a
live map of real places, a voice assistant, community pages, a business portal and an administration area.

![The front page](docs/homepage.png)

## Run it

### With Node (22 or newer) and MongoDB

```bash
npm install
cp server/.env.example server/.env
npm run seed
npm run dev
```

Open http://localhost:5180. The API runs on port 4100.

`npm run seed` loads real places around `DEFAULT_CITY` from OpenStreetMap. If you set `SEED_DEMO_PASSWORD` in
`server/.env` first, it also creates `member@demo.example`, `business@demo.example` and `admin@demo.example`, plus one
made-up café. Demo records are labelled everywhere and left out of all statistics.

### With Docker

```bash
docker compose up --build
```

The website is on http://localhost:4100 and every email it sends appears on http://localhost:8025. This runs in
production mode without demo accounts, and the map starts empty: open it and choose **Load this area**. To make yourself an
administrator, register on the website, then:

```bash
docker compose exec app node server/dist/scripts/create-admin.js you@example.com
```

To run a local language model beside it (several GB of downloads):

```bash
OLLAMA_URL=http://ollama:11434 docker compose --profile ai up --build
```

## Connect the optional services

Everything works without these, except where the table says so. Put the values in `server/.env`, or in a `.env` file
beside `docker-compose.yml`. The website never contains a key.

| Service | Variables | Without it |
| --- | --- | --- |
| Claude | `ANTHROPIC_API_KEY`, or a login (below) | The assistant follows built-in rules and says so. Photo description is off. |
| Ollama | `OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_VISION_MODEL` | As above |
| Email | `SMTP_URL`, `MAIL_FROM` | In development, messages are written to `server/var/outbox`. In production nothing is sent, so **new members cannot confirm their address or contribute**. |
| Google login | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The button is hidden from visitors |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Photos are stored on the server's disk |
| openrouteservice | `OPENROUTESERVICE_API_KEY` | Directions are ordinary walking routes, and the page warns about it |

To use Claude on your own machine:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

After `ant auth login`, also set `AI_PROVIDER=anthropic`, because `auto` only looks for a key. The default model,
`claude-opus-5-6`, needs an organisation with 30-day data retention. Server-side fallbacks are on, so another Claude model can answer when a
safety filter declines a request.

All settings are described in [server/.env.example](server/.env.example).

### Google login

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project.
2. Under **Google Auth Platform**, fill in the app name and contact email, and choose **External** users.
3. Under **Clients**, create a client of type **Web application**.
4. Add this **Authorised redirect URI**: `http://localhost:5180/api/auth/google/callback`. For the published website, add `<CLIENT_URL>/api/auth/google/callback` too.
5. Put the client ID and secret in `server/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart.

While the Google project is in testing, only the test users you add there can log in. Publish it to let everyone in.

### How accounts are protected

- Private details (disability, needs, phone, birth date, area, emergency contact and the rest of the profile) are encrypted with AES-256-GCM before they reach the database. Names, email addresses, saved places and public posts are not.
- The key is `DATA_KEY`. Production does not start without it. In development it is made in `server/var/data.key`. **If the key is lost, those details cannot be recovered**, so keep a copy in a password manager.
- Passwords are stored as bcrypt hashes. Ten wrong passwords pause an account for 15 minutes.
- `npm run backup` saves the database to `server/var/backups` and keeps the newest 14. Copy them to another machine, apart from the key. To restore: `mongorestore --uri="$MONGO_URI" --gzip --archive=<file>`. Run it daily, or use the automatic backups of a hosted database such as MongoDB Atlas.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API and website with live reload |
| `npm run build`, then `npm start` | Production build. Set `SERVE_CLIENT=true` to serve the website from the API. |
| `npm test` | API tests (needs MongoDB) |
| `npm run test:e2e` | Browser tests, in two halves side by side (needs MongoDB and Google Chrome) |
| `npm run typecheck` | Types in both packages |
| `npm run create-admin -- you@example.com` | Makes an existing account an administrator |
| `npm run frames` | Rebuilds the homepage animation from `male0001.png` to `male0300.png` |

## Deploy

The simplest route is one container, from the `Dockerfile`, with `MONGO_URI` and `CLIENT_URL` set. To split it:

1. **Database:** create a MongoDB Atlas cluster and allow the API host to connect.
2. **API:** on Render, use `render.yaml`. On Railway, deploy the `Dockerfile`. Set `CLIENT_URL` to the public address of
   the website, `TRUST_PROXY` to the number of proxies in front of the API (1, or 2 when Vercel forwards to it), and the
   Cloudinary variables, because these hosts erase the disk on each deployment.
3. **Website:** replace `YOUR-API.example.com` in `vercel.json` with the address of the API, then deploy the project root on
   Vercel. Vercel forwards `/api` and `/uploads`, so the login cookie stays on one domain.
4. For Google login, register `<CLIENT_URL>/api/auth/google/callback`.

Before a public launch, read the open items in [docs/TESTING.md](docs/TESTING.md). OpenStreetMap's public servers are
for light use: with real traffic, point `NOMINATIM_URL`, `OVERPASS_URL` and `OSRM_FOOT_URL` at a paid or self-hosted
service, set `HTTP_USER_AGENT` to your own app name, and change the tile server.

## Structure

See [docs/ROADMAP.md](docs/ROADMAP.md) for the architecture and the reasons behind it. The original front page
(`index.html`, `style.css`, `script.js` and its frames) is still in this folder, unchanged.

### The opening scene

Opening the site at the front page plays a short scene (`client/src/components/Opening.tsx`, pictures in `client/public/hands`). Two hands reach for a ball while the page loads, and pressing the ball fills the screen with white light that becomes the page. A tap or the Enter key works as well as holding. Skip and Escape leave at once, and movement is left out for people who ask for less of it.

## The book of true stories

Below the character, the front page has a book whose pages turn as you scroll (`client/src/components/StoryBook.tsx`). Every story is a publicly reported event with its date and a link to its source. Check the date, the facts and the outcome against the source before you add one, and never invent or embellish a story about a real person. It becomes a plain list of cards for people who ask for less movement, and when larger text needs more room.

## Searching by city or area

Typing "Pune" or "cafes in Jaipur" shows every stored place inside that area, on a map and in a list. Missing parts are loaded from OpenStreetMap, from the centre outwards, four parts at a time, and kept for a week. The public Overpass server is shared, so the website sends one request at a time, loads at most `OVERPASS_DAILY_LIMIT` parts a day (100) and rests after a failure. To cover a whole country, load it from a file instead:

1. Install [osmium-tool](https://osmcode.org/osmium-tool/) (`brew install osmium-tool`).
2. Download the `.osm.pbf` file and the matching `.poly` border from [Geofabrik](https://download.geofabrik.de/).
3. Run `npm run import-extract -- india-latest.osm.pbf india.poly India`.

Inside that border the website no longer contacts the public server. Repeat the steps every month or so to pick up changes. What people added on this website is kept.

# OpenCase

## Run locally

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin; later accounts wait for the admin to approve them at `/admin`.

To look around without real data, choose **More → Sample matters** in the workspace. There is one represented-by-counsel matter and one self-represented matter, and every name and detail in them is fictional.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `JWT_SECRET` | random per run (development only) | **Required** when `NODE_ENV=production`; the server refuses to start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it logs everyone out. |
| `PORT` | `13641` | |
| `HOST` | `127.0.0.1` | Docker sets `0.0.0.0` so the port mapping can reach the app. |
| `MAX_ORIGINAL_MB` | `100` | Largest single file accepted as an original. |
| `MAX_USER_ORIGINALS_MB` | `2048` | Total originals one account may store. |

## Docker

Create a `.env` file next to `docker-compose.yml` (it is git-ignored):

```
JWT_SECRET=<long random value>
```

Then run `docker compose up -d --build`. Accounts, saved cases and the original uploaded files (`./data/originals/<user id>/`) persist in `./data`.

## AI features

Exhibit analysis and claim/relief drafting call an LM Studio server at `http://localhost:1234` from the browser (model `google/gemma-4-12b-qat`). Everything else works without it.

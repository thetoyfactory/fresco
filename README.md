# Fresco

Make AI art on your Samsung Frame TV. Describe a picture, pick a style, and Fresco paints it.

```
1 Describe   →   2 Style   →   3 Frame (Save / Start again)
```

## How it fits together

```
TV app (tv/)  ──POST /api/generate {prompt, style}──►  Vercel function (api/)  ──►  Vercel AI Gateway
              ◄────────────── image bytes (16:9) ────────────────────────────────  (bfl/flux-3.1-image)
```

| Path | What it is |
|---|---|
| `tv/` | Tizen web app: `index.html`, `css/`, `js/main.js` (wizard + remote control), `js/styles.js` (style list), `img/styles/` (thumbnails) |
| `tv/js/config.js` | **Git-ignored.** API URL and key for the TV build. Copy from `config.example.js`. |
| `api/generate.ts` | Vercel function. Checks the `x-fresco-key` header, builds the prompt and calls `generateImage` through AI Gateway. |
| `api/_styles.ts` | Style id → prompt text. The ids must match `tv/js/styles.js`. |
| `deploy.sh` | Packages `tv/`, signs it and installs it on the TV. |

Vercel serves `tv/` as a website too (`outputDirectory`), so the same UI works in a browser.

## Backend (Vercel, team `toyfactory`)

- Production: https://fresco-sepia.vercel.app
- Environment variables:
  - `FRESCO_API_KEY` (required, shared with `tv/js/config.js`)
  - `IMAGE_MODEL` (optional, default `bfl/flux-3.1-image`)
- AI Gateway signs in automatically on Vercel (OIDC). The team needs **AI Gateway credits**, because image models aren't on the free tier.

```sh
npm install
npm run typecheck
vercel deploy --prod --scope toyfactory
```

Web preview: open `https://fresco-sepia.vercel.app/?key=<FRESCO_API_KEY>` once. The key is saved in localStorage after that. Arrow keys, Enter and Esc work like the remote.

## TV app

```sh
./deploy.sh        # package tv/, sign with SamsungProfile, install on 192.168.1.138, launch
```

Remote controls: arrows move, **OK** selects or opens the keyboard, **Back** goes back a step (and exits from step 1).

## Status

- ✅ Describe → style → generate → full-screen result
- ⏳ **Save to Art Mode** is a placeholder. Frame TVs take uploads over a local WebSocket (`com.samsung.art-app`, port 8002) plus a raw TCP transfer, which a web app can't open. That needs a small helper on the local network. See [samsung-tv-ws-api](https://github.com/NickWaterton/samsung-tv-ws-api).

## One-time TV setup (already done for this TV)

1. **Tizen Studio** (CLI) in `~/tizen-studio`, with the packages `cert-add-on`, `Certificate-Manager`, `TV-SAMSUNG-Public-WebAppDevelopment` and `TV-SAMSUNG-Extension-Tools`.
2. **Developer Mode:** Apps → App Settings → press **123** on the remote → type `12345` → On, with Host PC IP set to the Mac's IP. Then hold the power button until the TV restarts.
3. **Certificate:** Certificate Manager → Samsung → TV → profile `SamsungProfile`, with this TV's device ID (`sdb shell 0 getduid` returns `ZPCO5IKJ4G4ZS`). It expires on 2027-12-28.

Gotchas:
- The TV won't install a `.wgt` file with a space in its name. `deploy.sh` renames it.
- If `sdb connect` fails while the TV is on, `sdb` on the Mac is stuck. Run `sdb kill-server; pkill -f 'sdb fork-server'`. `deploy.sh` does this for you.
- Debug on the TV: `sdb shell 0 debug FrscoTV001.FrescoTV`, then `sdb forward tcp:<port> tcp:<port>`, then open `chrome://inspect`.

# Fresco

Make AI art on a Samsung Frame TV. Type what you want, pick one of 18 styles, and Fresco paints it. Then touch it up with a short typed edit.

| 1 · Describe | 2 · Style |
|---|---|
| ![Describe: type what to paint with the TV keyboard](docs/screenshots/1-describe.jpg) | ![Style: pick one of 18 styles](docs/screenshots/2-style.jpg) |
| **3 · Frame** | **Edit** |
| ![Frame: the painting full screen, with Save, Edit and Start again](docs/screenshots/3-frame.jpg) | ![Edit: type a small change to the painting](docs/screenshots/4-edit.jpg) |

## How it fits together

```
TV app (tv/)  ── POST /api/generate {prompt, style} ──────────►  Vercel functions (api/)  ──►  Vercel AI Gateway
              ── POST /api/edit {image, instruction, style} ──►                                (bfl/flux-3.1-image)
              ◄────────────────── image bytes (16:9) ──────────────────────────────────────
```

| Path | What it is |
|---|---|
| `tv/` | Tizen web app: `index.html`, `css/`, `js/main.js` (wizard, remote control, API calls), `js/styles.js` (style list), `img/` |
| `tv/js/config.js` | **Git-ignored.** API URL and key for the TV build. Copy it from `config.example.js`. |
| `api/generate.ts` | Text + style → image |
| `api/edit.ts` | Image + short instruction → edited image in the same style |
| `api/_styles.ts` | Style id → prompt text. The ids must match `tv/js/styles.js`. |
| `api/_http.ts` | Shared bits: CORS, `x-fresco-key` check, responses |
| `deploy.sh` | Packages `tv/`, signs it, and installs and launches it on the TV |
| `design/` | Source logo and icon |

Vercel serves `tv/` as a website too (`outputDirectory`), so the same UI runs in a browser.

## Backend (Vercel)

Environment variables:

- `FRESCO_API_KEY` (required): shared secret. The TV sends it as `x-fresco-key`.
- `IMAGE_MODEL` (optional): defaults to `bfl/flux-3.1-image`, which takes about 5–6 s and costs about $0.015 per image.

AI Gateway signs in automatically on Vercel (OIDC). Image models need AI Gateway credits; the free tier doesn't include them.

```sh
npm install
npm run typecheck
vercel deploy --prod
```

Web preview: open `https://<your-deployment>/?key=<FRESCO_API_KEY>` once. The key is saved in localStorage. Arrow keys, Enter and Esc stand in for the remote.

## TV app

```sh
cp tv/js/config.example.js tv/js/config.js   # fill in apiUrl + apiKey
TV_IP=<tv ip> CERT=<certificate profile> ./deploy.sh
```

Remote: the arrows move, **OK** selects or opens the TV keyboard, and **Back** goes back a step (from step 1 it exits).

## Status

- ✅ Describe (typed) → 12 styles → generate → full screen → typed touch-ups
- ⏳ **Save to Art Mode** is a placeholder. The Frame's art service (`com.samsung.art-app`) only answers on its TLS port 8002, and the TV's own web engine rejects that self-signed certificate. On port 8001 it accepts the connection but ignores requests. Saving will probably need a small helper on the local network. See [samsung-tv-ws-api](https://github.com/NickWaterton/samsung-tv-ws-api).
- ✖ **Voice input was tried and dropped.** The TV's `SpeechRecognition` is a stub that returns no text, and the remote's mic button belongs to Bixby. Recording the built-in mic and transcribing it in the cloud worked, but typing was more reliable.

## One-time TV setup

1. **Tizen Studio (CLI)** in `~/tizen-studio`, with the packages `cert-add-on`, `Certificate-Manager`, `TV-SAMSUNG-Public-WebAppDevelopment` and `TV-SAMSUNG-Extension-Tools`.
2. **Developer Mode:** Apps → App Settings → press **123** on the remote → type `12345` → On, with Host PC IP set to your computer's IP. Then hold the power button until the TV restarts. A short press only switches to Art Mode.
3. **Certificate:** Certificate Manager → Samsung → TV, with the TV connected over `sdb` so the device ID (DUID) fills in. You can also get it with `sdb shell 0 getduid`.

Gotchas:
- The TV won't install a `.wgt` file with a space in its name. `deploy.sh` renames it.
- If `sdb connect` fails while the TV's port 26101 is open, a stuck `sdb` server is in the way. **Quit Certificate Manager** (it keeps restarting one), then run `sdb kill-server; pkill -f 'sdb fork-server'` and connect again.
- Debug on the TV: `sdb shell 0 debug FrscoTV001.FrescoTV`, then `sdb forward tcp:<port> tcp:<port>`, then open `chrome://inspect`.

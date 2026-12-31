# Fresco

Make AI art on a Samsung Frame TV. Type what you want (or press 🎲 for a random idea), pick one of 38 styles (or 🎲 Random), and Fresco paints it. Then touch it up with a short typed edit.

Every painting and edit is saved. The **Gallery** shows each artwork's story: a film strip of its versions with the prompt that made each one, and **▶ Play** replays how it grew. You can edit any version, which branches the story.

| 1 · Describe | 2 · Style |
|---|---|
| ![Describe: type what to paint with the TV keyboard](docs/screenshots/1-describe.jpg) | ![Style: pick one of 38 styles](docs/screenshots/2-style.jpg) |
| **3 · Frame** | **Edit** |
| ![Frame: the painting full screen, with Edit, History and Start again](docs/screenshots/3-frame.jpg) | ![Edit: type a small change to the painting](docs/screenshots/4-edit.jpg) |

## How it fits together

```
TV app (tv/)  ── POST /api/generate {prompt, style} ──────────►  Vercel functions (api/)  ──►  Vercel AI Gateway
              ── POST /api/edit {image | imageUrl, instruction, style, artworkId, parent} ──►   (bfl/flux-3.1-image)
              ◄────────────────── image bytes (16:9) + x-fresco-artwork / x-fresco-version ──────
              ── GET /api/artworks[?id=] ──────────────────────►  Vercel Blob (history)
```

| Path | What it is |
|---|---|
| `tv/` | Tizen web app: `index.html`, `css/`, `js/main.js` (wizard, remote control, API calls), `js/styles.js` (style list), `img/` |
| `tv/js/config.js` | **Git-ignored.** API URL and key for the TV build. Copy it from `config.example.js`. |
| `api/generate.ts` | Text + style → image |
| `api/edit.ts` | Image (or a saved version's URL) + short instruction → edited image in the same style |
| `api/artworks.ts` | Gallery list, or one artwork with all its versions |
| `api/idea.ts` | A short, child-safe idea for the 🎲 Random button (small fast model) |
| `api/_store.ts` | Saving and reading history in Vercel Blob |
| `api/log.ts` | The TV app reports its JavaScript errors here ("tv error" in the Vercel logs) |
| `api/_styles.ts` | Style id → prompt text. The ids must match `tv/js/styles.js`. |
| `api/_http.ts` | Shared bits: CORS, `x-fresco-key` check, responses |
| `deploy.sh` | Packages `tv/`, signs it, and installs and launches it on the TV |
| `design/` | Source logo and icon |

Vercel serves `tv/` as a website too (`outputDirectory`), so the same UI runs in a browser.

## Backend (Vercel)

Environment variables:

- `FRESCO_API_KEY` (required): shared secret. The TV sends it as `x-fresco-key`.
- `BLOB_READ_WRITE_TOKEN` (set by connecting a Blob store): where artworks are saved.
- `IDEA_MODEL` (optional): defaults to `anthropic/claude-haiku-5.5`, used for random ideas (about 1 s each).
- `IMAGE_MODEL` (optional): defaults to `bfl/flux-3.1-image`, which takes about 5–6 s and costs about $0.015 per image.

AI Gateway signs in automatically on Vercel (OIDC). Image models need AI Gateway credits; the free tier doesn't include them.

```sh
npm install
npm run typecheck
vercel deploy --prod
```

Web preview: open `https://<your-deployment>/?key=<FRESCO_API_KEY>` once. The key is saved in localStorage. Arrow keys, Enter and Esc stand in for the remote.

## Painting progress

While a painting is being made, a small framed canvas above the "Painting…" text composes a **random Mondrian** (`tv/js/paintfx.js`):
- **Layout:** a new random arrangement every time.
- **Animation:** the black lines draw in first, outer divisions first, then a few blocks fill with colour as the painting nears done.
- **Colours:** block colours come from the chosen style's thumbnail (or, for an edit, from the painting being edited) when it has vivid colours. Otherwise it uses Mondrian's red, yellow and blue.
- **Colouring in:** the blocks wipe in.
- **Edits:** instead of a Mondrian, the frame holds the painting being edited, with a very subtle WebGL shimmer (a faint ripple and a soft glint of light). If WebGL is missing, the painting shows still.
- **Frame:** each painting picks one of two real antique frames at random, gold or silver. They're photos from the Metropolitan Museum's open-access collection (CC0) via Wikimedia Commons: [gold](https://commons.wikimedia.org/wiki/File:Swept_frame_MET_86AP_336R6_p.jpg) and [silver](https://commons.wikimedia.org/wiki/File:Swept_frame_MET_86AN_335R1.jpg). Each is cut out (`tv/img/frames/*.webp`) and used as a CSS `border-image`, so the carved corners stay intact.
- **Rendering:** plain 2D canvas. If that's unavailable, the plain progress bar shows instead.

## History

An **artwork** is a story. Version 1 is the first painting, and every edit adds a version that records which version it was made from. Editing an older version branches the story, and the TV shows "from #2".

Saving happens after the image is sent (`waitUntil`), so it never slows the TV down. Every file is written once and never changed, because Blob's CDN cache can serve stale copies of a file that gets overwritten:

```
art/<artwork>/versions/<ms>-<version>.json   one version: text, parent, style, image + thumb URLs
art/<artwork>/<version>-<random>.jpg         the image (random suffix, so the URL can't be guessed)
art/<artwork>/<version>-thumb-<random>.jpg   480px thumbnail
```

Histories and the gallery are built by listing these files. The store is public-read so the TV can show images directly. Image URLs can't be guessed, and the gallery list needs the API key.

## TV app

```sh
cp tv/js/config.example.js tv/js/config.js   # fill in apiUrl + apiKey
TV_IP=<tv ip> CERT=<certificate profile> ./deploy.sh
```

Remote: the arrows move, **OK** selects or opens the TV keyboard, and **Back** goes back a step (from step 1 it exits). In a story, Left/Right moves through the versions; Right past the last version (or Down) reaches Play / Edit this one, and any key stops Play. Play walks every version, and when the next one grew from an earlier version it rewinds there first ("↺ back to #2").

## Status

- ✅ Describe (typed) → 38 styles → generate → full screen → typed touch-ups
- ✅ History: gallery, film strip per artwork, Play, edit any version (branches)
- ⏳ **Saving to Art Mode** isn't in the app yet. The Frame's art service (`com.samsung.art-app`) only answers on its TLS port 8002, and the TV's own web engine rejects that self-signed certificate. On port 8001 it accepts the connection but ignores requests. Saving will probably need a small helper on the local network. See [samsung-tv-ws-api](https://github.com/NickWaterton/samsung-tv-ws-api).
- ✖ **Voice input was tried and dropped.** The TV's `SpeechRecognition` is a stub that returns no text, and the remote's mic button belongs to Bixby. Recording the built-in mic and transcribing it in the cloud worked, but typing was more reliable.

## One-time TV setup

1. **Tizen Studio (CLI)** in `~/code/tizen-studio` (or set `TIZEN_HOME`), with the packages `cert-add-on`, `Certificate-Manager`, `TV-SAMSUNG-Public-WebAppDevelopment` and `TV-SAMSUNG-Extension-Tools`.
2. **Developer Mode:** Apps → App Settings → press **123** on the remote → type `12345` → On, with Host PC IP set to your computer's IP. Then hold the power button until the TV restarts. A short press only switches to Art Mode.
3. **Certificate:** Certificate Manager → Samsung → TV, with the TV connected over `sdb` so the device ID (DUID) fills in. You can also get it with `sdb shell 0 getduid`.

Gotchas:
- The TV won't install a `.wgt` file with a space in its name. `deploy.sh` renames it.
- If `sdb connect` fails while the TV's port 26101 is open, a stuck `sdb` server is in the way. **Quit Certificate Manager** (it keeps restarting one), then run `sdb kill-server; pkill -f 'sdb fork-server'` and connect again.
- Debug on the TV: `sdb shell 0 debug FrscoTV001.FrescoTV`, then `sdb forward tcp:<port> tcp:<port>`, then open `chrome://inspect`.

// Copy to config.js (git-ignored) and fill in. deploy.sh requires it.
// Without config.js the app calls /api/generate on the same site, which is
// what the web preview on Vercel uses (add ?key=... to the URL once).
window.FRESCO_CONFIG = {
    apiUrl: 'https://YOUR-PROJECT.vercel.app/api/generate',
    apiKey: 'same value as FRESCO_API_KEY on Vercel'
};

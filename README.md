# Kleenest App (Local Dev)

Minimal instructions to run the Kleenest React app locally using Vite.

Prerequisites
- Node.js 16+ (18+ recommended)
- npm (bundled with Node)

From the project root (where `App.jsx` is located):

```powershell
# Install dependencies
npm install

# Start the dev server
npm run dev
```

Open the URL printed by Vite (usually http://localhost:5173).

Notes
- The UI uses Tailwind-like classes; styles won't appear unless Tailwind is configured. The app will still render unstyled HTML.
- Firebase is referenced in `App.jsx`. To enable it, add your config by editing `App.jsx` or by providing `__firebase_config` in your environment.

Custom token & local Firebase testing
------------------------------------

If you need to sign in locally with a Firebase custom token (for testing authenticated flows):

1. Create a service account JSON in the Firebase Console (Project Settings → Service accounts → Generate new private key). Save it as `serviceAccountKey.json` in the project root (DO NOT commit).

2. Install the admin SDK (you already ran this):

```powershell
npm install firebase-admin
```

3. Run the helper to mint a token (creates a custom token for the provided UID):

```powershell
node scripts/createCustomToken.js your-test-uid
# Output will be: CUSTOM_TOKEN=<token>
```

4. For a quick dev test, paste the token into `index.html` in the commented snippet near the bottom (DEV ONLY):

```html
	<!-- DEV: paste token here -->
	<script>
		// window.__initial_auth_token = "PASTE_CUSTOM_TOKEN_HERE";
	</script>
```

5. Restart Vite and open the app. The app reads `window.__initial_auth_token` on startup and will sign in with the provided custom token.

Security notes: keep `serviceAccountKey.json` and any tokens private. Add `serviceAccountKey.json` to `.gitignore` if you place it in the repo root (recommended practice is to keep it outside the repo).


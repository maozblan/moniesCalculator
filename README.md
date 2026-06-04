# Monies Calculator

Static GitHub Pages app that connects to a user's Google account and previews Google Sheets.

Live URL after deployment:

```text
https://maozblan.github.io/moniesCalculator/
```

The app is a GitHub Pages project site, so it lives under `/moniesCalculator/`.

## Run locally

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Google setup

1. Create a project in Google Cloud Console.
2. Enable **Google Drive API** and **Google Sheets API**.
3. Configure the OAuth consent screen.
4. Create an OAuth Client ID:
   - Application type: **Web application**
   - Authorized JavaScript origins:
     - `http://localhost:8000`
     - `https://maozblan.github.io`
   - Do not include `/moniesCalculator/` in the OAuth origin. Google OAuth origins are domain-only.
5. Put the Client ID in `config.js` before sharing the site:

```js
window.MONIES_CONFIG = {
  googleClientId: "YOUR_CLIENT_ID.apps.googleusercontent.com",
};
```

Clients do not need to know this ID. They only click **Connect Google** and sign in through Google's popup.

The app asks only for:

- Drive metadata read access, to list spreadsheet files.
- Sheets read access, to preview sheet tabs and rows.

No client secret is needed for GitHub Pages.

## Deploy

This repo deploys through GitHub Actions.

In GitHub, go to **Settings > Pages** and set **Source** to **GitHub Actions**.

Every push to `main` deploys the current static files.

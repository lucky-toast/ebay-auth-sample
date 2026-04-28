# eBay OAuth 2.0 (Authorization Code) – Node.js example

A small & simple example of the OAuth 2.0 **Authorization Code** flow with eBay APIs using eBay’s official Node.js package: [eBay/ebay-oauth-nodejs-client](https://github.com/eBay/ebay-oauth-nodejs-client).

## Overview

- Start a local server
- Click “Start OAuth Login”
- Approve consent on eBay
- Get redirected back to your app
- Exchange the authorization code for tokens (access + refresh)
- Use the user token to hit a simple GET endpoint

## Prereqs

- Node.js **18+** (so fetch exists globally)
- An eBay Developer app with an application & a configured Redirect URL that redirects to /auth/callback on localhost
  - For this example, a simple way to setup a Redirect URL is to create a something like a cloudflare worker to 
  receive the callback with the code & state and forward to localhost (eBay will not allow configuring localhost 
  directly for this example as the configured redirect URL must use HTTPS)
  - Example code for a CloudFlare Worker that will work with this demo:
  ```js
  export default {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);

      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');

      console.log("received request with code=", code, " state=", state);

      return Response.redirect(
        `http://127.0.0.1:3000/auth/callback?code=${encodeURIComponent(code)}&state=${state}`,
        302
      );
    }
  };
  ```

## Setup

1) Install dependencies

```bash
npm install
```

2) Create your `.env`

```bash
copy .env.example .env
```

3) Edit `.env` and set:

- `EBAY_ENV` to `SANDBOX` (recommended first)
- `EBAY_CLIENT_ID`
- `EBAY_CLIENT_SECRET`
- `EBAY_REDIRECT_URI` (must match eBay app settings for "RuName (eBay Redirect URL name)" exactly)
- `EBAY_SCOPES` (space-separated, if changing the scope then also change the endpoint hit to test the token)

## Run

```bash
npm start
```

Then open `http://localhost:3000` and click **Start OAuth Login**.

## Files

- `server.js`: the complete demo (routes: `/login`, `/auth/callback`)
- `.env.example`: environment variable template

## Notes / security reminders

- This demo uses a placeholder `state` value. In a real app, generate a cryptographically-random `state` and store it in the user session, then verify it in `/auth/callback`.
- DO NOT print refresh tokens in production logs. Store refresh tokens securely (server-side).


/**
 * An example of the eBay OAuth 2.0 "Authorization Code" flow using
 * eBay's official Node.js reference client:
 *   https://github.com/eBay/ebay-oauth-nodejs-client
 *
 * - GET /login
 *   - Generates the eBay consent URL and redirects the user to eBay.
 *
 * - GET /auth/callback
 *   - eBay redirects back to app with a "code" (and optional "state").
 *   - exchange the "code" for tokens
 *   - prints the token response 
 *   - calls an eBay API endpoint w/ the user token
 *
 * Notes:
 * - Access tokens are short-lived, refresh tokens are used to get new access tokens
 */

require('dotenv').config();

const express = require('express');
const EbayAuthToken = require('ebay-oauth-nodejs-client');

const app = express();

// Read config from environment variables so you don't hard-code secrets.
const EBAY_ENV = (process.env.EBAY_ENV).toUpperCase(); // "SANDBOX" or "PRODUCTION"
const PORT = Number(process.env.PORT);

const CLIENT_ID = process.env.EBAY_CLIENT_ID;
const CLIENT_SECRET = process.env.EBAY_CLIENT_SECRET;
const REDIRECT_URI = process.env.EBAY_REDIRECT_URI;
const scopes = (process.env.EBAY_SCOPES || '').split(' ');

// Credentials must be configured in .env file
if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI || !EBAY_ENV || !PORT) {
  console.error(
    [
      'Missing required environment variables.',
      'Please copy ".env.example" to ".env" and set:',
      '- EBAY_CLIENT_ID',
      '- EBAY_CLIENT_SECRET',
      '- EBAY_REDIRECT_URI',
      '- EBAY_ENV',
      '- PORT'
    ].join('\n')
  );
  process.exit(1);
}

if (scopes.length === 0) {
  console.error(
    [
      'No scopes configured.',
      'Set EBAY_SCOPES in your ".env" to a space-separated list, e.g.:',
      'EBAY_SCOPES=https://api.ebay.com/oauth/api_scope'
    ].join('\n')
  );
  process.exit(1);
}

// Get the Application (client) Token first
const ebayAuthToken = new EbayAuthToken({
  clientId: CLIENT_ID,
  clientSecret: CLIENT_SECRET,
  redirectUri: REDIRECT_URI,
  env: EBAY_ENV
});
const clientScope = 'https://api.ebay.com/oauth/api_scope';

ebayAuthToken.getApplicationToken(EBAY_ENV, clientScope).then((data) => {
  console.log('Success: received application (client) token');
}).catch((error) => {
  console.log(`Error getting application (client) token: ${JSON.stringify(error)}`);
  process.exit(1);
});

/**
 * root page: instructions & "Start OAuth Login" link
 */
app.get('/', (_req, res) => {
  res.type('html').send(`
    <h2>eBay OAuth 2.0 Demo (Authorization Code)</h2>
    <p><b>Environment:</b> ${EBAY_ENV}</p>
    <p><b>Redirect URI:</b> ${REDIRECT_URI}</p>
    <p><b>Scopes:</b> ${scopes.join(' ')}</p>
    <p><a href="/login">Start OAuth Login</a></p>
  `);
});

/**
 * Step 1: Redirect the user to eBay's consent page.
 *
 * - generate a URL that includes:
 *   - client_id
 *   - redirect_uri (must match eBay app settings exactly)
 *   - requested scopes
 *   - optional state (recommended: CSRF protection / app flow correlation)
 */
app.get('/login', (_req, res) => {
  // In real applications, generate a random value and store it in the user's session.
  // On callback, verify the same state comes back.
  const state = 'demo-state-' + Date.now();

  // Optional prompt can force login even if user has an existing session.
  const options = { state: state, prompt: 'login' };

  try {
    // generate user consent url
    const authorizationUrl = ebayAuthToken.generateUserAuthorizationUrl(EBAY_ENV, scopes, options);
    // redirect user to eBay consent URL
    console.log('Redirecting user to eBay consent URL:\n', authorizationUrl, '\n');
    return res.redirect(authorizationUrl);
  } catch (e) {
    console.error(e);
    return res.status(500).send(String(e));
  }
});

/**
 * Step 2: eBay redirects back to our redirectUri with:
 * - code: the authorization code (we exchange this for tokens)
 * - state: whatever we sent (if you used it)
 * - error / error_description: if the user denied consent or something failed
 */
app.get('/auth/callback', async (req, res) => {
  const { code, state, error, error_description: errorDescription } = req.query;

  console.log('[callback] entered', { EBAY_ENV, hasCode: !!code, hasError: !!error });

  if (error) {
    return res.status(400).type('html').send(`
      <h3>OAuth error</h3>
      <p><b>error:</b> ${String(error)}</p>
      <p><b>error_description:</b> ${String(errorDescription || '')}</p>
      <p><a href="/">Back</a></p>
    `);
  }

  if (!code) {
    return res.status(400).type('html').send(`
      <h3>Missing "code"</h3>
      <p>Expected eBay to redirect back with a "code" query parameter.</p>
      <p><a href="/">Back</a></p>
    `);
  }

  try {
    // Step 3: Exchange the authorization code for tokens.
    //
    // The response typically includes:
    // - access_token (short-lived)
    // - refresh_token (longer-lived; use it to get new access tokens)
    // - expires_in
    // - token_type
    const tokenResponse = await ebayAuthToken.exchangeCodeForAccessToken(EBAY_ENV, String(code));

    // The library returns a JSON string in many examples - to be safe, parse if needed
    const tokenJson = typeof tokenResponse === 'string' ? JSON.parse(tokenResponse) : tokenResponse;

    console.log('[callback] state present:', !!state);
    console.log('[callback] token response keys:', Object.keys(tokenJson || {}));

    if (tokenJson && (tokenJson.error || tokenJson.error_id)) {
      console.error('Token exchange error JSON:', {
        error: tokenJson.error,
        error_id: tokenJson.error_id,
        error_description: tokenJson.error_description,
        http_status_code: tokenJson.http_status_code
      });

      return res.status(500).type('html').send(`
        <h3>Token exchange returned an error</h3>
        <p>This usually means your <code>redirect_uri</code> (or other parameters) don't match what eBay expects for this app.</p>
        <h4>eBay error</h4>
        <pre>${escapeHtml(JSON.stringify({
          error: tokenJson.error,
          error_id: tokenJson.error_id,
          error_description: tokenJson.error_description,
          http_status_code: tokenJson.http_status_code
        }, null, 2))}</pre>
        <h4>Debug context</h4>
        <pre>${escapeHtml(JSON.stringify({
          EBAY_ENV,
          redirectUriConfigured: REDIRECT_URI,
          scopes
        }, null, 2))}</pre>
        <p><a href="/">Back</a></p>
      `);
    }

    // Step 4: Call an eBay API with the user access token.
    // *** available endpoints depend on your scopes and eBay's current APIs ***
    const accessToken = tokenJson.access_token;

    let apiResultText = '';
    try {
      const apiRes = await fetch('https://api.sandbox.ebay.com/sell/fulfillment/v1/order', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      const bodyText = await apiRes.text();
      apiResultText = `HTTP ${apiRes.status}\n${bodyText}`;
    } catch (apiErr) {
      apiResultText = `API call failed: ${apiErr?.message || String(apiErr)}`;
    }

    // Render a small HTML response so it's easy to see in the browser.
    return res.type('html').send(`
      <h2>OAuth Success</h2>
      <p>We exchanged the authorization code for tokens.</p>
      <h3>Token response</h3>
      <pre>${escapeHtml(JSON.stringify(tokenJson, null, 2))}</pre>
      <h3>Example API call result</h3>
      <pre>${escapeHtml(apiResultText)}</pre>
      <p><a href="/">Back</a></p>
    `);
  } catch (err) {
    console.error('Failed to exchange code for token:', err);
    return res.status(500).type('html').send(`
      <h3>Token exchange failed</h3>
      <pre>${escapeHtml(err?.stack || err?.message || String(err))}</pre>
      <p><a href="/">Back</a></p>
    `);
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Open http://localhost:${PORT} then click "Start OAuth login".`);
});

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}


import crypto from 'crypto';
import { store } from '../src/server/store.ts';
import { createSessionToken, verifyOAuthState } from '../src/server/security.ts';
import {
  hydrateEdgeContext,
  persistEdgeState,
  saveOAuthTicket,
  type EdgeContext,
} from './edgeRuntime.ts';

export async function onRequestGet(context: EdgeContext): Promise<Response> {
  const { request, env } = context;
  const { sessionSecret } = await hydrateEdgeContext(env);

  const url = new URL(request.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const stateData = verifyOAuthState(state, sessionSecret);

  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();

  if (!code || !stateData || !clientId || !clientSecret) {
    return new Response(
      '<!doctype html><html><body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;"><h3>Google Sign-In Could Not Be Verified</h3><p>Please close this window and try again from PlaybeatDigital.world.</p></body></html>',
      {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    );
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stateData.redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error('Token exchange rejected');
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const userInfo = (await userInfoRes.json()) as {
      email?: string;
      name?: string;
      email_verified?: boolean;
    };
    if (!userInfoRes.ok || !userInfo.email) {
      throw new Error('Google user profile unavailable');
    }

    const user = store.findOrCreateGoogleUser(userInfo.email, userInfo.name || '');
    await persistEdgeState(env);

    const sessionToken = createSessionToken(
      { userId: user.id, email: user.email, role: user.role },
      24,
      sessionSecret
    );

    const ticket = crypto.randomBytes(24).toString('hex');
    await saveOAuthTicket(env, ticket, {
      user,
      token: sessionToken,
      exp: Date.now() + 60 * 1000,
    });

    const safeTicketJson = JSON.stringify(ticket);
    const safeOriginJson = JSON.stringify(stateData.origin);

    return new Response(
      `<!doctype html>
<html>
<head><title>PlaybeatDigital.world Sign-In</title></head>
<body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;">
  <p>Authentication complete. Returning to PlaybeatDigital.world...</p>
  <script>
    (function () {
      var ticket = ${safeTicketJson};
      var targetOrigin = ${safeOriginJson};
      if (window.opener) {
        window.opener.postMessage({ type: 'PLAYBEAT_GOOGLE_AUTH_TICKET', ticket: ticket }, targetOrigin);
        window.close();
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`,
      {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    );
  } catch {
    return new Response(
      '<!doctype html><html><body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;"><h3>Google Sign-In Failed</h3><p>Please verify your OAuth redirect URI and try again.</p></body></html>',
      {
        status: 500,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    );
  }
}

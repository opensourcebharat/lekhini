import type { OAuthResult } from '../../../shared/types';
import { getState } from '../../hub';
import { getCredential, setCredential } from '../credentials';
import { generatePkce, runLoopbackOAuth } from './oauthLoopback';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/generative-language.retriever',
  'https://www.googleapis.com/auth/cloud-platform',
  'openid',
  'email',
].join(' ');

export function resolveGoogleOAuthClientId(): string | null {
  const fromHub = getState().aiGoogleOAuthClientId?.trim();
  if (fromHub) return fromHub;
  const fromEnv = process.env.LEKHINI_GOOGLE_OAUTH_CLIENT_ID?.trim();
  return fromEnv || null;
}

// Official Google OAuth 2.0 Desktop PKCE sign-in for Gemini API.
// Uses a public Desktop App OAuth Client ID (build-time or user-supplied).
export async function signInWithGoogle(): Promise<OAuthResult> {
  const clientId = resolveGoogleOAuthClientId();
  if (!clientId) {
    return {
      ok: false,
      provider: 'gemini',
      error:
        'Google OAuth requires a Google Cloud Desktop Client ID in Settings → AI → Gemini (or connect instantly with a Google AI Studio API Key).',
    };
  }

  const pkce = generatePkce();

  try {
    const { code, callbackUrl } = await runLoopbackOAuth({
      expectedState: pkce.state,
      buildAuthUrl: (cb) => {
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: cb,
          response_type: 'code',
          scope: GOOGLE_SCOPES,
          code_challenge: pkce.challenge,
          code_challenge_method: 'S256',
          state: pkce.state,
          access_type: 'offline',
          prompt: 'consent',
        });
        return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
      },
    });

    const tokenResp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        code,
        code_verifier: pkce.verifier,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResp.ok) {
      const body = await tokenResp.text();
      return {
        ok: false,
        provider: 'gemini',
        error: `Google token exchange failed (${tokenResp.status}): ${body.slice(0, 180)}`,
      };
    }

    const tokens = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      id_token?: string;
    };

    if (!tokens.access_token) {
      return { ok: false, provider: 'gemini', error: 'Google returned no access token' };
    }

    const email = extractEmailFromIdToken(tokens.id_token) ?? 'Google Account';
    const expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;

    setCredential('gemini', {
      method: 'oauth',
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt,
      accountLabel: email,
    });

    return { ok: true, provider: 'gemini', accountLabel: email };
  } catch (err) {
    return {
      ok: false,
      provider: 'gemini',
      error: (err as Error)?.message ?? String(err),
    };
  }
}

// Refresh Google OAuth access token transparently when within 2 minutes of expiry.
export async function getValidGoogleAccessToken(): Promise<string | null> {
  const cred = getCredential('gemini');
  if (!cred || cred.method !== 'oauth') return null;
  if (cred.expiresAt && Date.now() < cred.expiresAt - 120_000) {
    return cred.accessToken;
  }
  if (!cred.refreshToken) return cred.accessToken;

  const clientId = resolveGoogleOAuthClientId();
  if (!clientId) return cred.accessToken;

  try {
    const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        refresh_token: cred.refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (!resp.ok) return cred.accessToken;
    const data = (await resp.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return cred.accessToken;

    setCredential('gemini', {
      ...cred,
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    });
    return data.access_token;
  } catch {
    return cred.accessToken;
  }
}

function extractEmailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const parts = idToken.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      email?: string;
    };
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

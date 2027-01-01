import type { OAuthResult } from '../../../shared/types';
import { setCredential } from '../credentials';
import { generatePkce, runLoopbackOAuth } from './oauthLoopback';

// Official OpenRouter OAuth PKCE flow for public desktop apps (zero client secret).
// Docs: https://openrouter.ai/docs/use-cases/oauth-pkce
export async function signInWithOpenRouter(): Promise<OAuthResult> {
  const pkce = generatePkce();

  try {
    const { code } = await runLoopbackOAuth({
      buildAuthUrl: (callbackUrl) => {
        const params = new URLSearchParams({
          callback_url: callbackUrl,
          code_challenge: pkce.challenge,
          code_challenge_method: 'S256',
        });
        return `https://openrouter.ai/auth?${params.toString()}`;
      },
    });

    const resp = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        code_verifier: pkce.verifier,
        code_challenge_method: 'S256',
      }),
    });

    if (!resp.ok) {
      const body = await resp.text();
      return {
        ok: false,
        provider: 'openrouter',
        error: `OpenRouter key exchange failed (${resp.status}): ${body.slice(0, 160)}`,
      };
    }

    const data = (await resp.json()) as { key?: string; user_id?: string };
    if (!data.key) {
      return { ok: false, provider: 'openrouter', error: 'OpenRouter returned no API key' };
    }

    const label = data.user_id ? `OpenRouter (${data.user_id.slice(0, 8)}…)` : 'OpenRouter OAuth';
    setCredential('openrouter', {
      method: 'oauth',
      accessToken: data.key,
      accountLabel: label,
    });

    return { ok: true, provider: 'openrouter', accountLabel: label };
  } catch (err) {
    return {
      ok: false,
      provider: 'openrouter',
      error: (err as Error)?.message ?? String(err),
    };
  }
}

export const INVALID_TURNSTILE = 'That didn’t check out. Try again.';

export async function verifyTurnstile(request, secret, ip, token) {
  try {
    const response = await request(new URL('https://challenges.cloudflare.com/turnstile/v0/siteverify'), {
      method: 'POST',
      body: new URLSearchParams({ secret, response: String(token || '').slice(0, 2048), remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    return (await response.json())?.success === true ? '' : INVALID_TURNSTILE;
  } catch {
    return 'Couldn’t reach Cloudflare to check it. Try again.';
  }
}

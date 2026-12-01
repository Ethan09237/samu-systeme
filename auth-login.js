import { CLIENT_ID, STATE_COOKIE, signCookie, cookieHeader, redirect, json } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  try {
    const random = new Uint8Array(24);
    crypto.getRandomValues(random);
    const state = Array.from(random, b => b.toString(16).padStart(2, '0')).join('');
    const stateCookie = cookieHeader(STATE_COOKIE, await signCookie({ state, exp: Date.now() + 10 * 60 * 1000 }, env), 600, request);
    if (!env.SITE_URL) return json(500, { error: 'SITE_URL non configuré.' });
    const redirectUri = `${env.SITE_URL.replace(/\/$/, '')}/api/auth-callback`;
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: 'identify', state }).toString();
    return redirect(url.toString(), [stateCookie]);
  } catch (e) {
    console.error('[auth-login]', e);
    return json(500, { error: 'Connexion indisponible.' });
  }
}

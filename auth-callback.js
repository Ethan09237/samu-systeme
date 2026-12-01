import { CLIENT_ID, STATE_COOKIE, verifyCookie, parseCookies, discordMember, setSessionCookie, clearStateCookie, redirect, json } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  try {
    const params = new URL(request.url).searchParams;
    const code = params.get('code');
    const state = params.get('state');
    const stateData = await verifyCookie(parseCookies(request)[STATE_COOKIE], env);
    if (!code || !state || !stateData || stateData.state !== state) return redirect('/?auth_error=state', [clearStateCookie(request)]);
    if (!env.DISCORD_CLIENT_SECRET || !env.SITE_URL) return json(500, { error: 'Configuration OAuth incomplète.' }, { 'Set-Cookie': clearStateCookie(request) });
    const redirectUri = `${env.SITE_URL.replace(/\/$/, '')}/api/auth-callback`;
    const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: redirectUri }), signal: AbortSignal.timeout(10000)
    });
    if (!tokenRes.ok) return redirect('/?auth_error=oauth', [clearStateCookie(request)]);
    const token = await tokenRes.json();
    const userRes = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000) });
    if (!userRes.ok) return redirect('/?auth_error=profile', [clearStateCookie(request)]);
    const profile = await userRes.json();
    const member = await discordMember(profile.id, env);
    if (!member) return redirect('/?auth_error=not_member', [clearStateCookie(request)]);
    const user = { id: profile.id, username: profile.global_name || profile.username, avatar: profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=96` : null };
    return redirect('/', [await setSessionCookie(user, env, request), clearStateCookie(request)]);
  } catch (e) {
    console.error('[auth-callback]', e);
    return redirect('/?auth_error=server', [clearStateCookie(request)]);
  }
}

export const GUILD_ID = '1563211187716497488';
export const CLIENT_ID = '1577422683631521875';
export const STAFF_ROLE_IDS = ['1563225271472230503'];
export const COOKIE = 'samu_session';
export const STATE_COOKIE = 'samu_oauth_state';
export const SESSION_SECONDS = 60 * 60 * 24 * 7;
export const MAX_SUBJECT = 120;
export const MAX_MESSAGE = 4000;

export function json(status, body, headers = {}) {
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: h });
}
export function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}
export function secret(env) {
  if (typeof env.SESSION_SECRET !== 'string' || env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET doit contenir au moins 32 caractères.');
  }
  return env.SESSION_SECRET;
}
function b64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function fromB64url(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function signature(encoded, env) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded))));
}
export async function signCookie(value, env) {
  const encoded = b64url(new TextEncoder().encode(JSON.stringify(value)));
  return `${encoded}.${await signature(encoded, env)}`;
}
export async function verifyCookie(value, env) {
  if (typeof value !== 'string') return null;
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  try {
    const expected = fromB64url(await signature(parts[0], env));
    const got = fromB64url(parts[1]);
    if (expected.length !== got.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ got[i];
    if (diff !== 0) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}
export function cookieHeader(name, value, maxAge, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export function parseCookies(request) {
  const pairs = [];
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const match = part.trim().match(/^([^=]+)=(.*)$/s);
    if (!match) continue;
    try { pairs.push([match[1], decodeURIComponent(match[2])]); } catch { /* cookie illisible ignoré */ }
  }
  return Object.fromEntries(pairs);
}
export async function setSessionCookie(user, env, request) {
  return cookieHeader(COOKIE, await signCookie({ ...user, exp: Date.now() + SESSION_SECONDS * 1000 }, env), SESSION_SECONDS, request);
}
export function clearSessionCookie(request) { return cookieHeader(COOKIE, '', 0, request); }
export function clearStateCookie(request) { return cookieHeader(STATE_COOKIE, '', 0, request); }
export async function sessionFrom(request, env) {
  const parsed = await verifyCookie(parseCookies(request)[COOKIE], env);
  return parsed?.id ? parsed : null;
}
export async function jsonBody(request) {
  try { return await request.json(); } catch { return null; }
}
export function text(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
export async function discordMember(userId, env) {
  if (!env.DISCORD_BOT_TOKEN) throw new Error('DISCORD_BOT_TOKEN non configuré.');
  const res = await fetch(`https://discord.com/api/v10/guilds/${GUILD_ID}/members/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(10000)
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Discord API indisponible (${res.status}).`);
  return res.json();
}
export async function accessFor(user, env) {
  const member = await discordMember(user.id, env);
  if (!member) return { member: false, staff: false };
  const roles = Array.isArray(member.roles) ? member.roles : [];
  return { member: true, staff: STAFF_ROLE_IDS.some(id => roles.includes(id)) };
}
export async function readTickets(env) {
  if (!env.TICKETS) throw new Error('Binding KV TICKETS non configuré.');
  const data = await env.TICKETS.get('tickets-v1', 'json');
  return Array.isArray(data) ? data : [];
}
export async function writeTickets(tickets, env) {
  if (!env.TICKETS) throw new Error('Binding KV TICKETS non configuré.');
  await env.TICKETS.put('tickets-v1', JSON.stringify(tickets));
}
export function publicUser(user, staff) { return { id: user.id, username: user.username, avatar: user.avatar, staff }; }
export async function notifyTicket(ticket, message, eventType, env) {
  const url = env.DISCORD_WEBHOOK_URL;
  if (!url) return;
  const safe = (v, max) => String(v || '').slice(0, max);
  const title = eventType === 'new' ? 'Nouveau ticket SAMU' : 'Nouvelle réponse à un ticket';
  const embed = {
    title, color: 0x1677d2,
    description: `**${safe(ticket.subject, 120)}**\\n${safe(message.content, 900)}`,
    fields: [
      { name: 'Ticket', value: `#${safe(ticket.id, 50)}`, inline: true },
      { name: 'Auteur', value: safe(message.authorName, 100) || safe(ticket.creatorName, 100), inline: true },
      { name: 'État', value: ticket.status === 'open' ? 'Ouvert' : 'Fermé', inline: true }
    ], timestamp: new Date().toISOString(), footer: { text: 'SAMU • NolyaRP' }
  };
  try { await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(5000) }); }
  catch (error) { console.warn('[samu-tickets] Notification webhook ignorée:', error.message); }
}
export function fail(error) {
  console.error('[samu-tickets]', error);
  return json(500, { error: 'Une erreur serveur est survenue.' });
}

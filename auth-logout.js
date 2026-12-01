import { clearSessionCookie, json } from '../_lib.js';

export async function onRequestPost({ request }) {
  return json(200, { ok: true }, { 'Set-Cookie': clearSessionCookie(request) });
}

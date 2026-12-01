import { sessionFrom, accessFor, publicUser, json, fail } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  const user = await sessionFrom(request, env);
  if (!user) return json(401, { error: 'Connexion requise.' });
  try {
    const access = await accessFor(user, env);
    if (!access.member) return json(401, { error: 'Vous devez être membre du serveur Discord.' });
    return json(200, { user: publicUser(user, access.staff) });
  } catch (e) { return fail(e); }
}

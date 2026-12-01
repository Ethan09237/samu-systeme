import { sessionFrom, accessFor, json, jsonBody, text, MAX_MESSAGE, readTickets, writeTickets, notifyTicket, fail } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  return handleTicket({ request, env, method: 'GET' });
}
export async function onRequestPost({ request, env }) {
  return handleTicket({ request, env, method: 'POST' });
}
export async function onRequestPatch({ request, env }) {
  return handleTicket({ request, env, method: 'PATCH' });
}
async function handleTicket({ request, env, method }) {
  const user = await sessionFrom(request, env);
  if (!user) return json(401, { error: 'Connexion requise.' });
  try {
    const access = await accessFor(user, env);
    if (!access.member) return json(403, { error: 'Accès réservé aux membres du serveur Discord.' });
    const id = new URL(request.url).searchParams.get('id');
    if (!id || id.length > 80) return json(400, { error: 'Identifiant de ticket invalide.' });
    const tickets = await readTickets(env);
    const ticket = tickets.find(t => t.id === id);
    if (!ticket) return json(404, { error: 'Ticket introuvable.' });
    if (!access.staff && ticket.creatorId !== user.id) return json(404, { error: 'Ticket introuvable.' });
    if (method === 'GET') return json(200, { ticket });
    if (method === 'POST') {
      const body = await jsonBody(request);
      if (!body) return json(400, { error: 'Corps JSON invalide.' });
      if (typeof body.message !== 'string') return json(400, { error: 'La réponse doit être un texte.' });
      const content = text(body.message, MAX_MESSAGE);
      if (!content) return json(400, { error: 'La réponse ne peut pas être vide.' });
      if (body.message.trim().length > MAX_MESSAGE) return json(400, { error: 'Le message est limité à 4 000 caractères.' });
      if (ticket.status !== 'open') return json(409, { error: 'Ce ticket est fermé.' });
      const message = { id: crypto.randomUUID(), userId: user.id, username: user.username, avatar: user.avatar, staff: access.staff, content, createdAt: new Date().toISOString() };
      ticket.messages.push(message);
      ticket.updatedAt = message.createdAt;
      await writeTickets(tickets, env);
      await notifyTicket(ticket, { authorName: user.username, content }, 'reply', env);
      return json(201, { ticket });
    }
    if (method === 'PATCH') {
      const body = await jsonBody(request);
      if (!body || Object.keys(body).length !== 1 || !['open', 'closed'].includes(body.status)) return json(400, { error: 'Statut invalide.' });
      if (!access.staff && (ticket.creatorId !== user.id || body.status !== 'closed')) return json(403, { error: 'Seul le staff peut rouvrir un ticket.' });
      if (ticket.status === body.status) return json(200, { ticket });
      ticket.status = body.status;
      ticket.updatedAt = new Date().toISOString();
      await writeTickets(tickets, env);
      return json(200, { ticket });
    }
  } catch (e) { return fail(e); }
}

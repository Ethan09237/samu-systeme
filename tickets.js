import { sessionFrom, accessFor, json, jsonBody, text, MAX_SUBJECT, MAX_MESSAGE, readTickets, writeTickets, notifyTicket, fail } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  const user = await sessionFrom(request, env);
  if (!user) return json(401, { error: 'Connexion requise.' });
  try {
    const access = await accessFor(user, env);
    if (!access.member) return json(403, { error: 'Accès réservé aux membres du serveur Discord.' });
    const status = new URL(request.url).searchParams.get('status');
    if (status && !['open', 'closed', 'all'].includes(status)) return json(400, { error: 'Filtre invalide.' });
    let tickets = await readTickets(env);
    if (!access.staff) tickets = tickets.filter(t => t.creatorId === user.id);
    if (status && status !== 'all') tickets = tickets.filter(t => t.status === status);
    tickets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const summaries = tickets.map(t => ({ id: t.id, subject: t.subject, creatorId: t.creatorId, creatorName: t.creatorName, status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt, messageCount: Array.isArray(t.messages) ? t.messages.length : 0 }));
    return json(200, { tickets: summaries });
  } catch (e) { return fail(e); }
}

export async function onRequestPost({ request, env }) {
  const user = await sessionFrom(request, env);
  if (!user) return json(401, { error: 'Connexion requise.' });
  try {
    const access = await accessFor(user, env);
    if (!access.member) return json(403, { error: 'Accès réservé aux membres du serveur Discord.' });
    const body = await jsonBody(request);
    if (!body) return json(400, { error: 'Corps JSON invalide.' });
    if (typeof body.subject !== 'string' || typeof body.message !== 'string') return json(400, { error: 'Le sujet et le message doivent être du texte.' });
    const subject = text(body.subject, MAX_SUBJECT);
    const content = text(body.message, MAX_MESSAGE);
    if (!subject || !content) return json(400, { error: 'Le sujet et le message sont obligatoires.' });
    if (body.subject.trim().length > MAX_SUBJECT || body.message.trim().length > MAX_MESSAGE) return json(400, { error: 'Le sujet est limité à 120 caractères et le message à 4 000.' });
    const now = new Date().toISOString();
    const ticket = { id: crypto.randomUUID(), subject, creatorId: user.id, creatorName: user.username, creatorAvatar: user.avatar, status: 'open', createdAt: now, updatedAt: now, messages: [{ id: crypto.randomUUID(), userId: user.id, username: user.username, avatar: user.avatar, staff: false, content, createdAt: now }] };
    const tickets = await readTickets(env);
    tickets.push(ticket);
    await writeTickets(tickets, env);
    await notifyTicket(ticket, { authorName: user.username, content }, 'new', env);
    return json(201, { ticket });
  } catch (e) { return fail(e); }
}

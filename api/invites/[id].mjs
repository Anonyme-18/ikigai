// POST (ami·e : dépôt d'un blob chiffré), GET (lecture avec le secret, ou vérification publique),
// DELETE (suppression avec le secret) sur /api/invites/<id>.
import { createInvitesHandler } from '../../server/invites.mjs';

const handle = createInvitesHandler();
export const GET = (request) => handle(request);
export const POST = (request) => handle(request);
export const DELETE = (request) => handle(request);

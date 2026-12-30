// POST /api/invites (création) et GET /api/invites (disponibilité du service).
import { createInvitesHandler } from '../../server/invites.mjs';

const handle = createInvitesHandler();
export const GET = (request) => handle(request);
export const POST = (request) => handle(request);

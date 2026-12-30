// Fonction serverless Vercel (runtime Node). La clé reste dans process.env.GEMINI_API_KEY.
import { createHandler } from '../server/insight.mjs';

const handle = createHandler();
export const GET = (request) => handle(request);
export const POST = (request) => handle(request);

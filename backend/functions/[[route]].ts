import { handle } from 'hono/cloudflare-pages';
import app from '../src/worker.js';

export const onRequest = handle(app);

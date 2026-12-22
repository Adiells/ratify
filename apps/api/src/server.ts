import { serve } from '@hono/node-server';
import { app } from './app.js';
import { config } from './config.js';

serve({ fetch: app.fetch, port: process.env.PORT ? Number(process.env.PORT) : config.PORT }, (info) => {
  console.log(`Ratify API listening on ${info.port}`);
});

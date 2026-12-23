import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './src/server.mjs';

export { createApp } from './src/app.mjs';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await startServer();

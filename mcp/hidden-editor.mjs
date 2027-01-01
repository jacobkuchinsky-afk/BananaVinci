// The editor's server without a window, for the pictures and exports of the MCP server (see editor.ts). It ends together
// with the program that started it, however that ends: then its stdin closes.
import { register } from 'tsx/esm/api';

process.stdin
  .on('end', () => process.exit())
  .on('error', () => process.exit())
  .resume();
register();
await import('../server/index.ts');

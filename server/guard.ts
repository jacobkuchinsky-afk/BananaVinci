// The server can read and write files on this computer, so it only answers the editor itself. Without these checks any
// web page open in the same browser could send it requests.
import type { IncomingMessage } from 'node:http';
import net from 'node:net';

/** Where the server listens. Set BANANA_HOST=0.0.0.0 to open the editor from other devices on your network. */
export const HOST = process.env.BANANA_HOST || 'localhost';

/** Why a request must be refused, or null when it is fine. */
export function refusal(req: Pick<IncomingMessage, 'headers'>): string | null {
  const { host = '', origin } = req.headers;
  // A web page can point its own domain name at this computer (DNS rebinding), so unknown names are refused.
  const name = host.replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1').toLowerCase();
  const known = name === 'localhost' || name.endsWith('.localhost') || net.isIP(name) !== 0 || name === HOST.toLowerCase();
  if (!known) return `unknown host "${name}". To use this name, start the server with BANANA_HOST=${name}`;
  // Browsers send the page's origin with every request that can change something, and with every WebSocket.
  if (origin && URL.canParse(origin) && new URL(origin).host !== host) return 'requests from other web pages are not allowed';
  if (origin === 'null') return 'requests from other web pages are not allowed';
  return null;
}

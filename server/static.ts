// The built client (dist/). The files are listed once at start: a request can only name one of
// them, so no path ever reaches the file system. Contents and gzip copies are kept after first use.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const zip = promisify(gzip);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.gltf', '.txt']);

interface Body { data: Buffer; etag: string }
interface Entry { file: string; ext: string; plain?: Promise<Body>; zipped?: Promise<Body> }

export type StaticHandler = (req: IncomingMessage, res: ServerResponse, path: string) => Promise<void>;

function list(dir: string, prefix: string, out: Map<string, Entry>): void {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const ext = extname(item.name).toLowerCase();
    if (item.name.startsWith('.')) continue;
    if (item.isDirectory()) list(join(dir, item.name), `${prefix}${item.name}/`, out);
    else if (item.isFile() && TYPES[ext]) out.set(prefix + item.name, { file: join(dir, item.name), ext });
  }
}

const read = async (file: string): Promise<Body> => {
  const data = await readFile(file);
  return { data, etag: `"${createHash('sha1').update(data).digest('base64url')}"` };
};

/** Throws when `dir` holds no index.html (the client has not been built). */
export function staticFiles(dir: string): StaticHandler {
  const files = new Map<string, Entry>();
  list(dir, '/', files);
  const index = files.get('/index.html');
  if (!index) throw new Error('no index.html in the static folder: run "npm run build:prod" first');
  files.set('/', index);

  return async (req, res, path) => {
    const entry = files.get(path);
    if (!entry) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404'); return; }
    const gz = COMPRESSIBLE.has(entry.ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    const plain = (entry.plain ??= read(entry.file));
    const body = await (gz
      ? (entry.zipped ??= plain.then(async (b) => ({ data: await zip(b.data), etag: `${b.etag.slice(0, -1)}-gz"` })))
      : plain);
    const headers: Record<string, string | number> = {
      'content-type': TYPES[entry.ext],
      // Vite puts a hash in the names under /assets/: those never change.
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      etag: body.etag,
    };
    if (COMPRESSIBLE.has(entry.ext)) headers.vary = 'Accept-Encoding';
    if (req.headers['if-none-match'] === body.etag) { res.writeHead(304, headers).end(); return; }
    if (gz) headers['content-encoding'] = 'gzip';
    headers['content-length'] = body.data.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body.data);
  };
}

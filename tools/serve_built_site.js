/* Local static server for browser gates that need same-origin frames. */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..', 'site');

async function serveSite() {
  const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
    '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204).end();
        return;
      }
      const file = path.resolve(SITE, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
      if (!file.startsWith(SITE + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const bytes = await fs.promises.readFile(file);
      res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
      res.end(bytes);
    } catch (_) {
      res.writeHead(404);
      res.end();
    }
  });
  // Listening claims a free port atomically. Busy ports stay with their owners.
  for (let port = 8700; port <= 9999; port++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      return {server, base: `http://127.0.0.1:${port}`};
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error('No free loopback port in the allowed range');
}

module.exports = {serveSite};

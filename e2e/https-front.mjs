// An https front for the API in the browser tests (e2e/run.sh), for the WebKit
// project: WebKit keeps a __Host- cookie (the login) only from an https page, as
// Safari on an iPhone does. It passes each request through to the API unchanged
// (Host included) and streams the answer back, so the live stream works too.
// The certificate is a throwaway one made by run.sh for the run.
//
// Usage: node e2e/https-front.mjs <port> <api port> <certificate file> <key file>
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const [port, apiPort, certFile, keyFile] = process.argv.slice(2);

https
  .createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, (req, res) => {
    const upstream = http.request(
      { host: '127.0.0.1', port: Number(apiPort), method: req.method, path: req.url, headers: req.headers },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
    // The browser left (a closed tab or test): end the API side too, or open live
    // streams would pile up there until its per-user limit refuses new ones.
    res.on('close', () => upstream.destroy());
  })
  .listen(Number(port), '127.0.0.1');

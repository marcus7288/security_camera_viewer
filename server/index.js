'use strict';

const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const express = require('express');
const ConfigStore = require('./configStore');
const StreamManager = require('./streamManager');
const { buildRtspUrl } = require('./rtsp');

const PORT = parseInt(process.env.PORT, 10) || 8740;
const HOST = process.env.HOST || '127.0.0.1';

// Persist config in the user's home dir so it survives between runs.
const dataDir = path.join(os.homedir(), '.security-camera-viewer');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (_) { /* ignore */ }

const store = new ConfigStore(dataDir);
const streams = new StreamManager();

const app = express();
app.use(express.json());
// Disable caching of the UI so updates always take effect on refresh.
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store, must-revalidate');
  next();
});
app.use(express.static(path.join(__dirname, '..', 'renderer'), { etag: false, lastModified: false }));

app.get('/api/config', (_req, res) => res.json(store.get()));

app.post('/api/config', (req, res) => {
  const ok = store.save(req.body || {});
  res.json({ ok });
});

app.post('/api/stream/prepare', (req, res) => {
  const { connectionId, channel, stream, transcode } = req.body || {};
  const cfg = store.get();
  const conn = cfg.connections.find((c) => c.id === connectionId);
  if (!conn) return res.status(404).json({ error: 'Connection not found' });

  const url = buildRtspUrl(conn, channel, stream);
  const useTranscode = transcode ?? cfg.settings.transcode ?? false;
  const { token } = streams.prepare(url, { transcode: useTranscode });
  res.json({ token });
});

app.get('/api/version', (_req, res) => {
  res.json({ version: require('../package.json').version });
});

const server = http.createServer(app);
streams.attach(server);

server.listen(PORT, HOST, () => {
  const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
  console.log(`\n  Security Camera Viewer running at  ${url}\n`);
  console.log('  Open that address in your browser. Press Ctrl+C to stop.\n');
});

function shutdown() {
  streams.stopAll();
  server.close(() => process.exit(0));
  // Force exit if sockets linger.
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

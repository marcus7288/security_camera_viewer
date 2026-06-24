'use strict';

const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const express = require('express');
const ConfigStore = require('./configStore');
const StreamManager = require('./streamManager');
const { buildRtspUrl, redact } = require('./rtsp');
const { checkFfmpeg, probeRtsp } = require('./ffmpeg');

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

// Reports whether ffmpeg is available, so the UI can warn up front instead of
// letting every tile fail with a cryptic error.
app.get('/api/health', async (_req, res) => {
  const ffmpeg = await checkFfmpeg();
  res.json({ ffmpeg });
});

// Probes an RTSP URL without adding a tile. Accepts either a saved
// connectionId or the in-progress connection form values, so users can test a
// DVR (and discover the right path for older Lorex models) before saving.
app.post('/api/connection/test', async (req, res) => {
  const { connection, connectionId, channel, stream } = req.body || {};
  let conn = connection;
  if (!conn && connectionId) {
    conn = store.get().connections.find((c) => c.id === connectionId);
  }
  if (!conn || !conn.host) {
    return res.status(400).json({ ok: false, error: 'No connection details provided' });
  }
  const ff = await checkFfmpeg();
  if (!ff.ok) {
    return res.json({ ok: false, error: `ffmpeg is not available (${ff.error}). Install it first.` });
  }
  const url = buildRtspUrl(conn, channel || 1, stream || 'sub');
  const result = await probeRtsp(url);
  res.json({ ...result, url: redact(url) });
});

const server = http.createServer(app);
streams.attach(server);

server.listen(PORT, HOST, () => {
  const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
  console.log(`\n  Security Camera Viewer running at  ${url}\n`);
  console.log('  Open that address in your browser. Press Ctrl+C to stop.\n');
  // The one-click launchers set OPEN_BROWSER=1 so a browser tab pops open
  // automatically. Left off for plain `npm start` to stay headless-friendly.
  if (process.env.OPEN_BROWSER === '1') openBrowser(url);
});

// Opens the default browser to `url` on Windows, macOS, or Linux. Best-effort:
// failures are ignored since the URL is also printed to the console.
function openBrowser(url) {
  const cmd = process.platform === 'win32' ? 'cmd'
    : process.platform === 'darwin' ? 'open'
    : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).unref();
  } catch (_) { /* ignore — user can open the printed URL manually */ }
}

function shutdown() {
  streams.stopAll();
  server.close(() => process.exit(0));
  // Force exit if sockets linger.
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

'use strict';

const { spawn } = require('child_process');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const ffmpegPath = require('ffmpeg-static');
const { redact } = require('./rtsp');

/**
 * Manages live RTSP -> fragmented MP4 streams.
 *
 * Flow:
 *  1. Renderer calls prepare(url, opts) -> { port, token }.
 *  2. Renderer opens ws://127.0.0.1:<port>/?token=<token>.
 *  3. On connection we spawn ffmpeg for that token and pipe its fMP4 output
 *     straight to the socket. Spawning only once the socket is connected
 *     guarantees the client receives the MP4 init segment (ftyp+moov) that
 *     Media Source Extensions needs before any media fragment.
 *  4. When the socket closes we kill ffmpeg.
 */
class StreamManager {
  constructor() {
    this.pending = new Map(); // token -> { url, opts }
    this.active = new Map();  // token -> { proc, socket }
    this.port = null;
    this.wss = null;
  }

  async init() {
    return new Promise((resolve, reject) => {
      // Bind to loopback only and let the OS choose a free port.
      this.wss = new WebSocketServer({ host: '127.0.0.1', port: 0 }, () => {
        this.port = this.wss.address().port;
        resolve(this.port);
      });
      this.wss.on('error', reject);
      this.wss.on('connection', (socket, req) => this._onConnection(socket, req));
    });
  }

  prepare(url, opts = {}) {
    const token = crypto.randomBytes(12).toString('hex');
    this.pending.set(token, { url, opts });
    return { port: this.port, token };
  }

  _onConnection(socket, req) {
    const params = new URLSearchParams((req.url || '').split('?')[1] || '');
    const token = params.get('token');
    const job = token && this.pending.get(token);
    if (!job) {
      socket.close(1008, 'unknown or expired token');
      return;
    }
    this.pending.delete(token);
    this._startFfmpeg(token, job.url, job.opts, socket);
  }

  _startFfmpeg(token, url, opts, socket) {
    const transcode = !!opts.transcode;

    const videoArgs = transcode
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p']
      : ['-c:v', 'copy'];

    const args = [
      '-rtsp_transport', 'tcp',
      '-fflags', 'nobuffer',
      '-flags', 'low_delay',
      '-rtsp_flags', 'prefer_tcp',
      '-stimeout', '5000000',
      '-i', url,
      '-an',
      ...videoArgs,
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-reset_timestamps', '1',
      'pipe:1'
    ];

    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    const entry = { proc, socket };
    this.active.set(token, entry);

    proc.stdout.on('data', (chunk) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(chunk, { binary: true });
      }
    });

    let errBuf = '';
    proc.stderr.on('data', (d) => {
      errBuf = (errBuf + d.toString()).slice(-2000);
    });

    proc.on('error', (err) => {
      this._notifyError(socket, `Failed to launch ffmpeg: ${err.message}`);
      this._cleanup(token);
    });

    proc.on('close', (code) => {
      if (code && code !== 255 && socket.readyState === socket.OPEN) {
        // 255 is the normal code when we kill ffmpeg ourselves.
        this._notifyError(socket, `Stream ended (ffmpeg ${code}). ${this._summarize(errBuf, url)}`);
      }
      this._cleanup(token);
    });

    socket.on('close', () => this._cleanup(token));
    socket.on('error', () => this._cleanup(token));
  }

  _summarize(errBuf, url) {
    const tail = errBuf.split('\n').filter(Boolean).slice(-2).join(' ');
    return `[${redact(url)}] ${tail}`;
  }

  _notifyError(socket, message) {
    if (socket.readyState === socket.OPEN) {
      // Control frames are JSON text; media frames are binary. The client
      // distinguishes by frame type.
      try { socket.send(JSON.stringify({ type: 'error', message })); } catch (_) {}
    }
  }

  _cleanup(token) {
    const entry = this.active.get(token);
    if (!entry) return;
    this.active.delete(token);
    try { entry.proc.kill('SIGKILL'); } catch (_) {}
    try {
      if (entry.socket.readyState === entry.socket.OPEN) entry.socket.close();
    } catch (_) {}
  }

  stopAll() {
    for (const token of [...this.active.keys()]) this._cleanup(token);
    this.pending.clear();
  }
}

module.exports = StreamManager;

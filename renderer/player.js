'use strict';

/**
 * MsePlayer plays a fragmented-MP4 stream delivered over a WebSocket into a
 * <video> element via Media Source Extensions.
 *
 * The server sends:
 *   - binary frames: raw fMP4 bytes (init segment first, then media fragments)
 *   - text frames:   JSON control messages, e.g. { type: 'error', message }
 */
const MSE_CODECS = [
  'video/mp4; codecs="avc1.640029"',
  'video/mp4; codecs="avc1.4D4029"',
  'video/mp4; codecs="avc1.42E01E"',
  'video/mp4; codecs="avc1.640028"'
];

class MsePlayer {
  constructor(videoEl, { onStatus } = {}) {
    this.video = videoEl;
    this.onStatus = onStatus || (() => {});
    this.ws = null;
    this.mediaSource = null;
    this.sourceBuffer = null;
    this.queue = [];
    this.mime = null;
    this.closed = false;
  }

  static pickMime() {
    if (!('MediaSource' in window)) return null;
    return MSE_CODECS.find((c) => window.MediaSource.isTypeSupported(c)) || MSE_CODECS[0];
  }

  start(port, token) {
    this.closed = false;
    this.mime = MsePlayer.pickMime();
    if (!this.mime) {
      this.onStatus('error', 'Media Source Extensions not supported');
      return;
    }

    this.mediaSource = new MediaSource();
    this.video.src = URL.createObjectURL(this.mediaSource);
    this.video.muted = true;
    this.mediaSource.addEventListener('sourceopen', () => this._onSourceOpen(), { once: true });

    const url = `ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`;
    this.ws = new WebSocket(url);
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = () => this.onStatus('connecting', 'Connecting to stream…');
    this.ws.onerror = () => this.onStatus('error', 'WebSocket error');
    this.ws.onclose = () => { if (!this.closed) this.onStatus('ended', 'Stream closed'); };
    this.ws.onmessage = (ev) => this._onMessage(ev);
  }

  _onSourceOpen() {
    try {
      this.sourceBuffer = this.mediaSource.addSourceBuffer(this.mime);
      this.sourceBuffer.mode = 'segments';
      this.sourceBuffer.addEventListener('updateend', () => this._flush());
      this._flush();
    } catch (err) {
      this.onStatus('error', `Cannot init decoder: ${err.message}`);
    }
  }

  _onMessage(ev) {
    if (typeof ev.data === 'string') {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'error') this.onStatus('error', msg.message);
      } catch (_) { /* ignore */ }
      return;
    }
    this.queue.push(new Uint8Array(ev.data));
    this._flush();
  }

  _flush() {
    const sb = this.sourceBuffer;
    if (!sb || sb.updating || this.queue.length === 0) return;
    if (!this.mediaSource || this.mediaSource.readyState !== 'open') return;

    try {
      const chunk = this.queue.shift();
      sb.appendBuffer(chunk);
      this.onStatus('live', null);
      this._trim();
    } catch (err) {
      // QuotaExceededError: evict and retry on next tick.
      if (err.name === 'QuotaExceededError') {
        this._trim(true);
      } else {
        this.onStatus('error', `Decode error: ${err.message}`);
      }
    }
  }

  /** Keep only a short rolling window so memory stays bounded on a live feed. */
  _trim(force = false) {
    const sb = this.sourceBuffer;
    if (!sb || sb.updating || sb.buffered.length === 0) return;
    const end = sb.buffered.end(sb.buffered.length - 1);
    const keep = force ? 6 : 30; // seconds
    const removeUpTo = end - keep;
    if (removeUpTo > sb.buffered.start(0)) {
      try { sb.remove(sb.buffered.start(0), removeUpTo); } catch (_) {}
    }
  }

  /** Nudge playback to the live edge if the buffer drifts behind. */
  seekToLive() {
    const sb = this.sourceBuffer;
    if (!sb || sb.buffered.length === 0) return;
    const end = sb.buffered.end(sb.buffered.length - 1);
    if (end - this.video.currentTime > 4) {
      this.video.currentTime = end - 0.5;
    }
  }

  stop() {
    this.closed = true;
    this.queue = [];
    try { if (this.ws) this.ws.close(); } catch (_) {}
    this.ws = null;
    try {
      if (this.mediaSource && this.mediaSource.readyState === 'open') {
        this.mediaSource.endOfStream();
      }
    } catch (_) {}
    try { this.video.removeAttribute('src'); this.video.load(); } catch (_) {}
    this.sourceBuffer = null;
    this.mediaSource = null;
  }
}

window.MsePlayer = MsePlayer;

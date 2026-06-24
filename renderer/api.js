'use strict';

/**
 * Browser-side API client. Talks to the local Node server over HTTP, replacing
 * the Electron IPC bridge used in the original desktop build.
 */
async function jsonFetch(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).error || ''; } catch (_) { /* ignore */ }
    throw new Error(detail || `${res.status} ${res.statusText}`);
  }
  return res.json();
}

window.api = {
  getConfig: () => jsonFetch('/api/config'),

  saveConfig: (data) =>
    jsonFetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }),

  prepareStream: (payload) =>
    jsonFetch('/api/stream/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  /** Build the stream WebSocket URL for a token, on the current origin. */
  streamUrl: (token) => {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/stream?token=${encodeURIComponent(token)}`;
  },

  getVersion: () => jsonFetch('/api/version').then((r) => r.version),

  /** Reports ffmpeg availability: { ffmpeg: { ok, version?, error? } }. */
  getHealth: () => jsonFetch('/api/health'),

  /** Probes a DVR connection without saving a tile. */
  testConnection: (payload) =>
    jsonFetch('/api/connection/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
};

'use strict';

/**
 * Builds RTSP URLs for known DVR vendors.
 *
 * Lorex hardware is OEM Dahua, so the Dahua realmonitor path is the default
 * and covers the overwhelming majority of Lorex DVR/NVR units. Other common
 * vendor paths are included so the same app can serve mixed setups.
 */

function encodeCreds(username, password) {
  if (!username) return '';
  const u = encodeURIComponent(username);
  const p = password ? `:${encodeURIComponent(password)}` : '';
  return `${u}${p}@`;
}

/**
 * @param {Object} conn   { host, port, username, password, vendor }
 * @param {number} channel 1-based channel number
 * @param {string} stream  "main" | "sub"
 * @returns {string} rtsp url
 */
function buildRtspUrl(conn, channel, stream) {
  const port = conn.port || 554;
  const creds = encodeCreds(conn.username, conn.password);
  const ch = channel || 1;
  const subtype = stream === 'sub' ? 1 : 0;
  const base = `rtsp://${creds}${conn.host}:${port}`;

  switch (conn.vendor) {
    case 'custom':
      // The "host" field holds the full custom RTSP URL template.
      // Supports {channel}, {subtype}, {stream} placeholders.
      return conn.host
        .replace(/\{channel\}/g, ch)
        .replace(/\{subtype\}/g, subtype)
        .replace(/\{stream\}/g, stream || 'main');

    case 'hikvision':
      // Hikvision: channel*100 + (1 main | 2 sub)
      return `${base}/Streaming/Channels/${ch}0${subtype === 0 ? 1 : 2}`;

    case 'lorex':
    case 'dahua':
    default:
      return `${base}/cam/realmonitor?channel=${ch}&subtype=${subtype}`;
  }
}

/** Redacts credentials for logging/UI. */
function redact(url) {
  return url.replace(/\/\/[^@/]*@/, '//***:***@');
}

module.exports = { buildRtspUrl, redact, encodeCreds };

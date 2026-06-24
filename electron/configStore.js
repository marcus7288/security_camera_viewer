'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Minimal JSON-backed config store living in Electron's userData directory.
 * Avoids a native dependency (electron-store) so the app stays easy to build.
 *
 * Stored shape:
 * {
 *   connections: [
 *     { id, name, host, port, username, password, vendor }
 *   ],
 *   tiles: [
 *     { id, connectionId, channel, stream, name }   // stream: "main" | "sub"
 *   ],
 *   settings: { layout, transcode }
 * }
 *
 * Note: passwords are stored in plain text in the user's profile directory,
 * the same trade-off the original Easy Viewer made. They never leave the
 * machine except in the RTSP request to the DVR itself.
 */
class ConfigStore {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'camera-viewer-config.json');
    this.data = this._load();
  }

  _defaults() {
    return {
      connections: [],
      tiles: [],
      settings: { layout: 'auto', transcode: false }
    };
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      return Object.assign(this._defaults(), parsed);
    } catch (err) {
      return this._defaults();
    }
  }

  get() {
    return this.data;
  }

  save(data) {
    this.data = Object.assign(this._defaults(), data);
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to persist config:', err);
      return false;
    }
    return true;
  }
}

module.exports = ConfigStore;

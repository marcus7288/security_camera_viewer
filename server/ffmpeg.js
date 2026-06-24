'use strict';

const { spawn } = require('child_process');

// Use ffmpeg from PATH (e.g. installed via Homebrew/winget/apt) or an explicit
// override. This avoids the ffmpeg-static binary download, which is blocked on
// locked-down npm setups. Single source of truth shared by the stream manager,
// the health check, and the connection tester.
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';

/**
 * Checks whether ffmpeg can be launched, and reports its version.
 * Never rejects — always resolves with a plain status object so callers can
 * surface a friendly message instead of crashing.
 * @returns {Promise<{ok: boolean, path: string, version?: string, error?: string}>}
 */
function checkFfmpeg() {
  return new Promise((resolve) => {
    let proc;
    try {
      proc = spawn(ffmpegPath, ['-version'], { windowsHide: true });
    } catch (err) {
      return resolve({ ok: false, path: ffmpegPath, error: err.message });
    }
    let out = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.on('error', (err) => {
      // ENOENT here means ffmpeg isn't on PATH / FFMPEG_PATH is wrong.
      resolve({ ok: false, path: ffmpegPath, error: err.message });
    });
    proc.on('close', (code) => {
      if (code === 0) {
        const m = out.match(/ffmpeg version (\S+)/);
        resolve({ ok: true, path: ffmpegPath, version: m ? m[1] : 'unknown' });
      } else {
        resolve({ ok: false, path: ffmpegPath, error: `ffmpeg exited with code ${code}` });
      }
    });
  });
}

/** Pulls the most useful one-liner out of ffmpeg's stderr for error display. */
function summarizeFfmpegError(stderr) {
  const lines = stderr.split('\n').map((l) => l.trim()).filter(Boolean);
  // Prefer a recognizable failure reason over the generic last line.
  const known = lines.find((l) =>
    /(401 Unauthorized|Connection refused|Connection timed out|No route to host|404 Not Found|Invalid data|method DESCRIBE failed|timed out|could not|failed)/i.test(l)
  );
  return known || lines[lines.length - 1] || 'Unknown error';
}

/**
 * Probes an RTSP URL: opens the stream just long enough to learn whether it
 * connects and what codec/resolution it carries. Used by the "Test connection"
 * button so users can validate a DVR before adding tiles.
 *
 * @param {string} url        full RTSP URL (may contain credentials)
 * @param {object} [opts]
 * @param {number} [opts.timeoutMs] hard kill after this long (default 8s)
 * @returns {Promise<{ok: boolean, codec?: string, resolution?: string, raw?: string, error?: string}>}
 */
function probeRtsp(url, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    const args = [
      '-rtsp_transport', 'tcp',
      '-rtsp_flags', 'prefer_tcp',
      '-stimeout', '5000000', // 5s socket timeout (microseconds)
      '-i', url,
      '-t', '1',
      '-an',
      '-f', 'null',
      '-'
    ];

    let proc;
    try {
      proc = spawn(ffmpegPath, args, { windowsHide: true });
    } catch (err) {
      return resolve({ ok: false, error: `Could not launch ffmpeg: ${err.message}` });
    }

    let errBuf = '';
    proc.stderr.on('data', (d) => { errBuf = (errBuf + d.toString()).slice(-4000); });

    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch (_) { /* ignore */ }
    }, timeoutMs);

    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: `Could not launch ffmpeg: ${err.message}` });
    });

    proc.on('close', () => {
      clearTimeout(timer);
      // ffmpeg prints the stream layout as soon as the input opens, e.g.
      //   Stream #0:0: Video: h264 (Main), yuv420p, 704x480, ...
      const videoLine = (errBuf.match(/Stream #[^\n]*Video:[^\n]*/) || [])[0];
      if (videoLine) {
        const codec = (videoLine.match(/Video:\s*([a-z0-9]+)/i) || [])[1];
        const resolution = (videoLine.match(/(\d{2,5}x\d{2,5})/) || [])[1];
        resolve({ ok: true, codec, resolution, raw: videoLine.trim() });
      } else {
        resolve({ ok: false, error: summarizeFfmpegError(errBuf) });
      }
    });
  });
}

module.exports = { ffmpegPath, checkFfmpeg, probeRtsp, summarizeFfmpegError };

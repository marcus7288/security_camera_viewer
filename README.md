# Security Camera Viewer

A local web app for viewing **Lorex** security DVRs/NVRs (which are OEM
**Dahua** hardware), built to replace the discontinued *Easy Viewer* Chrome
app. A small Node server runs on your machine; you watch your cameras in any
browser you already have.

It pulls live camera feeds over **RTSP**, remuxes them to fragmented MP4 with
**ffmpeg**, and plays them in a multi-camera grid using Media Source
Extensions — no browser plugin and no heavyweight desktop runtime.

## Features

- Multi-camera live grid (1×1, 2×2, 3×3, 4×4, or auto layout)
- Lorex/Dahua RTSP presets (auto-builds channel URLs), plus Hikvision and a
  fully custom RTSP URL template (`{channel}`, `{subtype}` placeholders)
- Main- and sub-stream selection per tile (sub-streams are ideal for grids)
- Low-CPU **codec copy** by default; optional **H.264 transcode** for H.265
  cameras
- Double-click any tile for fullscreen
- Connections and layout persist between sessions

## Requirements

- **Node.js 18+**
- **ffmpeg** on your PATH
- A Lorex/Dahua DVR with **RTSP enabled** (Settings → Network → RTSP on the
  DVR; default port 554)

### Installing ffmpeg

- **macOS:** `brew install ffmpeg`
- **Windows:** `winget install Gyan.FFmpeg` (or download from ffmpeg.org)
- **Linux:** `sudo apt install ffmpeg` (or your distro's package manager)

> No npm install scripts are used, so this app installs cleanly even on
> locked-down/managed machines. ffmpeg is provided by your system, not
> downloaded by npm.

If ffmpeg isn't on your PATH, point the app at it explicitly:
`FFMPEG_PATH=/full/path/to/ffmpeg npm start`

## Getting started

### Easiest: one-click launcher

- **Windows:** double-click **`Start Camera Viewer.bat`**. On first run it
  installs dependencies, then starts the app and opens your browser
  automatically.
- **macOS / Linux:** run **`./start-camera-viewer.sh`** (on macOS you can rename
  a copy to `Start Camera Viewer.command` to double-click it).

These launchers check for Node.js and ffmpeg and tell you what's missing.

### Or from a terminal

```bash
npm install
npm start
```

Then open the URL it prints (default **http://127.0.0.1:8740**) in your
browser. (Set `OPEN_BROWSER=1 npm start` to auto-open a tab.)

### Adding your cameras

1. Click **Connections** and add your DVR:
   - **Vendor**: Lorex / Dahua
   - **Host/IP**: your DVR's LAN IP (e.g. `192.168.1.50`)
   - **Username / Password**: your DVR credentials
   - Click **Test connection** to confirm it works (it reports the detected
     codec and resolution, or a clear reason it failed) before saving.
2. Click **+ Add Camera**, pick the connection, set the **channel** number,
   and choose **Sub** stream for grid views.
3. Click **▶ Play All**.

To change the port: `PORT=9000 npm start`.

> If ffmpeg isn't installed, the app shows a banner at the top with install
> instructions — live video can't play without it.

### Lorex/Dahua RTSP reference

The default URL template is:

```
rtsp://USER:PASS@HOST:554/cam/realmonitor?channel=N&subtype=0   (main stream)
rtsp://USER:PASS@HOST:554/cam/realmonitor?channel=N&subtype=1   (sub stream)
```

Channels are 1-based. If your model uses a different path, choose the
**Custom RTSP URL** vendor and paste the full template using `{channel}` and
`{subtype}` placeholders.

## Notes & troubleshooting

- **"ffmpeg not found" / tile errors immediately**: install ffmpeg (see above)
  or set `FFMPEG_PATH`. Verify with `ffmpeg -version`.
- **Black tile / "Stream ended"**: verify RTSP is enabled on the DVR, the
  credentials are correct, and the channel number exists. Test the raw URL in
  VLC first (*File → Open Network…*).
- **Tile connects but stays black with H.265 cameras**: enable **Transcode to
  H.264** when adding the camera — browsers can't decode H.265 via MSE.
- **High CPU**: prefer sub-streams in the grid and only switch a single tile to
  the main stream (fullscreen) when you need detail. Transcoding is CPU-heavy;
  leave it off unless required.
- Credentials are stored in plain text under `~/.security-camera-viewer/` and
  are only ever sent to your DVR over the local network. The server binds to
  `127.0.0.1` (localhost) by default.

## Architecture

```
Node server (localhost)                      Browser
┌───────────────────────────┐                ┌──────────────────────────┐
│ express (UI + REST + WS)   │  WebSocket     │ MsePlayer → <video>      │
│ ffmpeg (RTSP → fMP4)       │ ─ binary fMP4 ─▶ MediaSource SourceBuffer │
│ StreamManager              │                │ Grid UI / modals         │
│ ConfigStore (JSON)         │   REST/JSON    │ api.js (fetch client)    │
└───────────────────────────┘ ◀────────────  └──────────────────────────┘
```

The server binds to `127.0.0.1` and each stream WebSocket is gated by a random
per-stream token.

## License

MIT

# Security Camera Viewer

A cross-platform desktop viewer for **Lorex** security DVRs/NVRs (which are
OEM **Dahua** hardware), built to replace the discontinued *Easy Viewer*
Chrome app. Runs on Windows, macOS, and Linux via Electron.

It pulls live camera feeds over **RTSP**, remuxes them to fragmented MP4 with
a bundled **ffmpeg**, and plays them in a multi-camera grid using Media Source
Extensions — no browser plugin required.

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

- Node.js 18+ and npm
- A Lorex/Dahua DVR with **RTSP enabled** (Settings → Network → RTSP on the
  DVR; default port 554)

## Getting started

```bash
npm install
npm start
```

1. Click **Connections** and add your DVR:
   - **Vendor**: Lorex / Dahua
   - **Host/IP**: your DVR's LAN IP (e.g. `192.168.1.50`)
   - **Username / Password**: your DVR credentials
2. Click **+ Add Camera**, pick the connection, set the **channel** number,
   and choose **Sub** stream for grid views.
3. Click **▶ Play All**.

### Lorex/Dahua RTSP reference

The default URL template is:

```
rtsp://USER:PASS@HOST:554/cam/realmonitor?channel=N&subtype=0   (main stream)
rtsp://USER:PASS@HOST:554/cam/realmonitor?channel=N&subtype=1   (sub stream)
```

Channels are 1-based. If your model uses a different path, choose the
**Custom RTSP URL** vendor and paste the full template using `{channel}` and
`{subtype}` placeholders.

## Packaging

```bash
npm run dist
```

Produces installers in `dist/` (dmg / nsis / AppImage) with ffmpeg bundled.

## Notes & troubleshooting

- **Black tile / "Stream ended"**: verify RTSP is enabled on the DVR, the
  credentials are correct, and the channel number exists. Try the **Sub**
  stream first.
- **Tile connects but stays black with H.265 cameras**: enable **Transcode to
  H.264** when adding the camera — browsers can't decode H.265 via MSE.
- **High CPU**: prefer sub-streams in the grid and only switch a single tile to
  the main stream (fullscreen) when you need detail. Transcoding is CPU-heavy;
  leave it off unless required.
- Credentials are stored in plain text in your user profile directory and are
  only ever sent to your DVR over the local network.

## Architecture

```
Electron main (Node)                         Renderer (Chromium)
┌───────────────────────────┐                ┌──────────────────────────┐
│ ffmpeg (RTSP → fMP4)       │  WebSocket     │ MsePlayer → <video>      │
│ StreamManager (ws server)  │ ─ binary fMP4 ─▶ MediaSource SourceBuffer │
│ ConfigStore (JSON)         │                │ Grid UI / modals         │
└───────────────────────────┘                └──────────────────────────┘
```

Streams are served only on `127.0.0.1` on an OS-assigned port, gated by a
random per-stream token.

## License

MIT

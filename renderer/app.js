'use strict';

/* global MsePlayer */

const api = window.api;

const state = {
  config: { connections: [], tiles: [], settings: { layout: 'auto', transcode: false } },
  players: new Map() // tileId -> MsePlayer
};

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) node.append(c);
  return node;
};
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- Persistence ----------

async function loadConfig() {
  state.config = await api.getConfig();
  if (!state.config.settings) state.config.settings = { layout: 'auto', transcode: false };
}

function persist() {
  api.saveConfig(state.config);
}

// ---------- Rendering ----------

function gridColumns(count) {
  const layout = state.config.settings.layout;
  let cells;
  if (layout === 'auto') {
    cells = count <= 1 ? 1 : count <= 4 ? 4 : count <= 9 ? 9 : 16;
  } else {
    cells = parseInt(layout, 10);
  }
  return Math.ceil(Math.sqrt(cells));
}

function render() {
  const grid = $('#grid');
  const tiles = state.config.tiles;
  $('#emptyState').classList.toggle('hidden', tiles.length > 0);

  const cols = gridColumns(tiles.length);
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.innerHTML = '';

  for (const tile of tiles) {
    grid.append(renderTile(tile));
  }
  $('#layoutSelect').value = state.config.settings.layout;
}

function connName(connectionId) {
  const c = state.config.connections.find((x) => x.id === connectionId);
  return c ? c.name : 'Unknown DVR';
}

function renderTile(tile) {
  const video = el('video', { autoplay: true, muted: true, playsInline: true, controls: false });

  const status = el('div', { className: 'tile-status' },
    el('span', { className: 'badge' }),
    el('span', { className: 'label', textContent: 'Idle' })
  );

  const playBtn = el('button', { className: 'icon-btn', title: 'Play', textContent: '▶' });
  const stopBtn = el('button', { className: 'icon-btn', title: 'Stop', textContent: '■' });
  const delBtn = el('button', { className: 'icon-btn', title: 'Remove', textContent: '✕' });

  playBtn.onclick = () => startTile(tile);
  stopBtn.onclick = () => stopTile(tile.id);
  delBtn.onclick = () => removeTile(tile.id);

  const overlay = el('div', { className: 'tile-overlay' },
    el('span', { className: 'tile-name', textContent: tile.name || `Ch ${tile.channel}` }),
    el('div', { className: 'tile-buttons' }, playBtn, stopBtn, delBtn)
  );

  const node = el('div', { className: 'tile', id: `tile-${tile.id}` }, video, overlay, status);
  node.ondblclick = () => video.requestFullscreen?.();
  return node;
}

function setStatus(tileId, kind, text) {
  const node = document.querySelector(`#tile-${tileId} .tile-status`);
  if (!node) return;
  node.className = `tile-status ${kind}`;
  const labels = { live: 'Live', connecting: 'Connecting…', error: text || 'Error', ended: 'Stopped', idle: 'Idle' };
  node.querySelector('.label').textContent = kind === 'error' ? (text || 'Error') : labels[kind] || text || '';
}

// ---------- Streaming ----------

async function startTile(tile) {
  stopTile(tile.id);
  const video = document.querySelector(`#tile-${tile.id} video`);
  if (!video) return;

  setStatus(tile.id, 'connecting');
  const player = new MsePlayer(video, {
    onStatus: (kind, msg) => setStatus(tile.id, kind, msg)
  });
  state.players.set(tile.id, player);

  try {
    const { token } = await api.prepareStream({
      connectionId: tile.connectionId,
      channel: tile.channel,
      stream: tile.stream,
      transcode: tile.transcode
    });
    player.start(api.streamUrl(token));
    // Keep playback pinned near the live edge.
    player._liveTimer = setInterval(() => player.seekToLive(), 3000);
  } catch (err) {
    setStatus(tile.id, 'error', err.message);
  }
}

function stopTile(tileId) {
  const player = state.players.get(tileId);
  if (player) {
    clearInterval(player._liveTimer);
    player.stop();
    state.players.delete(tileId);
  }
  setStatus(tileId, 'idle');
}

function startAll() { state.config.tiles.forEach(startTile); }
function stopAll() { [...state.players.keys()].forEach(stopTile); }

function removeTile(tileId) {
  stopTile(tileId);
  state.config.tiles = state.config.tiles.filter((t) => t.id !== tileId);
  persist();
  render();
}

// ---------- Connections modal ----------

function openConnections() {
  renderConnectionList();
  resetConnForm();
  $('#connectionsModal').classList.remove('hidden');
}

function renderConnectionList() {
  const list = $('#connectionList');
  list.innerHTML = '';
  if (state.config.connections.length === 0) {
    list.append(el('p', { className: 'hint', textContent: 'No connections yet.' }));
  }
  for (const c of state.config.connections) {
    const meta = c.vendor === 'custom' ? 'Custom RTSP' : `${c.vendor} · ${c.host}:${c.port || 554}`;
    const edit = el('button', { className: 'btn', textContent: 'Edit' });
    const del = el('button', { className: 'btn danger', textContent: 'Delete' });
    edit.onclick = () => fillConnForm(c);
    del.onclick = () => deleteConnection(c.id);
    list.append(el('div', { className: 'conn-item' },
      el('div', {}, el('div', { textContent: c.name }), el('div', { className: 'meta', textContent: meta })),
      el('div', { className: 'actions' }, edit, del)
    ));
  }
}

function resetConnForm() {
  $('#connForm').reset();
  $('#connId').value = '';
  $('#connPort').value = '554';
  $('#connFormTitle').textContent = 'Add a connection';
  $('#connTestResult').classList.add('hidden');
  onVendorChange();
}

function fillConnForm(c) {
  $('#connId').value = c.id;
  $('#connName').value = c.name;
  $('#connVendor').value = c.vendor;
  $('#connHost').value = c.host;
  $('#connPort').value = c.port || 554;
  $('#connUser').value = c.username || '';
  $('#connPass').value = c.password || '';
  $('#connFormTitle').textContent = 'Edit connection';
  onVendorChange();
}

function onVendorChange() {
  const isCustom = $('#connVendor').value === 'custom';
  $('#customHint').classList.toggle('hidden', !isCustom);
  $('#hostLabel').firstChild.textContent = isCustom ? 'Full RTSP URL (with {channel}/{subtype})' : 'Host / IP';
  $('#portLabel').classList.toggle('hidden', isCustom);
}

// Reads the connection form into a connection object (used by both Save and
// Test so the tester reflects exactly what's typed, even before saving).
function readConnForm() {
  return {
    id: $('#connId').value || uid(),
    name: $('#connName').value.trim(),
    vendor: $('#connVendor').value,
    host: $('#connHost').value.trim(),
    port: parseInt($('#connPort').value, 10) || 554,
    username: $('#connUser').value.trim(),
    password: $('#connPass').value
  };
}

async function testConnection() {
  const conn = readConnForm();
  if (!conn.host) {
    showTestResult('error', conn.vendor === 'custom'
      ? 'Enter the full RTSP URL first.'
      : 'Enter the DVR host / IP first.');
    return;
  }
  const btn = $('#connTest');
  btn.disabled = true;
  showTestResult('pending', 'Testing… (this can take a few seconds)');
  try {
    // Probe channel 1 on the sub-stream — the lightest reliable check.
    const r = await api.testConnection({ connection: conn, channel: 1, stream: 'sub' });
    if (r.ok) {
      const detail = [r.codec, r.resolution].filter(Boolean).join(' · ');
      showTestResult('ok', `✓ Connected${detail ? ` — ${detail}` : ''}`);
    } else {
      showTestResult('error', `✕ ${r.error || 'Could not connect'}`);
    }
  } catch (err) {
    showTestResult('error', `✕ ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

function showTestResult(kind, text) {
  const node = $('#connTestResult');
  node.className = `test-result ${kind}`;
  node.textContent = text;
  node.classList.remove('hidden');
}

function saveConnection(evt) {
  evt.preventDefault();
  const conn = readConnForm();
  const id = conn.id;
  const idx = state.config.connections.findIndex((c) => c.id === id);
  if (idx >= 0) state.config.connections[idx] = conn;
  else state.config.connections.push(conn);
  persist();
  renderConnectionList();
  resetConnForm();
  // Close the dialog so the toolbar is usable again. Its full-screen backdrop
  // would otherwise intercept clicks on the buttons behind it.
  closeModals();
}

function deleteConnection(id) {
  state.config.connections = state.config.connections.filter((c) => c.id !== id);
  // Remove tiles that referenced it.
  state.config.tiles
    .filter((t) => t.connectionId === id)
    .forEach((t) => stopTile(t.id));
  state.config.tiles = state.config.tiles.filter((t) => t.connectionId !== id);
  persist();
  renderConnectionList();
  render();
}

// ---------- Add camera modal ----------

function openCameraModal() {
  if (state.config.connections.length === 0) {
    openConnections();
    return;
  }
  const sel = $('#camConnection');
  sel.innerHTML = '';
  for (const c of state.config.connections) {
    sel.append(el('option', { value: c.id, textContent: c.name }));
  }
  $('#camTranscode').checked = !!state.config.settings.transcode;
  $('#cameraModal').classList.remove('hidden');
}

function addCamera(evt) {
  evt.preventDefault();
  const tile = {
    id: uid(),
    connectionId: $('#camConnection').value,
    name: $('#camName').value.trim(),
    channel: parseInt($('#camChannel').value, 10) || 1,
    stream: $('#camStream').value,
    transcode: $('#camTranscode').checked
  };
  if (!tile.name) tile.name = `${connName(tile.connectionId)} Ch ${tile.channel}`;
  state.config.tiles.push(tile);
  persist();
  $('#cameraModal').classList.add('hidden');
  $('#cameraForm').reset();
  render();
  startTile(tile);
}

// ---------- Wiring ----------

function closeModals() {
  document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
}

// Warns up front if ffmpeg is missing — otherwise every tile just fails with a
// cryptic "Failed to launch ffmpeg" once the user tries to play.
async function checkFfmpegHealth() {
  let health;
  try {
    health = await api.getHealth();
  } catch (_) {
    return; // server unreachable; nothing useful to show
  }
  if (health.ffmpeg && health.ffmpeg.ok) return;
  const banner = $('#ffmpegBanner');
  banner.querySelector('.banner-text').innerHTML =
    '<strong>ffmpeg was not found.</strong> Live video can\'t play until it\'s installed. ' +
    'Install it (macOS: <code>brew install ffmpeg</code>, Windows: <code>winget install Gyan.FFmpeg</code>, ' +
    'Linux: <code>apt install ffmpeg</code>), then restart this app. ' +
    'If it\'s installed elsewhere, start with <code>FFMPEG_PATH=/path/to/ffmpeg</code>.';
  banner.classList.remove('hidden');
}

function init() {
  $('#addCameraBtn').onclick = openCameraModal;
  $('#emptyAddBtn').onclick = openConnections;
  $('#connectionsBtn').onclick = openConnections;
  $('#playAllBtn').onclick = startAll;
  $('#stopAllBtn').onclick = stopAll;

  $('#layoutSelect').onchange = (e) => {
    state.config.settings.layout = e.target.value;
    persist();
    render();
  };

  $('#connForm').onsubmit = saveConnection;
  $('#connCancel').onclick = resetConnForm;
  $('#connTest').onclick = testConnection;
  $('#connVendor').onchange = onVendorChange;
  $('#cameraForm').onsubmit = addCamera;

  const banner = $('#ffmpegBanner');
  banner.querySelector('.banner-close').onclick = () => banner.classList.add('hidden');
  checkFfmpegHealth();

  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeModals));
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) closeModals(); });
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

  render();
}

loadConfig().then(init);

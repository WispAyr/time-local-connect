// Time — by Local Connect
// Main application: router, settings, keyboard shortcuts, all modes

import { startSync, accurateNow, accurateUTC, accurateTimeInTZ, createSyncIndicator, getSyncStatus } from './timesync.js';

const MODES = [
  { id: 'broadcast', name: 'Broadcast Clock', desc: 'Professional segment wheel with sweep hand', tag: 'broadcast', path: '/broadcast' },
  { id: 'studio-led', name: 'Studio LED', desc: 'Green dot matrix with sweep second indicator', tag: 'broadcast', path: '/studio-led' },
  { id: 'analogue', name: 'Analogue Studio', desc: 'Traditional clock face with smooth hands', tag: 'broadcast', path: '/analogue' },
  { id: 'flip', name: 'Digital Flip', desc: 'Retro split-flap departure board', tag: 'broadcast', path: '/flip' },
  { id: 'minimal', name: 'Minimal', desc: 'Ultra-clean massive time digits', tag: 'broadcast', path: '/minimal' },
  { id: 'nixie', name: 'Nixie Tube', desc: 'Warm orange glow vintage tube display', tag: 'broadcast', path: '/nixie' },
  { id: 'shack', name: 'Radio Shack', desc: 'UTC, callsign, grid locator — the ham operator\'s clock', tag: 'ham', path: '/shack' },
  { id: 'contest', name: 'Contest Clock', desc: 'QSO counter, elapsed time, band tracking', tag: 'ham', path: '/contest' },
  { id: 'propagation', name: 'Propagation', desc: 'Grey line map, solar data, band conditions', tag: 'ham', path: '/propagation' },
  { id: 'world', name: 'World Clock', desc: 'Multiple timezone columns side by side', tag: 'utility', path: '/world' },
  { id: 'countdown', name: 'Countdown', desc: 'Countdown to a target date with urgency colours', tag: 'utility', path: '/countdown' },
  { id: 'binary', name: 'Binary Clock', desc: 'BCD columns with LED indicators', tag: 'utility', path: '/binary' },
  { id: 'spectrum', name: 'Spectrum', desc: 'Rainbow colour sweep synced to seconds', tag: 'utility', path: '/spectrum' },
  { id: 'pomodoro', name: 'Pomodoro', desc: 'Work/break timer with configurable intervals', tag: 'utility', path: '/pomodoro' },
];

const MODE_NUMBERS = ['broadcast','studio-led','analogue','flip','minimal','nixie','shack','contest','propagation','world','countdown','binary','spectrum','pomodoro'];

// ---- State ----
let currentMode = null;
let animFrame = null;
let settings = {};
let contestState = { qso: 0, startTime: null, band: '20m' };
let pomodoroState = { running: false, phase: 'work', remaining: 25*60, workMin: 25, breakMin: 5, sessions: 0 };
let flipPrevDigits = {};
let solarData = null;

// ---- Utilities ----
function getParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    call: p.get('call') || '',
    grid: p.get('grid') || '',
    tz: p.get('tz') || '',
    name: p.get('name') || '',
    theme: p.get('theme') || '',
    fs: p.get('fs') === '1',
    target: p.get('target') || '',
    work: parseInt(p.get('work')) || 25,
    break: parseInt(p.get('break')) || 5,
  };
}

function getTimeInTZ(tz) {
  return accurateTimeInTZ(tz || undefined);
}

function utcNow() {
  return accurateUTC();
}

function pad(n) { return String(n).padStart(2, '0'); }

function fmtDate(d) {
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  // Support both real Date and our timezone proxy objects
  const day = typeof d.getDay === 'function' ? d.getDay() : 0;
  const date = typeof d.getDate === 'function' ? d.getDate() : 1;
  const month = typeof d.getMonth === 'function' ? d.getMonth() : 0;
  const year = typeof d.getFullYear === 'function' ? d.getFullYear() : 2026;
  return `${days[day]}, ${date} ${months[month]} ${year}`;
}

function fmtDateUTC(d) {
  // Always use the accurate now for UTC formatting
  const now = accurateNow();
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${days[now.getUTCDay()]}, ${now.getUTCDate()} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()}`;
}

function hslColor(seconds, ms) {
  const hue = ((seconds + ms/1000) / 60) * 360;
  return `hsl(${hue}, 80%, 60%)`;
}

// ---- Theme ----
function applyTheme(theme) {
  if (theme) document.body.setAttribute('data-theme', theme);
  else document.body.removeAttribute('data-theme');
}

// ---- Router ----
function getRoute() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  return path;
}

function navigate(path, params) {
  const url = new URL(window.location.origin + path);
  if (params) {
    Object.entries(params).forEach(([k,v]) => {
      if (v) url.searchParams.set(k, v);
    });
  }
  window.history.pushState({}, '', url);
  route();
}

function route() {
  if (animFrame) cancelAnimationFrame(animFrame);
  animFrame = null;
  currentMode = null;
  
  const path = getRoute();
  settings = getParams();
  applyTheme(settings.theme);
  
  const modeId = path.substring(1);
  const mode = MODES.find(m => m.id === modeId);
  
  if (mode) {
    currentMode = mode.id;
    renderMode(mode.id);
  } else {
    renderLanding();
  }
}

// ---- Landing Page ----
function renderLanding() {
  const app = document.getElementById('app');
  const categories = [
    { label: 'Broadcast & Studio', tag: 'broadcast' },
    { label: 'Ham Radio & Shack', tag: 'ham' },
    { label: 'Utility', tag: 'utility' },
  ];
  
  let html = '<div class="landing">';
  html += '<div class="landing-hero"><h1>Time</h1><p>by Local Connect</p></div>';
  
  for (const cat of categories) {
    const modes = MODES.filter(m => m.tag === cat.tag);
    const tagClass = cat.tag === 'broadcast' ? 'tag-broadcast' : cat.tag === 'ham' ? 'tag-ham' : 'tag-utility';
    
    html += `<div class="landing-section-title">${cat.label}</div>`;
    html += '<div class="mode-grid">';
    
    for (const m of modes) {
      const previewHtml = getPreviewHtml(m);
      html += `<div class="mode-card" data-mode="${m.id}">
        <div class="mode-card-preview">${previewHtml}</div>
        <div class="mode-card-info">
          <h3>${m.name}</h3>
          <p>${m.desc}</p>
          <span class="mode-card-tag ${tagClass}">${cat.label}</span>
        </div>
      </div>`;
    }
    html += '</div>';
  }
  
  html += '<div class="landing-footer">Time — by <a href="https://local-connect.uk">Local Connect</a> · Press S for settings · F for fullscreen</div>';
  html += '</div>';
  
  app.innerHTML = html;
  
  app.querySelectorAll('.mode-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.mode;
      const params = {};
      if (settings.call) params.call = settings.call;
      if (settings.grid) params.grid = settings.grid;
      if (settings.tz) params.tz = settings.tz;
      if (settings.name) params.name = settings.name;
      if (settings.theme) params.theme = settings.theme;
      navigate('/' + id, params);
    });
  });
  
  // Animate preview times
  updateLandingPreviews();
}

function getPreviewHtml(m) {
  const now = accurateNow();
  const t = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  
  const previewMap = {
    'broadcast': `<div class="preview-broadcast"><div class="preview-time blue">${t}</div></div>`,
    'studio-led': `<div style="background:#050505;width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div class="preview-time green">${t}</div></div>`,
    'analogue': `<div style="background:radial-gradient(circle,#1a1a2a,#0a0a14);width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div class="preview-time white" style="font-family:Playfair Display,serif;font-weight:400">${t}</div></div>`,
    'flip': `<div style="background:#1a1a1a;width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div class="preview-time white" style="font-weight:700">${t}</div></div>`,
    'minimal': `<div style="background:#0a0a0f;width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div style="font-family:Inter,sans-serif;font-size:3rem;font-weight:200;color:#fff">${t}</div></div>`,
    'nixie': `<div style="background:radial-gradient(ellipse,#1a1008,#080604);width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div class="preview-time nixie">${t}</div></div>`,
    'shack': `<div style="background:#0a0e08;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.3rem"><div style="font-family:Orbitron;font-size:0.8rem;color:#ffaa33;letter-spacing:0.2em">GM3ABC</div><div class="preview-time amber">${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}</div><div style="font-size:0.6rem;color:rgba(255,170,51,0.4)">UTC</div></div>`,
    'contest': `<div style="background:#080808;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.3rem"><div class="preview-time white" style="font-weight:900">${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}</div><div style="font-size:0.7rem;color:#33ff88;font-family:Orbitron">QSO: 247</div></div>`,
    'propagation': `<div style="background:#080810;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.5rem"><div class="preview-time white" style="font-size:2rem">${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} UTC</div><div style="font-size:0.65rem;color:#ffaa33">SFI: 148 · A: 5 · K: 2</div></div>`,
    'world': `<div style="background:#0a0a0f;width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:1rem;padding:1rem"><div style="text-align:center"><div style="font-size:0.55rem;color:#6a6a7a;text-transform:uppercase;letter-spacing:0.1em">London</div><div style="font-family:Orbitron;font-size:1.2rem;color:#fff">${t}</div></div><div style="text-align:center"><div style="font-size:0.55rem;color:#6a6a7a;text-transform:uppercase;letter-spacing:0.1em">New York</div><div style="font-family:Orbitron;font-size:1.2rem;color:#fff">${t}</div></div></div>`,
    'countdown': `<div style="background:#0a0a0f;width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div class="preview-time red" style="font-weight:700">03:14:22</div></div>`,
    'binary': `<div style="background:#0a0a0f;width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:6px"><div style="display:flex;flex-direction:column;gap:3px"><div style="width:12px;height:12px;border-radius:50%;background:#4a9eff;box-shadow:0 0 8px rgba(74,158,255,0.5)"></div><div style="width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,0.05)"></div><div style="width:12px;height:12px;border-radius:50%;background:#4a9eff;box-shadow:0 0 8px rgba(74,158,255,0.5)"></div><div style="width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,0.05)"></div></div><div style="display:flex;flex-direction:column;gap:3px"><div style="width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,0.05)"></div><div style="width:12px;height:12px;border-radius:50%;background:#4a9eff;box-shadow:0 0 8px rgba(74,158,255,0.5)"></div><div style="width:12px;height:12px;border-radius:50%;background:#4a9eff;box-shadow:0 0 8px rgba(74,158,255,0.5)"></div><div style="width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,0.05)"></div></div></div>`,
    'spectrum': `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--bg)"><div style="font-family:Orbitron;font-size:2.5rem;font-weight:700;background:linear-gradient(90deg,#ff3355,#ffaa33,#33ff88,#4a9eff,#aa33ff);-webkit-background-clip:text;-webkit-text-fill-color:transparent">${t}</div></div>`,
    'pomodoro': `<div style="background:#0a0a0f;width:100%;height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:0.3rem"><div style="font-family:Orbitron;font-size:2rem;font-weight:700;color:#fff">25:00</div><div style="font-size:0.6rem;color:#6a6a7a;text-transform:uppercase;letter-spacing:0.2em">Focus</div></div>`,
  };
  
  return previewMap[m.id] || `<div class="preview-time white">${t}</div>`;
}

function updateLandingPreviews() {
  if (currentMode !== null) return;
  // update previews every second
  setTimeout(() => {
    if (currentMode !== null) return;
    document.querySelectorAll('.mode-card').forEach(card => {
      const mode = MODES.find(m => m.id === card.dataset.mode);
      if (mode) card.querySelector('.mode-card-preview').innerHTML = getPreviewHtml(mode);
    });
    updateLandingPreviews();
  }, 1000);
}

// ---- Mode Renderer ----
function renderMode(id) {
  const app = document.getElementById('app');
  const nameLabel = settings.name || '';
  
  const backBtn = `<button class="clock-back" onclick="navigate('/')">← Back</button>`;
  const label = nameLabel ? `<div class="clock-label">${nameLabel}</div>` : '';
  
  app.innerHTML = `<div class="clock-container">${backBtn}${label}<div id="clock-root" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center"></div></div>`;
  
  if (settings.fs) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
  
  const root = document.getElementById('clock-root');
  
  const renderers = {
    'broadcast': renderBroadcast,
    'studio-led': renderStudioLED,
    'analogue': renderAnalogue,
    'flip': renderFlip,
    'minimal': renderMinimal,
    'nixie': renderNixie,
    'shack': renderShack,
    'contest': renderContest,
    'propagation': renderPropagation,
    'world': renderWorld,
    'countdown': renderCountdown,
    'binary': renderBinary,
    'spectrum': renderSpectrum,
    'pomodoro': renderPomodoro,
  };
  
  if (renderers[id]) renderers[id](root);
}

// ============================================================
// MODE: Broadcast Clock (Canvas)
// ============================================================
function renderBroadcast(root) {
  root.innerHTML = '<div class="broadcast-clock"><canvas id="bc-canvas"></canvas></div>';
  const canvas = document.getElementById('bc-canvas');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  
  function resize() {
    const s = Math.min(root.clientWidth, root.clientHeight) * 0.85;
    canvas.width = s * dpr;
    canvas.height = s * dpr;
    canvas.style.width = s + 'px';
    canvas.style.height = s + 'px';
  }
  resize();
  window.addEventListener('resize', resize);
  
  // Default broadcast segments (60 minutes)
  const segments = [
    { start: 0, end: 5, type: 'news', color: '#ff3355' },
    { start: 5, end: 15, type: 'music', color: '#4a9eff' },
    { start: 15, end: 20, type: 'weather', color: '#33ff88' },
    { start: 20, end: 30, type: 'music', color: '#4a9eff' },
    { start: 30, end: 35, type: 'news', color: '#ff3355' },
    { start: 35, end: 45, type: 'music', color: '#4a9eff' },
    { start: 45, end: 50, type: 'feature', color: '#ffaa33' },
    { start: 50, end: 60, type: 'music', color: '#4a9eff' },
  ];
  
  function draw() {
    const w = canvas.width, h = canvas.height;
    const cx = w/2, cy = h/2, r = w*0.45;
    const now = accurateNow();
    const mins = now.getMinutes() + now.getSeconds()/60 + now.getMilliseconds()/60000;
    const secs = now.getSeconds() + now.getMilliseconds()/1000;
    
    ctx.clearRect(0, 0, w, h);
    
    // Segments ring
    const outerR = r, innerR = r * 0.55;
    for (const seg of segments) {
      const startA = (seg.start/60) * Math.PI * 2 - Math.PI/2 + 0.01;
      const endA = (seg.end/60) * Math.PI * 2 - Math.PI/2 - 0.01;
      const isCurrent = mins >= seg.start && mins < seg.end;
      const alpha = isCurrent ? 1.0 : 0.5;
      
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, hexAlpha(seg.color, alpha * 0.4));
      grad.addColorStop(1, hexAlpha(seg.color, alpha * 0.9));
      
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startA, endA);
      ctx.arc(cx, cy, innerR, endA, startA, true);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      
      if (isCurrent) {
        ctx.save();
        ctx.shadowColor = seg.color;
        ctx.shadowBlur = 20 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR + 2*dpr, startA, endA);
        ctx.lineWidth = 2*dpr;
        ctx.strokeStyle = hexAlpha(seg.color, 0.8);
        ctx.stroke();
        ctx.restore();
      }
    }
    
    // Minute markers
    for (let i = 0; i < 60; i++) {
      const a = (i/60) * Math.PI * 2 - Math.PI/2;
      const isMajor = i % 5 === 0;
      const len = isMajor ? r * 0.08 : r * 0.04;
      const x1 = cx + Math.cos(a) * (innerR - 4*dpr);
      const y1 = cy + Math.sin(a) * (innerR - 4*dpr);
      const x2 = cx + Math.cos(a) * (innerR - 4*dpr - len);
      const y2 = cy + Math.sin(a) * (innerR - 4*dpr - len);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = (isMajor ? 2.5 : 1) * dpr;
      ctx.strokeStyle = isMajor ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.2)';
      ctx.stroke();
    }
    
    // Hour numbers
    ctx.font = `600 ${r*0.08}px "Orbitron", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i/12) * Math.PI * 2 - Math.PI/2;
      const nr = innerR - r*0.15;
      ctx.fillText(String(i*5), cx + Math.cos(a)*nr, cy + Math.sin(a)*nr);
    }
    
    // Sweep hand (seconds)
    const sweepA = (secs/60) * Math.PI * 2 - Math.PI/2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepA) * (outerR + 4*dpr), cy + Math.sin(sweepA) * (outerR + 4*dpr));
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = '#ff3355';
    ctx.shadowColor = '#ff3355';
    ctx.shadowBlur = 10*dpr;
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // Center circle
    ctx.beginPath();
    ctx.arc(cx, cy, r*0.22, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(10,10,20,0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1*dpr;
    ctx.stroke();
    
    // Center time
    const h = pad(now.getHours()), mi = pad(now.getMinutes()), s = pad(now.getSeconds());
    ctx.font = `700 ${r*0.13}px "Orbitron", sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${h}:${mi}`, cx, cy - r*0.03);
    
    ctx.font = `400 ${r*0.06}px "Orbitron", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText(s, cx, cy + r*0.08);
    
    // ON AIR indicator
    if (now.getSeconds() % 2 === 0) {
      ctx.font = `700 ${r*0.05}px "Orbitron", sans-serif`;
      ctx.fillStyle = '#ff3355';
      ctx.fillText('ON AIR', cx, cy - r*0.35);
    }
    
    animFrame = requestAnimationFrame(draw);
  }
  draw();
}

function hexAlpha(hex, a) {
  const rv = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${rv},${g},${b},${a})`;
}

// ============================================================
// MODE: Studio LED
// ============================================================
function renderStudioLED(root) {
  root.innerHTML = `<div class="studio-led" id="led-root"></div>`;
  const el = document.getElementById('led-root');
  
  // LED dot matrix font (5x7 grid for each char)
  const LED_FONT = {
    '0': [0x3E,0x51,0x49,0x45,0x3E], '1': [0x00,0x42,0x7F,0x40,0x00],
    '2': [0x62,0x51,0x49,0x49,0x46], '3': [0x22,0x41,0x49,0x49,0x36],
    '4': [0x18,0x14,0x12,0x7F,0x10], '5': [0x27,0x45,0x45,0x45,0x39],
    '6': [0x3C,0x4A,0x49,0x49,0x31], '7': [0x01,0x71,0x09,0x05,0x03],
    '8': [0x36,0x49,0x49,0x49,0x36], '9': [0x46,0x49,0x49,0x29,0x1E],
    ':': [0x00,0x14,0x00,0x14,0x00],
  };
  
  // We'll use a canvas for the LED matrix effect
  const canvas = document.createElement('canvas');
  canvas.style.maxWidth = '90vw';
  canvas.style.maxHeight = '40vh';
  el.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  
  // Sweep indicator canvas
  const sweepCanvas = document.createElement('canvas');
  sweepCanvas.style.maxWidth = '80vw';
  sweepCanvas.style.maxHeight = '8px';
  sweepCanvas.style.borderRadius = '4px';
  el.appendChild(sweepCanvas);
  const sCtx = sweepCanvas.getContext('2d');
  
  const dpr = window.devicePixelRatio || 1;
  const dotSize = Math.max(4, Math.floor(Math.min(window.innerWidth / 80, window.innerHeight / 40)));
  const gap = Math.max(1, Math.floor(dotSize * 0.25));
  const charW = 5;
  const charH = 7;
  
  function renderText(text) {
    const cols = [];
    for (const ch of text) {
      const glyph = LED_FONT[ch];
      if (glyph) {
        cols.push(...glyph);
        cols.push(0); // gap
      }
    }
    cols.pop(); // remove trailing gap
    return cols;
  }
  
  const themeColor = settings.theme === 'amber' ? [255,170,51] :
                     settings.theme === 'red' ? [255,51,85] :
                     settings.theme === 'blue' ? [74,158,255] : [51,255,136];
  
  function draw() {
    const now = accurateNow();
    const text = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const cols = renderText(text);
    
    const w = cols.length * (dotSize + gap);
    const h = charH * (dotSize + gap);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.scale(dpr, dpr);
    
    ctx.clearRect(0, 0, w, h);
    
    for (let col = 0; col < cols.length; col++) {
      const byte = cols[col];
      for (let row = 0; row < charH; row++) {
        const on = (byte >> row) & 1;
        const x = col * (dotSize + gap);
        const y = row * (dotSize + gap);
        
        ctx.beginPath();
        ctx.arc(x + dotSize/2, y + dotSize/2, dotSize/2, 0, Math.PI*2);
        
        if (on) {
          ctx.fillStyle = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.95)`;
          ctx.shadowColor = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.6)`;
          ctx.shadowBlur = dotSize * 1.5;
        } else {
          ctx.fillStyle = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.05)`;
          ctx.shadowBlur = 0;
        }
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    
    // Sweep bar
    const sw = Math.min(window.innerWidth * 0.8, 600);
    const sh = 6;
    sweepCanvas.width = sw * dpr;
    sweepCanvas.height = sh * dpr;
    sweepCanvas.style.width = sw + 'px';
    sweepCanvas.style.height = sh + 'px';
    sCtx.scale(dpr, dpr);
    sCtx.clearRect(0, 0, sw, sh);
    
    const progress = (now.getSeconds() + now.getMilliseconds()/1000) / 60;
    sCtx.fillStyle = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.15)`;
    sCtx.fillRect(0, 0, sw, sh);
    sCtx.fillStyle = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.8)`;
    sCtx.shadowColor = `rgba(${themeColor[0]},${themeColor[1]},${themeColor[2]},0.5)`;
    sCtx.shadowBlur = 8;
    sCtx.fillRect(0, 0, sw * progress, sh);
    sCtx.shadowBlur = 0;
    
    // Reset scale for next frame
    ctx.setTransform(1,0,0,1,0,0);
    sCtx.setTransform(1,0,0,1,0,0);
    
    animFrame = requestAnimationFrame(draw);
  }
  draw();
}

// ============================================================
// MODE: Analogue Studio (Canvas)
// ============================================================
function renderAnalogue(root) {
  root.innerHTML = '<div class="analogue-clock"><canvas id="ana-canvas"></canvas></div>';
  const canvas = document.getElementById('ana-canvas');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  
  function resize() {
    const s = Math.min(root.clientWidth, root.clientHeight) * 0.8;
    canvas.width = s * dpr;
    canvas.height = s * dpr;
    canvas.style.width = s + 'px';
    canvas.style.height = s + 'px';
  }
  resize();
  window.addEventListener('resize', resize);
  
  function draw() {
    const w = canvas.width, h = canvas.height;
    const cx = w/2, cy = h/2, r = w * 0.42;
    const now = accurateNow();
    const secs = now.getSeconds() + now.getMilliseconds()/1000;
    const mins = now.getMinutes() + secs/60;
    const hrs = (now.getHours() % 12) + mins/60;
    
    ctx.clearRect(0, 0, w, h);
    
    // Face
    const faceGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r*1.1);
    faceGrad.addColorStop(0, '#1e1e2e');
    faceGrad.addColorStop(0.85, '#15152a');
    faceGrad.addColorStop(1, '#0a0a18');
    ctx.beginPath();
    ctx.arc(cx, cy, r*1.05, 0, Math.PI*2);
    ctx.fillStyle = faceGrad;
    ctx.fill();
    
    // Rim
    ctx.beginPath();
    ctx.arc(cx, cy, r*1.05, 0, Math.PI*2);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 3*dpr;
    ctx.stroke();
    
    // Hour markers
    for (let i = 0; i < 60; i++) {
      const a = (i/60) * Math.PI*2 - Math.PI/2;
      const isHour = i % 5 === 0;
      const inner = isHour ? r*0.82 : r*0.9;
      const outer = r*0.95;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a)*inner, cy + Math.sin(a)*inner);
      ctx.lineTo(cx + Math.cos(a)*outer, cy + Math.sin(a)*outer);
      ctx.lineWidth = (isHour ? 3 : 1) * dpr;
      ctx.strokeStyle = isHour ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.2)';
      ctx.stroke();
    }
    
    // Numbers
    ctx.font = `500 ${r*0.1}px "Playfair Display", serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i/12) * Math.PI*2 - Math.PI/2;
      ctx.fillText(String(i), cx + Math.cos(a)*r*0.72, cy + Math.sin(a)*r*0.72);
    }
    
    // Hour hand
    drawHand(ctx, cx, cy, (hrs/12)*Math.PI*2 - Math.PI/2, r*0.5, 5*dpr, 'rgba(255,255,255,0.85)');
    // Minute hand
    drawHand(ctx, cx, cy, (mins/60)*Math.PI*2 - Math.PI/2, r*0.72, 3*dpr, 'rgba(255,255,255,0.75)');
    // Second hand
    drawHand(ctx, cx, cy, (secs/60)*Math.PI*2 - Math.PI/2, r*0.85, 1.5*dpr, '#ff3355');
    
    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 4*dpr, 0, Math.PI*2);
    ctx.fillStyle = '#ff3355';
    ctx.fill();
    
    animFrame = requestAnimationFrame(draw);
  }
  draw();
}

function drawHand(ctx, cx, cy, angle, length, width, color) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle)*length*0.1, cy - Math.sin(angle)*length*0.1);
  ctx.lineTo(cx + Math.cos(angle)*length, cy + Math.sin(angle)*length);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

// ============================================================
// MODE: Digital Flip
// ============================================================
function renderFlip(root) {
  root.innerHTML = `<div class="flip-clock" id="flip-root"></div>`;
  const el = document.getElementById('flip-root');
  
  function buildCard(id) {
    return `<div class="flip-card" id="flip-${id}">
      <div class="flip-card-inner">
        <div class="flip-top"><span id="flip-${id}-top">0</span></div>
        <div class="flip-bottom"><span id="flip-${id}-bottom">0</span></div>
      </div>
    </div>`;
  }
  
  el.innerHTML = `
    <div class="flip-group">${buildCard('h1')}${buildCard('h2')}</div>
    <div class="flip-separator">:</div>
    <div class="flip-group">${buildCard('m1')}${buildCard('m2')}</div>
    <div class="flip-separator">:</div>
    <div class="flip-group">${buildCard('s1')}${buildCard('s2')}</div>
  `;
  
  flipPrevDigits = {};
  
  function update() {
    const now = accurateNow();
    const digits = {
      h1: pad(now.getHours())[0], h2: pad(now.getHours())[1],
      m1: pad(now.getMinutes())[0], m2: pad(now.getMinutes())[1],
      s1: pad(now.getSeconds())[0], s2: pad(now.getSeconds())[1],
    };
    
    for (const [key, val] of Object.entries(digits)) {
      if (flipPrevDigits[key] !== val) {
        const card = document.getElementById(`flip-${key}`);
        const top = document.getElementById(`flip-${key}-top`);
        const bottom = document.getElementById(`flip-${key}-bottom`);
        
        // Remove old animation
        const oldAnim = card.querySelector('.flip-anim');
        if (oldAnim) oldAnim.remove();
        
        // Create flip animation element
        const anim = document.createElement('div');
        anim.className = 'flip-anim flipping';
        anim.innerHTML = `<span>${flipPrevDigits[key] || '0'}</span>`;
        card.querySelector('.flip-card-inner').appendChild(anim);
        
        // Update digits
        top.textContent = val;
        bottom.textContent = val;
        
        // Clean up animation
        setTimeout(() => anim.remove(), 600);
        
        flipPrevDigits[key] = val;
      }
    }
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Minimal
// ============================================================
function renderMinimal(root) {
  root.innerHTML = `<div class="minimal-clock">
    <div class="minimal-time" id="min-time"></div>
    <div class="minimal-seconds" id="min-sec"></div>
    <div class="minimal-date" id="min-date"></div>
  </div>`;
  
  function update() {
    const now = settings.tz ? getTimeInTZ(settings.tz) : accurateNow();
    document.getElementById('min-time').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    document.getElementById('min-sec').textContent = pad(now.getSeconds());
    document.getElementById('min-date').textContent = fmtDate(now);
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Nixie Tube
// ============================================================
function renderNixie(root) {
  root.innerHTML = `<div class="nixie-clock">
    <div class="nixie-tubes" id="nixie-tubes"></div>
    <div class="nixie-date" id="nixie-date"></div>
  </div>`;
  
  function update() {
    const now = settings.tz ? getTimeInTZ(settings.tz) : accurateNow();
    const h = pad(now.getHours()), m = pad(now.getMinutes()), s = pad(now.getSeconds());
    
    const tubes = document.getElementById('nixie-tubes');
    tubes.innerHTML = `
      <div class="nixie-tube"><span class="nixie-digit">${h[0]}</span></div>
      <div class="nixie-tube"><span class="nixie-digit">${h[1]}</span></div>
      <div class="nixie-colon"><div class="nixie-dot"></div><div class="nixie-dot"></div></div>
      <div class="nixie-tube"><span class="nixie-digit">${m[0]}</span></div>
      <div class="nixie-tube"><span class="nixie-digit">${m[1]}</span></div>
      <div class="nixie-colon"><div class="nixie-dot"></div><div class="nixie-dot"></div></div>
      <div class="nixie-tube"><span class="nixie-digit">${s[0]}</span></div>
      <div class="nixie-tube"><span class="nixie-digit">${s[1]}</span></div>
    `;
    
    document.getElementById('nixie-date').textContent = fmtDate(now);
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Radio Shack Clock
// ============================================================
function renderShack(root) {
  const themeClass = settings.theme === 'green' ? 'green' : 'amber';
  const call = settings.call || 'GM3ABC';
  const grid = settings.grid || 'IO75wu';
  
  root.innerHTML = `<div class="shack-clock">
    <div class="shack-callsign ${themeClass}" id="shack-call">${call}</div>
    <div class="shack-utc-block">
      <div class="shack-utc-label ${themeClass}">UTC</div>
      <div class="shack-utc-time ${themeClass}" id="shack-utc"></div>
    </div>
    <div class="shack-info-row" id="shack-info"></div>
    <div class="shack-date" id="shack-date"></div>
  </div>`;
  
  // Try geolocation for grid
  if (!settings.grid && navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
      const g = latLonToGrid(pos.coords.latitude, pos.coords.longitude);
      document.getElementById('shack-info')?.querySelector('.grid-val')?.textContent && 
        (document.querySelector('.grid-val').textContent = g);
    }, () => {});
  }
  
  function update() {
    const now = accurateNow();
    const utc = utcNow();
    const local = settings.tz ? getTimeInTZ(settings.tz) : now;
    
    document.getElementById('shack-utc').textContent = `${pad(utc.h)}:${pad(utc.m)}:${pad(utc.s)}`;
    
    // Calculate sunrise/sunset (approximate for grid)
    const sunTimes = getSunTimes(grid);
    
    document.getElementById('shack-info').innerHTML = `
      <div class="shack-info-item">
        <div class="shack-info-label">Local</div>
        <div class="shack-info-value ${themeClass}">${pad(local.getHours())}:${pad(local.getMinutes())}:${pad(local.getSeconds())}</div>
      </div>
      <div class="shack-info-item">
        <div class="shack-info-label">Grid</div>
        <div class="shack-info-value ${themeClass} grid-val">${grid}</div>
      </div>
      <div class="shack-info-item">
        <div class="shack-info-label">Sunrise</div>
        <div class="shack-info-value ${themeClass}">${sunTimes.rise}</div>
      </div>
      <div class="shack-info-item">
        <div class="shack-info-label">Sunset</div>
        <div class="shack-info-value ${themeClass}">${sunTimes.set}</div>
      </div>
    `;
    
    document.getElementById('shack-date').textContent = fmtDateUTC(now);
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

function latLonToGrid(lat, lon) {
  const A = 'A'.charCodeAt(0);
  lon += 180; lat += 90;
  const f1 = String.fromCharCode(A + Math.floor(lon/20));
  const f2 = String.fromCharCode(A + Math.floor(lat/10));
  const f3 = Math.floor((lon%20)/2);
  const f4 = Math.floor(lat%10);
  const f5 = String.fromCharCode(97 + Math.floor((lon%2)*12));
  const f6 = String.fromCharCode(97 + Math.floor((lat%1)*24));
  return `${f1}${f2}${f3}${f4}${f5}${f6}`;
}

function gridToLatLon(grid) {
  if (!grid || grid.length < 4) return { lat: 55.46, lon: -4.63 }; // Ayr default
  const A = 'A'.charCodeAt(0);
  const a = 'a'.charCodeAt(0);
  let lon = (grid.charCodeAt(0) - A) * 20 - 180;
  let lat = (grid.charCodeAt(1) - A) * 10 - 90;
  lon += parseInt(grid[2]) * 2;
  lat += parseInt(grid[3]);
  if (grid.length >= 6) {
    lon += (grid.charCodeAt(4) - a) / 12;
    lat += (grid.charCodeAt(5) - a) / 24;
  }
  return { lat, lon };
}

function getSunTimes(grid) {
  const { lat, lon } = gridToLatLon(grid);
  const now = accurateNow();
  const doy = Math.floor((now - new Date(now.getUTCFullYear(),0,0)) / 86400000);
  const B = 2 * Math.PI / 365 * (doy - 81);
  const EqT = 9.87 * Math.sin(2*B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const decl = 23.45 * Math.sin(B) * Math.PI / 180;
  const latRad = lat * Math.PI / 180;
  const HA = Math.acos(-Math.tan(latRad) * Math.tan(decl)) * 180 / Math.PI;
  const sunrise = 720 - 4 * (lon + HA) - EqT;
  const sunset = 720 - 4 * (lon - HA) - EqT;
  return {
    rise: `${pad(Math.floor(sunrise/60)%24)}:${pad(Math.floor(sunrise%60))}`,
    set: `${pad(Math.floor(sunset/60)%24)}:${pad(Math.floor(sunset%60))}`,
  };
}

// ============================================================
// MODE: Contest Clock
// ============================================================
function renderContest(root) {
  const bands = ['160m','80m','40m','20m','15m','10m'];
  
  root.innerHTML = `<div class="contest-clock">
    <div class="contest-utc" id="contest-utc"></div>
    <div class="contest-row">
      <div class="contest-stat"><div class="contest-stat-label">QSOs</div><div class="contest-stat-value" id="contest-qso">${contestState.qso}</div></div>
      <div class="contest-stat"><div class="contest-stat-label">Elapsed</div><div class="contest-stat-value" id="contest-elapsed">00:00</div></div>
      <div class="contest-stat"><div class="contest-stat-label">Rate/hr</div><div class="contest-stat-value" id="contest-rate">0</div></div>
      <div class="contest-stat"><div class="contest-stat-label">Band</div><div class="contest-stat-value" id="contest-band">${contestState.band}</div></div>
    </div>
    <div class="contest-row">
      <button class="contest-qso-btn" id="contest-qso-btn">+ QSO</button>
      <button class="contest-qso-btn" id="contest-start-btn">Start Contest</button>
      <button class="contest-qso-btn" id="contest-band-btn">Band ↑</button>
    </div>
  </div>`;
  
  document.getElementById('contest-qso-btn').onclick = () => {
    contestState.qso++;
    document.getElementById('contest-qso').textContent = contestState.qso;
  };
  
  document.getElementById('contest-start-btn').onclick = () => {
    contestState.startTime = Date.now();
    contestState.qso = 0;
  };
  
  let bandIdx = bands.indexOf(contestState.band);
  document.getElementById('contest-band-btn').onclick = () => {
    bandIdx = (bandIdx + 1) % bands.length;
    contestState.band = bands[bandIdx];
    document.getElementById('contest-band').textContent = contestState.band;
  };
  
  function update() {
    const utc = utcNow();
    document.getElementById('contest-utc').textContent = `${pad(utc.h)}:${pad(utc.m)}:${pad(utc.s)}`;
    
    if (contestState.startTime) {
      const elapsed = Math.floor((Date.now() - contestState.startTime) / 1000);
      const eh = Math.floor(elapsed / 3600);
      const em = Math.floor((elapsed % 3600) / 60);
      document.getElementById('contest-elapsed').textContent = `${pad(eh)}:${pad(em)}`;
      
      const hours = elapsed / 3600;
      const rate = hours > 0 ? Math.round(contestState.qso / hours) : 0;
      document.getElementById('contest-rate').textContent = rate;
    }
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Propagation Clock
// ============================================================
function renderPropagation(root) {
  root.innerHTML = `<div class="prop-clock">
    <div class="prop-time-block">
      <div class="prop-time-item"><div class="prop-time-label">UTC</div><div class="prop-time-value" id="prop-utc"></div></div>
      <div class="prop-time-item"><div class="prop-time-label">Local</div><div class="prop-time-value" id="prop-local"></div></div>
    </div>
    <div class="prop-map"><canvas id="prop-map-canvas"></canvas></div>
    <div class="prop-solar" id="prop-solar">
      <div class="prop-solar-item"><div class="prop-solar-label">SFI</div><div class="prop-solar-value" id="prop-sfi">--</div></div>
      <div class="prop-solar-item"><div class="prop-solar-label">A-Index</div><div class="prop-solar-value" id="prop-a">--</div></div>
      <div class="prop-solar-item"><div class="prop-solar-label">K-Index</div><div class="prop-solar-value" id="prop-k">--</div></div>
      <div class="prop-solar-item"><div class="prop-solar-label">Conditions</div><div class="prop-solar-value" id="prop-cond">--</div></div>
    </div>
  </div>`;
  
  // Fetch solar data
  fetchSolarData();
  
  // Draw grey line map
  const mapCanvas = document.getElementById('prop-map-canvas');
  const mapCtx = mapCanvas.getContext('2d');
  
  function drawMap() {
    const w = mapCanvas.parentElement.clientWidth;
    const h = Math.max(200, mapCanvas.parentElement.clientHeight);
    const dpr = window.devicePixelRatio || 1;
    mapCanvas.width = w * dpr;
    mapCanvas.height = h * dpr;
    mapCanvas.style.width = w + 'px';
    mapCanvas.style.height = h + 'px';
    mapCtx.scale(dpr, dpr);
    
    // Dark background
    mapCtx.fillStyle = '#0a0a18';
    mapCtx.fillRect(0, 0, w, h);
    
    // Simple world outline (continents as rough polygons)
    drawSimpleWorld(mapCtx, w, h);
    
    // Grey line (day/night terminator)
    const now = accurateNow();
    const doy = Math.floor((now - new Date(now.getUTCFullYear(),0,0)) / 86400000);
    const hourAngle = (now.getUTCHours() + now.getUTCMinutes()/60) / 24 * 360;
    const decl = 23.45 * Math.sin((2*Math.PI/365) * (doy - 81));
    
    mapCtx.fillStyle = 'rgba(255,200,50,0.04)';
    mapCtx.beginPath();
    for (let x = 0; x <= w; x++) {
      const lon = (x / w) * 360 - 180;
      const termLat = Math.atan(-Math.cos((lon + hourAngle) * Math.PI / 180) / Math.tan(decl * Math.PI / 180)) * 180 / Math.PI;
      const y = h/2 - (termLat / 180) * h;
      if (x === 0) mapCtx.moveTo(x, y);
      else mapCtx.lineTo(x, y);
    }
    mapCtx.lineTo(w, 0);
    mapCtx.lineTo(0, 0);
    mapCtx.closePath();
    mapCtx.fill();
    
    // Terminator line
    mapCtx.beginPath();
    for (let x = 0; x <= w; x++) {
      const lon = (x / w) * 360 - 180;
      const termLat = Math.atan(-Math.cos((lon + hourAngle) * Math.PI / 180) / Math.tan(decl * Math.PI / 180)) * 180 / Math.PI;
      const y = h/2 - (termLat / 180) * h;
      if (x === 0) mapCtx.moveTo(x, y);
      else mapCtx.lineTo(x, y);
    }
    mapCtx.strokeStyle = 'rgba(255,170,51,0.4)';
    mapCtx.lineWidth = 2;
    mapCtx.stroke();
    
    // Grid locator marker
    if (settings.grid) {
      const { lat, lon } = gridToLatLon(settings.grid);
      const mx = ((lon + 180) / 360) * w;
      const my = h/2 - (lat / 180) * h;
      mapCtx.beginPath();
      mapCtx.arc(mx, my, 4, 0, Math.PI*2);
      mapCtx.fillStyle = '#ff3355';
      mapCtx.fill();
      mapCtx.beginPath();
      mapCtx.arc(mx, my, 8, 0, Math.PI*2);
      mapCtx.strokeStyle = 'rgba(255,51,85,0.4)';
      mapCtx.lineWidth = 1;
      mapCtx.stroke();
    }
    
    mapCtx.setTransform(1,0,0,1,0,0);
  }
  
  function update() {
    const utc = utcNow();
    const local = settings.tz ? getTimeInTZ(settings.tz) : accurateNow();
    
    document.getElementById('prop-utc').textContent = `${pad(utc.h)}:${pad(utc.m)}:${pad(utc.s)}`;
    document.getElementById('prop-local').textContent = `${pad(local.getHours())}:${pad(local.getMinutes())}:${pad(local.getSeconds())}`;
    
    if (solarData) {
      document.getElementById('prop-sfi').textContent = solarData.sfi || '--';
      document.getElementById('prop-a').textContent = solarData.aindex || '--';
      document.getElementById('prop-k').textContent = solarData.kindex || '--';
      document.getElementById('prop-cond').textContent = solarData.conditions || '--';
    }
    
    // Redraw map every 30 seconds
    if (utc.s % 30 === 0 && utc.ms < 50) drawMap();
    
    animFrame = requestAnimationFrame(update);
  }
  
  drawMap();
  update();
}

function drawSimpleWorld(ctx, w, h) {
  // Very simplified continent outlines
  ctx.strokeStyle = 'rgba(74,158,255,0.15)';
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(74,158,255,0.05)';
  
  // Grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, h * i/6);
    ctx.lineTo(w, h * i/6);
    ctx.stroke();
  }
  for (let i = 0; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(w * i/12, 0);
    ctx.lineTo(w * i/12, h);
    ctx.stroke();
  }
  
  // Equator
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.moveTo(0, h/2);
  ctx.lineTo(w, h/2);
  ctx.stroke();
}

async function fetchSolarData() {
  try {
    const res = await fetch('https://hamqsl.com/solarxml.php');
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'text/xml');
    const solar = xml.querySelector('solardata');
    if (solar) {
      solarData = {
        sfi: solar.querySelector('solarflux')?.textContent || '--',
        aindex: solar.querySelector('aindex')?.textContent || '--',
        kindex: solar.querySelector('kindex')?.textContent || '--',
        conditions: solar.querySelector('calculatedconditions condition[name="20m-15m"]')?.getAttribute('time') === 'day' ? 
          solar.querySelector('calculatedconditions condition[name="20m-15m"]')?.textContent : '--',
      };
    }
  } catch {
    solarData = { sfi: '--', aindex: '--', kindex: '--', conditions: 'Unavailable' };
  }
}

// ============================================================
// MODE: World Clock
// ============================================================
function renderWorld(root) {
  const defaultZones = [
    { city: 'London', tz: 'Europe/London' },
    { city: 'New York', tz: 'America/New_York' },
    { city: 'Tokyo', tz: 'Asia/Tokyo' },
    { city: 'Sydney', tz: 'Australia/Sydney' },
    { city: 'Dubai', tz: 'Asia/Dubai' },
    { city: 'Los Angeles', tz: 'America/Los_Angeles' },
  ];
  
  root.innerHTML = '<div class="world-clock" id="world-root"></div>';
  
  function update() {
    const el = document.getElementById('world-root');
    let html = '';
    for (const zone of defaultZones) {
      const t = getTimeInTZ(zone.tz);
      const offset = accurateNow().toLocaleString('en-US', { timeZone: zone.tz, timeZoneName: 'short' }).split(' ').pop();
      html += `<div class="world-column">
        <div class="world-city">${zone.city}</div>
        <div class="world-time-value">${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}</div>
        <div class="world-date-value">${fmtDate(t)}</div>
        <div class="world-offset">${offset}</div>
      </div>`;
    }
    el.innerHTML = html;
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Countdown
// ============================================================
function renderCountdown(root) {
  const targetStr = settings.target || new Date(Date.now() + 86400000).toISOString().slice(0, 16);
  const targetDate = new Date(targetStr);
  const targetLabel = settings.name || 'Countdown';
  
  root.innerHTML = `<div class="countdown-clock">
    <div class="countdown-target-label">${targetLabel}</div>
    <div class="countdown-digits" id="cd-digits"></div>
    <div style="margin-top:1rem;color:var(--text-dim);font-size:0.75rem">Set target: ?target=2026-12-31T00:00</div>
  </div>`;
  
  function update() {
    const now = Date.now();
    const diff = Math.max(0, targetDate.getTime() - now);
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    
    const urgency = totalSec < 60 ? 'countdown-urgent' : totalSec < 3600 ? 'countdown-warning' : '';
    
    let html = '';
    if (days > 0) html += `<div class="countdown-unit ${urgency}"><div class="countdown-value">${days}</div><div class="countdown-label">Days</div></div>`;
    html += `<div class="countdown-unit ${urgency}"><div class="countdown-value">${pad(hrs)}</div><div class="countdown-label">Hours</div></div>`;
    html += `<div class="countdown-unit ${urgency}"><div class="countdown-value">${pad(mins)}</div><div class="countdown-label">Minutes</div></div>`;
    html += `<div class="countdown-unit ${urgency}"><div class="countdown-value">${pad(secs)}</div><div class="countdown-label">Seconds</div></div>`;
    
    document.getElementById('cd-digits').innerHTML = html;
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Binary Clock
// ============================================================
function renderBinary(root) {
  root.innerHTML = `<div class="binary-clock">
    <div id="binary-grid"></div>
    <div class="binary-decimal" id="binary-dec"></div>
  </div>`;
  
  function update() {
    const now = accurateNow();
    const h = now.getHours(), m = now.getMinutes(), s = now.getSeconds();
    const digits = [Math.floor(h/10), h%10, Math.floor(m/10), m%10, Math.floor(s/10), s%10];
    const labels = ['H','H','M','M','S','S'];
    
    let html = '<div style="display:flex;gap:clamp(0.5rem,2vw,2rem);align-items:flex-end">';
    for (let col = 0; col < 6; col++) {
      html += '<div class="binary-col">';
      for (let bit = 3; bit >= 0; bit--) {
        const on = (digits[col] >> bit) & 1;
        html += `<div class="binary-led ${on ? 'on' : 'off'}"></div>`;
      }
      html += `<div class="binary-digit-label">${labels[col]}${col%2+1}</div>`;
      html += '</div>';
    }
    html += '</div>';
    
    document.getElementById('binary-grid').innerHTML = html;
    document.getElementById('binary-dec').textContent = `${pad(h)}:${pad(m)}:${pad(s)}`;
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Spectrum
// ============================================================
function renderSpectrum(root) {
  root.innerHTML = `<div class="spectrum-clock" id="spectrum-root">
    <div class="spectrum-time" id="spectrum-time"></div>
    <div class="spectrum-bar" id="spectrum-bar"></div>
  </div>`;
  
  function update() {
    const now = accurateNow();
    const s = now.getSeconds(), ms = now.getMilliseconds();
    const color = hslColor(s, ms);
    
    document.getElementById('spectrum-time').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    document.getElementById('spectrum-time').style.color = color;
    document.getElementById('spectrum-bar').style.background = `linear-gradient(90deg, ${color}, ${hslColor((s+30)%60, ms)})`;
    document.getElementById('spectrum-root').style.background = `radial-gradient(ellipse at center, ${color.replace(')', ',0.05)')}, var(--bg))`;
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// MODE: Pomodoro
// ============================================================
function renderPomodoro(root) {
  pomodoroState.workMin = settings.work || 25;
  pomodoroState.breakMin = settings.break || 5;
  if (!pomodoroState.running && pomodoroState.phase === 'work') {
    pomodoroState.remaining = pomodoroState.workMin * 60;
  }
  
  const circumference = 2 * Math.PI * 90;
  
  root.innerHTML = `<div class="pomodoro-clock">
    <div class="pomodoro-ring">
      <svg viewBox="0 0 200 200">
        <circle class="pomodoro-ring-bg" cx="100" cy="100" r="90"/>
        <circle class="pomodoro-ring-progress" id="pom-ring" cx="100" cy="100" r="90" 
          stroke="var(--accent)" stroke-dasharray="${circumference}" stroke-dashoffset="0"/>
      </svg>
      <div class="pomodoro-center">
        <div class="pomodoro-time" id="pom-time">25:00</div>
        <div class="pomodoro-phase" id="pom-phase">Focus</div>
      </div>
    </div>
    <div class="pomodoro-controls">
      <button class="pomodoro-btn" id="pom-toggle">Start</button>
      <button class="pomodoro-btn" id="pom-reset">Reset</button>
      <button class="pomodoro-btn" id="pom-skip">Skip</button>
    </div>
    <div class="pomodoro-session-dots" id="pom-dots"></div>
  </div>`;
  
  let lastTick = Date.now();
  
  document.getElementById('pom-toggle').onclick = () => {
    pomodoroState.running = !pomodoroState.running;
    lastTick = Date.now();
    document.getElementById('pom-toggle').textContent = pomodoroState.running ? 'Pause' : 'Start';
    document.getElementById('pom-toggle').classList.toggle('active', pomodoroState.running);
  };
  
  document.getElementById('pom-reset').onclick = () => {
    pomodoroState.running = false;
    pomodoroState.phase = 'work';
    pomodoroState.remaining = pomodoroState.workMin * 60;
    pomodoroState.sessions = 0;
    document.getElementById('pom-toggle').textContent = 'Start';
    document.getElementById('pom-toggle').classList.remove('active');
  };
  
  document.getElementById('pom-skip').onclick = () => {
    if (pomodoroState.phase === 'work') {
      pomodoroState.sessions++;
      pomodoroState.phase = 'break';
      pomodoroState.remaining = pomodoroState.breakMin * 60;
    } else {
      pomodoroState.phase = 'work';
      pomodoroState.remaining = pomodoroState.workMin * 60;
    }
  };
  
  function update() {
    const now = Date.now();
    if (pomodoroState.running) {
      const elapsed = (now - lastTick) / 1000;
      pomodoroState.remaining = Math.max(0, pomodoroState.remaining - elapsed);
      
      if (pomodoroState.remaining <= 0) {
        if (pomodoroState.phase === 'work') {
          pomodoroState.sessions++;
          pomodoroState.phase = 'break';
          pomodoroState.remaining = pomodoroState.breakMin * 60;
        } else {
          pomodoroState.phase = 'work';
          pomodoroState.remaining = pomodoroState.workMin * 60;
        }
      }
    }
    lastTick = now;
    
    const totalDuration = pomodoroState.phase === 'work' ? pomodoroState.workMin * 60 : pomodoroState.breakMin * 60;
    const progress = 1 - pomodoroState.remaining / totalDuration;
    const offset = circumference * (1 - progress);
    
    const mins = Math.floor(pomodoroState.remaining / 60);
    const secs = Math.floor(pomodoroState.remaining % 60);
    
    document.getElementById('pom-time').textContent = `${pad(mins)}:${pad(secs)}`;
    document.getElementById('pom-phase').textContent = pomodoroState.phase === 'work' ? 'Focus' : 'Break';
    document.getElementById('pom-ring').style.strokeDashoffset = offset;
    document.getElementById('pom-ring').style.stroke = pomodoroState.phase === 'work' ? 'var(--accent)' : 'var(--green)';
    
    // Session dots
    let dots = '';
    for (let i = 0; i < 4; i++) {
      const cls = i < pomodoroState.sessions ? 'done' : (i === pomodoroState.sessions && pomodoroState.phase === 'work' ? 'active' : '');
      dots += `<div class="pomodoro-dot ${cls}"></div>`;
    }
    document.getElementById('pom-dots').innerHTML = dots;
    
    animFrame = requestAnimationFrame(update);
  }
  update();
}

// ============================================================
// Keyboard Shortcuts & Settings
// ============================================================
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  
  if (e.key === 'f' || e.key === 'F') {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  }
  
  if (e.key === 'Escape') {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (!document.getElementById('settings-panel').classList.contains('hidden')) {
      document.getElementById('settings-panel').classList.add('hidden');
    } else if (currentMode) {
      navigate('/');
    }
  }
  
  if (e.key === 's' || e.key === 'S') {
    const panel = document.getElementById('settings-panel');
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
      document.getElementById('set-call').value = settings.call;
      document.getElementById('set-grid').value = settings.grid;
      document.getElementById('set-tz').value = settings.tz;
      document.getElementById('set-name').value = settings.name;
      document.getElementById('set-theme').value = settings.theme;
    }
  }
  
  // Number keys 1-9, 0 for mode switching
  const num = parseInt(e.key);
  if (!isNaN(num) && currentMode) {
    const idx = num === 0 ? 9 : num - 1;
    if (idx < MODE_NUMBERS.length) {
      navigate('/' + MODE_NUMBERS[idx]);
    }
  }
});

// Settings panel controls
document.getElementById('settings-close').onclick = () => {
  document.getElementById('settings-panel').classList.add('hidden');
};

document.getElementById('settings-apply').onclick = () => {
  const params = {};
  const call = document.getElementById('set-call').value;
  const grid = document.getElementById('set-grid').value;
  const tz = document.getElementById('set-tz').value;
  const name = document.getElementById('set-name').value;
  const theme = document.getElementById('set-theme').value;
  
  if (call) params.call = call;
  if (grid) params.grid = grid;
  if (tz) params.tz = tz;
  if (name) params.name = name;
  if (theme) params.theme = theme;
  
  const path = getRoute();
  navigate(path === '/' ? '/' : path, params);
  document.getElementById('settings-panel').classList.add('hidden');
};

document.getElementById('settings-share').onclick = () => {
  navigator.clipboard?.writeText(window.location.href);
};

// ---- Init ----
window.addEventListener('popstate', route);
window.navigate = navigate;

// Start time sync and add indicator
startSync().then(() => {
  document.body.appendChild(createSyncIndicator());
});

route();
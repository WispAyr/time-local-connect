// Time Sync Module
// Calibrates browser clock against external time APIs
// Calculates and applies drift offset for accurate time display

const SYNC_APIS = [
  {
    url: 'https://worldtimeapi.org/api/timezone/Etc/UTC',
    parse: (json) => json.unixtime * 1000, // ms
  },
  {
    url: 'https://timeapi.io/api/time/current/zone?timeZone=UTC',
    parse: (json) => new Date(`${json.dateTime}Z`).getTime(),
  },
];

const SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes
const MAX_STALE = 15 * 60 * 1000; // 15 minutes before "stale"

let _offset = 0; // ms to add to Date.now() for accurate time
let _status = 'unsynced'; // 'synced' | 'stale' | 'unsynced'
let _lastSync = 0;
let _rtt = 0;
let _syncTimer = null;
let _listeners = [];

export function getOffset() { return _offset; }
export function getSyncStatus() { return _status; }
export function getRTT() { return _rtt; }
export function getLastSync() { return _lastSync; }

// The core function: get accurate current time as a Date object
export function accurateNow() {
  return new Date(Date.now() + _offset);
}

// Get accurate time in a specific timezone, returns formatted components
export function accurateTimeInTZ(tz) {
  const now = accurateNow();
  if (!tz) return now;
  try {
    // Use Intl to format in the target timezone
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
      fractionalSecondDigits: 3,
    });
    const parts = {};
    for (const p of fmt.formatToParts(now)) {
      parts[p.type] = p.value;
    }
    // Reconstruct a Date-like object with the timezone-shifted values
    return {
      getHours: () => parseInt(parts.hour),
      getMinutes: () => parseInt(parts.minute),
      getSeconds: () => parseInt(parts.second),
      getMilliseconds: () => parseInt(parts.fractionalSecond || '0'),
      getDate: () => parseInt(parts.day),
      getMonth: () => parseInt(parts.month) - 1,
      getFullYear: () => parseInt(parts.year),
      getDay: () => {
        // Calculate day of week from the tz-adjusted date
        const d = new Date(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`);
        return d.getDay();
      },
      getTime: () => now.getTime(),
      _raw: now,
    };
  } catch {
    return now;
  }
}

// UTC components from accurate time
export function accurateUTC() {
  const now = accurateNow();
  return {
    h: now.getUTCHours(),
    m: now.getUTCMinutes(),
    s: now.getUTCSeconds(),
    ms: now.getUTCMilliseconds(),
    date: now,
  };
}

export function onSyncChange(fn) {
  _listeners.push(fn);
  return () => { _listeners = _listeners.filter(f => f !== fn); };
}

function _notify() {
  for (const fn of _listeners) {
    try { fn({ status: _status, offset: _offset, rtt: _rtt }); } catch {}
  }
}

async function _syncOnce() {
  for (const api of SYNC_APIS) {
    try {
      const t0 = Date.now();
      const res = await fetch(api.url, { cache: 'no-store' });
      if (!res.ok) continue;
      const t1 = Date.now();
      const json = await res.json();
      const t2 = Date.now();
      
      const serverTime = api.parse(json);
      if (!serverTime || isNaN(serverTime)) continue;
      
      // Round-trip time (fetch start to response headers)
      _rtt = t1 - t0;
      
      // Estimate server time at the midpoint of the request
      const midpoint = t0 + _rtt / 2;
      _offset = serverTime - midpoint;
      
      // If offset is tiny (< 100ms), the browser clock is good enough
      if (Math.abs(_offset) < 50) _offset = 0;
      
      _lastSync = Date.now();
      _status = 'synced';
      _notify();
      
      console.log(`[TimeSync] Synced via ${new URL(api.url).hostname}. Offset: ${_offset}ms, RTT: ${_rtt}ms`);
      return true;
    } catch (e) {
      console.warn(`[TimeSync] Failed ${api.url}:`, e.message);
      continue;
    }
  }
  
  // All APIs failed
  if (_lastSync > 0) {
    // We had a previous sync — check staleness
    const age = Date.now() - _lastSync;
    _status = age > MAX_STALE ? 'stale' : 'synced';
  } else {
    _status = 'unsynced';
  }
  _notify();
  return false;
}

export async function startSync() {
  // Initial sync
  await _syncOnce();
  
  // Periodic re-sync
  if (_syncTimer) clearInterval(_syncTimer);
  _syncTimer = setInterval(() => _syncOnce(), SYNC_INTERVAL);
}

export function stopSync() {
  if (_syncTimer) {
    clearInterval(_syncTimer);
    _syncTimer = null;
  }
}

// Render a sync indicator element (call once, it self-updates)
export function createSyncIndicator() {
  const el = document.createElement('div');
  el.className = 'sync-indicator';
  el.setAttribute('title', 'Time sync status');
  
  function update() {
    const colors = { synced: '#33ff88', stale: '#ffaa33', unsynced: '#ff3355' };
    const labels = { synced: 'SYNCED', stale: 'STALE', unsynced: 'UNSYNCED' };
    const color = colors[_status] || colors.unsynced;
    
    el.innerHTML = `<span class="sync-dot" style="background:${color};box-shadow:0 0 6px ${color}"></span><span class="sync-label">${labels[_status]}</span>`;
    el.title = _status === 'synced' 
      ? `Synced (offset: ${_offset}ms, RTT: ${_rtt}ms)` 
      : _status === 'stale' 
        ? `Last sync ${Math.round((Date.now() - _lastSync)/1000)}s ago`
        : 'Using browser clock (unsynced)';
  }
  
  update();
  onSyncChange(update);
  // Also update the title periodically for stale age
  setInterval(update, 10000);
  
  return el;
}

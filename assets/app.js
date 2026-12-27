/* Tellura — static, browser-side scientific dashboard.
   SPDX-License-Identifier: GPL-3.0-only */
import {
    solarState, solarElevation, dayLength, coordinate, utcDate,
    epicItems, epicImage, earthquakeItems, kpItems, kpDescription, weatherDescription
} from './earth.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const CITIES = {
    vilnius: { name: 'Vilnius', lat: 54.6872, lon: 25.2797 },
    reykjavik: { name: 'Reykjavík', lat: 64.1466, lon: -21.9426 },
    london: { name: 'London', lat: 51.5072, lon: -0.1276 },
    newyork: { name: 'New York', lat: 40.7128, lon: -74.006 },
    quito: { name: 'Quito', lat: -0.1807, lon: -78.4678 },
    capetown: { name: 'Cape Town', lat: -33.9249, lon: 18.4241 },
    tokyo: { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
    sydney: { name: 'Sydney', lat: -33.8688, lon: 151.2093 }
};
const API = {
    epic: 'https://epic.gsfc.nasa.gov/api/natural',
    quake: period => 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_' + period + '.geojson',
    kp: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
    weather: city => 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
        latitude: city.lat, longitude: city.lon,
        current: 'temperature_2m,relative_humidity_2m,cloud_cover,pressure_msl,wind_speed_10m,weather_code',
        timezone: 'UTC', wind_speed_unit: 'kmh', temperature_unit: 'celsius'
    })
};
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

function stamp(value) {
    const d = utcDate(value);
    return Number.isFinite(d.getTime()) ? dateFormat.format(d) + ' · ' + timeFormat.format(d) + ' UTC' : 'Time unavailable';
}
function status(id, kind, message) {
    const element = $(id);
    element.className = 'feed-status ' + kind;
    element.textContent = message;
}
function numeric(value, digits, unit = '') {
    return Number.isFinite(value) ? value.toFixed(digits) + unit : '—';
}
function duration(hours) {
    const minutes = Math.round(hours * 60);
    return Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2, '0') + 'm';
}

async function json(url, signal) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) controller.abort();
    try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return await response.json();
    } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', cancel);
    }
}

// One request per feed. A newer city/period selection cancels the previous request.
const requests = {};
function begin(name) {
    requests[name]?.abort();
    return requests[name] = new AbortController();
}
const cache = { quake: {}, weather: {}, kp: null, epic: null };
let sun = solarState();
let land = null;
let quakeData = null;
let quakes = [];
let city = CITIES.vilnius;

// NASA EPIC: display only a frame whose image actually loaded.
let gallery = [];
let displayed = -1;
let desired = -1;
let frameVersion = 0;
let archiveImages = new Map();

function frameButtons() {
    $('image-prev').disabled = desired <= 0;
    $('image-next').disabled = desired >= gallery.length - 1 || desired < 0;
}
async function showFrame(index, kind, message) {
    if (!gallery[index]) return false;
    const item = gallery[index];
    const version = ++frameVersion;
    desired = index;
    status('epic-status', 'loading', 'Loading image · previous capture shown');
    frameButtons();
    const local = archiveImages.get(item.image);
    const img = new Image();
    const src = local || epicImage(item);
    const loaded = await new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), 12000);
        img.onload = () => { clearTimeout(timer); resolve(true); };
        img.onerror = () => { clearTimeout(timer); resolve(false); };
        img.src = src;
    });
    if (version !== frameVersion) return false;
    if (!loaded) {
        desired = displayed;
        frameButtons();
        status('epic-status', 'stale', 'Image unavailable · previous frame retained');
        return false;
    }
    $('earth-image').src = src;
    $('earth-image').alt = 'Sunlit Earth photographed by NASA EPIC on ' + stamp(item.date);
    set('image-capture', stamp(item.date) + ' · ' + (index + 1) + '/' + gallery.length);
    displayed = index;
    status('epic-status', kind, message);
    frameButtons();
    return true;
}
let epicMode = { kind: 'archived', message: 'Bundled archive' };
function selectFrame(index) { void showFrame(index, epicMode.kind, epicMode.message); }
$('image-prev').addEventListener('click', () => selectFrame(desired - 1));
$('image-next').addEventListener('click', () => selectFrame(desired + 1));

async function loadEpic() {
    const controller = begin('epic');
    if (!gallery.length) {
        try {
            const archive = await json('assets/data/epic-archive.json', controller.signal);
            for (const item of archive.items) {
                if (typeof item.local_image === 'string') archiveImages.set(item.image, item.local_image);
            }
            if (controller.signal.aborted) return;
            gallery = epicItems(archive.items);
            epicMode = { kind: 'archived', message: 'Bundled archive · retrieved ' + stamp(archive.retrieved_at) };
            await showFrame(gallery.length - 1, epicMode.kind, epicMode.message);
        } catch { /* The initial HTML still contains a verified bundled frame. */ }
    }
    if (controller.signal.aborted) return;
    try {
        const items = epicItems(await json(API.epic, controller.signal));
        if (!items.length) throw new Error('Empty EPIC gallery');
        if (controller.signal.aborted) return;
        const previous = { gallery, displayed, desired, mode: epicMode };
        gallery = items;
        displayed = -1;
        epicMode = { kind: 'current', message: 'Latest available EPIC gallery' };
        const success = await showFrame(gallery.length - 1, epicMode.kind, epicMode.message);
        if (success) {
            cache.epic = items;
        } else if (desired < 0 && !controller.signal.aborted) {
            gallery = previous.gallery;
            displayed = previous.displayed;
            desired = previous.desired;
            epicMode = previous.mode;
            frameButtons();
            status('epic-status', 'stale', 'Latest image unavailable · previous gallery retained');
        }
    } catch {
        if (controller.signal.aborted) return;
        epicMode = cache.epic
            ? { kind: 'stale', message: 'Last retrieved gallery · refresh unavailable' }
            : { kind: 'archived', message: 'Bundled archive · live feed unavailable' };
        status('epic-status', epicMode.kind, epicMode.message);
    }
}

// Equirectangular base map, using the bundled Natural Earth land geometry.
const canvas = $('earth-map');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const base = document.createElement('canvas');
base.width = W; base.height = H;
const bg = base.getContext('2d');
const overlay = document.createElement('canvas');
overlay.width = W; overlay.height = H;
const shadeCtx = overlay.getContext('2d');
const point = (lon, lat) => [(lon + 180) * W / 360, (90 - lat) * H / 180];
const toRad = Math.PI / 180;

function buildMap() {
    bg.fillStyle = '#294b60';
    bg.fillRect(0, 0, W, H);
    if (land) {
        bg.fillStyle = '#71948d';
        bg.strokeStyle = '#9db1a2';
        bg.lineWidth = .55;
        for (const feature of land.features) {
            const geometry = feature.geometry;
            const polygons = geometry.type === 'Polygon' ? [geometry.coordinates]
                : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
            for (const polygon of polygons) {
                bg.beginPath();
                for (const ring of polygon) {
                    ring.forEach(([lon, lat], index) => {
                        const [x, y] = point(lon, lat);
                        if (!index) bg.moveTo(x, y); else bg.lineTo(x, y);
                    });
                    bg.closePath();
                }
                bg.fill('evenodd'); bg.stroke();
            }
        }
    }
    const gridColor = '#e2e8e91d';
    bg.strokeStyle = gridColor;
    bg.lineWidth = 1;
    for (let lon = -150; lon <= 150; lon += 30) {
        const [x] = point(lon, 0);
        bg.beginPath(); bg.moveTo(x, 0); bg.lineTo(x, H); bg.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
        const [, y] = point(0, lat);
        bg.beginPath(); bg.moveTo(0, y); bg.lineTo(W, y); bg.stroke();
    }
}

function updateNight() {
    const image = shadeCtx.createImageData(W, H);
    const sinDec = Math.sin(sun.latitude * toRad);
    const cosDec = Math.cos(sun.latitude * toRad);
    const longitudeCos = Array.from({ length: W }, (_, x) =>
        Math.cos((x / W * 360 - 180 - sun.longitude) * toRad));
    for (let y = 0; y < H; y++) {
        const latitude = (90 - y / H * 180) * toRad;
        const a = Math.sin(latitude) * sinDec;
        const b = Math.cos(latitude) * cosDec;
        for (let x = 0; x < W; x++) {
            const altitudeSin = a + b * longitudeCos[x];
            const index = (y * W + x) * 4;
            image.data[index] = 4;
            image.data[index + 1] = 12;
            image.data[index + 2] = 25;
            // Deliberately soft terminator for legibility; zero altitude is its center.
            image.data[index + 3] = Math.round(200 * Math.max(0, Math.min(1, (.055 - altitudeSin) / .11)));
        }
    }
    shadeCtx.putImageData(image, 0, 0);
}

function marker(lon, lat, radius, color, outline = '#142130') {
    const [x, y] = point(lon, lat);
    for (const dx of [-W, 0, W]) {
        ctx.beginPath(); ctx.arc(x + dx, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke();
    }
}
function drawMap() {
    ctx.drawImage(base, 0, 0);
    ctx.drawImage(overlay, 0, 0);
    if ($('show-quakes').checked) {
        for (const event of quakes) {
            const size = Math.max(2.2, Math.min(8, event.magnitude * 1.25 - 1));
            marker(event.longitude, event.latitude, size, event.magnitude >= 5 ? '#f0a08f' : '#f0be80bb');
        }
    }
    marker(sun.longitude, sun.latitude, 6, '#efd09d', '#fff1cb');
    marker(city.lon, city.lat, 5, '#a6d9db', '#d2f3f5');
    const [x, y] = point(city.lon, city.lat);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#d2f3f5';
    ctx.strokeStyle = '#101b29';
    ctx.lineWidth = 3;
    ctx.strokeText(city.name, Math.min(x + 9, W - ctx.measureText(city.name).width - 6), Math.max(16, y - 9));
    ctx.fillText(city.name, Math.min(x + 9, W - ctx.measureText(city.name).width - 6), Math.max(16, y - 9));
    canvas.setAttribute('aria-label',
        'Earth illumination map. Subsolar point ' + coordinate(sun.latitude, 'lat') + ', ' +
        coordinate(sun.longitude, 'lon') + '. Selected city ' + city.name +
        ($('show-quakes').checked ? '. ' + quakes.length + ' earthquake locations displayed.' : '. Earthquake overlay hidden.'));
}
$('show-quakes').addEventListener('change', drawMap);
async function loadLand() {
    try {
        land = await json('assets/data/land.geojson');
        if (!Array.isArray(land.features)) throw new Error('Invalid map');
    } catch {
        land = null;
        $('map-status').hidden = false;
        set('map-status', 'Land geometry unavailable · solar calculation still active');
    }
    buildMap(); drawMap();
}

function updateClock() {
    const now = new Date();
    set('utc-clock', clockFormat.format(now) + ' UTC');
    $('utc-clock').dateTime = now.toISOString();
    set('utc-date', dateFormat.format(now));
}
function updateCitySolar() {
    set('map-city', city.name);
    const day = duration(dayLength(city.lat, sun.latitude));
    set('day-length', day);
    set('weather-daylength', day);
    set('solar-elevation', numeric(solarElevation(city.lat, city.lon, sun), 1, '°'));
    set('weather-coordinate', coordinate(city.lat, 'lat') + ' · ' + coordinate(city.lon, 'lon'));
}
function updateSolar() {
    sun = solarState();
    set('sun-distance', numeric(sun.distanceKm / 1000000, 2, ' Mkm'));
    set('sun-au', numeric(sun.distanceAU, 4, ' AU'));
    set('orbital-speed', numeric(sun.orbitalSpeed, 2));
    set('light-time', numeric(sun.lightMinutes, 2));
    set('subsolar-lat', coordinate(sun.latitude, 'lat'));
    set('subsolar-lon', coordinate(sun.longitude, 'lon'));
    updateCitySolar();
    updateNight(); drawMap();
}

function renderQuakes(data) {
    quakeData = data;
    quakes = data ? earthquakeItems(data, Number($('quake-min').value)) : [];
    set('quake-count', data ? quakes.length : '—');
    set('quake-max', quakes.length ? Math.max(...quakes.map(q => q.magnitude)).toFixed(1) : '—');
    const tbody = $('quake-list');
    tbody.replaceChildren();
    if (!quakes.length) {
        const row = tbody.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 3;
        cell.textContent = data ? 'No matching earthquakes in this feed.' : 'No earthquake data available.';
    }
    for (const q of quakes.slice(0, 10)) {
        const row = tbody.insertRow();
        row.insertCell().textContent = q.magnitude.toFixed(1);
        const place = row.insertCell();
        if (q.url) {
            const link = document.createElement('a');
            link.href = q.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
            link.textContent = q.place;
            place.append(link);
        } else place.textContent = q.place;
        if (q.depth !== null) place.title = 'Depth: ' + q.depth.toFixed(1) + ' km';
        row.insertCell().textContent = new Date(q.time).toISOString().slice(5, 16).replace('T', ' ');
    }
    set('quake-note', data ? 'Showing ' + Math.min(quakes.length, 10) + ' of ' + quakes.length +
        ' matching earthquakes. Marker size follows magnitude.' : 'USGS feed unavailable.');
    drawMap();
}
async function loadQuakes() {
    const controller = begin('quake');
    const period = $('quake-period').value;
    const old = cache.quake[period];
    renderQuakes(old?.data ?? null);
    status('quake-status', old ? 'stale' : 'loading', old
        ? 'Refreshing feed · showing ' + stamp(old.data.metadata?.generated)
        : 'Retrieving ' + (period === 'day' ? '24-hour' : '7-day') + ' feed…');
    try {
        const data = await json(API.quake(period), controller.signal);
        earthquakeItems(data); // Validate before replacing a usable snapshot.
        if (controller.signal.aborted) return;
        cache.quake[period] = { data, kind: 'current' };
        renderQuakes(data);
        status('quake-status', 'current', 'USGS feed generated ' + stamp(data.metadata?.generated));
    } catch {
        if (controller.signal.aborted) return;
        try {
            const snapshot = old || { ...(await json('assets/data/quakes-' + period + '.json', controller.signal)), kind: 'archived' };
            if (controller.signal.aborted) return;
            earthquakeItems(snapshot.data);
            cache.quake[period] = snapshot;
            renderQuakes(snapshot.data);
            status('quake-status', snapshot.kind === 'archived' ? 'archived' : 'stale',
                (snapshot.kind === 'archived' ? 'Bundled feed snapshot · ' : 'Last retrieved feed · ') + stamp(snapshot.data.metadata?.generated));
        } catch {
            if (controller.signal.aborted) return;
            renderQuakes(null);
            status('quake-status', 'unavailable', 'Earthquake feed unavailable');
        }
    }
}
$('quake-period').addEventListener('change', loadQuakes);
$('quake-min').addEventListener('change', () => renderQuakes(quakeData));

function drawKp(items) {
    const chart = $('kp-chart');
    const c = chart.getContext('2d');
    const w = chart.width, h = chart.height;
    const left = 36, right = 12, top = 14, bottom = 22;
    const height = h - top - bottom;
    c.clearRect(0, 0, w, h);
    c.font = '14px system-ui, sans-serif'; c.textAlign = 'right';
    for (const value of [0, 3, 5, 7, 9]) {
        const y = top + height * (1 - value / 9);
        c.strokeStyle = value === 5 ? '#dcb47977' : '#b4c5d52b';
        c.setLineDash(value === 5 ? [5, 5] : []);
        c.beginPath(); c.moveTo(left, y); c.lineTo(w - right, y); c.stroke();
        c.fillStyle = '#a6afc0'; c.fillText(String(value), left - 8, y + 5);
    }
    c.setLineDash([]);
    const series = items.slice(-24);
    if (!series.length) return;
    const width = (w - left - right) / 24;
    series.forEach((value, i) => {
        const x = left + (i + 24 - series.length) * width + 3;
        const bar = value.kp / 9 * height;
        c.fillStyle = value.kp >= 5 ? '#d6a177' : '#83a8b1';
        c.fillRect(x, top + height - bar, Math.max(2, width - 6), Math.max(1, bar));
    });
    chart.setAttribute('aria-label', 'Recent NOAA Kp values, oldest to newest: ' + series.map(v => v.kp.toFixed(2)).join(', '));
}
function renderKp(data) {
    const items = kpItems(data);
    if (!items.length) throw new Error('No valid Kp values');
    const last = items.at(-1);
    set('kp-value', last.kp.toFixed(2));
    set('kp-description', kpDescription(last.kp));
    set('kp-time', stamp(last.time));
    drawKp(items);
}
async function loadKp() {
    const controller = begin('kp');
    status('kp-status', cache.kp ? 'stale' : 'loading', cache.kp ? 'Refreshing · last retrieved Kp shown' : 'Retrieving planetary K-index…');
    try {
        const data = await json(API.kp, controller.signal);
        if (controller.signal.aborted) return;
        renderKp(data);
        cache.kp = { data, kind: 'current' };
        status('kp-status', 'current', 'Latest NOAA feed · estimated planetary Kp');
    } catch {
        if (controller.signal.aborted) return;
        try {
            const snapshot = cache.kp || { ...(await json('assets/data/kp.json', controller.signal)), kind: 'archived' };
            if (controller.signal.aborted) return;
            renderKp(snapshot.data);
            cache.kp = snapshot;
            status('kp-status', snapshot.kind === 'archived' ? 'archived' : 'stale',
                snapshot.kind === 'archived' ? 'Bundled NOAA snapshot · live feed unavailable' : 'Last retrieved NOAA data · refresh unavailable');
        } catch {
            if (controller.signal.aborted) return;
            status('kp-status', 'unavailable', 'Planetary K-index unavailable');
        }
    }
}

function renderWeather(data) {
    const c = data?.current;
    set('temperature', numeric(c?.temperature_2m, 1));
    set('weather-description', c ? weatherDescription(c.weather_code) : '—');
    set('cloud', numeric(c?.cloud_cover, 0, '%'));
    set('humidity', numeric(c?.relative_humidity_2m, 0, '%'));
    set('pressure', numeric(c?.pressure_msl, 1, ' hPa'));
    set('wind', numeric(c?.wind_speed_10m, 1, ' km/h'));
}
async function loadWeather() {
    const controller = begin('weather');
    const key = $('city').value;
    city = CITIES[key];
    updateCitySolar(); drawMap();
    const old = cache.weather[key];
    renderWeather(old?.data ?? null);
    status('weather-status', old ? 'stale' : 'loading', old ? 'Refreshing model data · ' + stamp(old.data.current.time) : 'Retrieving modeled conditions…');
    try {
        const data = await json(API.weather(city), controller.signal);
        if (!data.current || !Number.isFinite(utcDate(data.current.time).getTime())) throw new Error('Invalid weather response');
        if (controller.signal.aborted) return;
        renderWeather(data);
        cache.weather[key] = { data, kind: 'current' };
        status('weather-status', 'current', 'Model time ' + stamp(data.current.time));
    } catch {
        if (controller.signal.aborted) return;
        try {
            const snapshot = old || (key === 'vilnius'
                ? { ...(await json('assets/data/weather-vilnius.json', controller.signal)), kind: 'archived' } : null);
            if (controller.signal.aborted) return;
            if (!snapshot) throw new Error('No snapshot for this city');
            cache.weather[key] = snapshot;
            renderWeather(snapshot.data);
            status('weather-status', snapshot.kind === 'archived' ? 'archived' : 'stale',
                (snapshot.kind === 'archived' ? 'Bundled model snapshot · ' : 'Last retrieved model data · ') + stamp(snapshot.data.current.time));
        } catch {
            if (controller.signal.aborted) return;
            renderWeather(null);
            status('weather-status', 'unavailable', 'Conditions unavailable for ' + city.name);
        }
    }
}
$('city').addEventListener('change', loadWeather);

async function refresh() {
    $('refresh').disabled = true;
    try {
        await Promise.allSettled([loadEpic(), loadQuakes(), loadKp(), loadWeather()]);
    } finally {
        $('refresh').disabled = false;
    }
}
$('refresh').addEventListener('click', refresh);
buildMap();
updateClock();
updateSolar();
drawKp([]);
void loadLand();
void refresh();
setInterval(updateClock, 1000);
setInterval(updateSolar, 60000);
setInterval(() => { if (!document.hidden && !$('refresh').disabled) void refresh(); }, 600000);

/* Tellura — approximate solar geometry and public-feed normalization.
   SPDX-License-Identifier: GPL-3.0-only */

const rad = Math.PI / 180;
const deg = 1 / rad;
const sin = x => Math.sin(x * rad);
const cos = x => Math.cos(x * rad);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

export const wrapLongitude = x => ((x + 180) % 360 + 360) % 360 - 180;
export const AU_KM = 149597870.7;

export function solarState(date = new Date()) {
    const n = date.getTime() / 86400000 + 2440587.5 - 2451545;
    const T = n / 36525;
    const anomaly = 357.528 + 0.9856003 * n;
    const longitude = 280.460 + 0.9856474 * n + 1.915 * sin(anomaly) + 0.020 * sin(2 * anomaly);
    const obliquity = 23.439 - 0.0000004 * n;
    const rightAscension = Math.atan2(cos(obliquity) * sin(longitude), cos(longitude)) * deg;
    const latitude = Math.asin(sin(obliquity) * sin(longitude)) * deg;
    const sidereal = 280.46061837 + 360.98564736629 * n + 0.000387933 * T * T - T ** 3 / 38710000;
    const distanceAU = 1.00014 - 0.01671 * cos(anomaly) - 0.00014 * cos(2 * anomaly);
    return {
        latitude,
        longitude: wrapLongitude(rightAscension - sidereal),
        distanceAU,
        distanceKm: distanceAU * AU_KM,
        orbitalSpeed: 29.7847 * Math.sqrt(2 / distanceAU - 1),
        lightMinutes: distanceAU * AU_KM / 299792.458 / 60
    };
}

export function solarElevation(latitude, longitude, sun) {
    return Math.asin(clamp(
        sin(latitude) * sin(sun.latitude) +
        cos(latitude) * cos(sun.latitude) * cos(longitude - sun.longitude), -1, 1
    )) * deg;
}

// Geometric sunrise/sunset (no refraction or terrain).
export function dayLength(latitude, declination) {
    const k = -Math.tan(latitude * rad) * Math.tan(declination * rad);
    return Math.acos(clamp(k, -1, 1)) * 24 / Math.PI;
}

export function coordinate(value, axis) {
    return Math.abs(value).toFixed(2) + '° ' +
        (axis === 'lat' ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E'));
}

export function utcDate(value) {
    const normalized = typeof value === 'string' && !/(Z|[+-]\d\d:\d\d)$/i.test(value)
        ? value.replace(' ', 'T') + 'Z' : value;
    return new Date(normalized);
}

export function epicItems(data) {
    if (!Array.isArray(data)) throw new Error('Invalid NASA EPIC response');
    return data.filter(item => {
        return typeof item?.image === 'string' && /^epic_[a-z0-9_]+$/i.test(item.image)
            && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(item.date || '')
            && Number.isFinite(utcDate(item.date).getTime());
    }).sort((a, b) => utcDate(a.date) - utcDate(b.date));
}

export function epicImage(item) {
    const day = item.date.slice(0, 10).replaceAll('-', '/');
    return 'https://epic.gsfc.nasa.gov/archive/natural/' + day + '/jpg/' + item.image + '.jpg';
}

export function earthquakeItems(data, minimum = 2.5) {
    if (!Array.isArray(data?.features)) throw new Error('Invalid USGS response');
    return data.features.flatMap(feature => {
        const p = feature.properties;
        const c = feature.geometry?.coordinates;
        if (!p || !Array.isArray(c) || p.type !== 'earthquake' ||
            !Number.isFinite(p.mag) || p.mag < minimum || !Number.isFinite(p.time) ||
            !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[1]) > 90) return [];
        return [{
            id: feature.id, magnitude: p.mag, place: p.place || 'Location unspecified',
            time: p.time, longitude: wrapLongitude(c[0]), latitude: c[1],
            depth: Number.isFinite(c[2]) ? c[2] : null,
            url: typeof p.url === 'string' && p.url.startsWith('https://earthquake.usgs.gov/') ? p.url : null
        }];
    }).sort((a, b) => b.time - a.time);
}

export function kpItems(data) {
    if (!Array.isArray(data)) throw new Error('Invalid NOAA response');
    return data.flatMap(row => {
        const rawTime = Array.isArray(row) ? row[0] : row?.time_tag;
        const rawKp = Array.isArray(row) ? row[1] : row?.Kp ?? row?.kp;
        if (typeof rawTime !== 'string' || rawKp === null || rawKp === undefined || rawKp === '') return [];
        const time = utcDate(rawTime).getTime();
        const kp = Number(rawKp);
        return Number.isFinite(time) && Number.isFinite(kp) && kp >= 0 && kp <= 9 ? [{ time, kp }] : [];
    }).sort((a, b) => a.time - b.time);
}

export function kpDescription(kp) {
    if (kp >= 9) return 'G5 · Extreme storm level';
    if (kp >= 8) return 'G4 · Severe storm level';
    if (kp >= 7) return 'G3 · Strong storm level';
    if (kp >= 6) return 'G2 · Moderate storm level';
    if (kp >= 5) return 'G1 · Minor storm level';
    if (kp >= 4) return 'Active conditions';
    return 'Quiet to unsettled';
}

export function weatherDescription(code) {
    if (code === 0) return 'Clear sky';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if ([45, 48].includes(code)) return 'Fog';
    if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
    if ([95, 96, 99].includes(code)) return 'Thunderstorm';
    return 'Conditions unavailable';
}

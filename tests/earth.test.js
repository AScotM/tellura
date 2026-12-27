import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    solarState, solarElevation, dayLength, wrapLongitude, utcDate,
    epicItems, epicImage, earthquakeItems, kpItems, kpDescription, weatherDescription
} from '../assets/earth.js';

const read = name => JSON.parse(readFileSync(new URL('../assets/data/' + name, import.meta.url)));

test('solar declination at equinox and solstices', () => {
    assert.ok(Math.abs(solarState(new Date('2026-03-20T15:00:00Z')).latitude) < 0.3);
    assert.ok(solarState(new Date('2026-06-21T09:00:00Z')).latitude > 23.3);
    assert.ok(solarState(new Date('2026-12-21T21:00:00Z')).latitude < -23.3);
});

test('orbital distance and speed stay in plausible range', () => {
    for (const month of [1, 4, 7, 10]) {
        const sun = solarState(new Date(Date.UTC(2026, month - 1, 3)));
        assert.ok(sun.distanceAU > 0.982 && sun.distanceAU < 1.018);
        assert.ok(sun.orbitalSpeed > 29 && sun.orbitalSpeed < 31);
        assert.ok(sun.lightMinutes > 8 && sun.lightMinutes < 9);
        assert.ok(sun.longitude >= -180 && sun.longitude < 180);
    }
});

test('subsolar point and antipode; day length at equator and poles', () => {
    const sun = solarState(new Date('2026-12-27T06:00:00Z'));
    assert.ok(Math.abs(solarElevation(sun.latitude, sun.longitude, sun) - 90) < 1e-5);
    assert.ok(Math.abs(solarElevation(-sun.latitude, wrapLongitude(sun.longitude + 180), sun) + 90) < 1e-5);
    assert.equal(dayLength(0, 23.4), 12);
    assert.equal(dayLength(85, 23.4), 24);
    assert.equal(dayLength(85, -23.4), 0);
    assert.equal(wrapLongitude(181), -179);
});

test('UTC timestamps are interpreted consistently', () => {
    assert.equal(utcDate('2026-12-23 21:58:15').toISOString(), '2026-12-23T21:58:15.000Z');
    assert.equal(utcDate('2026-12-23T21:58:15Z').toISOString(), '2026-12-23T21:58:15.000Z');
});

test('NASA archive metadata and bundled image paths are valid', () => {
    const items = epicItems(read('epic-archive.json').items);
    assert.equal(items.length, 3);
    for (const item of items) {
        assert.match(epicImage(item), /^https:\/\/epic.gsfc.nasa.gov\/archive\/natural\//);
        assert.ok(readFileSync(new URL('../' + item.local_image, import.meta.url)).length > 10000);
    }
    assert.equal(epicItems([{image: '../bad', date:'2026-12-23 00:00:00'}]).length, 0);
});

test('USGS records are sorted, filtered and use genuine coordinates', () => {
    const snapshot = read('quakes-day.json');
    const records = earthquakeItems(snapshot.data);
    assert.ok(records.length > 0);
    assert.ok(records.every(q => q.magnitude >= 2.5 && Math.abs(q.latitude) <= 90));
    assert.ok(records.every((q,i) => !i || q.time <= records[i-1].time));
    assert.ok(earthquakeItems(snapshot.data, 5).every(q => q.magnitude >= 5));
    assert.ok(earthquakeItems(read('quakes-week.json').data).length >= records.length);
});

test('NOAA values handle zero, missing and legacy rows', () => {
    const items = kpItems(read('kp.json').data);
    assert.ok(items.length > 0 && items.every(i => i.kp >= 0 && i.kp <= 9));
    assert.equal(kpItems([{time_tag: '2026-12-23T00:00:00', Kp: 0}])[0].kp, 0);
    assert.equal(kpItems([{time_tag: '2026-12-23T00:00:00', Kp: null}]).length, 0);
    assert.equal(kpItems([['2026-12-23 00:00:00', '2.33']])[0].kp, 2.33);
    assert.match(kpDescription(5), /^G1/);
    assert.match(kpDescription(9), /^G5/);
});

test('modeled weather response and WMO condition code', () => {
    const current = read('weather-vilnius.json').data.current;
    assert.ok(Number.isFinite(current.temperature_2m));
    assert.ok(Number.isFinite(utcDate(current.time).getTime()));
    assert.equal(weatherDescription(0), 'Clear sky');
    assert.equal(weatherDescription(99), 'Thunderstorm');
});

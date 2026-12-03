import test from 'node:test';
import assert from 'node:assert/strict';
import { haversineDistanceMeters } from '../src/geofenceMath.js';

test('haversineDistanceMeters returns 0 for identical coordinates', () => {
  assert.equal(haversineDistanceMeters(37.422, -122.084, 37.422, -122.084), 0);
});

test('haversineDistanceMeters accurately measures ~111m per 0.001 degree latitude', () => {
  const dist = haversineDistanceMeters(37.422, -122.084, 37.423, -122.084);
  assert.ok(dist > 105 && dist < 118, `Expected ~111m, got ${dist}`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps the user values', () => {
  const config = normalizeConfig({ username: ' someone ', password: ' p ', usercode: ' 1234 ' });
  assert.equal(config.username, 'someone', 'the username is trimmed');
  assert.equal(config.password, ' p ', 'the password is kept as typed');
  assert.equal(config.usercode, '1234');
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: '60' }).poll_frequency, 60);
  assert.equal(normalizeConfig({ poll_frequency: 1 }).poll_frequency, 15);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
  assert.equal(normalizeConfig({ poll_frequency: 'abc' }).poll_frequency, 30);
});

test('normalizeConfig turns null values into empty strings', () => {
  const config = normalizeConfig({ username: null, password: undefined, usercode: null });
  assert.equal(config.username, '');
  assert.equal(config.password, '');
  assert.equal(config.usercode, '');
});

test('hasCredentials needs both the username and the password', () => {
  assert.equal(hasCredentials(normalizeConfig({ username: 'a', password: 'b' })), true);
  assert.equal(hasCredentials(normalizeConfig({ username: 'a' })), false);
  assert.equal(hasCredentials(normalizeConfig({ password: 'b' })), false);
});

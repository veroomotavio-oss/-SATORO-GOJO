import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidEmail } from './account-validation.mjs';

test('accepts ordinary and plus-tagged email addresses', () => {
  assert.equal(isValidEmail('person@example.com'), true);
  assert.equal(isValidEmail('first.last+tag@example.co.uk'), true);
  assert.equal(isValidEmail(' person@sub.example.com '), true);
});

test('rejects empty, malformed and whitespace-containing addresses', () => {
  for (const value of ['', '   ', 'person.example.com', 'person@localhost', 'two@@example.com', 'person name@example.com', 'person@exa mple.com']) {
    assert.equal(isValidEmail(value), false, String(value));
  }
});

test('rejects non-string and overlong values', () => {
  assert.equal(isValidEmail(null), false);
  assert.equal(isValidEmail(undefined), false);
  assert.equal(isValidEmail('a'.repeat(245) + '@example.com'), false);
});

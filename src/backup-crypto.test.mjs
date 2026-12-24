import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptBackup, decryptBackup, validateEncryptedBackupEnvelope,
  isBackupCryptoAvailable, BACKUP_KDF,
} from './backup-crypto.mjs';
import { exportWorkspace } from './security-backup.mjs';

// Minimum allowed iterations keeps the suite fast; production default is 600k.
const FAST = { iterations: BACKUP_KDF.minIterations };
const PASSPHRASE = 'correct horse battery staple';

test('WebCrypto is available in Node and absent crypto blocks gracefully', async () => {
  assert.equal(isBackupCryptoAvailable(), true);
  assert.equal(isBackupCryptoAvailable(null), false);
  assert.equal(isBackupCryptoAvailable({}), false);
  assert.equal(isBackupCryptoAvailable({ subtle: {}, getRandomValues: () => {} }), false);
  const enc = await encryptBackup({ a: 1 }, PASSPHRASE, { crypto: null });
  assert.deepEqual(
    { ok: enc.ok, status: enc.status, reason: enc.reason },
    { ok: false, status: 'blocked', reason: 'webcrypto_unavailable' },
  );
  const dec = await decryptBackup({}, PASSPHRASE, { crypto: null });
  assert.equal(dec.reason, 'webcrypto_unavailable');
});

test('workspace export encrypts and decrypts round-trip; envelope hides plaintext', async () => {
  const envelopeExport = exportWorkspace(
    { projects: [{ id: 'p1', name: 'Orvanta secret plan' }] },
    { exportedAt: '2026-12-24T00:00:00Z' },
  );
  const result = await encryptBackup(envelopeExport, PASSPHRASE, FAST);
  assert.equal(result.ok, true);
  const { envelope } = result;
  assert.equal(validateEncryptedBackupEnvelope(envelope).ok, true);
  assert.equal(envelope.kdf.name, 'PBKDF2');
  assert.equal(envelope.cipher.name, 'AES-GCM');
  const serialised = JSON.stringify(envelope);
  assert.equal(serialised.includes('Orvanta secret plan'), false);
  assert.equal(serialised.includes(PASSPHRASE), false);

  const decrypted = await decryptBackup(envelope, PASSPHRASE);
  assert.equal(decrypted.ok, true);
  assert.deepEqual(decrypted.data, envelopeExport);

  // Random salt+IV: encrypting twice never produces the same envelope.
  const again = await encryptBackup(envelopeExport, PASSPHRASE, FAST);
  assert.notEqual(again.envelope.ciphertext, envelope.ciphertext);
  assert.notEqual(again.envelope.kdf.salt, envelope.kdf.salt);
});

test('wrong passphrase and tampering fail identically', async () => {
  const { envelope } = await encryptBackup('hello backup', PASSPHRASE, FAST);
  assert.equal((await decryptBackup(envelope, 'wrong passphrase here')).reason, 'decryption_failed');

  const flip = (b64) => {
    const bytes = Buffer.from(b64, 'base64');
    bytes[0] ^= 0xff;
    return bytes.toString('base64');
  };
  const tamperedCipher = { ...envelope, ciphertext: flip(envelope.ciphertext) };
  assert.equal((await decryptBackup(tamperedCipher, PASSPHRASE)).reason, 'decryption_failed');
  // Header is AAD-bound: weakening KDF iterations in the file also fails.
  const tamperedKdf = { ...envelope, kdf: { ...envelope.kdf, iterations: envelope.kdf.iterations + 1 } };
  assert.equal((await decryptBackup(tamperedKdf, PASSPHRASE)).reason, 'decryption_failed');
  const tamperedSalt = { ...envelope, kdf: { ...envelope.kdf, salt: flip(envelope.kdf.salt) } };
  assert.equal((await decryptBackup(tamperedSalt, PASSPHRASE)).reason, 'decryption_failed');
});

test('weak passphrase, weak KDF and empty plaintext are blocked, not thrown', async () => {
  assert.equal((await encryptBackup({ a: 1 }, 'short', FAST)).reason, 'weak_passphrase');
  assert.equal((await encryptBackup({ a: 1 }, PASSPHRASE, { iterations: 1_000 })).reason, 'weak_kdf_parameters');
  assert.equal((await encryptBackup('', PASSPHRASE, FAST)).reason, 'empty_plaintext');
  const circular = {};
  circular.self = circular;
  assert.equal((await encryptBackup(circular, PASSPHRASE, FAST)).reason, 'unserialisable_plaintext');
});

test('envelope validation rejects malformed and passphrase-carrying envelopes', async () => {
  assert.equal(validateEncryptedBackupEnvelope(null).ok, false);
  assert.equal(validateEncryptedBackupEnvelope({ kind: 'other' }).ok, false);
  const { envelope } = await encryptBackup('x'.repeat(20), PASSPHRASE, FAST);
  assert.equal(validateEncryptedBackupEnvelope({ ...envelope, passphrase: 'nope' }).ok, false);
  assert.equal(validateEncryptedBackupEnvelope({ ...envelope, kdf: { ...envelope.kdf, iterations: 10 } }).ok, false);
  assert.equal((await decryptBackup({ kind: 'other' }, PASSPHRASE)).reason, 'invalid_envelope');
  assert.equal((await decryptBackup(envelope, '')).reason, 'passphrase_required');
  const text = await decryptBackup(envelope, PASSPHRASE);
  assert.equal(text.plaintext, 'x'.repeat(20));
  assert.equal(text.data, null);
});

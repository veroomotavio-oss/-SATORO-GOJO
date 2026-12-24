// Backup encryption — design + code (free / code-only slice).
//
// Envelope encryption for workspace-export backups (security-backup.mjs
// exports are checksummed, NOT encrypted — this module is the missing
// confidentiality layer). Algorithm, via WebCrypto only, no new deps:
//   passphrase --PBKDF2(SHA-256, random 16-byte salt)--> AES-GCM-256 key
//   plaintext  --AES-GCM(random 12-byte IV, header as AAD)--> ciphertext
// AES-GCM is authenticated: a wrong passphrase or any tampering with the
// ciphertext, salt, IV, KDF parameters or header fails decryption. The
// passphrase is never stored, logged or returned; there is no recovery
// if the owner forgets it — that is the point, and the UI must say so.
//
// Graceful blocking: where WebCrypto subtle is unavailable (notably
// React Native/Hermes without a native crypto module, or a non-secure
// web context), every function returns { ok:false, status:'blocked' }
// instead of throwing or silently producing a plaintext "encrypted"
// backup. Callers must surface the blocked reason, never fall back to
// storing the export unencrypted while claiming encryption.

export const ENCRYPTED_BACKUP_KIND = 'satoro-gojo-encrypted-backup';
export const ENCRYPTED_BACKUP_VERSION = 1;
export const BACKUP_KDF = Object.freeze({
  name: 'PBKDF2', hash: 'SHA-256', defaultIterations: 600_000, minIterations: 100_000, saltBytes: 16,
});
export const BACKUP_CIPHER = Object.freeze({ name: 'AES-GCM', keyBits: 256, ivBytes: 12 });
export const MIN_PASSPHRASE_LENGTH = 12;
export const MAX_BACKUP_PLAINTEXT_BYTES = 5_000_000; // matches MAX_IMPORT_BYTES

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const blocked = (reason, message) => ({ ok: false, status: 'blocked', reason, message });

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError('base64 string required');
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** True only when the full WebCrypto surface this module needs exists. */
export function isBackupCryptoAvailable(cryptoImpl = globalThis.crypto) {
  const subtle = cryptoImpl?.subtle;
  return Boolean(
    subtle
    && typeof subtle.importKey === 'function'
    && typeof subtle.deriveKey === 'function'
    && typeof subtle.encrypt === 'function'
    && typeof subtle.decrypt === 'function'
    && typeof cryptoImpl.getRandomValues === 'function',
  );
}

function passphraseProblem(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters. It is never stored; if it is lost, the backup cannot be recovered.`;
  }
  return null;
}

// Header fields bound into the ciphertext as AES-GCM additional data, so
// swapping KDF parameters or salt/IV between envelopes fails decryption.
function additionalData({ iterations, salt, iv }) {
  return new TextEncoder().encode(
    [ENCRYPTED_BACKUP_KIND, ENCRYPTED_BACKUP_VERSION, BACKUP_CIPHER.name,
      BACKUP_KDF.name, BACKUP_KDF.hash, iterations, salt, iv].join('|'),
  );
}

async function deriveKey(cryptoImpl, passphrase, saltBytes, iterations) {
  const material = await cryptoImpl.subtle.importKey(
    'raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'],
  );
  return cryptoImpl.subtle.deriveKey(
    { name: 'PBKDF2', hash: BACKUP_KDF.hash, salt: saltBytes, iterations },
    material,
    { name: 'AES-GCM', length: BACKUP_CIPHER.keyBits },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypt a workspace export (object) or text. Returns
 * { ok:true, envelope } or a blocked result — never throws for
 * unavailable crypto, a weak passphrase, or oversize input.
 */
export async function encryptBackup(plaintext, passphrase, {
  crypto: cryptoImpl = globalThis.crypto,
  iterations = BACKUP_KDF.defaultIterations,
  createdAt,
} = {}) {
  if (!isBackupCryptoAvailable(cryptoImpl)) {
    return blocked('webcrypto_unavailable',
      'WebCrypto (crypto.subtle) is unavailable in this runtime, so the backup cannot be encrypted here. No plaintext backup was produced.');
  }
  const weak = passphraseProblem(passphrase);
  if (weak) return blocked('weak_passphrase', weak);
  if (!Number.isInteger(iterations) || iterations < BACKUP_KDF.minIterations) {
    return blocked('weak_kdf_parameters',
      `PBKDF2 iterations must be an integer >= ${BACKUP_KDF.minIterations} (default ${BACKUP_KDF.defaultIterations}).`);
  }
  const plaintextKind = typeof plaintext === 'string' ? 'text' : 'json';
  let text;
  try {
    text = plaintextKind === 'text' ? plaintext : JSON.stringify(plaintext);
  } catch {
    return blocked('unserialisable_plaintext', 'Backup plaintext could not be serialised to JSON.');
  }
  if (typeof text !== 'string' || text.length === 0) {
    return blocked('empty_plaintext', 'Backup plaintext is empty; nothing was encrypted.');
  }
  const plaintextBytes = new TextEncoder().encode(text);
  if (plaintextBytes.length > MAX_BACKUP_PLAINTEXT_BYTES) {
    return blocked('plaintext_too_large',
      `Backup plaintext exceeds ${MAX_BACKUP_PLAINTEXT_BYTES} bytes; split or trim the export first.`);
  }
  try {
    const saltBytes = cryptoImpl.getRandomValues(new Uint8Array(BACKUP_KDF.saltBytes));
    const ivBytes = cryptoImpl.getRandomValues(new Uint8Array(BACKUP_CIPHER.ivBytes));
    const salt = bytesToBase64(saltBytes);
    const iv = bytesToBase64(ivBytes);
    const key = await deriveKey(cryptoImpl, passphrase, saltBytes, iterations);
    const ciphertext = await cryptoImpl.subtle.encrypt(
      { name: 'AES-GCM', iv: ivBytes, additionalData: additionalData({ iterations, salt, iv }) },
      key,
      plaintextBytes,
    );
    const when = new Date(createdAt ?? Date.now());
    return {
      ok: true,
      envelope: {
        kind: ENCRYPTED_BACKUP_KIND,
        version: ENCRYPTED_BACKUP_VERSION,
        createdAt: Number.isNaN(when.getTime()) ? new Date().toISOString() : when.toISOString(),
        plaintextKind,
        kdf: { name: BACKUP_KDF.name, hash: BACKUP_KDF.hash, iterations, salt },
        cipher: { name: BACKUP_CIPHER.name, keyBits: BACKUP_CIPHER.keyBits, iv },
        ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
      },
    };
  } catch {
    return blocked('encryption_failed', 'Encryption failed in this runtime; no backup was produced.');
  }
}

/** Structural validation only — says nothing about the passphrase. */
export function validateEncryptedBackupEnvelope(envelope) {
  const errors = [];
  if (!isRecord(envelope)) return { ok: false, errors: ['envelope must be an object'] };
  if (envelope.kind !== ENCRYPTED_BACKUP_KIND) errors.push('unrecognised encrypted-backup kind');
  if (envelope.version !== ENCRYPTED_BACKUP_VERSION) errors.push(`unsupported encrypted-backup version: ${envelope.version}`);
  if (!['json', 'text'].includes(envelope.plaintextKind)) errors.push('plaintextKind must be json or text');
  const kdf = isRecord(envelope.kdf) ? envelope.kdf : {};
  if (kdf.name !== BACKUP_KDF.name || kdf.hash !== BACKUP_KDF.hash) errors.push('kdf must be PBKDF2 with SHA-256');
  if (!Number.isInteger(kdf.iterations) || kdf.iterations < BACKUP_KDF.minIterations) {
    errors.push(`kdf.iterations must be an integer >= ${BACKUP_KDF.minIterations}`);
  }
  const cipher = isRecord(envelope.cipher) ? envelope.cipher : {};
  if (cipher.name !== BACKUP_CIPHER.name || cipher.keyBits !== BACKUP_CIPHER.keyBits) {
    errors.push('cipher must be AES-GCM with a 256-bit key');
  }
  for (const [label, value, expectedBytes] of [
    ['kdf.salt', kdf.salt, BACKUP_KDF.saltBytes],
    ['cipher.iv', cipher.iv, BACKUP_CIPHER.ivBytes],
  ]) {
    try {
      if (base64ToBytes(value).length !== expectedBytes) errors.push(`${label} must decode to ${expectedBytes} bytes`);
    } catch { errors.push(`${label} must be base64`); }
  }
  try {
    if (base64ToBytes(envelope.ciphertext).length === 0) errors.push('ciphertext is empty');
  } catch { errors.push('ciphertext must be base64'); }
  // Defence in depth: an envelope must never carry the passphrase itself.
  for (const key of Object.keys(envelope)) {
    if (/passphrase|password|secret/i.test(key)) errors.push(`envelope must not contain a ${key} field`);
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Decrypt an envelope. Wrong passphrase and tampered data are reported
 * identically ('decryption_failed') — AES-GCM cannot distinguish them
 * and neither should the UI. Returns parsed `data` for json envelopes.
 */
export async function decryptBackup(envelope, passphrase, {
  crypto: cryptoImpl = globalThis.crypto,
} = {}) {
  if (!isBackupCryptoAvailable(cryptoImpl)) {
    return blocked('webcrypto_unavailable',
      'WebCrypto (crypto.subtle) is unavailable in this runtime, so the backup cannot be decrypted here.');
  }
  const check = validateEncryptedBackupEnvelope(envelope);
  if (!check.ok) return blocked('invalid_envelope', `Invalid encrypted backup: ${check.errors.join('; ')}`);
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    return blocked('passphrase_required', 'Enter the backup passphrase to decrypt. It is never stored.');
  }
  try {
    const saltBytes = base64ToBytes(envelope.kdf.salt);
    const ivBytes = base64ToBytes(envelope.cipher.iv);
    const key = await deriveKey(cryptoImpl, passphrase, saltBytes, envelope.kdf.iterations);
    const plaintextBytes = await cryptoImpl.subtle.decrypt(
      {
        name: 'AES-GCM', iv: ivBytes,
        additionalData: additionalData({
          iterations: envelope.kdf.iterations, salt: envelope.kdf.salt, iv: envelope.cipher.iv,
        }),
      },
      key,
      base64ToBytes(envelope.ciphertext),
    );
    const text = new TextDecoder().decode(plaintextBytes);
    if (envelope.plaintextKind === 'json') {
      try { return { ok: true, plaintext: text, data: JSON.parse(text) }; } catch {
        return blocked('decryption_failed', 'Decryption failed: wrong passphrase or the backup was modified.');
      }
    }
    return { ok: true, plaintext: text, data: null };
  } catch {
    return blocked('decryption_failed', 'Decryption failed: wrong passphrase or the backup was modified.');
  }
}

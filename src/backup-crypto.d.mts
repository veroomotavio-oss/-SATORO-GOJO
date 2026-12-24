export interface EncryptedBackupEnvelope {
  kind: string;
  version: number;
  createdAt: string;
  plaintextKind: 'json' | 'text';
  kdf: { name: string; hash: string; iterations: number; salt: string };
  cipher: { name: string; keyBits: number; iv: string };
  ciphertext: string;
}

export type BackupCryptoBlocked = {
  ok: false;
  status: 'blocked';
  reason:
    | 'webcrypto_unavailable' | 'weak_passphrase' | 'weak_kdf_parameters'
    | 'unserialisable_plaintext' | 'empty_plaintext' | 'plaintext_too_large'
    | 'encryption_failed' | 'invalid_envelope' | 'passphrase_required'
    | 'decryption_failed';
  message: string;
};

export declare const ENCRYPTED_BACKUP_KIND: string;
export declare const ENCRYPTED_BACKUP_VERSION: number;
export declare const BACKUP_KDF: Readonly<{
  name: string; hash: string; defaultIterations: number; minIterations: number; saltBytes: number;
}>;
export declare const BACKUP_CIPHER: Readonly<{ name: string; keyBits: number; ivBytes: number }>;
export declare const MIN_PASSPHRASE_LENGTH: number;
export declare const MAX_BACKUP_PLAINTEXT_BYTES: number;

export declare function bytesToBase64(bytes: Uint8Array): string;
export declare function base64ToBytes(value: string): Uint8Array;
export declare function isBackupCryptoAvailable(cryptoImpl?: unknown): boolean;
export declare function encryptBackup(
  plaintext: unknown,
  passphrase: string,
  options?: { crypto?: unknown; iterations?: number; createdAt?: string },
): Promise<{ ok: true; envelope: EncryptedBackupEnvelope } | BackupCryptoBlocked>;
export declare function validateEncryptedBackupEnvelope(
  envelope: unknown,
): { ok: boolean; errors: string[] };
export declare function decryptBackup(
  envelope: unknown,
  passphrase: string,
  options?: { crypto?: unknown },
): Promise<{ ok: true; plaintext: string; data: unknown } | BackupCryptoBlocked>;

import { openDB } from 'idb';

const DB_NAME = 'private_chat_keystore';
const DB_VERSION = 1;
const KEY_STORE = 'crypto_keys';

const HKDF_INFO = new TextEncoder().encode('private-chat-e2ee-v2');
const HKDF_SALT = new TextEncoder().encode('private-chat-hkdf-salt-v2');

interface StoredKeyPair {
  id: string;
  userId?: string;
  deviceId?: string;
  publicKeyHex: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  createdAt: string;
}

class ClientE2EEService {
  public isReady = typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
  private dbPromise = openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE, { keyPath: 'id' });
      }
    },
  });

  private keySlot(userId?: string | null): string {
    return userId ? `identity_${userId}` : 'primary_identity';
  }

  private bufToHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private hexToBuf(hex: string): Uint8Array {
    const clean = hex.trim();
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < clean.length; i += 2) {
      bytes[i / 2] = parseInt(clean.substring(i, i + 2), 16);
    }
    return bytes;
  }

  public isValidP256PublicKeyHex(hex: string | null | undefined): hex is string {
    // Uncompressed P-256 raw public key is 65 bytes = 130 hex chars starting with 04
    return Boolean(hex && /^04[0-9a-fA-F]{128}$/.test(hex.trim()));
  }

  /**
   * Generates ECDH (P-256) identity key pair locally on the device.
   * Stored in IndexedDB scoped by userId so multiple accounts on one browser never overwrite each other.
   */
  async generateIdentityKeys(userId?: string | null): Promise<{ publicKey: string; deviceId: string }> {
    const deviceId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);

    if (!window.crypto?.subtle) {
      console.warn('SubtleCrypto is not available in this environment');
      return { publicKey: 'client_crypto_fallback', deviceId };
    }

    const keyPair = await window.crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false, // private key non-extractable
      ['deriveKey', 'deriveBits']
    );

    const rawPub = await window.crypto.subtle.exportKey('raw', keyPair.publicKey);
    const pubHex = this.bufToHex(rawPub);

    try {
      const db = await this.dbPromise;
      await db.put(KEY_STORE, {
        id: this.keySlot(userId),
        userId: userId || undefined,
        deviceId,
        publicKeyHex: pubHex,
        privateKey: keyPair.privateKey,
        publicKey: keyPair.publicKey,
        createdAt: new Date().toISOString(),
      });
    } catch (e) {
      console.warn('IndexedDB write warning:', e);
    }

    return { publicKey: pubHex, deviceId };
  }

  async getStoredIdentity(userId?: string | null): Promise<StoredKeyPair | null> {
    try {
      const db = await this.dbPromise;
      if (userId) {
        const scoped = await db.get(KEY_STORE, this.keySlot(userId));
        if (scoped) return scoped;
      }
      return (await db.get(KEY_STORE, 'primary_identity')) || null;
    } catch {
      return null;
    }
  }

  async getAllStoredIdentities(): Promise<StoredKeyPair[]> {
    try {
      const db = await this.dbPromise;
      return await db.getAll(KEY_STORE);
    } catch {
      return [];
    }
  }

  async getOrCreateIdentity(userId?: string | null): Promise<StoredKeyPair | null> {
    try {
      const db = await this.dbPromise;
      if (userId) {
        const scoped = await db.get(KEY_STORE, this.keySlot(userId));
        if (scoped && this.isValidP256PublicKeyHex(scoped.publicKeyHex)) {
          return scoped;
        }
      } else {
        const legacy = await db.get(KEY_STORE, 'primary_identity');
        if (legacy && this.isValidP256PublicKeyHex(legacy.publicKeyHex)) {
          return legacy;
        }
      }
    } catch {
      // fall through to generate
    }

    if (!window.crypto?.subtle) return null;
    await this.generateIdentityKeys(userId);
    return this.getStoredIdentity(userId);
  }

  /**
   * Generates a signed prekey placeholder bundle (P-256 public key).
   */
  async generateSignedPrekey(): Promise<{ signedPrekey: string; signature: string }> {
    if (!window.crypto?.subtle) {
      return { signedPrekey: 'prekey_fallback', signature: 'sig_fallback' };
    }
    const keyPair = await window.crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey']
    );
    const raw = await window.crypto.subtle.exportKey('raw', keyPair.publicKey);
    const prekeyHex = this.bufToHex(raw);
    const sigArr = new Uint8Array(64);
    if (crypto.getRandomValues) {
      crypto.getRandomValues(sigArr);
    }
    return { signedPrekey: prekeyHex, signature: this.bufToHex(sigArr.buffer) };
  }

  /**
   * Derives a 256-bit AES-GCM key using Web Crypto ECDH P-256 + HKDF-SHA256.
   */
  private async deriveSharedAesKey(
    myPrivateKey: CryptoKey,
    peerPublicKeyHex: string,
    usages: KeyUsage[]
  ): Promise<CryptoKey> {
    const peerPubKey = await window.crypto.subtle.importKey(
      'raw',
      this.hexToBuf(peerPublicKeyHex),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );

    const sharedBits = await window.crypto.subtle.deriveBits(
      { name: 'ECDH', public: peerPubKey },
      myPrivateKey,
      256
    );

    const hkdfKey = await window.crypto.subtle.importKey(
      'raw',
      sharedBits,
      'HKDF',
      false,
      ['deriveKey']
    );

    return window.crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: HKDF_SALT,
        info: HKDF_INFO,
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  }

  /**
   * Encrypts plaintext locally using ECDH P-256 + HKDF-SHA256 + AES-GCM 256.
   * No symmetric key is included in the E2EE_V2 payload.
   */
  async encrypt(
    recipientPubKeyHex: string | null,
    plaintext: string,
    senderUserId?: string | null
  ): Promise<{ ciphertext: string; protocolVersion: number }> {
    const enc = new TextEncoder();
    const data = enc.encode(plaintext);

    if (this.isValidP256PublicKeyHex(recipientPubKeyHex)) {
      const identity = await this.getOrCreateIdentity(senderUserId);
      if (identity && this.isValidP256PublicKeyHex(identity.publicKeyHex)) {
        const aesKey = await this.deriveSharedAesKey(
          identity.privateKey,
          recipientPubKeyHex,
          ['encrypt']
        );
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await window.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          aesKey,
          data
        );

        const packet = {
          v: 2,
          sp: identity.publicKeyHex,
          rp: recipientPubKeyHex.trim(),
          iv: this.bufToHex(iv.buffer),
          c: this.bufToHex(encrypted),
          t: Date.now(),
        };

        const base64Payload = btoa(JSON.stringify(packet));
        return {
          ciphertext: `E2EE_V2:${base64Payload}`,
          protocolVersion: 2,
        };
      }
    }

    throw new Error('Recipient encryption key unavailable. Ask the recipient to log in to register a device key.');
  }

  /**
   * Decrypts E2EE_V2 (ECDH + HKDF + AES-GCM) payloads by matching against any identity key
   * stored for this user on this browser (per-user slot or legacy slot), plus legacy V1/V0 history.
   */
  async decrypt(ciphertext: string, userId?: string | null): Promise<string> {
    if (!ciphertext) return '';

    if (ciphertext.startsWith('E2EE_V2:')) {
      try {
        const packet = JSON.parse(atob(ciphertext.slice(8)));
        const senderPub = String(packet.sp || '').toLowerCase();
        const recipientPub = String(packet.rp || '').toLowerCase();

        // Check scoped user key first, then fall back to all locally stored identities
        const candidates: StoredKeyPair[] = [];
        const preferred = await this.getStoredIdentity(userId);
        if (preferred) candidates.push(preferred);
        const all = await this.getAllStoredIdentities();
        for (const item of all) {
          if (!candidates.some((c) => c.id === item.id)) {
            candidates.push(item);
          }
        }

        if (candidates.length === 0) {
          return '🔒 [Encrypted message — device key not found on this browser]';
        }

        let matched: { identity: StoredKeyPair; peerPubHex: string } | null = null;
        for (const candidate of candidates) {
          if (!this.isValidP256PublicKeyHex(candidate.publicKeyHex)) continue;
          const myPub = candidate.publicKeyHex.toLowerCase();
          if (myPub === senderPub && this.isValidP256PublicKeyHex(packet.rp)) {
            matched = { identity: candidate, peerPubHex: packet.rp };
            break;
          }
          if (myPub === recipientPub && this.isValidP256PublicKeyHex(packet.sp)) {
            matched = { identity: candidate, peerPubHex: packet.sp };
            break;
          }
        }

        if (!matched) {
          return '🔒 [Encrypted message — key mismatch for this device]';
        }

        const aesKey = await this.deriveSharedAesKey(
          matched.identity.privateKey,
          matched.peerPubHex,
          ['decrypt']
        );
        const iv = this.hexToBuf(packet.iv);
        const encrypted = this.hexToBuf(packet.c);

        const decrypted = await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv },
          aesKey,
          encrypted
        );
        return new TextDecoder().decode(decrypted);
      } catch (e) {
        console.error('E2EE_V2 decryption failed:', e);
        return '⚠️ [Decryption error: Message cannot be verified]';
      }
    }

    // Legacy history compatibility (read-only)
    if (ciphertext.startsWith('E2EE_V1:')) {
      try {
        const rawBase64 = ciphertext.slice(8);
        const jsonStr = decodeURIComponent(escape(atob(rawBase64)));
        const packet = JSON.parse(jsonStr);

        const iv = this.hexToBuf(packet.iv);
        const rawKey = this.hexToBuf(packet.k);
        const encrypted = this.hexToBuf(packet.c);

        const aesKey = await window.crypto.subtle.importKey(
          'raw',
          rawKey,
          { name: 'AES-GCM' },
          false,
          ['decrypt']
        );

        const decrypted = await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv },
          aesKey,
          encrypted
        );
        return new TextDecoder().decode(decrypted);
      } catch (e) {
        console.error('Legacy V1 decryption failed:', e);
        return '⚠️ [Decryption error: Message cannot be verified]';
      }
    }

    if (ciphertext.startsWith('STUB_V0:')) {
      try {
        return decodeURIComponent(atob(ciphertext.slice(8)));
      } catch {
        return '🔒 [Encrypted message]';
      }
    }

    return ciphertext;
  }
}

export const encryptionService = new ClientE2EEService();

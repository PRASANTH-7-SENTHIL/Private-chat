export type LockType = 'pin' | 'pattern';

export interface ChatLockConfig {
  type: LockType;
  hash: string;
}

function configKey(userId: string): string {
  return `chat_lock_config_${userId}`;
}

function lockedConvsKey(userId: string): string {
  return `chat_locked_convs_${userId}`;
}

export async function hashLockSecret(secret: string): Promise<string> {
  const data = new TextEncoder().encode(`private-chat-lock-v1:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getChatLockConfig(userId?: string | null): ChatLockConfig | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(configKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChatLockConfig;
    if ((parsed.type === 'pin' || parsed.type === 'pattern') && parsed.hash) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveChatLockConfig(
  userId: string,
  type: LockType,
  secret: string
): Promise<ChatLockConfig> {
  const hash = await hashLockSecret(secret);
  const cfg: ChatLockConfig = { type, hash };
  localStorage.setItem(configKey(userId), JSON.stringify(cfg));
  return cfg;
}

export function removeChatLockConfig(userId: string): void {
  localStorage.removeItem(configKey(userId));
  localStorage.removeItem(lockedConvsKey(userId));
}

export async function verifyChatLockSecret(
  userId: string,
  secret: string
): Promise<boolean> {
  const cfg = getChatLockConfig(userId);
  if (!cfg) return false;
  const candidate = await hashLockSecret(secret);
  return candidate === cfg.hash;
}

export function getLockedConvs(userId?: string | null): Record<string, boolean> {
  if (!userId) return {};
  try {
    return JSON.parse(localStorage.getItem(lockedConvsKey(userId)) || '{}');
  } catch {
    return {};
  }
}

export function isConvLocked(userId: string | undefined | null, convId: string): boolean {
  if (!userId) return false;
  if (!getChatLockConfig(userId)) return false;
  return Boolean(getLockedConvs(userId)[convId]);
}

export function setConvLocked(userId: string, convId: string, locked: boolean): void {
  const map = getLockedConvs(userId);
  if (locked) {
    map[convId] = true;
  } else {
    delete map[convId];
  }
  localStorage.setItem(lockedConvsKey(userId), JSON.stringify(map));
}

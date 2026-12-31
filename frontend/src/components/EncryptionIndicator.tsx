import { Lock } from 'lucide-react';

export function EncryptionIndicator({ ready = false }: { ready?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300 font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800"
      title="Client-side Web Crypto ECDH P-256 + HKDF-SHA256 + AES-GCM 256 (no symmetric key in payload). Signal Double Ratchet / independent audit pending."
    >
      <Lock size={12} />
      <span>{ready ? 'ECDH · AES-GCM' : 'TLS'}</span>
    </span>
  );
}

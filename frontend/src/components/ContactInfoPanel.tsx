import { useEffect, useMemo, useState } from 'react';
import {
  X,
  ArrowLeft,
  Copy,
  Check,
  Image as ImageIcon,
  Link as LinkIcon,
  FileText,
  Download,
  HardDrive,
  Bell,
  BellOff,
  Eye,
  Lock,
  Timer,
  ShieldCheck,
  Languages,
  MessageSquareLock,
} from 'lucide-react';
import api from '../services/api';
import { getChatLockConfig, isConvLocked, setConvLocked } from '../utils/chatLock';
import type { Message } from '../types';
import clsx from 'clsx';
import toast from 'react-hot-toast';

export type InfoTab = 'overview' | 'media' | 'links' | 'docs';

interface AttachmentMeta {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

interface Props {
  conversationId: string;
  currentUserId: string;
  loginId: string;
  isOnline: boolean;
  messages: Message[];
  initialTab?: InfoTab;
  muted: boolean;
  translateEnabled?: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onLockChange?: (locked: boolean) => void;
  onTranslateChange?: (enabled: boolean) => void;
}

const ATTACHMENT_PREFIX = '__ATTACHMENT__:';
const URL_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseAttachment(text: string): AttachmentMeta | null {
  if (!text.startsWith(ATTACHMENT_PREFIX)) return null;
  try {
    const parsed = JSON.parse(text.slice(ATTACHMENT_PREFIX.length));
    if (parsed?.id && parsed?.filename && parsed?.content_type) return parsed as AttachmentMeta;
    return null;
  } catch {
    return null;
  }
}

function MediaThumbnail({ meta }: { meta: AttachmentMeta }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    api
      .get(`/attachments/${meta.id}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objUrl = URL.createObjectURL(res.data);
        setUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [meta.id]);

  if (!url) {
    return (
      <div className="aspect-square rounded-xl bg-[var(--color-bg-secondary)] animate-pulse" />
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={meta.filename}
      className="aspect-square rounded-xl overflow-hidden border border-[var(--color-border)] bg-black/10 block hover:opacity-90 transition-opacity"
    >
      <img src={url} alt={meta.filename} className="w-full h-full object-cover" />
    </a>
  );
}

function DocDownloadButton({ meta }: { meta: AttachmentMeta }) {
  const handleDownload = async () => {
    try {
      const res = await api.get(`/attachments/${meta.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = meta.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Failed to download file');
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      className="p-2 rounded-lg text-[var(--color-accent)] hover:bg-[var(--color-bg-secondary)] cursor-pointer flex-shrink-0"
      title={`Download ${meta.filename}`}
    >
      <Download size={16} />
    </button>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={clsx(
        'w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0',
        checked ? 'bg-[var(--color-accent)]' : 'bg-slate-400/40 dark:bg-slate-600'
      )}
    >
      <div
        className={clsx(
          'w-5 h-5 rounded-full bg-white shadow-xs transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0'
        )}
      />
    </button>
  );
}

export function ContactInfoPanel({
  conversationId,
  currentUserId,
  loginId,
  isOnline,
  messages,
  initialTab = 'overview',
  muted,
  translateEnabled = false,
  onToggleMute,
  onClose,
  onLockChange,
  onTranslateChange,
}: Props) {
  const [tab, setTab] = useState<InfoTab>(initialTab);
  const [copied, setCopied] = useState(false);
  const [locked, setLocked] = useState(() => isConvLocked(currentUserId, conversationId));

  const storageKey = `chat_prefs_${conversationId}`;
  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved
        ? JSON.parse(saved)
        : {
            mediaVisibility: true,
            disappearing: 'Off',
            chatLock: false,
            advancedPrivacy: false,
            translateMessages: false,
          };
    } catch {
      return {
        mediaVisibility: true,
        disappearing: 'Off',
        chatLock: false,
        advancedPrivacy: false,
        translateMessages: false,
      };
    }
  });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const updatePref = (patch: Partial<typeof prefs>) => {
    setPrefs((prev: typeof prefs) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const { mediaItems, docItems, linkItems, totalStorage } = useMemo(() => {
    const media: AttachmentMeta[] = [];
    const docs: AttachmentMeta[] = [];
    const links: { url: string; href: string; date: string }[] = [];
    let bytes = 0;

    for (const m of messages) {
      const text = m.decryptedContent || '';
      const att = parseAttachment(text);
      if (att) {
        bytes += att.size_bytes || 0;
        if (att.content_type.startsWith('image/')) {
          media.push(att);
        } else {
          docs.push(att);
        }
        continue;
      }
      for (const match of text.matchAll(URL_REGEX)) {
        const raw = match[0].replace(/[.,!?;:)\]]+$/, '');
        if (!raw) continue;
        links.push({
          url: raw,
          href: /^https?:\/\//i.test(raw) ? raw : `https://${raw}`,
          date: m.created_at || m.createdAt || '',
        });
      }
    }

    return {
      mediaItems: media.reverse(),
      docItems: docs.reverse(),
      linkItems: links.reverse(),
      totalStorage: bytes,
    };
  }, [messages]);

  const handleCopyId = () => {
    navigator.clipboard.writeText(loginId);
    setCopied(true);
    toast.success('Login ID copied!');
    setTimeout(() => setCopied(false), 1800);
  };

  const cycleDisappearing = () => {
    const order = ['Off', '24 hours', '7 days', '90 days'];
    const next = order[(order.indexOf(prefs.disappearing) + 1) % order.length];
    updatePref({ disappearing: next });
    toast.success(`Disappearing messages: ${next}`);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full sm:w-96 bg-[var(--color-bg-primary)] border-l border-[var(--color-border)] shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-card)] flex-shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-[var(--color-bg-secondary)] text-[var(--color-text-primary)] cursor-pointer"
          aria-label="Close contact info"
        >
          <ArrowLeft size={20} className="sm:hidden" />
          <X size={20} className="hidden sm:block" />
        </button>
        <h2 className="font-bold text-sm text-[var(--color-text-primary)]">
          {tab === 'overview' ? 'Contact Info' : 'Media, Links & Docs'}
        </h2>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-[var(--color-border)] bg-[var(--color-bg-card)] text-xs font-semibold flex-shrink-0">
        {(
          [
            { id: 'overview', label: 'Info' },
            { id: 'media', label: `Media (${mediaItems.length})` },
            { id: 'links', label: `Links (${linkItems.length})` },
            { id: 'docs', label: `Docs (${docItems.length})` },
          ] as { id: InfoTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={clsx(
              'py-2.5 border-b-2 transition-colors cursor-pointer truncate px-1',
              tab === t.id
                ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {tab === 'overview' && (
          <div className="divide-y divide-[var(--color-border)]">
            {/* Profile card */}
            <div className="p-6 flex flex-col items-center text-center bg-[var(--color-bg-card)]">
              <div className="relative mb-3">
                <div className="w-24 h-24 rounded-full bg-[var(--color-accent)] text-white flex items-center justify-center font-black text-4xl shadow-md select-none">
                  {loginId[0]?.toUpperCase() ?? '?'}
                </div>
                <span
                  className={clsx(
                    'absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-[var(--color-bg-card)]',
                    isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                  )}
                />
              </div>
              <div className="text-lg font-black text-[var(--color-text-primary)]">{loginId}</div>
              <div className={clsx('text-xs font-medium mt-0.5', isOnline ? 'text-emerald-500' : 'text-[var(--color-text-secondary)]')}>
                {isOnline ? 'Active now' : 'Offline'}
              </div>

              <button
                type="button"
                onClick={handleCopyId}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] text-xs font-semibold text-[var(--color-text-primary)] hover:border-[var(--color-accent)] transition-colors cursor-pointer"
              >
                {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{copied ? 'ID Copied' : `Copy ID: ${loginId}`}</span>
              </button>
            </div>

            {/* Recent Media preview strip */}
            {mediaItems.length > 0 && (
              <div className="p-4 space-y-2.5 bg-[var(--color-bg-card)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--color-text-secondary)]">
                    Media, links, and docs
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('media')}
                    className="font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
                  >
                    {mediaItems.length + linkItems.length + docItems.length} &rsaquo;
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {mediaItems.slice(0, 4).map((m) => (
                    <MediaThumbnail key={m.id} meta={m} />
                  ))}
                </div>
              </div>
            )}

            {/* Settings list matching user's 3rd screenshot */}
            <div className="py-2 bg-[var(--color-bg-card)]">
              <div className="flex items-center gap-4 px-5 py-3">
                <HardDrive size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Manage storage</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">{formatBytes(totalStorage)}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleMute}
                className="w-full flex items-center gap-4 px-5 py-3 hover:bg-[var(--color-bg-secondary)] transition-colors text-left cursor-pointer"
              >
                {muted ? (
                  <BellOff size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                ) : (
                  <Bell size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Notifications</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">{muted ? 'Muted' : 'On'}</div>
                </div>
              </button>

              <div className="flex items-center gap-4 px-5 py-3">
                <Eye size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Media visibility</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    {prefs.mediaVisibility ? 'Shown in chat media gallery' : 'Hidden'}
                  </div>
                </div>
                <Toggle
                  checked={prefs.mediaVisibility}
                  onChange={() => updatePref({ mediaVisibility: !prefs.mediaVisibility })}
                />
              </div>

              <div className="flex items-center gap-4 px-5 py-3">
                <Lock size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Encryption</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    Messages are encrypted with ECDH P-256 + HKDF-SHA256 + AES-GCM 256.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={cycleDisappearing}
                className="w-full flex items-center gap-4 px-5 py-3 hover:bg-[var(--color-bg-secondary)] transition-colors text-left cursor-pointer"
              >
                <Timer size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Disappearing messages</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">{prefs.disappearing}</div>
                </div>
              </button>

              <div className="flex items-center gap-4 px-5 py-3">
                <MessageSquareLock size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Chat lock</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    Lock and hide this chat on this device.
                  </div>
                </div>
                <Toggle
                  checked={locked}
                  onChange={() => {
                    const cfg = getChatLockConfig(currentUserId);
                    if (!cfg) {
                      toast.error('Please set up a Pattern or PIN in your Profile page first.');
                      return;
                    }
                    const next = !locked;
                    setConvLocked(currentUserId, conversationId, next);
                    setLocked(next);
                    onLockChange?.(next);
                    toast.success(next ? 'Chat locked' : 'Chat unlocked');
                  }}
                />
              </div>

              <div className="flex items-center gap-4 px-5 py-3">
                <ShieldCheck size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Advanced chat privacy</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    {prefs.advancedPrivacy ? 'On' : 'Off'}
                  </div>
                </div>
                <Toggle
                  checked={prefs.advancedPrivacy}
                  onChange={() => updatePref({ advancedPrivacy: !prefs.advancedPrivacy })}
                />
              </div>

              <div className="flex items-center gap-4 px-5 py-3">
                <Languages size={19} className="text-[var(--color-text-secondary)] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">Translate messages</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    {translateEnabled ? 'Tamil (தமிழ்) · On' : 'Off'}
                  </div>
                </div>
                <Toggle
                  checked={translateEnabled}
                  onChange={() => {
                    const next = !translateEnabled;
                    updatePref({ translateMessages: next });
                    onTranslateChange?.(next);
                    toast.success(next ? 'Translating chat to Tamil' : 'Translation turned off');
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="p-4">
            {mediaItems.length === 0 ? (
              <div className="py-16 text-center text-xs text-[var(--color-text-secondary)] space-y-2">
                <ImageIcon size={28} className="mx-auto opacity-40" />
                <p>No media photos sent yet.</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {mediaItems.map((m) => (
                  <MediaThumbnail key={m.id} meta={m} />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'links' && (
          <div className="p-3 space-y-2">
            {linkItems.length === 0 ? (
              <div className="py-16 text-center text-xs text-[var(--color-text-secondary)] space-y-2">
                <LinkIcon size={28} className="mx-auto opacity-40" />
                <p>No links shared yet.</p>
              </div>
            ) : (
              linkItems.map((item, idx) => (
                <a
                  key={`${item.href}-${idx}`}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] hover:border-[var(--color-accent)] transition-colors"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center flex-shrink-0">
                    <LinkIcon size={16} />
                  </div>
                  <span className="text-xs text-[var(--color-accent)] underline truncate flex-1">
                    {item.url}
                  </span>
                </a>
              ))
            )}
          </div>
        )}

        {tab === 'docs' && (
          <div className="p-3 space-y-2">
            {docItems.length === 0 ? (
              <div className="py-16 text-center text-xs text-[var(--color-text-secondary)] space-y-2">
                <FileText size={28} className="mx-auto opacity-40" />
                <p>No documents sent yet.</p>
              </div>
            ) : (
              docItems.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)]"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center flex-shrink-0">
                    <FileText size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-[var(--color-text-primary)] truncate">
                      {doc.filename}
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)]">
                      {formatBytes(doc.size_bytes)}
                    </div>
                  </div>
                  <DocDownloadButton meta={doc} />
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

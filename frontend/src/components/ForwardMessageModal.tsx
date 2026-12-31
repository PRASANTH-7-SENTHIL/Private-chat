import { useState } from 'react';
import { X, Forward, Search, Loader2 } from 'lucide-react';
import type { Conversation, Message } from '../types';

interface Props {
  message: Message;
  conversations: Conversation[];
  currentUserId: string;
  sending?: boolean;
  onClose: () => void;
  onConfirm: (conversationId: string) => void;
}

function getPreview(text: string): string {
  if (text.startsWith('__ATTACHMENT__:')) {
    try {
      const meta = JSON.parse(text.slice('__ATTACHMENT__:'.length));
      if (meta?.content_type?.startsWith('image/')) return `Image: ${meta.filename}`;
      return `File: ${meta.filename}`;
    } catch {
      return 'Attachment';
    }
  }
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

export function ForwardMessageModal({
  message,
  conversations,
  currentUserId,
  sending = false,
  onClose,
  onConfirm,
}: Props) {
  const [query, setQuery] = useState('');
  const preview = getPreview(message.decryptedContent || '');

  const filtered = conversations.filter((conv) => {
    const peer = conv.members.find((m) => m.user_id !== currentUserId);
    if (!peer) return false;
    return peer.login_id.toLowerCase().includes(query.trim().toLowerCase());
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--color-text-primary)]">
            <Forward size={17} className="text-[var(--color-accent)]" />
            <span>Forward Message</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="rounded-xl bg-[var(--color-bg-secondary)] border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-secondary)] truncate">
            {preview}
          </div>

          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              className="w-full rounded-xl bg-[var(--color-bg-secondary)] border border-[var(--color-border)] pl-9 pr-3 py-2 text-xs outline-none focus:border-[var(--color-accent)] text-[var(--color-text-primary)]"
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1">
            {filtered.length === 0 ? (
              <div className="text-center text-xs text-[var(--color-text-secondary)] py-6">
                No conversations found
              </div>
            ) : (
              filtered.map((conv) => {
                const peer = conv.members.find((m) => m.user_id !== currentUserId);
                if (!peer) return null;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    disabled={sending}
                    onClick={() => onConfirm(conv.id)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--color-bg-secondary)] transition-colors text-left cursor-pointer disabled:opacity-50"
                  >
                    <div className="w-9 h-9 rounded-full bg-[var(--color-accent)] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                      {peer.login_id[0]?.toUpperCase() ?? '?'}
                    </div>
                    <span className="flex-1 text-sm font-medium text-[var(--color-text-primary)] truncate">
                      {peer.login_id}
                    </span>
                    {sending ? (
                      <Loader2 size={15} className="animate-spin text-[var(--color-accent)]" />
                    ) : (
                      <span className="text-xs font-semibold text-[var(--color-accent)]">Send</span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

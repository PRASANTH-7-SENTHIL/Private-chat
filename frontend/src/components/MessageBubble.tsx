import { useEffect, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { FileText, Download, Loader2, Forward } from 'lucide-react';
import { DeliveryStatus } from './DeliveryStatus';
import api, { translateApi } from '../services/api';
import type { Message } from '../types';
import clsx from 'clsx';

interface Props {
  message: Message;
  isMine: boolean;
  translateToTamil?: boolean;
  onForward?: (message: Message) => void;
}

interface AttachmentMeta {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

const ATTACHMENT_PREFIX = '__ATTACHMENT__:';
const URL_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseAttachment(text: string): AttachmentMeta | null {
  if (!text.startsWith(ATTACHMENT_PREFIX)) return null;
  try {
    const parsed = JSON.parse(text.slice(ATTACHMENT_PREFIX.length));
    if (parsed?.id && parsed?.filename && parsed?.content_type) {
      return parsed as AttachmentMeta;
    }
    return null;
  } catch {
    return null;
  }
}

function renderMessageWithLinks(text: string, isMine: boolean): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_REGEX)) {
    const rawMatch = match[0];
    const startIndex = match.index ?? 0;

    if (startIndex > lastIndex) {
      parts.push(text.slice(lastIndex, startIndex));
    }

    const trailingMatch = rawMatch.match(/[.,!?;:)\]]+$/);
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const urlText = trailing ? rawMatch.slice(0, -trailing.length) : rawMatch;

    if (urlText) {
      const href = /^https?:\/\//i.test(urlText) ? urlText : `https://${urlText}`;
      parts.push(
        <a
          key={`${startIndex}-${urlText}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={clsx(
            'underline underline-offset-2 break-all transition-opacity hover:opacity-80',
            isMine ? 'text-white decoration-white/80' : 'text-[var(--color-accent)]'
          )}
        >
          {urlText}
        </a>
      );
    }

    if (trailing) {
      parts.push(trailing);
    }

    lastIndex = startIndex + rawMatch.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}

function AttachmentView({ meta, isMine }: { meta: AttachmentMeta; isMine: boolean }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const isImage = meta.content_type.startsWith('image/');

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    api
      .get(`/attachments/${meta.id}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(res.data);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [meta.id]);

  if (isImage) {
    if (loading) {
      return (
        <div className="flex items-center gap-2 py-6 px-8 text-xs opacity-80">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading image…</span>
        </div>
      );
    }
    if (failed || !objectUrl) {
      return <span className="text-xs opacity-80">⚠️ Failed to load image ({meta.filename})</span>;
    }
    return (
      <div className="space-y-1.5">
        <a href={objectUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl">
          <img
            src={objectUrl}
            alt={meta.filename}
            className="max-h-72 w-auto rounded-xl object-contain bg-black/10"
          />
        </a>
        <div className="flex items-center justify-between gap-2 text-[11px] opacity-85">
          <span className="truncate max-w-[180px]">{meta.filename}</span>
          <a
            href={objectUrl}
            download={meta.filename}
            className="inline-flex items-center gap-1 underline hover:opacity-80 flex-shrink-0"
          >
            <Download size={12} />
            Save
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        'flex items-center gap-3 rounded-xl px-3 py-2.5 min-w-[200px]',
        isMine ? 'bg-white/15' : 'bg-[var(--color-bg-primary)] border border-[var(--color-border)]'
      )}
    >
      <div
        className={clsx(
          'flex h-9 w-9 items-center justify-center rounded-lg flex-shrink-0',
          isMine ? 'bg-white/20 text-white' : 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
        )}
      >
        <FileText size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold truncate">{meta.filename}</div>
        <div className={clsx('text-[10.5px]', isMine ? 'text-white/75' : 'text-[var(--color-text-secondary)]')}>
          {formatBytes(meta.size_bytes)}
        </div>
      </div>
      {objectUrl && (
        <a
          href={objectUrl}
          download={meta.filename}
          className={clsx(
            'p-2 rounded-lg transition-colors flex-shrink-0',
            isMine ? 'hover:bg-white/20 text-white' : 'hover:bg-[var(--color-bg-secondary)] text-[var(--color-accent)]'
          )}
          title={`Download ${meta.filename}`}
          aria-label={`Download ${meta.filename}`}
        >
          <Download size={16} />
        </a>
      )}
    </div>
  );
}

const clientTranslationCache = new Map<string, string>();

export function MessageBubble({ message, isMine, translateToTamil = false, onForward }: Props) {
  const text = message.decryptedContent ?? '🔒 (encrypted)';
  const attachment = parseAttachment(text);
  const isAttachment = Boolean(attachment);
  const [translatedText, setTranslatedText] = useState<string | null>(() => {
    if (!translateToTamil || isAttachment) return null;
    return clientTranslationCache.get(text) ?? null;
  });
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    if (!translateToTamil || isAttachment || !text.trim() || text.startsWith('🔒') || text.startsWith('⚠️')) {
      setTranslatedText(null);
      setTranslating(false);
      return;
    }

    const cached = clientTranslationCache.get(text);
    if (cached) {
      setTranslatedText(cached);
      setTranslating(false);
      return;
    }

    let active = true;
    setTranslating(true);
    translateApi
      .translate(text, 'ta')
      .then((res) => {
        if (!active) return;
        const result = res.data?.translated || text;
        clientTranslationCache.set(text, result);
        setTranslatedText(result);
      })
      .catch(() => {
        if (active) setTranslatedText(null);
      })
      .finally(() => {
        if (active) setTranslating(false);
      });

    return () => {
      active = false;
    };
  }, [translateToTamil, text, isAttachment]);

  const displayedText = translateToTamil && translatedText ? translatedText : text;
  const dateStr = message.created_at || message.createdAt || new Date().toISOString();
  let time = '';
  try {
    time = format(new Date(dateStr), 'HH:mm');
  } catch {
    time = '';
  }

  const forwardBtn = onForward && (
    <button
      type="button"
      onClick={() => onForward(message)}
      title="Forward message"
      aria-label="Forward message"
      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity p-1.5 rounded-full text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:bg-[var(--color-bg-secondary)] cursor-pointer self-center flex-shrink-0"
    >
      <Forward size={14} />
    </button>
  );

  return (
    <div className={clsx('group flex items-center gap-1.5 w-full mb-2', isMine ? 'justify-end' : 'justify-start')}>
      {isMine && forwardBtn}
      <div
        className={clsx(
          'max-w-[85%] sm:max-w-[75%] md:max-w-[70%] rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-sm shadow-2xs transition-all relative break-words',
          isMine
            ? 'rounded-br-xs bg-[var(--color-bubble-sent)] text-white shadow-sm'
            : 'rounded-bl-xs bg-[var(--color-bubble-received)] text-[var(--color-text-primary)] border border-[var(--color-border)]'
        )}
      >
        {attachment ? (
          <AttachmentView meta={attachment} isMine={isMine} />
        ) : (
          <p className="whitespace-pre-wrap leading-relaxed select-text text-[13.5px] sm:text-sm">
            {renderMessageWithLinks(displayedText, isMine)}
          </p>
        )}
        <div className={clsx('flex items-center gap-1 mt-1 select-none', isMine ? 'justify-end' : 'justify-start')}>
          {translateToTamil && !attachment && (
            <span className={clsx('text-[10px] mr-1', isMine ? 'text-white/70' : 'text-[var(--color-text-secondary)]')}>
              {translating ? 'Translating…' : translatedText ? 'தமிழ்' : ''}
            </span>
          )}
          <span className={clsx('text-[10.5px]', isMine ? 'text-white/80' : 'text-[var(--color-text-secondary)]')}>
            {time}
          </span>
          {isMine && <DeliveryStatus status={message.status} />}
        </div>
      </div>
      {!isMine && forwardBtn}
    </div>
  );
}

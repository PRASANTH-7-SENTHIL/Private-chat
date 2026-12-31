import { useState, useRef, type KeyboardEvent, type ClipboardEvent, type ChangeEvent } from 'react';
import { Send, Paperclip, Loader2 } from 'lucide-react';

interface Props {
  onSend: (text: string) => void;
  onSendFile?: (file: File) => void | Promise<void>;
  disabled?: boolean;
  uploading?: boolean;
  hasWallpaper?: boolean;
  onTypingChange?: (typing: boolean) => void;
}

export function MessageComposer({
  onSend,
  onSendFile,
  disabled,
  uploading = false,
  hasWallpaper = false,
  onTypingChange,
}: Props) {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);

  const stopTyping = () => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange?.(false);
    }
  };

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    stopTyping();
    onSend(trimmed);
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 768) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onSendFile) {
      void onSendFile(file);
    }
    e.target.value = '';
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onSendFile || disabled || uploading) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = blob.type.split('/')[1] || 'png';
          const screenshotFile = new File([blob], `screenshot_${Date.now()}.${ext}`, { type: blob.type });
          void onSendFile(screenshotFile);
          return;
        }
      }
    }
  };

  return (
    <div
      className={
        hasWallpaper
          ? 'px-3 sm:px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex-shrink-0 z-20 bg-transparent'
          : 'border-t border-[var(--color-border)] bg-[var(--color-bg-primary)] px-3 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex-shrink-0 z-20'
      }
    >
      <div className="flex items-end gap-2">
        <div
          className={
            hasWallpaper
              ? 'flex-1 flex items-end gap-1.5 rounded-full px-2 py-1 bg-[#141d24]/85 backdrop-blur-md border border-white/15 shadow-lg focus-within:border-[var(--color-accent)] transition-all'
              : 'flex-1 flex items-end gap-1.5 bg-[var(--color-bg-secondary)] rounded-2xl p-1.5 sm:p-2 border border-[var(--color-border)] focus-within:border-[var(--color-accent)] transition-all shadow-2xs'
          }
        >
          {onSendFile && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,.csv,.json,.zip,.doc,.docx,.xlsx,audio/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || uploading}
                title="Attach image or file (or paste a screenshot with Ctrl+V)"
                aria-label="Attach file"
                className={`min-w-[38px] min-h-[38px] rounded-full disabled:opacity-40 transition-colors cursor-pointer flex items-center justify-center flex-shrink-0 ${
                  hasWallpaper
                    ? 'text-white/75 hover:text-white hover:bg-white/10'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:bg-[var(--color-bg-card)]'
                }`}
              >
                {uploading ? <Loader2 size={18} className="animate-spin" /> : <Paperclip size={18} />}
              </button>
            </>
          )}

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => {
              const val = e.target.value;
              setText(val);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              if (onTypingChange) {
                if (val.trim()) {
                  if (!isTypingRef.current) {
                    isTypingRef.current = true;
                    onTypingChange(true);
                  }
                  if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                  typingTimeoutRef.current = setTimeout(stopTyping, 2000);
                } else {
                  stopTyping();
                }
              }
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Message or paste screenshot…"
            rows={1}
            disabled={disabled}
            className={`flex-1 bg-transparent resize-none outline-none text-sm px-2 py-2 max-h-32 leading-relaxed ${
              hasWallpaper
                ? 'text-white placeholder:text-white/60'
                : 'text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]'
            }`}
            aria-label="Message input"
          />
        </div>

        <button
          onClick={handleSend}
          disabled={!text.trim() || disabled}
          className={`min-w-[44px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] bg-[var(--color-accent)] text-white disabled:opacity-45 hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-md flex items-center justify-center flex-shrink-0 touch-manipulation ${
            hasWallpaper ? 'rounded-full' : 'rounded-xl'
          }`}
          aria-label="Send message"
        >
          <Send size={18} className="translate-x-0.5" />
        </button>
      </div>
    </div>
  );
}

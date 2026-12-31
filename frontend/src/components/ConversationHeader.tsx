import { useRef, useState } from 'react';
import {
  ArrowLeft,
  MoreVertical,
  User,
  Search,
  Image as ImageIcon,
  Bell,
  BellOff,
  Palette,
  X,
} from 'lucide-react';
import { EncryptionIndicator } from './EncryptionIndicator';
import { useClickOutside } from '../hooks/useClickOutside';
import type { InfoTab } from './ContactInfoPanel';

export const CHAT_THEMES = [
  { id: 'blue', label: 'Blue', color: '#1579e6' },
  { id: 'ocean', label: 'Ocean', color: '#0891b2' },
  { id: 'indigo', label: 'Indigo', color: '#6366f1' },
  { id: 'emerald', label: 'Emerald', color: '#059669' },
  { id: 'rose', label: 'Rose', color: '#e11d48' },
];

export const CHAT_WALLPAPERS = Array.from({ length: 10 }, (_, idx) => ({
  id: `wallpaper-${idx + 1}`,
  label: `Theme ${idx + 1}`,
  url: `/wallpapers/wallpaper-${idx + 1}.jpeg`,
}));

interface Props {
  loginId: string;
  isOnline: boolean;
  isTyping?: boolean;
  encryptionReady?: boolean;
  muted?: boolean;
  chatTheme?: string;
  searchOpen?: boolean;
  searchQuery?: string;
  onSearchOpenChange?: (open: boolean) => void;
  onSearchQueryChange?: (q: string) => void;
  onToggleMute?: () => void;
  onOpenThemeSelector?: () => void;
  onOpenInfo?: (tab?: InfoTab) => void;
  onBack?: () => void;
}

export function ConversationHeader({
  loginId,
  isOnline,
  isTyping = false,
  encryptionReady = true,
  muted = false,
  chatTheme = '#1579e6',
  searchOpen = false,
  searchQuery = '',
  onSearchOpenChange,
  onSearchQueryChange,
  onToggleMute,
  onOpenThemeSelector,
  onOpenInfo,
  onBack,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, () => {
    setMenuOpen(false);
  });

  return (
    <div className="border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]/95 backdrop-blur-md sticky top-0 z-20 flex-shrink-0 safe-top">
      <div className="flex items-center gap-2.5 sm:gap-3.5 px-3 sm:px-4 py-2.5 sm:py-3">
        {onBack && (
          <button
            onClick={onBack}
            className="p-2 -ml-1 rounded-xl hover:bg-[var(--color-bg-secondary)] active:bg-[var(--color-bg-secondary)] text-[var(--color-text-primary)] md:hidden cursor-pointer touch-manipulation min-w-[40px] min-h-[40px] flex items-center justify-center transition-colors"
            aria-label="Back to conversations list"
          >
            <ArrowLeft size={22} />
          </button>
        )}

        {/* Recipient Avatar & Info — click opens Contact Info */}
        <button
          type="button"
          onClick={() => onOpenInfo?.('overview')}
          className="flex items-center gap-2.5 sm:gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="relative flex-shrink-0">
            <div
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full text-white flex items-center justify-center font-bold text-base shadow-xs select-none"
              style={{ backgroundColor: chatTheme }}
            >
              {loginId[0]?.toUpperCase() ?? '?'}
            </div>
            <div
              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--color-bg-primary)] ${
                isOnline ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
              title={isOnline ? 'Online' : 'Offline'}
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-bold text-sm sm:text-base text-[var(--color-text-primary)] truncate tracking-tight">
                {loginId}
              </span>
              {muted && (
                <BellOff size={13} className="text-[var(--color-text-secondary)] flex-shrink-0" />
              )}
              <EncryptionIndicator ready={encryptionReady} />
            </div>
            <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--color-text-secondary)] font-medium">
              {isTyping ? (
                <span className="font-semibold" style={{ color: chatTheme }}>typing…</span>
              ) : isOnline ? (
                <span className="text-emerald-500 font-semibold">Active now</span>
              ) : (
                <span>Offline</span>
              )}
            </div>
          </div>
        </button>

        {/* 3-dot Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="p-2 rounded-xl text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] active:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer"
            aria-label="Conversation options"
          >
            <MoreVertical size={18} />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-2xl py-1.5 z-40 text-xs font-medium text-[var(--color-text-primary)]">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenInfo?.('overview');
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer text-left"
              >
                <User size={15} className="text-[var(--color-text-secondary)]" />
                <span>View person ID</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSearchOpenChange?.(true);
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer text-left"
              >
                <Search size={15} className="text-[var(--color-text-secondary)]" />
                <span>Search</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenInfo?.('media');
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer text-left"
              >
                <ImageIcon size={15} className="text-[var(--color-text-secondary)]" />
                <span>Media, links, and docs</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleMute?.();
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer text-left"
              >
                {muted ? (
                  <Bell size={15} className="text-[var(--color-text-secondary)]" />
                ) : (
                  <BellOff size={15} className="text-[var(--color-text-secondary)]" />
                )}
                <span>{muted ? 'Unmute notifications' : 'Mute notifications'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenThemeSelector?.();
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--color-bg-secondary)] transition-colors cursor-pointer text-left"
              >
                <Palette size={15} className="text-[var(--color-text-secondary)]" />
                <span className="flex-1">Chat theme</span>
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/40"
                  style={{ backgroundColor: chatTheme }}
                />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Message Search Bar */}
      {searchOpen && (
        <div className="flex items-center gap-2 px-3 sm:px-4 pb-2.5">
          <div className="flex-1 relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]"
            />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => onSearchQueryChange?.(e.target.value)}
              placeholder="Search messages in this chat…"
              className="w-full rounded-xl bg-[var(--color-bg-secondary)] border border-[var(--color-border)] pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[var(--color-accent)] text-[var(--color-text-primary)]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onSearchQueryChange?.('');
              onSearchOpenChange?.(false);
            }}
            className="p-1.5 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
            aria-label="Close search"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

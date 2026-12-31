import { useState } from 'react';
import { X, Check, CheckCheck, Palette } from 'lucide-react';
import { CHAT_THEMES, CHAT_WALLPAPERS } from './ConversationHeader';

interface Props {
  peerLoginId: string;
  initialColor: string;
  initialWallpaper: string | null;
  onClose: () => void;
  onApply: (color: string, wallpaper: string | null) => void;
}

export function ThemeSelectorModal({
  peerLoginId,
  initialColor,
  initialWallpaper,
  onClose,
  onApply,
}: Props) {
  const [color, setColor] = useState(initialColor);
  const [wallpaper, setWallpaper] = useState<string | null>(initialWallpaper);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-lg sm:rounded-3xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--color-border)] flex-shrink-0">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--color-text-primary)]">
            <Palette size={18} style={{ color }} />
            <span>Chat Theme &amp; Wallpaper</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Live Example Chat Preview */}
          <div className="rounded-2xl overflow-hidden border border-[var(--color-border)] shadow-sm">
            {/* Fake header */}
            <div className="flex items-center gap-2.5 px-3.5 py-2 bg-[var(--color-bg-primary)]/95 border-b border-[var(--color-border)]">
              <div
                className="w-7 h-7 rounded-full text-white flex items-center justify-center font-bold text-xs flex-shrink-0"
                style={{ backgroundColor: color }}
              >
                {peerLoginId[0]?.toUpperCase() ?? 'K'}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                  {peerLoginId}
                </div>
                <div className="text-[10px] text-emerald-500 font-medium">Preview chat</div>
              </div>
            </div>

            {/* Preview messages area */}
            <div
              className="p-4 space-y-2.5 min-h-[190px] flex flex-col justify-center bg-[var(--color-bg-secondary)]/50 transition-all"
              style={
                wallpaper
                  ? {
                      backgroundImage: `linear-gradient(rgba(6, 16, 33, 0.42), rgba(6, 16, 33, 0.42)), url(${wallpaper})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : undefined
              }
            >
              <div className="self-start max-w-[80%] rounded-2xl rounded-bl-xs px-3.5 py-2 text-xs bg-[var(--color-bubble-received)] text-[var(--color-text-primary)] border border-[var(--color-border)] shadow-sm">
                <p>Hey! How does this theme look?</p>
                <span className="block text-[10px] text-[var(--color-text-secondary)] mt-0.5">12:51</span>
              </div>

              <div
                className="self-end max-w-[80%] rounded-2xl rounded-br-xs px-3.5 py-2 text-xs text-white shadow-sm"
                style={{ backgroundColor: color }}
              >
                <p>Looks amazing! Applying it for both of us.</p>
                <div className="flex items-center justify-end gap-1 text-[10px] text-white/80 mt-0.5">
                  <span>12:52</span>
                  <CheckCheck size={12} />
                </div>
              </div>
            </div>
          </div>

          {/* Bubble Color Picker */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[var(--color-text-primary)]">Bubble Accent Color</div>
            <div className="flex items-center gap-3">
              {CHAT_THEMES.map((t) => {
                const selected = color === t.color;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={t.label}
                    onClick={() => setColor(t.color)}
                    className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-110 shadow-xs"
                    style={{
                      backgroundColor: t.color,
                      boxShadow: selected ? `0 0 0 2px var(--color-bg-card), 0 0 0 4px ${t.color}` : undefined,
                    }}
                  >
                    {selected && <Check size={16} className="text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wallpaper Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--color-text-primary)]">Chat Wallpaper</span>
              <button
                type="button"
                onClick={() => setWallpaper(null)}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color }}
              >
                Use Default
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {CHAT_WALLPAPERS.map((wp) => {
                const selected = wallpaper === wp.url;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => setWallpaper(wp.url)}
                    className="relative aspect-[3/4] rounded-xl overflow-hidden border-2 transition-all cursor-pointer group"
                    style={{
                      borderColor: selected ? color : 'var(--color-border)',
                    }}
                  >
                    <img
                      src={wp.url}
                      alt={wp.label}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    {selected && (
                      <div
                        className="absolute top-1 right-1 w-5 h-5 rounded-full text-white flex items-center justify-center shadow-sm"
                        style={{ backgroundColor: color }}
                      >
                        <Check size={12} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[var(--color-border)] bg-[var(--color-bg-card)] flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(color, wallpaper)}
            className="px-5 py-2 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
            style={{ backgroundColor: color }}
          >
            Apply for Both
          </button>
        </div>
      </div>
    </div>
  );
}

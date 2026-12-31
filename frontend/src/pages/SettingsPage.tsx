import { useState } from 'react';
import { Navbar } from '../components/Navbar';
import { useThemeStore } from '../store/themeStore';
import { useAuthStore } from '../store/authStore';
import { authApi } from '../services/api';
import { Sun, Moon, ArrowLeft, LogOut, Check } from 'lucide-react';
import { CHAT_WALLPAPERS } from '../components/ConversationHeader';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

export function SettingsPage() {
  const { mode, setMode } = useThemeStore();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const navigate = useNavigate();
  const [revoking, setRevoking] = useState(false);
  const [defaultWallpaper, setDefaultWallpaper] = useState<string | null>(() => {
    try {
      return localStorage.getItem('chat_default_wallpaper') || null;
    } catch {
      return null;
    }
  });

  const handleSelectDefaultWallpaper = (url: string | null) => {
    setDefaultWallpaper(url);
    try {
      if (url) {
        localStorage.setItem('chat_default_wallpaper', url);
      } else {
        localStorage.removeItem('chat_default_wallpaper');
      }
    } catch {}
    toast.success(url ? 'Default chat wallpaper saved!' : 'Default wallpaper cleared.');
  };

  const handleLogoutAll = async () => {
    setRevoking(true);
    try {
      await authApi.logoutAll();
      clearAuth();
      toast.success('Signed out of all devices.');
      navigate('/login');
    } catch {
      toast.error('Could not revoke all sessions. Please try again.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-bg-primary)] flex flex-col">
      <Navbar />
      <div className="max-w-xl mx-auto px-4 py-10 w-full flex-1">
        <button
          onClick={() => navigate('/dashboard')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] mb-6 transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </button>

        <h1 className="text-2xl font-black text-[var(--color-text-primary)] mb-6">Settings</h1>

        <div className="rounded-3xl border border-[var(--color-border)] p-6 bg-[var(--color-bg-card)] shadow-xs space-y-6">
          <div>
            <h2 className="text-sm font-bold text-[var(--color-text-primary)] mb-1">Theme & Appearance</h2>
            <p className="text-xs text-[var(--color-text-secondary)] mb-4">
              Select your preferred visual style. Settings are automatically saved.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setMode('light')}
                className={`flex items-center justify-center gap-2 p-4 rounded-2xl border text-xs font-bold transition-all cursor-pointer ${
                  mode === 'light'
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-accent)] shadow-xs'
                    : 'border-[var(--color-border)] hover:bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)]'
                }`}
              >
                <Sun size={18} />
                <span>Light Theme</span>
              </button>

              <button
                onClick={() => setMode('dark')}
                className={`flex items-center justify-center gap-2 p-4 rounded-2xl border text-xs font-bold transition-all cursor-pointer ${
                  mode === 'dark'
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-accent)] shadow-xs'
                    : 'border-[var(--color-border)] hover:bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)]'
                }`}
              >
                <Moon size={18} />
                <span>Dark Theme</span>
              </button>
            </div>
          </div>

          <div className="border-t border-[var(--color-border)] pt-5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Chat Wallpaper Theme</h2>
              {defaultWallpaper && (
                <button
                  type="button"
                  onClick={() => handleSelectDefaultWallpaper(null)}
                  className="text-xs font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] mb-4">
              Choose a default background wallpaper for your chats. You can also customize per-chat wallpapers from the 3-dot menu.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {CHAT_WALLPAPERS.map((wp) => {
                const selected = defaultWallpaper === wp.url;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => handleSelectDefaultWallpaper(wp.url)}
                    className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 transition-all cursor-pointer group ${
                      selected
                        ? 'border-[var(--color-accent)] shadow-md'
                        : 'border-[var(--color-border)] hover:border-[var(--color-accent)]/60'
                    }`}
                  >
                    <img
                      src={wp.url}
                      alt={wp.label}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    {selected && (
                      <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--color-accent)] text-white flex items-center justify-center shadow-sm">
                        <Check size={12} />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1 text-[10px] font-semibold text-white">
                      {wp.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--color-border)] pt-5">
            <h2 className="text-sm font-bold text-[var(--color-text-primary)] mb-1">Active Sessions</h2>
            <p className="text-xs text-[var(--color-text-secondary)] mb-3">
              Revoke all refresh sessions across every browser and device signed in to your account.
            </p>
            <button
              onClick={handleLogoutAll}
              disabled={revoking}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LogOut size={14} />
              <span>{revoking ? 'Revoking sessions…' : 'Sign out of all devices'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

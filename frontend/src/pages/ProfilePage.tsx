import { Navbar } from '../components/Navbar';
import { useAuthStore } from '../store/authStore';
import { usersApi } from '../services/api';
import { ArrowLeft, Copy, Check, ShieldCheck, Save, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useState, type FormEvent } from 'react';
import { ChatLockModal } from '../components/ChatLockModal';
import { getChatLockConfig, removeChatLockConfig, type ChatLockConfig } from '../utils/chatLock';
import toast from 'react-hot-toast';

export function ProfilePage() {
  const { user, setUser } = useAuthStore();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [username, setUsername] = useState(user?.username || '');
  const [saving, setSaving] = useState(false);
  const [lockConfig, setLockConfig] = useState<ChatLockConfig | null>(() => getChatLockConfig(user?.id));
  const [showLockModal, setShowLockModal] = useState(false);

  const loginId = user?.login_id || user?.loginId || '';

  const handleCopy = () => {
    navigator.clipboard.writeText(loginId);
    setCopied(true);
    toast.success('Login ID copied!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveUsername = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (trimmed.length < 2) {
      toast.error('Username must be at least 2 characters');
      return;
    }
    setSaving(true);
    try {
      const { data } = await usersApi.updateMe(trimmed);
      setUser(data);
      toast.success('Display name updated!');
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || 'Failed to update username');
    } finally {
      setSaving(false);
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

        <h1 className="text-2xl font-black text-[var(--color-text-primary)] mb-6">User Profile</h1>

        <div className="rounded-3xl border border-[var(--color-border)] p-6 bg-[var(--color-bg-card)] shadow-xs space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--color-accent)] text-white flex items-center justify-center font-black text-2xl shadow-md">
              {(user?.username || loginId)[0]?.toUpperCase() ?? '?'}
            </div>
            <div>
              <div className="text-lg font-black text-[var(--color-text-primary)]">
                {user?.username || loginId}
              </div>
              <div className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                {user?.username ? `@${loginId}` : 'Primary Account ID'}
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveUsername} className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Display Username
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter a display name"
                maxLength={64}
                className="flex-1 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[var(--color-accent)] text-[var(--color-text-primary)]"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--color-accent)] text-white text-xs font-semibold hover:bg-[var(--color-accent-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save size={14} />
                <span>{saving ? 'Saving…' : 'Save'}</span>
              </button>
            </div>
          </form>

          <div className="bg-[var(--color-bg-secondary)] rounded-2xl p-4 border border-[var(--color-border)] flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                Your Public Login ID
              </div>
              <div className="font-mono text-sm font-bold text-[var(--color-accent)] mt-0.5 select-all">
                {loginId}
              </div>
            </div>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-secondary)] text-xs font-semibold transition-colors cursor-pointer"
            >
              {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center flex-shrink-0">
                  <Lock size={17} />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--color-text-primary)]">Chat Lock</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">
                    {lockConfig
                      ? `Protected with ${lockConfig.type === 'pin' ? 'Number PIN' : 'Pattern'}`
                      : 'Set a Pattern or PIN before locking chats'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLockModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {lockConfig ? 'Change' : 'Set Up'}
                </button>
                {lockConfig && user?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      removeChatLockConfig(user.id);
                      setLockConfig(null);
                      toast.success('Chat Lock removed');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-rose-500/30 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--color-border)] pt-4 space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--color-text-secondary)]">Status:</span>
              <span className="font-semibold text-emerald-500 flex items-center gap-1">
                <ShieldCheck size={14} /> Active & Verified
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--color-text-secondary)]">Message Encryption:</span>
              <span className="font-semibold text-[var(--color-text-primary)]">ECDH P-256 + HKDF + AES-GCM 256</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--color-text-secondary)]">Password Hash:</span>
              <span className="font-mono text-[var(--color-text-secondary)]">Argon2id (Protected)</span>
            </div>
          </div>
        </div>
      </div>

      {showLockModal && user?.id && (
        <ChatLockModal
          mode="setup"
          userId={user.id}
          onClose={() => setShowLockModal(false)}
          onComplete={() => {
            setLockConfig(getChatLockConfig(user.id));
            setShowLockModal(false);
          }}
        />
      )}
    </div>
  );
}

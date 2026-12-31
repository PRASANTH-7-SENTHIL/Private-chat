import { useState } from 'react';
import { X, Lock, Grid3X3, Hash, RotateCcw } from 'lucide-react';
import { saveChatLockConfig, verifyChatLockSecret, type LockType } from '../utils/chatLock';
import clsx from 'clsx';
import toast from 'react-hot-toast';

interface SetupProps {
  mode: 'setup';
  userId: string;
  onClose: () => void;
  onComplete: (type: LockType) => void;
}

interface UnlockProps {
  mode: 'unlock';
  userId: string;
  lockType: LockType;
  peerLoginId: string;
  onClose: () => void;
  onUnlocked: () => void;
}

type Props = SetupProps | UnlockProps;

const DOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function PatternPad({
  selected,
  onChange,
}: {
  selected: number[];
  onChange: (next: number[]) => void;
}) {
  const toggleDot = (dot: number) => {
    if (selected.includes(dot)) return;
    onChange([...selected, dot]);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-4 max-w-[216px] mx-auto py-2">
        {DOTS.map((dot) => {
          const order = selected.indexOf(dot);
          const active = order !== -1;
          return (
            <button
              key={dot}
              type="button"
              onClick={() => toggleDot(dot)}
              className={clsx(
                'w-14 h-14 rounded-full border-2 flex items-center justify-center font-bold text-sm transition-all cursor-pointer select-none',
                active
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white shadow-md scale-105'
                  : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)]/60'
              )}
            >
              {active ? order + 1 : '•'}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)] px-2">
        <span>{selected.length > 0 ? `${selected.length} dots selected` : 'Tap at least 4 dots in order'}</span>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 text-[var(--color-accent)] hover:underline cursor-pointer"
          >
            <RotateCcw size={12} />
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

export function ChatLockModal(props: Props) {
  const isSetup = props.mode === 'setup';
  const [step, setStep] = useState<'choose' | 'enter' | 'confirm'>(isSetup ? 'choose' : 'enter');
  const [lockType, setLockType] = useState<LockType>(isSetup ? 'pin' : props.lockType);
  const [firstSecret, setFirstSecret] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [patternInput, setPatternInput] = useState<number[]>([]);
  const [error, setError] = useState('');

  const currentSecret = lockType === 'pin' ? pinInput.trim() : patternInput.join('-');

  const clearInput = () => {
    setPinInput('');
    setPatternInput([]);
    setError('');
  };

  const handleChoose = (type: LockType) => {
    setLockType(type);
    clearInput();
    setStep('enter');
  };

  const handleContinue = async () => {
    setError('');

    if (props.mode === 'unlock') {
      if (!currentSecret) {
        setError(lockType === 'pin' ? 'Enter your PIN' : 'Select your pattern');
        return;
      }
      const ok = await verifyChatLockSecret(props.userId, currentSecret);
      if (ok) {
        props.onUnlocked();
      } else {
        setError(lockType === 'pin' ? 'Incorrect PIN. Try again.' : 'Incorrect pattern. Try again.');
        clearInput();
      }
      return;
    }

    // Setup flow
    if (lockType === 'pin') {
      if (!/^\d{4,8}$/.test(pinInput.trim())) {
        setError('PIN must be 4 to 8 digits.');
        return;
      }
    } else if (patternInput.length < 4) {
      setError('Connect at least 4 dots for your pattern.');
      return;
    }

    if (step === 'enter') {
      setFirstSecret(currentSecret);
      clearInput();
      setStep('confirm');
      return;
    }

    if (step === 'confirm') {
      if (currentSecret !== firstSecret) {
        setError(lockType === 'pin' ? 'PINs do not match. Try again.' : 'Patterns do not match. Try again.');
        clearInput();
        return;
      }
      await saveChatLockConfig(props.userId, lockType, currentSecret);
      toast.success(`Chat Lock enabled (${lockType === 'pin' ? 'Number PIN' : 'Pattern'})!`);
      props.onComplete(lockType);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={props.onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--color-text-primary)]">
            <Lock size={17} className="text-[var(--color-accent)]" />
            <span>
              {isSetup
                ? step === 'choose'
                  ? 'Set Up Chat Lock'
                  : step === 'enter'
                  ? `Set ${lockType === 'pin' ? 'Number PIN' : 'Pattern'}`
                  : `Confirm ${lockType === 'pin' ? 'Number PIN' : 'Pattern'}`
                : `Unlock chat with ${props.peerLoginId}`}
            </span>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="p-1.5 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {step === 'choose' ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--color-text-secondary)]">
                Choose how you want to lock individual conversations on this device:
              </p>
              <button
                type="button"
                onClick={() => handleChoose('pattern')}
                className="w-full flex items-center gap-3 p-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] hover:border-[var(--color-accent)] transition-colors text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center">
                  <Grid3X3 size={20} />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--color-text-primary)]">Pattern</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">Tap a sequence of dots (min 4)</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleChoose('pin')}
                className="w-full flex items-center gap-3 p-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] hover:border-[var(--color-accent)] transition-colors text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center">
                  <Hash size={20} />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--color-text-primary)]">Number (PIN)</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">Enter a 4–8 digit numeric PIN</div>
                </div>
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {props.mode === 'unlock'
                  ? `Enter your ${lockType === 'pin' ? 'PIN' : 'pattern'} to view this locked chat.`
                  : step === 'enter'
                  ? lockType === 'pin'
                    ? 'Enter a 4 to 8 digit number PIN.'
                    : 'Tap at least 4 dots in order to create your pattern.'
                  : lockType === 'pin'
                  ? 'Re-enter your PIN to confirm.'
                  : 'Re-enter the same pattern to confirm.'}
              </p>

              {lockType === 'pin' ? (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '');
                    setPinInput(digitsOnly);
                    setError('');
                  }}
                  placeholder="Enter 4–8 digit PIN"
                  className="w-full text-center tracking-[0.4em] font-mono text-lg bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-xl px-4 py-3 outline-none focus:border-[var(--color-accent)] text-[var(--color-text-primary)]"
                />
              ) : (
                <PatternPad selected={patternInput} onChange={(p) => { setPatternInput(p); setError(''); }} />
              )}

              {error && <div className="text-xs text-rose-500 font-medium text-center">{error}</div>}

              <div className="flex items-center justify-end gap-2 pt-1">
                {isSetup && step === 'enter' && (
                  <button
                    type="button"
                    onClick={() => { clearInput(); setStep('choose'); }}
                    className="px-3.5 py-2 rounded-xl border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)] cursor-pointer"
                  >
                    Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleContinue}
                  className="px-5 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {props.mode === 'unlock'
                    ? 'Unlock'
                    : step === 'enter'
                    ? 'Next'
                    : 'Save Chat Lock'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { DEFAULT_RECOVERY_CODE, hashPin } from '../utils/storage';

interface PinModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  expectedPinHash: string;
  recoveryHint: string;
  onSuccess: () => void;
  onCancel: () => void;
  onResetPinWithRecovery?: (newPinHash: string) => void;
}

export const PinModal: React.FC<PinModalProps> = ({
  isOpen,
  title,
  subtitle,
  expectedPinHash,
  recoveryHint,
  onSuccess,
  onCancel,
  onResetPinWithRecovery,
}) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');

  const handleDigit = React.useCallback(
    async (d: string) => {
      if (digits.length >= 4) return;
      const next = digits + d;
      setDigits(next);
      setError('');

      if (next.length === 4) {
        const hashed = await hashPin(next);
        if (hashed === expectedPinHash) {
          setDigits('');
          setError('');
          onSuccess();
        } else {
          setError('Incorrect 4-digit PIN. Try again.');
          setTimeout(() => setDigits(''), 300);
        }
      }
    },
    [digits, expectedPinHash, onSuccess]
  );

  React.useEffect(() => {
    if (!isOpen || recoveryMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        setDigits((p) => p.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, recoveryMode, handleDigit]);

  if (!isOpen) return null;

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recoveryInput.trim().toUpperCase() !== DEFAULT_RECOVERY_CODE) {
      setError('Invalid recovery code.');
      return;
    }
    if (!/^\d{4}$/.test(newPinInput)) {
      setError('New PIN must be exactly 4 digits.');
      return;
    }
    const newHash = await hashPin(newPinInput);
    onResetPinWithRecovery?.(newHash);
    setRecoveryMode(false);
    setRecoveryInput('');
    setNewPinInput('');
    setError('');
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-xl bg-[#0A152B] border border-cyan-500/30 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
              <Lock className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">{title}</h3>
              {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
            aria-label="Close PIN prompt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!recoveryMode ? (
          <>
            <div className="flex items-center justify-center gap-3 my-5">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-11 h-12 rounded-lg border flex items-center justify-center font-mono-tabular text-xl font-bold ${
                    digits.length > idx
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-[#071022] text-slate-600'
                  }`}
                >
                  {digits.length > idx ? '•' : ''}
                </div>
              ))}
            </div>

            {error && <p className="text-xs text-rose-400 text-center mb-3">{error}</p>}

            <div className="grid grid-cols-3 gap-2 mb-4">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'DEL'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'CLR') {
                      setDigits('');
                      setError('');
                    } else if (key === 'DEL') {
                      setDigits((p) => p.slice(0, -1));
                    } else {
                      handleDigit(key);
                    }
                  }}
                  className="py-2.5 rounded-lg bg-[#101F3D] hover:bg-[#172C54] border border-slate-700/70 font-mono-tabular text-sm font-semibold text-white transition-colors"
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
              <span className="truncate max-w-[200px]" title={recoveryHint}>
                {recoveryHint}
              </span>
              {onResetPinWithRecovery && (
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(true);
                    setError('');
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-medium shrink-0"
                >
                  Recover PIN
                </button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleRecoverySubmit} className="space-y-3">
            <p className="text-xs text-slate-300">
              Enter recovery code (<span className="font-mono-tabular text-cyan-300">KP-9028</span>) and choose a new 4-digit PIN.
            </p>
            <input
              type="text"
              value={recoveryInput}
              onChange={(e) => setRecoveryInput(e.target.value)}
              placeholder="Recovery code (e.g. KP-9028)"
              className="w-full px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="New 4-digit PIN"
              className="w-full px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-sm text-white font-mono-tabular focus:border-cyan-400 focus:outline-none"
            />
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRecoveryMode(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200"
              >
                Back
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs"
              >
                Reset PIN &amp; Unlock
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

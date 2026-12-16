import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  History,
  Info,
  Menu,
  Moon,
  Tv,
  VolumeX,
  X,
} from 'lucide-react';

interface DthRemoteControlProps {
  isOpen: boolean;
  onClose: () => void;
  onDigit: (digit: string) => void;
  onUp: () => void;
  onDown: () => void;
  onLeft: () => void;
  onRight: () => void;
  onOk: () => void;
  onBack: () => void;
  onMenu: () => void;
  onInfo: () => void;
  onLastRecall: () => void;
  onMute: () => void;
  onGuide: () => void;
  onSleep: () => void;
}

export const DthRemoteControl: React.FC<DthRemoteControlProps> = ({
  isOpen,
  onClose,
  onDigit,
  onUp,
  onDown,
  onLeft,
  onRight,
  onOk,
  onBack,
  onMenu,
  onInfo,
  onLastRecall,
  onMute,
  onGuide,
  onSleep,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed right-5 top-16 z-40 w-64 rounded-2xl bg-[#071124]/95 backdrop-blur-md border border-cyan-500/30 shadow-2xl p-4 select-none">
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
        <span className="font-display text-xs font-bold tracking-wide text-cyan-300">
          KP DTH REMOTE
        </span>
        <button
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white"
          aria-label="Close Remote"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Top Power / Mute / Guide / Sleep */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <button
          onClick={onMute}
          className="py-2 rounded-lg bg-[#10203F] hover:bg-[#19305C] border border-slate-700/70 flex flex-col items-center gap-0.5 text-[11px] text-slate-200"
        >
          <VolumeX className="w-3.5 h-3.5 text-cyan-400" />
          MUTE
        </button>
        <button
          onClick={onGuide}
          className="py-2 rounded-lg bg-[#10203F] hover:bg-[#19305C] border border-slate-700/70 flex flex-col items-center gap-0.5 text-[11px] text-slate-200"
        >
          <Tv className="w-3.5 h-3.5 text-cyan-400" />
          GUIDE
        </button>
        <button
          onClick={onSleep}
          className="py-2 rounded-lg bg-[#10203F] hover:bg-[#19305C] border border-slate-700/70 flex flex-col items-center gap-0.5 text-[11px] text-slate-200"
        >
          <Moon className="w-3.5 h-3.5 text-amber-400" />
          SLEEP
        </button>
      </div>

      {/* Numeric Keypad 0-9 */}
      <div className="grid grid-cols-3 gap-1.5 mb-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            onClick={() => onDigit(d)}
            className="py-2 rounded-lg bg-[#0D1A35] hover:bg-cyan-500/20 border border-slate-700/80 hover:border-cyan-400/50 font-mono-tabular text-sm font-bold text-white transition-colors"
          >
            {d}
          </button>
        ))}
        <button
          onClick={onLastRecall}
          className="py-2 rounded-lg bg-[#0D1A35] hover:bg-cyan-500/20 border border-slate-700/80 text-[11px] font-semibold text-cyan-300 flex items-center justify-center gap-1"
          title="Last Channel Recall (L)"
        >
          <History className="w-3 h-3" />
          LAST
        </button>
        <button
          onClick={() => onDigit('0')}
          className="py-2 rounded-lg bg-[#0D1A35] hover:bg-cyan-500/20 border border-slate-700/80 hover:border-cyan-400/50 font-mono-tabular text-sm font-bold text-white transition-colors"
        >
          0
        </button>
        <button
          onClick={onInfo}
          className="py-2 rounded-lg bg-[#0D1A35] hover:bg-cyan-500/20 border border-slate-700/80 text-[11px] font-semibold text-cyan-300 flex items-center justify-center gap-1"
          title="Channel Info (I)"
        >
          <Info className="w-3 h-3" />
          INFO
        </button>
      </div>

      {/* D-Pad Navigation */}
      <div className="grid grid-cols-3 gap-1.5 items-center mb-3">
        <div />
        <button
          onClick={onUp}
          className="py-2 rounded-lg bg-[#122447] hover:bg-[#1B3566] border border-slate-700 flex items-center justify-center text-white"
          title="Up / Prev Channel"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <div />
        <button
          onClick={onLeft}
          className="py-2 rounded-lg bg-[#122447] hover:bg-[#1B3566] border border-slate-700 flex items-center justify-center text-white"
          title="Left"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          onClick={onOk}
          className="py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs shadow"
          title="OK / Browse Channels"
        >
          OK
        </button>
        <button
          onClick={onRight}
          className="py-2 rounded-lg bg-[#122447] hover:bg-[#1B3566] border border-slate-700 flex items-center justify-center text-white"
          title="Right"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <div />
        <button
          onClick={onDown}
          className="py-2 rounded-lg bg-[#122447] hover:bg-[#1B3566] border border-slate-700 flex items-center justify-center text-white"
          title="Down / Next Channel"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <div />
      </div>

      {/* BACK & MENU */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onBack}
          className="py-2 rounded-lg bg-[#10203F] hover:bg-[#19305C] border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
        >
          <CornerDownLeft className="w-3.5 h-3.5 text-cyan-400" />
          BACK
        </button>
        <button
          onClick={onMenu}
          className="py-2 rounded-lg bg-[#10203F] hover:bg-[#19305C] border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
        >
          <Menu className="w-3.5 h-3.5 text-cyan-400" />
          MENU
        </button>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic, Clock, Users, Dices, RotateCcw, Compass, Sparkles,
  ChevronUp, ChevronDown, Check, Volume2, ShieldCheck, HeartHandshake, Radio
} from 'lucide-react';
import { useStore } from '../store';
import { toast } from '../utils/toast';

export const AssistiveDock: React.FC = () => {
  const {
    isAssistiveMode,
    toggleAssistiveMode,
    toggleAttendance,
    setViewport,
    updateDomElement
  } = useStore();

  const isAmbientActive = useStore(state => state.isHandsFreeListening);
  const lastVoiceCommand = useStore(state => state.lastVoiceCommand);
  const toggleAmbient = () => window.dispatchEvent(new Event('vaani:toggle-hands-free'));

  const [isExpanded, setIsExpanded] = useState(true);

  if (!isAssistiveMode) return null;

  const handleLaunchQuickTimer = () => {
    const id = `timer_${Date.now()}`;
    updateDomElement(id, {
      id,
      html: '<div>Timer</div>',
      componentType: 'TIMER',
      config: { seconds: 300, mode: 'TIMER' },
      x: 960,
      y: 540,
      width: 320,
      height: 380,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      zIndex: 10
    });
    toast.success('⏱️ Five-minute timer added to the board.');
  };

  const handleLaunchRandomWheel = () => {
    const id = `wheel_${Date.now()}`;
    updateDomElement(id, {
      id,
      html: '<div>Random picker</div>',
      componentType: 'SPIN_WHEEL',
      config: { title: 'Pick a student turn' },
      x: 960,
      y: 540,
      width: 440,
      height: 480,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      zIndex: 10
    });
    toast.success('🎲 Random student picker added.');
  };

  const handleResetCamera = () => {
    setViewport(1, [1, 0, 0, 1, 0, 0]);
    toast.success('🧭 Canvas view centred.');
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2 font-sans select-none pointer-events-auto">
      {/* Assistive Mode Indicator Badge */}
      <div className="flex items-center gap-2 px-3 py-1 bg-amber-500 text-slate-950 rounded-full font-black text-[11px] shadow-lg shadow-amber-500/20">
        <HeartHandshake size={14} />
        <span>ACCESSIBILITY MODE</span>
        <button
          onClick={() => toggleAssistiveMode(false)}
          className="ml-1 text-[10px] bg-slate-950/20 hover:bg-slate-950/40 text-slate-950 px-1.5 py-0.5 rounded-full cursor-pointer"
          title="Close accessibility mode"
        >
          ✕
        </button>
      </div>

      {/* Live Voice Caption Bubble */}
      <AnimatePresence>
        {isAmbientActive && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#0a1a3a]/95 text-white border border-white/20 shadow-xl backdrop-blur-md text-xs font-semibold max-w-xs truncate"
          >
            <span className="flex items-center gap-1 shrink-0">
              {[0, 1, 2, 3].map((b) => (
                <span
                  key={b}
                  className="w-1 bg-[#ffcc00] rounded-full animate-pulse"
                  style={{ height: `${8 + ((b * 6) % 12)}px`, animationDelay: `${b * 0.15}s` }}
                />
              ))}
            </span>
            <span className="truncate">{lastVoiceCommand ? `“${lastVoiceCommand}”` : 'Hands-free voice is listening'}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Large-Target Assistive Dock (56px touch buttons) */}
      <div className="bg-slate-900/95 backdrop-blur-xl border-2 border-slate-700/80 p-2.5 rounded-3xl shadow-2xl flex items-center gap-2.5">
        {/* Hands-free voice */}
        <button
          onClick={toggleAmbient}
          className={`relative w-14 h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 shadow-md transition cursor-pointer active:scale-90 select-none ${
            isAmbientActive 
              ? 'bg-[#ffcc00] text-[#0a1a3a] ring-4 ring-[#ffcc00]/30 font-black' 
              : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
          title={isAmbientActive ? 'Hands-free mode active (click to turn off)' : 'Enable hands-free voice'}
        >
          {isAmbientActive && (
            <motion.span
              animate={{ scale: [1, 1.25, 1], opacity: [0.4, 0.8, 0.4] }}
              transition={{ duration: 1.6, repeat: Infinity }}
              className="absolute -inset-1 rounded-2xl border-2 border-[#ffcc00] pointer-events-none"
            />
          )}
          <Mic size={22} className={isAmbientActive ? 'text-[#0a1a3a]' : 'text-slate-300'} />
          <span className="text-[9px] font-black uppercase tracking-tight">{isAmbientActive ? 'Listening' : 'Voice'}</span>
        </button>

        {/* 1. Quick Attendance */}
        <button
          onClick={() => {
            toggleAttendance();
            toast.info('Attendance opened.');
          }}
          className="w-14 h-14 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-90 text-white flex flex-col items-center justify-center gap-0.5 shadow-md transition cursor-pointer"
          title="Quick attendance"
        >
          <Users size={22} />
          <span className="text-[9px] font-black uppercase">Attendance</span>
        </button>

        {/* 2. Quick Timer 5m */}
        <button
          onClick={handleLaunchQuickTimer}
          className="w-14 h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-90 text-white flex flex-col items-center justify-center gap-0.5 shadow-md transition cursor-pointer"
          title="Start Timer 5 Minutes"
        >
          <Clock size={22} />
          <span className="text-[9px] font-black uppercase">5 min</span>
        </button>

        {/* 3. Random Student Wheel */}
        <button
          onClick={handleLaunchRandomWheel}
          className="w-14 h-14 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-90 text-slate-950 flex flex-col items-center justify-center gap-0.5 shadow-md transition cursor-pointer"
          title="Random student picker"
        >
          <Dices size={22} />
          <span className="text-[9px] font-black uppercase">Pick</span>
        </button>

        {/* 4. Reset Viewport Camera */}
        <button
          onClick={handleResetCamera}
          className="w-14 h-14 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-90 text-slate-200 flex flex-col items-center justify-center gap-0.5 shadow-md transition cursor-pointer"
          title="Centre the view"
        >
          <Compass size={22} />
          <span className="text-[9px] font-black uppercase">Centre</span>
        </button>
      </div>
    </div>
  );
};

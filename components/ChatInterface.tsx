import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, Keyboard, Loader2, Maximize, Mic, Minus, Plus, Radio, Redo2, Sparkles, Square, Trash2, Undo2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStore } from '../store';
import { requestBoardDelete } from '../services/boardVoiceCommands';
import { useAiStatus } from '../hooks/useAiStatus';
import { useAmbientListener } from '../hooks/useAmbientListener';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import type { VoiceTranscript } from '../services/voiceTranscription';
import { checkWhisperDownload, useWhisper } from '../services/whisper';
import { AudioVisualizer } from './AudioVisualizer';
import { FileUploadButton } from './FileUploadButton';
import { AttachedDocumentBadge } from './AttachedDocumentBadge';
import { DrawingToolbar } from './DrawingToolbar';

interface ChatInterfaceProps {
  canvasRef: React.MutableRefObject<any>;
  onOpenVoiceSettings: () => void;
}

export const ChatInterface: React.FC<ChatInterfaceProps> = ({ canvasRef, onOpenVoiceSettings }) => {
  const isViewer = useStore(state => state.isViewerUrl);
  if (isViewer) {
    return (
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        <div className="absolute bottom-4 left-1/2 z-40 -translate-x-1/2 lg:bottom-6">
          <span className="block rounded-2xl bg-slate-900/90 px-4 py-2.5 text-center text-sm font-medium text-white">
            You are viewing the teacher’s board
          </span>
        </div>
      </div>
    );
  }
  return <TeacherBoardControls canvasRef={canvasRef} onOpenVoiceSettings={onOpenVoiceSettings} />;
};

function TeacherBoardControls({ canvasRef, onOpenVoiceSettings }: ChatInterfaceProps) {
  const isThinking = useStore(state => state.isThinking);
  const isActing = useStore(state => state.isActing);
  const actionQueue = useStore(state => state.actionQueue);
  const zoom = useStore(state => state.zoom);
  const setViewport = useStore(state => state.setViewport);
  const removeDomElement = useStore(state => state.removeDomElement);
  const undoCanvas = useStore(state => state.undoCanvas);
  const redoCanvas = useStore(state => state.redoCanvas);
  const isAiDrawerOpen = useStore(state => state.isAiDrawerOpen);
  const transcribeMode = useStore(state => state.transcribeMode);
  const voiceEngine = useStore(state => state.voiceEngine);
  const whisperReady = useWhisper(state => state.state === 'ready');

  const [indicConfigured, setIndicConfigured] = useState(false);
  const voiceConfigured = voiceEngine === 'whisper' ? whisperReady : indicConfigured;
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [readCaption, setReadCaption] = useState('');
  const audioUploadInputRef = useRef<HTMLInputElement>(null);
  const liveAiStatus = useAiStatus();
  const aiReadiness = liveAiStatus.reason === 'billing_required' ? 'AI billing required'
    : liveAiStatus.reason === 'configured_not_probed' ? 'AI configured · unverified'
    : liveAiStatus.online ? 'Ready for a command' : 'Local classroom tools ready';

  const openTypedInput = useCallback(() => {
    const state = useStore.getState();
    if (!state.isAiDrawerOpen) state.toggleAiDrawer();
    requestAnimationFrame(() => document.getElementById('classroom-command-input')?.focus());
  }, []);

  useEffect(() => {
    void checkWhisperDownload();
  }, []);

  useEffect(() => {
    if (voiceEngine !== 'indicconformer') return;
    const controller = new AbortController();
    const checkVoice = () => fetch('/api/voice/status', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(result => { if (!controller.signal.aborted) setIndicConfigured(result?.configured === true); })
      .catch(() => { if (!controller.signal.aborted) setIndicConfigured(false); });
    void checkVoice();
    const interval = setInterval(checkVoice, 5000);
    window.addEventListener('focus', checkVoice);
    return () => { controller.abort(); clearInterval(interval); window.removeEventListener('focus', checkVoice); };
  }, [voiceEngine]);

  const receiveTranscript = useCallback(({ text }: VoiceTranscript) => {
    const state = useStore.getState();
    state.setLastVoiceCommand(text);
    setVoiceNotice(null);
    if (state.voiceConfig.autoSubmit) {
      window.dispatchEvent(new CustomEvent('vaani:voice-command', { detail: text }));
    } else {
      state.setChatInputText(text);
      openTypedInput();
    }
  }, [openTypedInput]);
  const { status, spectrum, start, finish, cancel, upload } = useVoiceRecorder(receiveTranscript, setVoiceNotice);
  const { isAmbientActive, isProcessingSnippet, spectrum: ambientSpectrum, toggleAmbient, stopAmbient } = useAmbientListener(receiveTranscript);
  const recordingStatus = useRef(status);
  recordingStatus.current = status;
  const isListening = status === 'recording';
  const isTranscribing = status === 'transcribing' || isProcessingSnippet;
  const showAudio = isListening || (isAmbientActive && !isProcessingSnippet);
  const audioData = isAmbientActive ? ambientSpectrum : spectrum;
  const isBusy = isThinking || isActing || actionQueue.length > 0;
  const micLabel = isListening ? 'Stop recording and submit'
    : status === 'requesting' ? 'Cancel microphone request'
    : status === 'transcribing' ? 'Cancel transcription'
    : isBusy ? 'Cancel pending changes'
    : !voiceConfigured ? 'Set up speech recognition'
    : transcribeMode === 'upload_audio' ? 'Upload recorded speech' : 'Record speech';

  const handleVoiceToggle = useCallback(() => {
    if (status === 'recording' || status === 'requesting') { finish(); return; }
    if (status === 'transcribing') { cancel(); return; }
    const state = useStore.getState();
    if (state.isThinking || state.isActing || state.actionQueue.length) { state.abortTask(); return; }
    if (!voiceConfigured) { onOpenVoiceSettings(); return; }
    stopAmbient();
    setVoiceNotice(null);
    if (state.transcribeMode === 'upload_audio') audioUploadInputRef.current?.click();
    else void start();
  }, [status, finish, cancel, start, stopAmbient, voiceConfigured, onOpenVoiceSettings]);

  const toggleHandsFree = useCallback(() => {
    if (!voiceConfigured) { openTypedInput(); return; }
    cancel();
    setVoiceNotice(null);
    toggleAmbient();
  }, [cancel, toggleAmbient, voiceConfigured, openTypedInput]);

  useEffect(() => {
    const onCaption = (event: Event) => setReadCaption((event as CustomEvent<string>).detail);
    window.addEventListener('vaani:read-caption', onCaption);
    window.addEventListener('vaani:toggle-hands-free', toggleHandsFree);
    window.addEventListener('start-mic', handleVoiceToggle);
    return () => {
      window.removeEventListener('vaani:read-caption', onCaption);
      window.removeEventListener('vaani:toggle-hands-free', toggleHandsFree);
      window.removeEventListener('start-mic', handleVoiceToggle);
    };
  }, [toggleHandsFree, handleVoiceToggle]);

  useEffect(() => {
    let held = false;
    let started = false;
    let delay: ReturnType<typeof setTimeout>;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!voiceConfigured || event.code !== 'Space' || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey
        || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a, [contenteditable], [role="button"]'))
        || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (recordingStatus.current !== 'idle' || useStore.getState().isHandsFreeListening) return;
      event.preventDefault();
      if (event.repeat || held) return;
      held = true;
      // Keep the board's existing Space + drag gesture available.
      delay = setTimeout(() => {
        started = true;
        setVoiceNotice(null);
        void start();
      }, 140);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !held) return;
      clearTimeout(delay);
      held = false;
      if (started) finish();
      started = false;
    };
    const abandon = () => {
      if (!held) return;
      clearTimeout(delay);
      held = false;
      if (started) cancel();
      started = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', abandon, true);
    window.addEventListener('blur', abandon);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', abandon, true);
      window.removeEventListener('blur', abandon);
      clearTimeout(delay);
    };
  }, [start, finish, cancel, voiceConfigured]);

  const handleZoom = (direction: 'in' | 'out' | 'reset') => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    let newZoom = canvas.getZoom();
    if (direction === 'in') newZoom = Math.min(newZoom * 1.1, 20);
    else if (direction === 'out') newZoom = Math.max(newZoom / 1.1, 0.01);
    else newZoom = 1;

    if (direction === 'reset') {
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.setZoom(1);
    } else {
      canvas.zoomToPoint({ x: canvas.width / 2, y: canvas.height / 2 }, newZoom);
    }
    setViewport(newZoom, [...canvas.viewportTransform]);
  };
  const handleCanvasImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      useStore.getState().addLog(`Image added to canvas: ${file.name}`);

      if (canvasRef.current) {
        window.fabric.Image.fromURL(base64, (img: any) => {
          const id = `img_${Date.now()}`;
          img.scaleToWidth(250);
          img.set({
            left: window.innerWidth/2, top: window.innerHeight/2, originX: 'center', originY: 'center', id: id,
            cornerColor: '#00f0ff', cornerSize: 10, transparentCorners: false
          });
          canvasRef.current.add(img);
          canvasRef.current.requestRenderAll();
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteSelection = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const activeObjects = canvas.getActiveObjects();
    const attendance = activeObjects.find((item: any) => /^(ATTENDANCE|PRESENSI)$/.test(useStore.getState().domElements[item.id]?.componentType || ''));
    if (attendance) { requestBoardDelete(attendance.id); return; }
    if (activeObjects.length > 0) {
      activeObjects.forEach((obj: any) => {
        canvas.remove(obj);
        if (obj.isDomPlaceholder) removeDomElement(obj.id);
      });
      canvas.discardActiveObject().requestRenderAll();
      useStore.getState().addLog(`Deleted ${activeObjects.length} object(s).`);
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">

      {/* Left Drawing Toolbar */}
      <DrawingToolbar
        canvasRef={canvasRef}
        onImageUpload={() => document.getElementById('canvas-upload')?.click()}
        onDeleteSelection={handleDeleteSelection}
        onZoom={handleZoom}
      />
      <input id="canvas-upload" type="file" className="hidden" accept="image/*" onChange={handleCanvasImageUpload} />

      <div data-board-occluder="true" className="absolute left-1/2 top-2 z-40 flex max-w-full -translate-x-1/2 flex-col items-center gap-2">
      {/* Persistent Voice Notice / Error Banner */}
      <AnimatePresence>
        {voiceNotice && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            className="pointer-events-auto w-[min(90vw,480px)] bg-amber-50/95 backdrop-blur-md rounded-2xl border border-amber-200/90 shadow-lg p-3 text-xs text-amber-900 flex items-start gap-2.5 z-50 mb-1"
            role="status"
          >
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium leading-relaxed">
              {voiceNotice}
            </div>
            <button
              onClick={() => setVoiceNotice(null)}
              className="text-amber-500 hover:text-amber-800 p-0.5 rounded cursor-pointer transition-colors"
              title="Close"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <span className="sr-only" role="status" aria-live="polite">{readCaption}</span>
      {readCaption && (
        <div aria-hidden="true" className="pointer-events-auto max-h-40 w-[min(88vw,520px)] overflow-auto whitespace-pre-wrap rounded-2xl border border-blue-200 bg-white p-3 text-sm text-slate-900 shadow-lg">
          <span className="block font-semibold text-blue-800">Reading the board</span>
          {readCaption}
        </div>
      )}
      </div>

      {/* ====== BOTTOM CONTROLS ====== */}
      <div className="absolute bottom-4 lg:bottom-6 left-3 lg:left-6 right-3 lg:right-6 pointer-events-none flex flex-col md:flex-row items-center md:items-end md:justify-between z-40 gap-4">

        {/* Left: Empty for flex space */}
        <div className="flex-1 hidden md:block"></div>

        {/* Center: AI Status & Voice Control */}
        <div data-board-occluder="true" className="relative flex max-w-full flex-col items-center gap-2">

          {/* Voice island bar — stays compact, never stretches sideways */}
          <AnimatePresence>
            {!isAiDrawerOpen && (
              <motion.div
                 initial={{ opacity: 0, y: 20, scale: 0.95 }}
                 animate={{ opacity: 1, y: 0, scale: 1 }}
                 exit={{ opacity: 0, y: 20, scale: 0.95, pointerEvents: 'none' }}
                 transition={{ type: "spring", stiffness: 400, damping: 25 }}
                 className="voice-control-dock pointer-events-auto flex max-w-full items-center gap-2 sm:gap-3 px-3 py-3 bg-white/95 backdrop-blur-xl rounded-2xl shadow-lg border border-slate-200 origin-bottom"
              >
                 <div className="flex min-w-0 flex-1 items-center gap-3">
                     {showAudio ? (
                      <AudioVisualizer isListening audioData={audioData} />
                    ) : (
                      <div aria-hidden="true" className="hidden size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 sm:grid">
                        {isThinking ? <Loader2 size={20} className="motion-safe:animate-spin" />
                          : isTranscribing ? <Activity size={20} className="motion-safe:animate-pulse" /> : <Sparkles size={20} />}
                      </div>
                    )}
                    <div className="flex min-w-0 flex-col" role="status" aria-live="polite">
                      <span className="truncate text-xs font-bold text-slate-800 sm:text-sm">
                        {status === 'requesting' ? 'Waiting for microphone…'
                          : isTranscribing ? `Transcribing with ${voiceEngine === 'whisper' ? 'Whisper' : 'IndicConformer'}…`
                          : isListening ? 'Recording…'
                          : isAmbientActive ? 'Hands-free listening'
                          : isThinking ? 'Working…'
                          : isBusy ? 'Applying changes…'
                          : voiceNotice ? 'Voice unavailable'
                          : aiReadiness}
                      </span>
                      <span className="hidden truncate text-[11px] text-slate-500 sm:block">
                        {!voiceConfigured ? 'Set up voice in Settings' : showAudio ? 'Listening' : 'Speak or hold Space'}
                      </span>
                    </div>
                 </div>

                 <div className="flex shrink-0 items-center gap-1">
                    <AttachedDocumentBadge compact className="mr-1 hidden sm:flex" />
                    <FileUploadButton
                      className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                      icon={<Plus size={22} />}
                      title="Upload a file"
                    />
                    <button
                      type="button"
                      onClick={openTypedInput}
                      aria-label="Type a command"
                      title="Type a command"
                      className="grid size-11 place-items-center rounded-xl text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Keyboard size={20} />
                    </button>
                    <button
                      type="button"
                      hidden={!voiceConfigured}
                      onClick={toggleHandsFree}
                      aria-label="Hands-free voice"
                      aria-pressed={isAmbientActive}
                      title={isAmbientActive ? 'Turn off hands-free voice' : 'Turn on hands-free voice'}
                      className={`${voiceConfigured ? 'grid' : 'hidden'} size-11 place-items-center rounded-xl ${isAmbientActive ? 'bg-blue-100 text-blue-800' : 'text-slate-600 hover:bg-blue-50 hover:text-blue-700'}`}
                    >
                      <Radio size={20} />
                    </button>
                    <button
                      type="button"
                      onClick={handleVoiceToggle}
                      aria-pressed={isListening}
                      aria-label={micLabel}
                      title={micLabel}
                      className={`grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-lg active:scale-95 ${isListening || isBusy || status === 'transcribing' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
                    >
                      {(isBusy && !isListening) || status === 'transcribing' ? <Square size={17} fill="currentColor" /> : <Mic size={20} />}
                    </button>
                 </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right: Zoom Controls & History Controls */}
        <div className="pointer-events-auto flex-1 hidden md:flex justify-end gap-3">
           {/* Sleek History & Action Card */}
           <motion.div
             data-board-occluder="true"
             initial={{ opacity: 0, y: 20 }}
             animate={{ opacity: 1, y: 0 }}
             transition={{ duration: 0.5, delay: 0.05 }}
             className="flex items-center gap-1 px-2.5 py-1.5 bg-white/95 backdrop-blur-xl rounded-full border border-slate-200/80 shadow-[0_20px_40px_rgb(0,0,0,0.08)]"
           >
             <button
               onClick={() => undoCanvas()}
               title="Undo"
               className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-slate-50 rounded-xl transition-colors active:scale-90"
             >
               <Undo2 size={16} />
             </button>
             <button
               onClick={() => redoCanvas()}
               title="Redo"
               className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-slate-50 rounded-xl transition-colors active:scale-90"
             >
               <Redo2 size={16} />
             </button>
             <div className="w-px h-5 bg-slate-200/80 mx-1.5" />
             <button
               onClick={handleDeleteSelection}
               title="Delete selected element"
               className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors active:scale-90"
             >
               <Trash2 size={16} />
             </button>
           </motion.div>

           {/* Zoom Controls Card */}
           <motion.div
             initial={{ opacity: 0, y: 20 }}
             animate={{ opacity: 1, y: 0 }}
             transition={{ duration: 0.5, delay: 0.1 }}
             className="flex items-center gap-1.5 px-3 py-2 bg-white/95 backdrop-blur-xl rounded-4xl shadow-[0_20px_40px_rgb(0,0,0,0.08)] border border-white/80"
           >
             <button onClick={() => handleZoom('out')} className="w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-[1.1rem] transition-colors active:scale-95">
               <Minus size={18} />
             </button>
             <span className="text-[13.5px] font-extrabold text-slate-700 min-w-14 text-center tracking-tight">
                {Math.round(zoom * 100)}%
             </span>
             <button onClick={() => handleZoom('in')} className="w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-[1.1rem] transition-colors active:scale-95">
               <Plus size={18} />
             </button>
             <div className="w-0.5 h-5 bg-slate-200/80 mx-1.5 rounded-full" />
             <button onClick={() => handleZoom('reset')} className="w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-[1.1rem] transition-colors active:scale-95" title="Reset zoom">
               <Maximize size={18} />
             </button>
           </motion.div>
        </div>

        {/* Hidden Audio File Input for Audio Upload Transcribe */}
        <input
          ref={audioUploadInputRef}
          type="file"
          accept="audio/mp3,audio/wav,audio/webm,audio/ogg,audio/m4a,audio/*"
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setVoiceNotice(null);
            upload(file);
          }}
        />
      </div>
    </div>
  );
}

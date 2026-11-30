import React, { useRef, useState, useEffect } from 'react';
import { CanvasManager } from './components/CanvasManager';
import { ChatInterface } from './components/ChatInterface';
import { useGeminiBrain } from './hooks/useGeminiBrain';
import { FileUploadButton } from './components/FileUploadButton';
import { AttachedDocumentBadge } from './components/AttachedDocumentBadge';
import { ShareDialog } from './components/ShareDialog';
import { ExportDialog } from './components/ExportDialog';
import { ClassroomToolMenu } from './components/ClassroomToolMenu';
import { ToolOverlay } from './components/ToolOverlay';
import { AssistiveDock } from './components/AssistiveDock';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { BoardSetup } from './components/BoardSetup';
import { QuickGuideModal } from './components/QuickGuideModal';
import { GsapInteractionEffects } from './components/GsapInteractionEffects';
import { SaveMenu } from './components/SaveMenu';
import { useSocketSync } from './hooks/useSocketSync';
import { useAiStatus } from './hooks/useAiStatus';
import { motion, AnimatePresence } from 'motion/react';
import {
  Share2, Users, LayoutDashboard, Home, Square, Layers, FileText,
  Image as ImageIcon, File, History, Settings, Mic, Monitor, Share, Download, Sparkles,
  CheckCircle2, ChevronDown, ChevronRight, Keyboard, Menu,
  Clock, CheckSquare, PencilRuler, ShieldCheck, HelpCircle, User,
  MoreHorizontal, Plus, X, Check, Pencil, Send, Trash2, Archive, Database, Network
} from 'lucide-react';
import { SidebarItem } from './components/SidebarItem';
import { AiStatusBadge } from './components/AiStatusBadge';
import { ChatMessageItem } from './components/ChatMessageItem';
import { BoardBrand } from './components/BoardBrand';
import { useStore } from './store';
import { toast } from './utils/toast';
import { ToastContainer } from './components/Toast';
import { useTranslation } from './utils/translations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProcessingStatusHud } from './components/ProcessingStatusHud';
import { ClassroomPanel } from './components/ClassroomPanel';
import { BoardItemBadges, BoardVoiceControls } from './components/BoardVoiceControls';
import { useBoardReader } from './hooks/useBoardReader';
import { approveClassroomProposal } from './services/classroomActions';
import { getLanguageProfile } from './utils/languages';

const App: React.FC = () => {
  const { t } = useTranslation();
  const canvasRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [canvasReady, setReady] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'ai' | 'voice' | null>(() =>
    new URLSearchParams(window.location.search).has('chatgpt') ? 'ai' : null);
  const isSettingsOpen = settingsTab !== null;
  const [setupDismissed, setSetupDismissed] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');

  // Responsive sidebar detection
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMobileLayout, setIsMobileLayout] = useState(false);

  const { roomId, isViewer, startSharing, roomStatus } = useSocketSync(canvasRef, canvasReady);
  const { loadSessions } = useStore();

  const {
    logs, inputMode, setInputMode, messages, isAiDrawerOpen, toggleAiDrawer,
    language, chatInputText, setChatInputText, lastUploadedImage, setLastUploadedImage,
    attachedDocument, setAttachedDocument,
    userName, setUserName,
    pages, currentPageIndex, switchPage, addPage, isThinking, isActing,
    smartboardLayoutMode, abortTask,
    boardLanguage, setBoardLanguage, activeChapter, setActiveChapter, lessonMode, setLessonMode,
    proposals, dismissProposal, highContrast, setHighContrast, undoCanvas
  } = useStore();

  const { readBoard, stop } = useBoardReader(canvasRef);
  useEffect(() => {
    window.addEventListener('vaani:read-board', readBoard);
    return () => { window.removeEventListener('vaani:read-board', readBoard); stop(); };
  }, [readBoard, stop]);

  useEffect(() => {
    if (!isViewer) loadSessions();
  }, []); // Only run once on mount

  useEffect(() => {
    if ((import.meta as any).env?.DEV || (typeof process !== 'undefined' && process.env.NODE_ENV === 'development')) {
      import('./utils/debugHelpers').then(({ attachDebugTools }) => attachDebugTools());
    }
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobileLayout(mobile);
      if (mobile) {
        setIsSidebarOpen(false);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isThinking]);

  useEffect(() => {
    if (isAiDrawerOpen && chatEndRef.current) {
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [isAiDrawerOpen]);

  const { processUserPrompt } = useGeminiBrain();
  useEffect(() => {
    const handler = (event:Event) => {
      const text = (event as CustomEvent).detail;
      if (!isViewer && typeof text === 'string' && text.trim()) {
        useStore.getState().addMessage({ role: 'user', text });
        void processUserPrompt(text, canvasRef, true);
      }
    };
    window.addEventListener('vaani:voice-command',handler);
    return () => window.removeEventListener('vaani:voice-command',handler);
  },[processUserPrompt,isViewer]);
  const aiStatus = useAiStatus();
  const [isBrowserOnline, setIsBrowserOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const getStatusConfig = () => {
    const storeState = useStore.getState();
    const isUsingOllama = aiStatus.mode === 'ollama' || storeState.aiPreference === 'ollama';

    // A configured provider is not proof of successful generation.
    if (isBrowserOnline && !aiStatus.online) {
      return {
        mode: 'unavailable' as const,
        text: aiStatus.reason === 'billing_required' ? 'AI billing required' : aiStatus.reason === 'configured_not_probed' ? 'AI configured · unverified' : 'AI unavailable',
        detail: aiStatus.message || 'Generation has not been verified. Local classroom activities remain available.',
        color: 'text-amber-800 bg-amber-100/90 border-amber-300',
        dot: 'bg-amber-500', statusColor: 'text-amber-600', action: 'OPEN_SETTINGS'
      };
    }
    // Local AI is ready only when its server and model have been checked.
    if ((isUsingOllama && aiStatus.online) || (!isBrowserOnline && aiStatus.ollamaStatus?.online && aiStatus.ollamaStatus?.hasModel)) {
      const activeModel = storeState.selectedOllamaModel || aiStatus.ollamaStatus?.activeModel || aiStatus.model || 'Ollama';
      return {
        mode: 'ollama' as const,
        text: !isBrowserOnline ? 'Offline mode (Ollama ready)' : t('modeLuring', 'Offline mode (Ollama)'),
        detail: `Ollama: ${activeModel} • Local and private`,
        color: 'text-emerald-800 bg-emerald-100/90 border-emerald-300',
        dot: 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]',
        statusColor: 'text-emerald-600',
        action: null
      };
    }

    // 2. Browser is offline and local Ollama is NOT running / ready
    if (!isBrowserOnline) {
      return {
        mode: 'unavailable' as const,
        text: t('modeOfflineWarning', 'Offline (use Ollama)'),
        detail: 'Internet disconnected. Open settings to enable local Ollama.',
        color: 'text-amber-800 bg-amber-100/90 border-amber-300',
        dot: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)] animate-pulse',
        statusColor: 'text-amber-600',
        action: 'OPEN_SETTINGS'
      };
    }

    if (aiStatus.mode === 'chatgpt') {
      return {
        mode: 'chatgpt' as const, text: 'ChatGPT', detail: aiStatus.message || aiStatus.model || 'ChatGPT account',
        color: 'text-blue-700 bg-blue-100/80 border-blue-200/50', dot: 'bg-blue-500', statusColor: 'text-blue-600', action: null
      };
    }
    if (aiStatus.mode === 'cline') {
      return {
        mode: 'cline' as const, text: 'Cline credits', detail: `Cline gateway: ${aiStatus.model} · billed to Cline, not Google AI Studio`,
        color: 'text-blue-700 bg-blue-100/80 border-blue-200/50', dot: 'bg-blue-500', statusColor: 'text-blue-600', action: null
      };
    }
    if (aiStatus.mode === 'gemini') {
      const activeModel = aiStatus.model || storeState.selectedGeminiModel || 'gemini-3.5-flash-lite';
      return {
        mode: 'gemini' as const,
        text: t('modeCloud', 'Mode Cloud'),
        detail: `Gemini: ${activeModel}`,
        color: 'text-blue-700 bg-blue-100/80 border-blue-200/50',
        dot: 'bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.5)]',
        statusColor: 'text-blue-600',
        action: null
      };
    }
    if (aiStatus.mode === 'vertex') {
      const activeModel = aiStatus.model || storeState.selectedVertexModel || 'gemini-3.5-flash-lite';
      return {
        mode: 'vertex' as const,
        text: t('modeCloudVertex', 'Mode Cloud (Vertex AI)'),
        detail: `Vertex: ${activeModel}`,
        color: 'text-purple-700 bg-purple-100/80 border-purple-200/50',
        dot: 'bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.5)]',
        statusColor: 'text-purple-600',
        action: null
      };
    }

    // Unavailable cases
    if (aiStatus.ollamaStatus?.online && !aiStatus.ollamaStatus?.hasModel) {
      return {
        mode: 'unavailable' as const,
        text: t('localModelMissing', 'Local model missing'),
        detail: t('localModelMissingDetail', 'Ollama is running but the model is not downloaded'),
        color: 'text-amber-700 bg-amber-100/80 border-amber-200/50',
        dot: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)] animate-pulse',
        statusColor: 'text-amber-600',
        action: 'PULL_MODEL'
      };
    }

    return {
      mode: 'unavailable' as const,
      text: t('aiUnavailable', 'AI unavailable'),
      detail: aiStatus.reason === 'invalid_key' ? t('invalidApiKey', 'Check the API key') : aiStatus.reason === 'missing_project' ? t('missingProject', 'Vertex project ID is not configured') : t('notConnected', 'AI provider is not connected'),
      color: 'text-amber-700 bg-amber-100/80 border-amber-200/50',
      dot: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]',
      statusColor: 'text-amber-600',
      action: 'OPEN_SETTINGS'
    };
  };

  const pullOllamaModel = async () => {
    try {
      const res = await fetch('/api/ai/pull-model', { method: 'POST' });
      if (res.ok) {
        toast.info(t('downloadingBackground', 'Model download started in the background. Please wait a few minutes.'));
      } else {
        toast.error(t('failedDownload', 'Could not start model download.'));
      }
    } catch (e) {
      toast.error(t('failedDownload', 'Could not start model download.'));
    }
  };

  const statusConfig = getStatusConfig();
  const aiConfigured = aiStatus.online || aiStatus.reason === 'configured_not_probed' ||
    (['gemini', 'cline', 'vertex'].includes(aiStatus.mode) && aiStatus.reason !== 'invalid_key');

  const handleCanvasReady = (ref: any) => {
    canvasRef.current = ref.current;
    setReady(true);
  };

  const {
    isTimerOpen, toggleTimer,
    isCalculatorOpen, toggleCalculator,
    isNotesOpen, toggleNotes,
    isQuizOpen, toggleQuiz,
    isHistoryOpen, toggleHistory
  } = useStore();

  return (
    <div lang={language} dir={getLanguageProfile(language).dir} className={`vaani-app flex flex-col h-screen w-full overflow-hidden bg-slate-100 text-slate-900 ${highContrast ? 'vaani-high-contrast' : ''}`} style={{fontFamily:getLanguageProfile(language).font}}>

      {/* VIEWER MODE (CINEMA MODE) */}
      {isViewer ? (
        <div className="flex-1 flex flex-col min-h-0 bg-[#f8fafc] relative overflow-hidden">
          <div className="absolute left-4 top-4 z-50 max-w-[calc(100%-2rem)] rounded-2xl border border-white bg-white/95 px-4 py-2 text-sm font-semibold shadow-lg"
            role="status">
            {roomStatus.state === 'live' ? 'Live classroom board' : roomStatus.message || 'Connecting to the classroom…'}
          </div>

          {/* Clean Whiteboard Stage */}
          <main className="flex-1 flex flex-col m-2 lg:m-4 rounded-[2.5rem] bg-white shadow-2xl border border-white relative overflow-hidden group">
             <div className="absolute inset-0 z-10">
                <CanvasManager onCanvasReady={handleCanvasReady} />
             </div>
          </main>

          {/* Minimal Branding: EXACT LANDING PAGE LOGO */}
          <div className="absolute bottom-10 right-10 opacity-30 flex items-center gap-2 pointer-events-none select-none z-50">
             <BoardBrand />
          </div>


        </div>
      ) : (
        /* TEACHER MODE (FULL SUITE) */
        <>
          {/* 1. TOP BAR (HEADER) */}
          <motion.header
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-3 sm:px-4 lg:px-6 shrink-0 z-20 relative gap-2 sm:gap-4 select-none"
          >
            {/* Left Section: Menu & Brand */}
            <div className="flex items-center gap-2 lg:gap-3 shrink-0 z-10">
              <motion.button 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsSidebarOpen(!isSidebarOpen)} 
                aria-label="Toggle navigation"
                className="w-11 h-11 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1550aa] border border-slate-200/80 shadow-xs flex items-center justify-center transition-all cursor-pointer"
              >
                <Menu size={20} />
              </motion.button>
              <div className="app-brand flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-3.5 py-1.5 shadow-xs">
                <BoardBrand />
                <span className="hidden xl:inline ml-1 font-semibold text-[13px] pl-2.5 border-l border-slate-300 text-slate-600">Digital <span className="font-medium text-slate-400">Classroom</span></span>
              </div>
            </div>

            {/* Center Section: Mode Indicator (In-flow flex child, NEVER overlaps with buttons) */}
            <div className="hidden md:flex flex-1 items-center justify-center px-2 min-w-0 pointer-events-auto">
              <AiStatusBadge status={statusConfig} onPullModel={pullOllamaModel} onClick={() => setSettingsTab('ai')} />
            </div>

            {/* Right Section: Actions */}
            <div className="flex items-center justify-end gap-2 shrink-0 z-10">
              <ClassroomToolMenu />
              {/* Assistant Button */}
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={toggleAiDrawer}
                className={`flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-full transition-all shadow-xs cursor-pointer ${
                  isAiDrawerOpen 
                    ? 'bg-[#1550aa] text-white shadow-[#1550aa]/30 ring-4 ring-[#1550aa]/15' 
                    : 'text-[#1550aa] bg-white hover:bg-slate-50 border border-[#1550aa]/25'
                }`}
              >
                <Sparkles size={16} /> <span className="hidden sm:inline">Assistant</span>
              </motion.button>

              <motion.button 
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => { startSharing(); setIsShareOpen(true); }}
                aria-label="Share board"
                className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-xs backdrop-blur transition-all hover:bg-white hover:text-[#0a1a3a] lg:px-4"
              >
                <Share2 size={16} /> <span className="hidden lg:inline">{t('share', 'Share')}</span>
              </motion.button>

              <SaveMenu onExportClick={() => setIsExportOpen(true)} />

              {/* Panduan Penggunaan / Help Center Button */}
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsGuideOpen(true)}
                className="hidden sm:flex w-11 h-11 rounded-full bg-white/80 hover:bg-white border border-slate-200/80 items-center justify-center text-slate-600 hover:text-[#1550aa] shadow-xs transition-all cursor-pointer"
                title="Teacher guide"
              >
                <HelpCircle size={18} />
              </motion.button>

              {/* User Avatar */}
              <motion.button 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="hidden sm:block w-11 h-11 rounded-full overflow-hidden border-2 border-white shadow-xs shrink-0 cursor-pointer"
                title={t('userMenu', 'User menu')}
                onClick={() => { setEditNameValue(userName); setIsEditingName(true); }}
              >
                <div className="w-full h-full bg-[#1550aa] flex items-center justify-center text-white font-black text-sm">
                  {userName.charAt(0).toUpperCase()}
                </div>
              </motion.button>
            </div>
          </motion.header>

          {/* LOWER SECTION */}
          <div className="flex-1 flex min-h-0 relative bg-transparent p-2 lg:p-4 pt-0 gap-4 overflow-hidden">

            {/* Modals & Overlays */}
            <GsapInteractionEffects />
            <ShareDialog isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} roomId={roomId} status={roomStatus} />
            <ExportDialog isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} canvasRef={canvasRef} />
            <QuickGuideModal 
              isOpen={isGuideOpen} 
              onClose={() => setIsGuideOpen(false)} 
              onSamplePromptClick={(prompt) => {
                setChatInputText(prompt);
                if (!isAiDrawerOpen) toggleAiDrawer();
              }}
            />
            <ToolOverlay onQuizPrompt={prompt => void processUserPrompt(prompt, canvasRef)} />
            <AssistiveDock />

            {/* Mobile Sidebar Overlay */}
            <AnimatePresence>
              {isSidebarOpen && isMobileLayout && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsSidebarOpen(false)}
                  className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-30 lg:hidden"
                />
              )}
            </AnimatePresence>

            {/* 2. LEFT SIDEBAR (NAVIGATION) */}
            <AnimatePresence initial={false}>
              {isSidebarOpen && (
                <motion.aside
                  initial={{ width: 0, opacity: 0, x: -20 }}
                  animate={{ width: 260, opacity: 1, x: 0 }}
                  exit={{ width: 0, opacity: 0, x: -20 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute lg:relative left-2 top-0 bottom-2 lg:left-0 lg:bottom-0 max-h-full bg-white/95 backdrop-blur-xl rounded-4xl flex flex-col z-40 lg:z-10 shrink-0 border border-white/80 shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden"
                >
                  <div className="w-65 h-full flex flex-col">
                    <nav className="flex-1 overflow-y-auto px-4 py-6 space-y-1.5 custom-scrollbar">
                      {/* 1. Whiteboard Core */}
                      <SidebarItem
                        icon={Square}
                        label={t('whiteboard', 'Whiteboard')}
                        active={!isHistoryOpen && !isSettingsOpen && !isExportOpen}
                        onClick={() => {
                          if (isHistoryOpen) toggleHistory();
                          setSettingsTab(null);
                          setIsExportOpen(false);
                        }}
                      />

                      {/* 2. History */}
                      <SidebarItem
                        icon={Clock}
                        label={t('history', 'Session history')}
                        active={isHistoryOpen}
                        onClick={() => {
                          toggleHistory();
                          setSettingsTab(null);
                          setIsExportOpen(false);
                        }}
                      />

                      {/* 3. Export & Import */}
                      <SidebarItem
                        icon={Download}
                        label="Export & Import"
                        active={isExportOpen}
                        onClick={() => {
                          setIsExportOpen(true);
                          if (isHistoryOpen) toggleHistory();
                          setSettingsTab(null);
                        }}
                      />

                      {/* 4. Settings */}
                      <SidebarItem
                        icon={Settings}
                        label={t('settings', 'Settings')}
                        active={isSettingsOpen}
                        onClick={() => {
                          setSettingsTab(tab => tab ? null : 'ai');
                          if (isHistoryOpen) toggleHistory();
                          setIsExportOpen(false);
                          setIsGuideOpen(false);
                        }}
                      />

                      {/* 5. Guide */}
                      <SidebarItem
                        icon={HelpCircle}
                        label="Teacher guide"
                        active={isGuideOpen}
                        onClick={() => {
                          setIsGuideOpen(true);
                          if (isHistoryOpen) toggleHistory();
                          setSettingsTab(null);
                          setIsExportOpen(false);
                        }}
                      />

                      {/* 6. Landing / About (Web Only) */}
                    </nav>

                    <div className="p-5 border-t border-slate-100/80 space-y-4 bg-slate-50/50">
                      <div className="flex items-center gap-3 px-2 py-2 rounded-2xl hover:bg-white hover:shadow-sm transition-all cursor-pointer group">
                        <div className="w-11 h-11 rounded-[1.1rem] shadow-sm bg-blue-600 flex items-center justify-center text-white font-black text-lg shrink-0">
                          {userName.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          {isEditingName ? (
                            <form 
                              onSubmit={(e) => { 
                                e.preventDefault(); 
                                if (editNameValue.trim()) setUserName(editNameValue); 
                                setIsEditingName(false); 
                              }}
                              className="flex items-center gap-1"
                            >
                              <input
                                autoFocus
                                value={editNameValue}
                                onChange={(e) => setEditNameValue(e.target.value)}
                                className="text-[14px] font-bold text-slate-900 border-b border-blue-400 outline-none bg-transparent w-full"
                                onBlur={() => { if (editNameValue.trim()) setUserName(editNameValue); setIsEditingName(false); }}
                              />
                              <button type="submit" className="text-blue-600"><Check size={14} /></button>
                            </form>
                          ) : (
                            <div className="flex items-center gap-1.5" onClick={() => { setEditNameValue(userName); setIsEditingName(true); }}>
                              <div className="text-[14px] font-bold text-slate-900 truncate">{userName}</div>
                              <Pencil size={12} className="text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          )}
                          <div className="text-[12px] text-slate-500 font-medium">Class teacher</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>

            {/* 3 & 4. CANVAS AREA & VERTICAL TOOLBAR */}
            <main className="flex-1 min-w-0 relative h-full bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">

               {/* Dot Grid Background */}
               <div
                  className="absolute inset-0 pointer-events-none opacity-30 z-0"
                 style={{
                    backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
                    backgroundSize: '28px 28px'
                 }}
               />

               {/* Canvas Container */}
               <div className="absolute inset-0 z-0 flex rounded-4xl overflow-hidden">
                   <CanvasManager onCanvasReady={handleCanvasReady} />
               </div>

                <div data-board-occluder="true" className={`absolute top-3 right-3 z-50 max-w-[calc(100%-24px)] ${highContrast ? 'vaani-high-contrast' : ''}`}>
                 <ClassroomPanel
                   activeChapter={activeChapter} onChapterChange={setActiveChapter}
                   boardLanguage={boardLanguage} onBoardLanguageChange={setBoardLanguage}
                   lessonMode={lessonMode} onLessonModeChange={setLessonMode}
                   proposals={proposals} onApprove={id => approveClassroomProposal(id, canvasRef.current)}
                   onReject={dismissProposal} onPrompt={prompt => processUserPrompt(prompt, canvasRef)}
                   onReadBoard={readBoard} onUndo={undoCanvas}
                   highContrast={highContrast} onHighContrastChange={setHighContrast}
                 />
               </div>
               <div className="sr-only" aria-live="polite" aria-atomic="true">{messages.filter(m => m.role === 'model').at(-1)?.text}</div>
               {canvasRef.current && <>
                 <BoardItemBadges canvas={canvasRef.current} />
                 <BoardVoiceControls canvas={canvasRef.current} onResend={async (text, undo) => {
                   if (undo) await undoCanvas();
                   useStore.getState().setLastVoiceCommand(text);
                   useStore.getState().addMessage({ role: 'user', text });
                   await processUserPrompt(text, canvasRef, true);
                 }} />
               </>}

               {/* Page Navigation Indicator */}
               <div data-board-occluder="true" className="absolute bottom-6 left-6 z-10 flex items-center gap-1.5 p-1.5 bg-white/95 backdrop-blur-xl rounded-full shadow-lg border-2 border-[#1550aa]/15">
                {pages.map((_, idx) => (
                  <button
                    key={idx}
                    disabled={isThinking || isActing}
                    onClick={() => switchPage(idx)}
                    className={`min-w-[34px] h-8 px-2.5 rounded-full text-[13px] font-black transition-all cursor-pointer ${
                      isThinking || isActing ? 'opacity-50 cursor-not-allowed' : ''
                    } ${
                      currentPageIndex === idx 
                        ? 'bg-[#1550aa] text-white shadow-sm ring-2 ring-[#ffcc00]' 
                        : 'text-slate-500 hover:bg-slate-100 hover:text-[#0a1a3a]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
                <div className="w-px h-4 bg-[#0a1a3a]/15 mx-1" />
                <button 
                  disabled={isThinking || isActing}
                  onClick={() => addPage()}
                  className={`w-8 h-8 flex items-center justify-center rounded-full text-slate-500 transition-all cursor-pointer ${
                    isThinking || isActing ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-100 hover:text-[#1550aa]'
                  }`}
                  title="Add new page"
                >
                  <Plus size={16} strokeWidth={2.5} />
                </button>
              </div>

               {/* UI Overlay for Toolbar/Controls (mapped in ChatInterface) */}
               {canvasRef.current && (
                 <ChatInterface canvasRef={canvasRef} onOpenVoiceSettings={() => setSettingsTab('voice')} />
               )}

               <AnimatePresence>
                 {isHistoryOpen && (
                   <HistoryView onClose={toggleHistory} />
                 )}
               </AnimatePresence>

               <AnimatePresence>
                 {isSettingsOpen && (
                   <SettingsView key={settingsTab} initialTab={settingsTab ?? 'ai'} onClose={() => setSettingsTab(null)} />
                 )}
               </AnimatePresence>
               {aiStatus.checkedAt && !aiConfigured && !setupDismissed && !isSettingsOpen && (
                 <BoardSetup color={statusConfig.color} onConfigure={setSettingsTab} onDismiss={() => setSetupDismissed(true)} />
               )}

               {/* Loading State */}
               <AnimatePresence>
                 {!canvasRef.current && (
                   <motion.div
                     initial={{ opacity: 0 }}
                     animate={{ opacity: 1 }}
                     exit={{ opacity: 0 }}
                     className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-[#f8fafc]/80 backdrop-blur-sm z-10"
                   >
                     <div className="relative w-16 h-16">
                       <div className="absolute inset-0 border-4 border-blue-200 rounded-full"></div>
                       <div className="absolute inset-0 border-4 border-blue-600 rounded-full border-t-transparent animate-spin"></div>
                     </div>
                     <div className="text-[13px] font-bold tracking-[0.2em] text-slate-600 uppercase">{t('loadingCanvas', 'Loading canvas…')}</div>
                   </motion.div>
                 )}
               </AnimatePresence>
            </main>

            {/* AI Assistant Sidebar (Right) */}
            <AnimatePresence>
              {isAiDrawerOpen && (
                <motion.aside
                  initial={{ x: '100%', opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: '100%', opacity: 0 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  className={`absolute right-4 lg:right-8 top-4 lg:top-8 bottom-4 lg:bottom-8 w-[calc(100%-2rem)] sm:w-95 bg-white/95 backdrop-blur-2xl rounded-4xl border border-white flex flex-col z-50 shadow-[0_20px_60px_rgba(0,0,0,0.12)] overflow-hidden`}
                >
                  {/* Header */}
                  <div className="h-16 lg:h-18 border-b border-slate-100 flex items-center justify-between px-5 font-sans bg-white/70">
                    <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#1550aa] shrink-0 shadow-xs">
                          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
                            <path
                              d="M7 4.5v15l4.2-4.1 2.9 5.1 2.4-1.3-2.9-5H19L7 4.5Z"
                              fill="#fff"
                              stroke="#fff"
                              strokeWidth="1.2"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900 text-[15px]">Vaani Assistant</span>
                            <div className={`w-2 h-2 rounded-full ${statusConfig.dot}`} title={statusConfig.text} />
                          </div>
                          <div className="text-[11px] text-slate-400 font-medium tracking-tight">
                            {statusConfig.mode === 'ollama' ? 'Local Ollama' : 'Cloud Assistant'}
                          </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          useStore.getState().clearMessages();
                          toast.info('Conversation history cleared.');
                        }}
                        title="Clear conversation"
                        className="text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 p-2.5 rounded-2xl transition-colors active:scale-95 cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                      <button onClick={toggleAiDrawer} className="text-slate-400 hover:text-slate-700 bg-slate-50 hover:bg-slate-100 p-2.5 rounded-2xl transition-colors active:scale-95 cursor-pointer">
                        <X size={18} strokeWidth={2.5} />
                      </button>
                    </div>
                  </div>

                  {/* Chat Content */}
                  <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4 custom-scrollbar scroll-smooth">
                    {messages.length === 0 && (
                      <div className="h-full flex flex-col items-center justify-center text-center opacity-50 px-4">
                        <div className="w-16 h-16 rounded-3xl bg-slate-100 flex items-center justify-center mb-4">
                           <Sparkles size={28} className="text-slate-400" />
                        </div>
                        <p className="text-[15px] font-medium text-slate-500">{t('emptyChatPrompt', 'Ask a question or attach a document to start.')}</p>
                      </div>
                    )}
                    {messages.map((msg, i) => (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        key={i}
                        className="w-full"
                      >
                        <ChatMessageItem
                          message={msg}
                          isLatest={i === messages.length - 1}
                          isThinking={isThinking}
                        />
                      </motion.div>
                    ))}
                    {isThinking && (
                      <div className="flex flex-col items-start w-full my-1">
                        <ProcessingStatusHud onCancel={abortTask} />
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Input Bar */}
                  <div className="p-4 lg:p-5 border-t border-slate-100 bg-white/90 backdrop-blur-xl shadow-[0_-10px_40px_rgba(0,0,0,0.03)] z-10 font-sans relative shrink-0">
                    <AttachedDocumentBadge className="mb-2" />

                    {/* Quick Document Action Pills (Only when document is attached) */}
                    {attachedDocument && !isThinking && (
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const prompt = `Create a structured concept map from the attached document "${attachedDocument.name}" on the board.`;
                            useStore.getState().addMessage({ role: 'user', text: prompt });
                            await processUserPrompt(prompt, canvasRef);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 text-[#1550aa] border border-blue-200/80 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                        >
                          <Network size={12} />
                          <span>Create concept map</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const prompt = `Summarise the key teaching points from the attached document "${attachedDocument.name}" as board notes.`;
                            useStore.getState().addMessage({ role: 'user', text: prompt });
                            await processUserPrompt(prompt, canvasRef);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                        >
                          <FileText size={12} />
                          <span>Summarise lesson</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const prompt = `Create five quiz questions to check understanding of the attached document "${attachedDocument.name}".`;
                            useStore.getState().addMessage({ role: 'user', text: prompt });
                            await processUserPrompt(prompt, canvasRef);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                        >
                          <HelpCircle size={12} />
                          <span>Create interactive quiz</span>
                        </button>
                      </div>
                    )}

                    <p className="mb-2 text-xs text-slate-600">Speak into the built in microphone to transcribe commands locally.</p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (isThinking) return;
                        if (!chatInputText.trim() && !attachedDocument && !lastUploadedImage) return;
                        const defaultText = attachedDocument
                          ? (attachedDocument.category === 'image'
                              ? t('pleaseAnalyzeImage', 'Please analyse this image.')
                              : t('pleaseAnalyzeDocument', 'Please analyse this document and summarise its key points on the board.'))
                          : (lastUploadedImage ? t('pleaseAnalyzeImage', 'Please analyse this image.') : '');
                        const text = chatInputText.trim() || defaultText;
                        setChatInputText('');
                        useStore.getState().addMessage({ role: 'user', text });
                        await processUserPrompt(text, canvasRef);
                      }}
                      className="flex items-end gap-2 w-full border-[1.5px] border-slate-200 rounded-3xl p-1.5 bg-slate-50/50 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10 focus-within:border-blue-400 transition-all shadow-inner"
                    >
                        <div className="flex items-center pb-0.5">
                          <FileUploadButton
                            className="text-slate-400 hover:text-blue-600 transition-colors p-2.5 rounded-[1.1rem] hover:bg-blue-50 ml-0.5 active:scale-95"
                            icon={<Plus size={20} />}
                            title={t('uploadFileOrImage', 'Upload file / document / image')}
                            disabled={isThinking}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              useStore.getState().toggleAiDrawer();
                              setTimeout(() => window.dispatchEvent(new Event('start-mic')), 300);
                            }}
                            disabled={isThinking}
                            className={`text-slate-400 hover:text-blue-600 transition-colors p-2.5 rounded-[1.1rem] hover:bg-blue-50 active:scale-95 ${isThinking ? 'opacity-40 pointer-events-none' : ''}`}
                            title="Use the board microphone"
                          >
                            <Mic size={20} />
                          </button>
                        </div>
                        <textarea
                          id="classroom-command-input"
                          autoFocus
                          aria-label="Classroom command"
                          value={chatInputText}
                          onChange={(e) => {
                            setChatInputText(e.target.value);
                            e.target.style.height = 'auto';
                            e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.currentTarget.form?.requestSubmit();
                            }
                          }}
                          rows={1}
                          disabled={isThinking}
                          placeholder={isThinking 
                            ? t('vaaniIsThinking', 'Vaani Board is thinking…')
                            : (attachedDocument 
                                ? (attachedDocument.category === 'pdf' 
                                    ? 'Ask about this PDF…'
                                    : 'Ask about this document…')
                                : t('askSomething', 'Type a classroom command…'))}
                          className="flex-1 w-full bg-transparent border-none outline-none text-[14.5px] font-semibold text-slate-800 placeholder-slate-400 px-2 py-2 resize-none max-h-40 min-h-[38px] leading-relaxed disabled:opacity-50 disabled:cursor-not-allowed overflow-y-auto"
                        />
                         <div className="pb-0.5">
                           <button
                             type="submit"
                             disabled={isThinking || (!chatInputText.trim() && !attachedDocument && !lastUploadedImage)}
                             className={`p-3 rounded-[1.2rem] transition-all duration-200 mr-0.5 ${isThinking ? 'bg-slate-100 text-slate-400 scale-95 pointer-events-none opacity-50' : (chatInputText.trim() || attachedDocument || lastUploadedImage ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 active:scale-90 scale-100' : 'bg-slate-100 text-slate-400 scale-95 pointer-events-none')}`}
                           >
                             <Send size={18} />
                           </button>
                         </div>
                    </form>
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        </>
      )}
    </div>
  );
};

const Layout: React.FC = () => {
  return (
    <ErrorBoundary>
      <App />
      <ToastContainer />
    </ErrorBoundary>
  );
};

export default Layout;

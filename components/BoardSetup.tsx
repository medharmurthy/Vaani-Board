import { useEffect, useRef } from 'react';
import { KeyRound, Mic, X } from 'lucide-react';
import { checkWhisperDownload, useWhisper } from '../services/whisper';

export function BoardSetup({ color, onConfigure, onDismiss }: {
  color: string;
  onConfigure: (tab: 'ai' | 'voice') => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const whisperReady = useWhisper(state => state.state === 'ready');
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    void checkWhisperDownload();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="board-setup-title" onCancel={event => { event.preventDefault(); onDismiss(); }}
      className={`fixed inset-0 m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-3xl border p-5 shadow-2xl backdrop:bg-slate-900/25 sm:p-7 ${color}`}>
      <button type="button" aria-label="Dismiss board setup" onClick={onDismiss}
        className="absolute right-3 top-3 grid size-10 place-items-center rounded-full transition hover:bg-white/70">
        <X size={20} />
      </button>
      <h2 id="board-setup-title" className="pr-10 text-xl font-bold">Set up your board</h2>
      <p className="mt-2 text-sm">Connect an AI provider and choose a speech recognition model. You can start using the board now.</p>
      <div className="mt-5 grid gap-2">
        <button type="button" onClick={() => onConfigure('ai')}
          className="flex min-h-12 items-center gap-3 rounded-xl border border-current bg-white/60 px-4 text-left text-sm font-semibold hover:bg-white">
          <KeyRound size={18} /> Configure an AI API key
        </button>
        <button type="button" onClick={() => onConfigure('voice')}
          className="flex min-h-12 items-center gap-3 rounded-xl border border-current bg-white/60 px-4 text-left text-sm font-semibold hover:bg-white">
          <Mic size={18} /> {whisperReady ? 'Manage speech recognition' : 'Set up speech recognition'}
        </button>
      </div>
      <button type="button" onClick={onDismiss} className="mt-3 min-h-11 text-sm font-semibold underline underline-offset-4">Continue to board</button>
    </dialog>
  );
}

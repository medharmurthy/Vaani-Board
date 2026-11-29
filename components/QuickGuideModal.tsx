import { X } from 'lucide-react';

const examples = [
  'Draw a labelled diagram of the digestive system.',
  'Start a three-minute timer.',
  'Write on the board. Plants make their own food.',
  'Read the board aloud.',
  'Move item 1 to the left.',
  'Show the selected chapter exercises.',
];

export function QuickGuideModal({ onClose, isOpen = true, onSamplePromptClick }: {
  onClose: () => void;
  isOpen?: boolean;
  onSamplePromptClick?: (prompt: string) => void;
}) {
  if (!isOpen) return null;
  return <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <section role="dialog" aria-modal="true" aria-label="Teacher guide" className="w-full max-w-xl max-h-[90vh] overflow-auto rounded-2xl bg-white p-6 text-slate-900">
      <button className="float-right min-h-12 min-w-12" onClick={onClose} aria-label="Close guide"><X /></button>
      <h1 className="text-2xl font-bold">Teacher guide</h1>
      <p className="mt-4">Open Tools for attendance, calculator, timer, quizzes, and more. With a Wispr API key, tap the mic or hold Space to speak. With the Wispr Flow desktop app, dictate into the Assistant command field and press Enter.</p>
      <ul className="mt-4 space-y-2">{examples.map(example => <li key={example}>
        <button type="button" className="min-h-11 w-full rounded-lg bg-blue-50 px-3 text-left hover:bg-blue-100" onClick={() => { onSamplePromptClick?.(example); onClose(); }}>{example}</button>
      </li>)}</ul>
      <p className="mt-4">In Dictate mode, pauses add text to one card. Say “next line,” “full stop,” or “stop writing.” Use Share to let students follow in their browsers.</p>
    </section>
  </div>;
}

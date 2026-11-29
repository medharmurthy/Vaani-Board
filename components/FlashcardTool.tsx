
import React, { useState } from 'react';
import { motion } from 'motion/react';

interface FlashcardToolProps {
  config: {
    front?: string;
    back?: string;
  };
  onEdit?: (config: { front: string; back: string }) => void;
}

export const FlashcardTool: React.FC<FlashcardToolProps> = ({ config, onEdit }) => {
  const [isFlipped, setIsFlipped] = useState(false);

  const [editing, setEditing] = useState(false);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const showEditor = onEdit && (editing || (!config.front && !config.back));
  if (showEditor) return <form className="space-y-3 p-4" onSubmit={event => {
    event.preventDefault();
    if (!front.trim() || !back.trim()) return;
    onEdit({ front: front.trim(), back: back.trim() });
    setEditing(false);
  }}>
    <label className="block">Question<input required className="block w-full rounded border p-2" value={front} maxLength={240} onChange={event => setFront(event.target.value)} /></label>
    <label className="block">Answer<input required className="block w-full rounded border p-2" value={back} maxLength={500} onChange={event => setBack(event.target.value)} /></label>
    <button type="submit" className="min-h-11 rounded-lg bg-blue-700 px-3 text-white">Save flashcard</button>
    {editing && <button type="button" className="ml-2 min-h-11 px-3" onClick={() => setEditing(false)}>Cancel</button>}
  </form>;

  return <div className="flex h-full flex-col">
    {onEdit && <button type="button" className="self-end min-h-10 px-3 text-sm" onClick={() => {
      setFront(config.front || '');
      setBack(config.back || '');
      setEditing(true);
    }}>Edit flashcard</button>}
    <button type="button" aria-label={isFlipped ? 'Show flashcard question' : 'Show flashcard answer'}
      className="w-full flex-1 min-h-0 p-6 bg-slate-50 flex items-center justify-center cursor-pointer select-none"
      onClick={() => setIsFlipped(!isFlipped)}
      style={{ perspective: '1000px' }}
    >
      <motion.div
        className="relative w-full h-full"
        initial={false}
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.6, type: 'spring', stiffness: 260, damping: 20 }}
        style={{ transformStyle: 'preserve-3d' }}
      >
        {/* Front */}
        <div 
          className="absolute inset-0 w-full h-full bg-white border-2 border-indigo-200 rounded-2xl shadow-xl flex flex-col items-center justify-center p-8 backface-hidden"
          style={{ backfaceVisibility: 'hidden' }}
        >
          <span className="text-xs font-bold text-indigo-300 uppercase tracking-widest mb-4">Question</span>
          <h2 className="text-2xl font-bold text-slate-800 text-center leading-tight">
            {config.front || 'Front of Card'}
          </h2>
        </div>

        {/* Back */}
        <div 
          className="absolute inset-0 w-full h-full bg-indigo-600 border-2 border-indigo-400 rounded-2xl shadow-xl flex flex-col items-center justify-center p-8 backface-hidden"
          style={{ 
            backfaceVisibility: 'hidden', 
            transform: 'rotateY(180deg)' 
          }}
        >
          <span className="text-xs font-bold text-indigo-200 uppercase tracking-widest mb-4">Answer</span>
          <p className="text-xl text-white text-center leading-relaxed font-medium">
            {config.back || 'Back of Card'}
          </p>
        </div>
      </motion.div>
    </button>
  </div>;
};

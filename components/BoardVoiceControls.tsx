import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { boardItems, confirmBoardEdit } from '../services/boardVoiceCommands';

type Badge = { id: string; number: number; x: number; y: number };

export function BoardItemBadges({ canvas }: { canvas: any }) {
  const [badges, setBadges] = useState<Badge[]>([]);
  const cards = useStore(state => state.domElements);
  const pending = useStore(state => state.pendingBoardCommand);
  const lastItem = useStore(state => state.lastBoardItemId);
  useEffect(() => {
    if (!canvas) return;
    const update = () => {
      const [scale, , , , left, top] = canvas.viewportTransform;
      const badges = boardItems(canvas).flatMap(({ id, number, card, object }) => {
        const bounds = object?.getBoundingRect(false, true);
        const x = card ? (card.x - card.width * card.scaleX / 2) * scale + left : bounds.left;
        const y = card ? (card.y - card.height * card.scaleY / 2) * scale + top : bounds.top;
        return x < canvas.width && x > -24 && y < canvas.height && y > -24 ? [{ id, number, x, y }] : [];
      });
      setBadges(previous => previous.length === badges.length && previous.every((old, i) =>
        old.id === badges[i].id && old.x === badges[i].x && old.y === badges[i].y) ? previous : badges);
    };
    const touch = (event: any) => {
      const id = event.target?.id || event.selected?.[0]?.id;
      if (id) useStore.setState({ lastBoardItemId: id });
    };
    canvas.on('after:render', update);
    canvas.on('mouse:down', touch);
    canvas.on('object:added', touch);
    update();
    return () => {
      canvas.off('after:render', update);
      canvas.off('mouse:down', touch);
      canvas.off('object:added', touch);
    };
  }, [canvas, cards]);
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
    {badges.map(({ id, number, x, y }) => (
      <span key={id} style={{ left: Math.max(2, x), top: Math.max(2, y - 23) }} className={`absolute min-w-6 h-6 flex items-center justify-center rounded-full px-1 text-xs font-bold shadow-sm ${pending?.kind === 'target' ? 'motion-safe:animate-pulse bg-amber-300 text-slate-950' : lastItem === id ? 'bg-blue-700 text-white' : 'bg-slate-800 text-white'}`}>{number}</span>
    ))}
  </div>;
}

export function BoardVoiceControls({ canvas, onResend }: { canvas: any; onResend: (text: string, undo: boolean) => Promise<void> }) {
  const { voiceMode, setVoiceMode, lastVoiceCommand, pendingBoardCommand, isThinking, isActing } = useStore();
  const [correction, setCorrection] = useState<string | null>(null);
  return <div data-board-occluder="true" className="absolute z-40 bottom-24 left-1/2 -translate-x-1/2 flex w-max max-w-[calc(100%-24px)] flex-col items-center gap-2 text-sm">
    {pendingBoardCommand?.kind === 'confirm' && <div role="group" aria-label={pendingBoardCommand.label} className="rounded-xl bg-white px-3 py-2 shadow-lg border border-amber-300">
      <p role="status" className="font-semibold">{pendingBoardCommand.label}</p>
      <button type="button" className="min-h-11 px-3 rounded-lg text-red-800 font-semibold" onClick={() => confirmBoardEdit(canvas, true)}>Confirm</button>
      <button type="button" className="min-h-11 px-3 rounded-lg" onClick={() => confirmBoardEdit(canvas, false)}>Cancel</button>
    </div>}
    {pendingBoardCommand?.kind === 'target' && <p role="status" className="rounded-xl bg-amber-100 px-4 py-2 font-semibold text-slate-900">Which item number?</p>}
    {correction !== null ? <form className="flex w-[min(440px,90vw)] flex-wrap items-center gap-2 rounded-xl bg-white border border-slate-300 p-2 shadow-lg" onSubmit={event => {
      event.preventDefault();
      if (!correction.trim() || isThinking || isActing) return;
      const undo = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'undo';
      void onResend(correction.trim(), undo);
      setCorrection(null);
    }}>
      <input autoFocus aria-label="Correct transcript" className="w-full min-h-11 rounded-lg border border-slate-300 px-3" value={correction} onChange={event => setCorrection(event.target.value)} />
      <button type="submit" className="min-h-11 rounded-lg bg-blue-700 px-3 text-white" disabled={!correction.trim() || isThinking || isActing}>Resend</button>
      <button type="submit" value="undo" className="min-h-11 rounded-lg border border-slate-300 px-3" disabled={!correction.trim() || isThinking || isActing}>Undo and resend</button>
      <button type="button" className="min-h-11 px-2" onClick={() => setCorrection(null)}>Cancel</button>
    </form> : lastVoiceCommand && <button type="button" onClick={() => setCorrection(lastVoiceCommand)} aria-label="Correct last transcript" title="Correct last transcript" className="max-w-[min(500px,85vw)] min-h-11 truncate rounded-xl bg-slate-900 px-4 text-white shadow-md">
      <span aria-live="polite">{lastVoiceCommand}</span>
    </button>}
    <div role="group" aria-label="Voice mode" className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-md">
      {(['command', 'dictate'] as const).map(mode => <button type="button" key={mode} aria-pressed={voiceMode === mode} className={`min-h-11 min-w-20 rounded-lg px-3 font-semibold capitalize ${voiceMode === mode ? 'bg-blue-700 text-white' : 'text-slate-700'}`} onClick={() => setVoiceMode(mode)}>{mode}</button>)}
    </div>
  </div>;
}

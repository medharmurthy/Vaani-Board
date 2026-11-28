import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { boardToText } from '../utils/boardToText';
import { speakText, stopSpeaking } from '../services/speechService';
import { toast } from '../utils/toast';

function announceCaption(text: string) {
  window.dispatchEvent(new CustomEvent('vaani:read-caption', { detail: text }));
}

function getCard(id: string) {
  return document.querySelector<HTMLElement>(`[data-board-card-id="${CSS.escape(id)}"]`);
}

function highlightItem(canvas: any, id: string) {
  const card = getCard(id);
  if (card) {
    const originalOutline = card.style.outline;
    card.style.outline = '3px solid #2563eb';
    return () => { card.style.outline = originalOutline; };
  }
  const item = canvas?.getObjects().find((object: { id?: string }) => object.id === id);
  if (!item) return () => {};
  const draw = (event: { ctx: CanvasRenderingContext2D }) => {
    const bounds = item.getBoundingRect();
    event.ctx.save();
    event.ctx.strokeStyle = '#2563eb';
    event.ctx.lineWidth = 3;
    event.ctx.strokeRect(bounds.left - 5, bounds.top - 5, bounds.width + 10, bounds.height + 10);
    event.ctx.restore();
  };
  canvas.on('after:render', draw);
  canvas.requestRenderAll();
  return () => { canvas.off('after:render', draw); canvas.requestRenderAll(); };
}

function captionDelay(text: string, signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timeout = setTimeout(finish, Math.min(9_000, Math.max(1_800, text.length * 70)));
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function useBoardReader(canvasRef: { current: any }) {
  const [isReading, setReading] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const stop = useCallback(() => { stopSpeaking(); }, []);

  useEffect(() => {
    const abortRead = () => reading.current?.abort();
    window.addEventListener('vaani:stop-speaking', abortRead);
    return () => {
      abortRead();
      window.removeEventListener('vaani:stop-speaking', abortRead);
    };
  }, []);

  const readBoard = useCallback(async () => {
    stopSpeaking();
    const state = useStore.getState();
    const canvas = canvasRef.current;
    const items = boardToText(canvas?.getObjects?.() || [], state.domElements, state.boardLanguage, id => {
      const card = getCard(id);
      if (!card) return [];
      return [...card.querySelectorAll('svg title, svg desc, svg text')].map(label => label.textContent || '');
    });
    if (!items.length) { toast.info('The board is empty.'); return; }

    const controller = new AbortController();
    reading.current = controller;
    let warned = false;
    setReading(true);
    try {
      for (const item of items) {
        if (controller.signal.aborted) break;
        const clearHighlight = highlightItem(canvas, item.id);
        try {
          for (const text of item.segments) {
            if (controller.signal.aborted) break;
            announceCaption(text);
            try { await speakText(text, item.language || state.boardLanguage, { interruptBoardReader: false }); }
            catch (error) {
              if (!warned) {
                toast.warning(error instanceof Error ? error.message : 'Read-aloud unavailable.');
                warned = true;
              }
              await captionDelay(text, controller.signal);
            }
          }
        } finally {
          clearHighlight();
        }
      }
    } finally {
      if (reading.current === controller) {
        reading.current = null;
        announceCaption('');
        setReading(false);
      }
    }
  }, [canvasRef]);
  return { readBoard, stop, isReading };
}

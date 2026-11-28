import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../store';
import type { BoardSession } from '../types';

const db = new Map<string, BoardSession>();
vi.mock('../services/db', () => ({
  saveSessionToDb: async (session: BoardSession) => { db.set(session.id, session); },
  getSessionFromDb: async (id: string) => db.get(id),
  getAllSessionsFromDb: async () => Array.from(db.values()),
  deleteSessionFromDb: async (id: string) => { db.delete(id); },
}));

describe('local lesson autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useStore.getState().createNewSession();
    useStore.setState({ sessions: [] });
    db.clear();
  });

  afterEach(() => vi.useRealTimers());

  it('saves a first edit and reopens the lesson with its chapter and language', async () => {
    const state = useStore.getState();
    state.setBoardLanguage('ta');
    state.setActiveChapter('science-03');
    state.updatePageData(0, { objects: [{ type: 'text', text: 'Water cycle' }] }, {});
    expect(useStore.getState().currentSessionId).toBeNull();

    await vi.advanceTimersByTimeAsync(3500);
    const id = useStore.getState().currentSessionId!;
    expect(db.get(id)).toMatchObject({ boardLanguage: 'ta', activeChapter: 'science-03' });
    expect(vi.getTimerCount()).toBe(0);

    state.createNewSession();
    state.setBoardLanguage('en');
    await state.loadSessionData(id);
    const restored = useStore.getState();
    expect(restored.pages[0].canvas).toEqual({ objects: [{ type: 'text', text: 'Water cycle' }] });
    expect(restored.boardLanguage).toBe('ta');
    expect(restored.activeChapter).toBe('science-03');
  });

  it('keeps pending edits with the old lesson when creating a new lesson immediately', async () => {
    const state = useStore.getState();
    state.updatePageData(0, { objects: [{ type: 'circle' }] }, {});
    state.createNewSession();
    expect(useStore.getState().currentSessionId).toBeNull();
    await state.loadSessions();
    expect(db.size).toBe(1);
    expect(Array.from(db.values())[0].pages[0].canvas).toEqual({ objects: [{ type: 'circle' }] });
    expect(useStore.getState().pages[0].canvas).toEqual({});
  });
});

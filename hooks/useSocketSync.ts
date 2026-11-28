import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useStore } from '../store';
import type { BoardRoomUpdate, CanvasJson, ClientToServerEvents, ServerToClientEvents } from '../types';
import {
  createRoomCredentials, MAX_SHARED_BOARD_BYTES, readRoomCredentials, saveRoomCredentials,
  sharedOverlays, type RoomCredentials,
} from '../utils/roomSharing';

type BoardSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type RoomStatus = { state: 'idle' | 'connecting' | 'live' | 'offline'; message?: string };

export function useSocketSync(canvasRef: React.RefObject<any>, canvasReady: boolean) {
  const [viewerRoom] = useState(() => new URLSearchParams(window.location.search).get('room'));
  const isViewer = viewerRoom !== null;
  const sessionId = useStore(state => state.currentSessionId);
  const sessionStamp = useStore(state => state.sessionLoadTimestamp);
  const previousSession = useRef({ id: sessionId, stamp: sessionStamp });
  const [host, setHost] = useState<RoomCredentials | null>(() =>
    !isViewer && sessionId ? readRoomCredentials(sessionId) : null,
  );
  const [status, setStatus] = useState<RoomStatus>({ state: isViewer ? 'connecting' : 'idle' });
  const roomId = viewerRoom ?? host?.roomId ?? '';

  useLayoutEffect(() => {
    useStore.getState().setIsViewerUrl(isViewer);
    return () => useStore.getState().setIsViewerUrl(false);
  }, [isViewer]);

  useLayoutEffect(() => {
    const previous = previousSession.current;
    previousSession.current = { id: sessionId, stamp: sessionStamp };
    if (isViewer || (previous.id === sessionId && previous.stamp === sessionStamp)) return;
    const promotedDraft = !previous.id && sessionId && previous.stamp === sessionStamp;
    if (promotedDraft && host) {
      saveRoomCredentials(sessionId, host);
    } else {
      setHost(sessionId ? readRoomCredentials(sessionId) : null);
    }
  }, [host, sessionId, sessionStamp, isViewer]);

  const startSharing = () => {
    if (isViewer || host) return;
    const credentials = createRoomCredentials();
    // Assign an ID even when sharing a blank lesson so its link can be reopened.
    if (!sessionId) void useStore.getState().saveCurrentSession().catch(() => {});
    const savedId = useStore.getState().currentSessionId;
    if (savedId) saveRoomCredentials(savedId, credentials);
    setHost(credentials);
  };

  useEffect(() => {
    if (!roomId || !canvasReady || !canvasRef.current) {
      if (!isViewer) setStatus({ state: 'idle' });
      else if (!roomId) setStatus({ state: 'offline', message: 'This classroom link is incomplete.' });
      return;
    }
    const canvas = canvasRef.current;
    const openedLesson = previousSession.current;
    const lessonIsCurrent = () => {
      const state = useStore.getState();
      return state.sessionLoadTimestamp === openedLesson.stamp &&
        (!openedLesson.id || state.currentSessionId === openedLesson.id);
    };

    let active = true;
    let joined = false;
    let sendTimer: ReturnType<typeof setTimeout> | undefined;
    let pending: { canvas?: boolean; overlays?: boolean; viewport?: boolean } = {};
    let latestCanvas: CanvasJson | undefined;
    let applyingCanvas = false;

    setStatus({ state: 'connecting' });
    const apiUrl = (import.meta as ImportMeta & { env: { VITE_API_URL?: string } }).env.VITE_API_URL;
    const socket: BoardSocket = io(apiUrl || window.location.origin, {
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      timeout: 5000,
    });

    const applyCanvas = () => {
      if (!active || applyingCanvas || !latestCanvas) return;
      const snapshot = Array.isArray(latestCanvas) ? { objects: latestCanvas } : latestCanvas;
      latestCanvas = undefined;
      applyingCanvas = true;
      canvas.__loadingPage = true;
      try {
        canvas.loadFromJSON(snapshot, () => {
          if (!active) return;
          canvas.getObjects().forEach((object: any) => object.set({ selectable: false, evented: false }));
          canvas.requestRenderAll();
          canvas.__loadingPage = false;
          applyingCanvas = false;
          applyCanvas();
        });
      } catch {
        canvas.__loadingPage = false;
        applyingCanvas = false;
        setStatus({ state: 'offline', message: 'This board could not be displayed. Reload the link to retry.' });
      }
    };

    const send = () => {
      sendTimer = undefined;
      if (!active || !joined || !lessonIsCurrent() || !socket.connected) return;
      if (canvas.__loadingPage) {
        sendTimer = setTimeout(send, 120);
        return;
      }
      const state = useStore.getState();
      const update: BoardRoomUpdate = {};
      if (pending.canvas) {
        const snapshot = canvas.toJSON(['id', 'zIndex', 'isDomPlaceholder']);
        snapshot.objects = snapshot.objects.filter((object: any) =>
          !object.isDomPlaceholder && !['agent_cursor', 'spatial_indicator'].includes(object.id),
        );
        update.canvas = snapshot;
      }
      if (pending.overlays) {
        update.domElements = sharedOverlays(state.domElements);
        update.boardLanguage = state.boardLanguage;
      }
      if (pending.viewport) update.viewport = state.viewportTransform;
      pending = {};
      if (new TextEncoder().encode(JSON.stringify(update)).length >= MAX_SHARED_BOARD_BYTES) {
        setStatus({ state: 'offline', message: 'This board is too large to share. Try reducing images or attachments.' });
        return;
      }
      socket.timeout(5000).emit('board-update', update, (error, reply) => {
        if (!active || !socket.connected) return;
        if (error) setStatus({ state: 'offline', message: 'The board update did not reach the server.' });
        else if (reply.ok === false) setStatus({ state: 'offline', message: reply.message });
        else setStatus(current => current.state === 'live' ? current : { state: 'live' });
      });
    };

    const queue = (changes: typeof pending) => {
      Object.assign(pending, changes);
      sendTimer ??= setTimeout(send, 120);
    };

    socket.on('connect', () => {
      if (!isViewer && !lessonIsCurrent()) return;
      socket.timeout(5000).emit('join-room', { roomId, hostToken: isViewer ? undefined : host?.hostToken }, (error, reply) => {
        if (!active || !socket.connected) return;
        if (error || reply.ok === false) {
          setStatus({ state: 'offline', message: reply?.ok === false ? reply.message : 'Could not reach the classroom server.' });
          return;
        }
        joined = true;
        if (isViewer) setStatus({ state: 'live' });
        else queue({ canvas: true, overlays: true, viewport: true });
      });
    });

    socket.on('disconnect', () => {
      joined = false;
      if (active) setStatus({ state: 'offline', message: 'Connection interrupted. Trying to reconnect…' });
    });
    socket.on('connect_error', () => {
      if (active) setStatus({ state: 'offline', message: 'Could not reach the classroom server.' });
    });

    socket.on('board-state', ({ canvas: snapshot, viewport, domElements, boardLanguage }) => {
      if (!isViewer) return;
      const state = useStore.getState();
      if (viewport) {
        canvas.setViewportTransform(viewport);
        canvas.requestRenderAll();
        state.setViewport(Math.hypot(viewport[0], viewport[1]), viewport);
      }
      if (boardLanguage) useStore.setState({ boardLanguage });
      if (domElements) state.setDomElements(domElements);
      if (snapshot) {
        latestCanvas = snapshot;
        applyCanvas();
      }
    });

    const onCanvasChange = () => queue({ canvas: true });
    const events = ['object:added', 'object:modified', 'object:removed', 'path:created'] as const;
    if (!isViewer) events.forEach(event => canvas.on(event, onCanvasChange));

    const unsubscribe = !isViewer ? useStore.subscribe((state, previous) => {
      if (!lessonIsCurrent() || !joined) return;
      const pageChanged = state.pageLoadVersion !== previous.pageLoadVersion;
      const turnFinished = previous.isActing && !state.isActing;
      if (pageChanged || turnFinished) queue({ canvas: true, overlays: true, viewport: true });
      else {
        if (state.domElements !== previous.domElements || state.boardLanguage !== previous.boardLanguage) queue({ overlays: true });
        if (state.viewportTransform !== previous.viewportTransform) queue({ viewport: true });
      }
    }) : undefined;

    return () => {
      active = false;
      clearTimeout(sendTimer);
      unsubscribe?.();
      if (!isViewer) events.forEach(event => canvas.off(event, onCanvasChange));
      socket.disconnect();
    };
  }, [canvasReady, canvasRef, host, isViewer, roomId]);

  return { roomId, isViewer, startSharing, roomStatus: status };
}

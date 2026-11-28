import type { DomElementState } from '../types';

export const MAX_SHARED_BOARD_BYTES = 8 * 1024 * 1024;

export interface RoomCredentials {
  roomId: string;
  hostToken: string;
}

export function readRoomCredentials(sessionId: string): RoomCredentials | null {
  try {
    const value = JSON.parse(localStorage.getItem(`vaani_room_${sessionId}`) || 'null');
    if (typeof value?.roomId === 'string' && /^[0-9a-f]{24}$/.test(value.roomId) &&
        typeof value.hostToken === 'string' && /^[0-9a-f]{64}$/.test(value.hostToken)) return value;
  } catch {
    // Browsers can disable local storage. Sharing then lasts for the active page.
  }
  return null;
}

export function saveRoomCredentials(sessionId: string, credentials: RoomCredentials) {
  try { localStorage.setItem(`vaani_room_${sessionId}`, JSON.stringify(credentials)); } catch {}
}

export function clearRoomCredentials(sessionId: string) {
  try { localStorage.removeItem(`vaani_room_${sessionId}`); } catch {}
}

export function createRoomCredentials(): RoomCredentials {
  const randomHex = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  return { roomId: randomHex(12), hostToken: randomHex(32) };
}

export function sharedOverlays(elements: Record<string, DomElementState>) {
  return Object.fromEntries(Object.entries(elements).filter(([, element]) =>
    !['ATTENDANCE', 'PRESENSI', 'SCOREBOARD', 'PAPAN_SKOR'].includes(String(element?.componentType || '').toUpperCase()),
  ));
}

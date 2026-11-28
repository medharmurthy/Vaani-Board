import { createHash, timingSafeEqual } from 'node:crypto';
import type { Server } from 'socket.io';
import type {
  BoardRoomUpdate, ClientToServerEvents, RoomReply, RoomState,
  ServerToClientEvents, SocketData, SocketInterServerEvents,
} from '../types';
import { LANGUAGE_PROFILES } from '../utils/languages';
import { MAX_SHARED_BOARD_BYTES, sharedOverlays } from '../utils/roomSharing';

type BoardServer = Server<ClientToServerEvents, ServerToClientEvents, SocketInterServerEvents, SocketData>;
type BoardRooms = Map<string, RoomState>;

const roomIdPattern = /^[a-zA-Z0-9_-]{1,64}$/;
const newRoomIdPattern = /^[0-9a-f]{24}$/;
const tokenPattern = /^[0-9a-f]{64}$/;
const maxRooms = 128;

const hashToken = (token: string) => createHash('sha256').update(token).digest();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCanvas(value: unknown) {
  const objects = Array.isArray(value) ? value : isRecord(value) ? value.objects : undefined;
  return Array.isArray(objects) && objects.length <= 2500 && objects.every(isRecord);
}

function isViewport(value: unknown) {
  return Array.isArray(value) && value.length === 6 &&
    value.every(entry => typeof entry === 'number' && Number.isFinite(entry) && Math.abs(entry) <= 100_000_000) &&
    Math.abs(value[0] * value[3] - value[1] * value[2]) > 0;
}

function isOverlayMap(value: unknown) {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 250 && entries.every(([id, element]) =>
    roomIdPattern.test(id) && isRecord(element) && element.id === id &&
    [element.x, element.y, element.width, element.height].every(n => typeof n === 'number' && Number.isFinite(n)) &&
    Number(element.width) > 0 && Number(element.height) > 0,
  );
}

function isBoardUpdate(update: unknown): update is BoardRoomUpdate {
  return isRecord(update) &&
    (update.canvas === undefined || isCanvas(update.canvas)) &&
    (update.viewport === undefined || isViewport(update.viewport)) &&
    (update.domElements === undefined || isOverlayMap(update.domElements)) &&
    (update.boardLanguage === undefined || typeof update.boardLanguage === 'string' && Object.hasOwn(LANGUAGE_PROFILES, update.boardLanguage));
}

export function attachBoardRooms(io: BoardServer, rooms: BoardRooms, onChange: () => void) {
  io.on('connection', socket => {
    socket.on('join-room', async (request, reply) => {
      if (typeof reply !== 'function') return;
      if (!isRecord(request) || typeof request.roomId !== 'string' || !roomIdPattern.test(request.roomId) ||
        (request.hostToken !== undefined && (typeof request.hostToken !== 'string' || !tokenPattern.test(request.hostToken)))) {
        reply({ ok: false, message: 'Invalid classroom link.' });
        return;
      }

      // A socket has one room identity for its lifetime. Reconnect to switch lessons.
      if (socket.data.roomId) {
        reply({ ok: false, message: 'This connection has already joined a classroom.' });
        return;
      }

      const { roomId, hostToken } = request;
      let room = rooms.get(roomId);
      if (!room && hostToken && newRoomIdPattern.test(roomId) && rooms.size < maxRooms) {
        room = { state: [], lastViewport: null, domElements: {}, hostTokenHash: hashToken(hostToken).toString('hex') };
        rooms.set(roomId, room);
        onChange();
      }

      if (!room) {
        reply({ ok: false, message: hostToken ? 'The server could not open this classroom.' : 'This classroom is unavailable. Ask your teacher to check the link.' });
        return;
      }

      if (hostToken) {
        const expected = Buffer.from(room.hostTokenHash || '', 'hex');
        if (expected.length !== 32 || !timingSafeEqual(expected, hashToken(hostToken))) {
          reply({ ok: false, message: 'This browser cannot publish to that classroom.' });
          return;
        }
      }

      socket.data.roomId = roomId;
      socket.data.canWrite = !!hostToken;
      await socket.join(roomId);
      if (!hostToken) socket.emit('board-state', {
        canvas: room.state,
        viewport: room.lastViewport || undefined,
        domElements: sharedOverlays(room.domElements || {}),
        boardLanguage: room.boardLanguage,
      });
      reply({ ok: true });
    });

    socket.on('board-update', (update, reply) => {
      const respond = (result: RoomReply) => { if (typeof reply === 'function') reply(result); };
      const roomId = socket.data.roomId;
      const room = roomId && rooms.get(roomId);
      if (!room || !socket.data.canWrite) {
        respond({ ok: false, message: 'Only the teacher can change the shared board.' });
        return;
      }

      if (!isBoardUpdate(update)) {
        respond({ ok: false, message: 'The board update was invalid.' });
        return;
      }

      const publicUpdate: BoardRoomUpdate = {
        canvas: update.canvas,
        viewport: update.viewport,
        domElements: update.domElements && sharedOverlays(update.domElements),
        boardLanguage: update.boardLanguage,
      };
      const updatedRoom: RoomState = {
        ...room,
        state: publicUpdate.canvas ?? room.state,
        lastViewport: publicUpdate.viewport ?? room.lastViewport,
        domElements: publicUpdate.domElements ?? room.domElements,
        boardLanguage: publicUpdate.boardLanguage ?? room.boardLanguage,
      };
      if (Buffer.byteLength(JSON.stringify(updatedRoom)) > MAX_SHARED_BOARD_BYTES) {
        respond({ ok: false, message: 'This board is too large to share. Try reducing images or attachments.' });
        return;
      }
      rooms.set(roomId, updatedRoom);
      onChange();
      socket.to(roomId).emit('board-state', publicUpdate);
      respond({ ok: true });
    });
  });
}

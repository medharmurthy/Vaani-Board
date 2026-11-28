// @vitest-environment node
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Server } from 'socket.io';
import { io, type Socket } from 'socket.io-client';
import { attachBoardRooms } from '../server/boardRooms';
import type {
  BoardRoomUpdate, ClientToServerEvents, DomElementState, RoomState, ServerToClientEvents, SocketData,
  SocketInterServerEvents,
} from '../types';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const card = (id: string, componentType: string, config: object): DomElementState => ({
  id, html: '', componentType, config, x: 100, y: 100, width: 400, height: 300,
  scaleX: 1, scaleY: 1, rotation: 0, zIndex: 1,
});

describe('classroom board sharing', () => {
  let server: Server<ClientToServerEvents, ServerToClientEvents, SocketInterServerEvents, SocketData>;
  let rooms: Map<string, RoomState>;
  let baseUrl: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    const httpServer = createServer();
    server = new Server(httpServer);
    rooms = new Map();
    attachBoardRooms(server, rooms, () => {});
    await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address();
    if (typeof address !== 'object' || !address) throw new Error('Expected an HTTP port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    clients.splice(0).forEach(client => client.disconnect());
    await server.close();
  });

  const connect = async () => {
    const client: Client = io(baseUrl, { reconnection: false, transports: ['websocket'] });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  };

  it('sends live snapshots while keeping student devices and unjoined clients read-only', async () => {
    const roomId = randomBytes(12).toString('hex');
    const hostToken = randomBytes(32).toString('hex');
    const teacher = await connect();
    const student = await connect();

    expect(await student.timeout(1000).emitWithAck('join-room', { roomId })).toMatchObject({ ok: false });
    expect(rooms.size).toBe(0);
    expect(await teacher.timeout(1000).emitWithAck('join-room', { roomId, hostToken })).toEqual({ ok: true });

    const nextUpdate = () => new Promise<BoardRoomUpdate>(resolve => student.once('board-state', resolve));
    const initial = nextUpdate();
    expect(await student.timeout(1000).emitWithAck('join-room', { roomId })).toEqual({ ok: true });
    expect(await initial).toMatchObject({ canvas: [], domElements: {} });

    const frame = nextUpdate();
    const quiz = card('public-quiz', 'QUIZ_APP', { title: 'Counting' });
    const attendance = card('attendance', 'ATTENDANCE', { students: [{ name: 'Example Pupil' }] });
    expect(await teacher.timeout(1000).emitWithAck('board-update', {
      canvas: { objects: [{ id: 'triangle', type: 'triangle' }] },
      viewport: [1, 0, 0, 1, 10, 20],
      boardLanguage: 'hi',
      domElements: { [quiz.id]: quiz, [attendance.id]: attendance },
    })).toEqual({ ok: true });
    expect(await frame).toMatchObject({
      boardLanguage: 'hi', canvas: { objects: [{ id: 'triangle' }] }, domElements: { [quiz.id]: quiz },
    });
    expect(rooms.get(roomId)?.domElements).not.toHaveProperty('attendance');
    expect(rooms.get(roomId)?.hostTokenHash).not.toBe(hostToken);

    expect(await student.timeout(1000).emitWithAck('board-update', { canvas: [] })).toMatchObject({ ok: false });
    expect(await student.timeout(1000).emitWithAck('join-room', { roomId, hostToken })).toMatchObject({ ok: false });
    expect(rooms.get(roomId)?.state).toMatchObject({ objects: [{ id: 'triangle' }] });

    const otherDevice = await connect();
    expect(await otherDevice.timeout(1000).emitWithAck('join-room', { roomId, hostToken: '0'.repeat(64) })).toMatchObject({ ok: false });
    expect(await otherDevice.timeout(1000).emitWithAck('board-update', { domElements: {} })).toMatchObject({ ok: false });

    teacher.disconnect();
    const reopened = await connect();
    expect(await reopened.timeout(1000).emitWithAck('join-room', { roomId, hostToken })).toEqual({ ok: true });
    expect(await reopened.timeout(1000).emitWithAck('board-update', { viewport: [0, 0, 0, 0, 0, 0] })).toMatchObject({ ok: false });
    expect(await reopened.timeout(1000).emitWithAck('board-update', { canvas: [] })).toEqual({ ok: true });
    expect(rooms.get(roomId)?.state).toEqual([]);
  });
});

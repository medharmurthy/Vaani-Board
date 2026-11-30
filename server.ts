import "dotenv/config";

// Suppress @google/genai SDK internal warning about non-text function-call parts.
// The SDK logs this unconditionally at response construction — we extract parts
// directly from candidates[0].content.parts so this warning is a false positive.
const _consoleWarn = console.warn.bind(console);
console.warn = (...args: any[]) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (msg.includes('non-text parts') && msg.includes('functionCall')) return;
  _consoleWarn(...args);
};

import express from "express";
import path from "path";
import fs from "fs";

import { createServer } from "http";
import { Server } from "socket.io";
import os from "os";
import { aiRouter } from "./server/aiRouter";
import { voiceRouter } from './server/voiceRouter';
import { classroomRouter } from './server/classroomRouter';
import { CONFIG } from "./constants";
import { ClientToServerEvents, RoomState, ServerToClientEvents, SocketData, SocketInterServerEvents } from "./types";
import { createLogger } from "./utils/logger";
import { attachBoardRooms } from "./server/boardRooms";
import { MAX_SHARED_BOARD_BYTES } from "./utils/roomSharing";

const logger = createLogger('server');
// Rooms file: configurable via env, defaults to cwd.
// On ephemeral hosts (Render, Railway) this resets on deploy — that is expected
// for a demo environment. Point ROOMS_FILE_PATH to a mounted volume for persistence.
const ROOMS_FILE = process.env.ROOMS_FILE_PATH ||
  path.join(process.cwd(), CONFIG.server.roomsPersistenceFile);

let saveTimeout: NodeJS.Timeout | null = null;
let isSaving = false;
let pendingSave = false;

function saveRooms(rooms: Map<string, RoomState>) {
  if (isSaving) {
    pendingSave = true;
    return;
  }

  if (saveTimeout) return;

  saveTimeout = setTimeout(async () => {
    saveTimeout = null;
    isSaving = true;
    
    try {
      const data = JSON.stringify(Array.from(rooms.entries()));
      const tempFile = `${ROOMS_FILE}.tmp`;
      await fs.promises.writeFile(tempFile, data, { encoding: "utf8", mode: 0o600 });
      await fs.promises.rename(tempFile, ROOMS_FILE);
    } catch (e) {
      logger.error("Async save rooms failed", e);
    } finally {
      isSaving = false;
      if (pendingSave) {
        pendingSave = false;
        saveRooms(rooms);
      }
    }
  }, 2000); // 2-second write coalescing debounce
}

function loadRooms(): Map<string, RoomState> {
  try {
    if (fs.existsSync(ROOMS_FILE)) {
      const data = fs.readFileSync(ROOMS_FILE, 'utf8');
      return new Map(JSON.parse(data));
    }
  } catch (e) {
    logger.error("Failed to load rooms", e);
  }
  return new Map();
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.SERVER_PORT || process.env.PORT || CONFIG.server.defaultPort);

  // CORS: lock to specific origin in production via ALLOWED_ORIGIN env var.
  // Falls back to * in development only.
  const allowedOrigin = process.env.ALLOWED_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? false : '*');

  const httpServer = createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents, SocketInterServerEvents, SocketData>(httpServer, {
    maxHttpBufferSize: MAX_SHARED_BOARD_BYTES + 1024,
    cors: {
      origin: allowedOrigin,
      methods: ["GET", "POST"]
    }
  });

  const rooms = loadRooms();
  attachBoardRooms(io, rooms, () => saveRooms(rooms));

  // API routes FIRST
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      env: process.env.NODE_ENV || 'development',
      aiMode: process.env.AI_MODE || 'auto',
      version: process.env.npm_package_version || '1.0.0'
    });
  });

  app.get("/api/network-info", (_req, res) => {
    const interfaces = os.networkInterfaces();
    const addresses: string[] = [];

    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          addresses.push(iface.address);
        }
      }
    }

    const port = PORT;
    const primaryIp = addresses[0] || 'localhost';

    res.json({
      primaryIp,
      addresses,
      port: Number(port),
      primaryUrl: `http://${primaryIp}:${port}`,
      hostname: os.hostname()
    });
  });

  app.post("/api/log-error", (req, res) => {
    logger.warn("[Client Error Log]", req.body);
    res.status(200).json({ ok: true });
  });

  app.use("/api/ai", aiRouter);
  app.use('/api/voice', voiceRouter);
  app.use('/api/syllabus', classroomRouter);

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    // Vite is a dev dependency, so production images run without it.
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      // Share the actual listening server with HMR in middleware mode; otherwise
      // the browser's Vite socket can target a separate, unopened listener.
      server: { middlewareMode: true, hmr: { server: httpServer } },
      appType: "spa",
    });

    // Ensure SPA route requests (like /app) serve the transformed HTML shell
    app.use(async (req, res, next) => {
      const url = req.originalUrl;
      const accept = req.headers.accept || '';
      if (accept.includes('text/html') && !url.startsWith('/api') && !url.startsWith('/@') && !url.includes('.')) {
        try {
          const indexPath = path.join(process.cwd(), 'index.html');
          let template = await fs.promises.readFile(indexPath, 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
          return;
        } catch (e) {
          return next(e);
        }
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get(/^\/(?!api).*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, CONFIG.server.host, () => {
    logger.info(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

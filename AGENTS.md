# Vaani Board

- The teacher and read-only student client share an Express and Socket.IO server. Start it with `npm run dev`.
- Use `npm run check` for iterative type checks and `npm run build:all` to verify the production app. Use mocked providers in tests.
- `store.ts` and `services/db.ts` hold lesson state and IndexedDB persistence. Keep the UI in English, and use `boardLanguage` for generated material.
- `server/voiceRouter.ts` calls Wispr Flow. `hooks/useVoiceRecorder.ts` and `hooks/useAmbientListener.ts` record utterances. `services/boardVoiceCommands.ts` handles direct commands and dictation.
- `server/aiRouter.ts` selects SDK providers, including the local ChatGPT account integration under `server/chatgpt/`. Validate classroom model actions in `server/cline/classroomTools.ts`.
- Keep teacher proposals and attendance off public boards. Room permissions are enforced in `server/boardRooms.ts`.
- Keep credentials, NCERT source PDFs and derived indexes out of Git. Preserve the MIT attribution in `LICENSE`.

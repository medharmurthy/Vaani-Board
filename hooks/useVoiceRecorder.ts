import { useCallback, useEffect, useRef, useState } from 'react';
import { sounds } from '../utils/sounds';
import { MIN_VOICE_SECONDS } from '../utils/voiceAudio';
import { monitorAudio, recordAudio, speechLanguageCode, transcribeAudio, VoiceTranscriptionError, type VoiceTranscript } from '../services/voiceTranscription';
import { useStore } from '../store';
import { askToSpeakAgain, stopSpeaking } from '../services/speechService';

interface RecordingSession {
  controller: AbortController;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  stopMeter?: () => void;
  deadline?: ReturnType<typeof setTimeout>;
}

function releaseCapture(session: RecordingSession) {
  if (session.deadline) clearTimeout(session.deadline);
  session.stopMeter?.();
  session.stopMeter = undefined;
  session.stream?.getTracks().forEach(track => track.stop());
  session.stream = undefined;
}

export function useVoiceRecorder(
  onTranscript: (transcript: VoiceTranscript) => void,
  onError: (message: string) => void,
) {
  const current = useRef<RecordingSession | null>(null);
  const callbacks = useRef({ onTranscript, onError });
  callbacks.current = { onTranscript, onError };

  const [status, setStatus] = useState<'idle' | 'requesting' | 'recording' | 'transcribing'>('idle');
  const [spectrum, setSpectrum] = useState<Uint8Array>(new Uint8Array(0));

  const cancel = useCallback(() => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    session.controller.abort();
    if (session.recorder?.state === 'recording') {
      session.recorder.onstop = null;
      session.recorder.stop();
    }
    releaseCapture(session);
    setSpectrum(new Uint8Array(0));
    setStatus('idle');
  }, []);

  useEffect(() => cancel, [cancel]);

  const finish = useCallback(() => {
    const session = current.current;
    if (!session) return;
    if (session.recorder?.state === 'recording') session.recorder.stop();
    else if (!session.recorder) cancel();
  }, [cancel]);

  const submit = useCallback(async (blob: Blob, session: RecordingSession) => {
    try {
      const state = useStore.getState();
      const transcript = await transcribeAudio(blob, speechLanguageCode(state.voiceConfig.language, state.voiceEngine),
        state.voiceMode, session.controller.signal, undefined, state.voiceEngine);
      if (transcript && current.current === session) callbacks.current.onTranscript(transcript);
    } catch (error) {
      if (current.current === session) {
        callbacks.current.onError(error instanceof Error ? error.message : 'Voice transcription failed.');
        if (error instanceof VoiceTranscriptionError && error.code === 'no_speech') askToSpeakAgain(useStore.getState().boardLanguage);
      }
    } finally {
      if (current.current === session) cancel();
    }
  }, [cancel]);

  const upload = useCallback((file: File) => {
    if (current.current) return;
    const session: RecordingSession = { controller: new AbortController() };
    current.current = session;
    setStatus('transcribing');
    void submit(file, session);
  }, [submit]);

  const start = useCallback(async () => {
    if (current.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      callbacks.current.onError('Microphone recording requires localhost or HTTPS. You can type your command.');
      return;
    }
    const session: RecordingSession = { controller: new AbortController() };
    current.current = session;
    setStatus('requesting');
    let hasMicrophone = false;
    try {
      const { echoCancellation, noiseSuppression, autoGainControl } = useStore.getState().voiceConfig;
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation, noiseSuppression, autoGainControl } });
      hasMicrophone = true;
      if (current.current !== session) {
        releaseCapture(session);
        return;
      }
      const recorder = recordAudio(session.stream);
      session.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const startedAt = performance.now();
      recorder.onstop = () => {
        releaseCapture(session);
        if (current.current !== session) return;
        setSpectrum(new Uint8Array(0));
        if (performance.now() - startedAt < MIN_VOICE_SECONDS * 1000 || !chunks.length) {
          cancel();
          return;
        }
        sounds.play('mic_off');
        setStatus('transcribing');
        void submit(new Blob(chunks, { type: recorder.mimeType }), session);
      };
      recorder.onerror = () => {
        if (current.current !== session) return;
        cancel();
        callbacks.current.onError('The microphone stopped recording. Retry or use text input.');
      };
      // The meter is optional on a browser that can record but cannot run Web Audio.
      try { session.stopMeter = monitorAudio(session.stream, (_, bins) => setSpectrum(bins)); }
      catch { /* Recording errors are reported by the recorder itself. */ }
      stopSpeaking();
      sounds.play('mic_on');
      recorder.start();
      session.deadline = setTimeout(finish, 25_000);
      setStatus('recording');
    } catch {
      if (current.current !== session) return;
      cancel();
      callbacks.current.onError(hasMicrophone
        ? 'Unable to start recording. Retry or use text input.'
        : 'Allow microphone permission, or type your command.');
    }
  }, [cancel, finish, submit]);

  return { status, spectrum, start, finish, cancel, upload };
}

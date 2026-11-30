import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { monitorAudio, recordAudio, speechLanguageCode, transcribeAudio, VoiceTranscriptionError, type VoiceTranscript } from '../services/voiceTranscription';
import { toast } from '../utils/toast';
import { sounds } from '../utils/sounds';
import { matchReflex } from '../utils/reflexGrammar';
import { askToSpeakAgain } from '../services/speechService';

const SILENCE_MS = 1_500;
const MAX_CLIP_MS = 25_000;

interface AmbientSession {
  controller: AbortController;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  stopMeter?: () => void;
  deadline?: ReturnType<typeof setTimeout>;
}

export function useAmbientListener(onTranscript: (transcript: VoiceTranscript) => void) {
  const isAmbientActive = useStore(state => state.isHandsFreeListening);
  const [isProcessingSnippet, setProcessing] = useState(false);
  const [spectrum, setSpectrum] = useState<Uint8Array>(new Uint8Array(0));
  const current = useRef<AmbientSession | null>(null);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;

  const stopAmbient = useCallback(() => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    session.controller.abort();
    if (session.deadline) clearTimeout(session.deadline);
    if (session.recorder?.state === 'recording') {
      session.recorder.onstop = null;
      session.recorder.stop();
    }
    session.stopMeter?.();
    session.stream?.getTracks().forEach(track => track.stop());
    useStore.getState().setHandsFreeListening(false);
    setProcessing(false);
    setSpectrum(new Uint8Array(0));
  }, []);
  useEffect(() => stopAmbient, [stopAmbient]);

  const startAmbient = useCallback(async () => {
    if (current.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.warning('Microphone recording requires localhost or HTTPS. You can type your command.');
      return;
    }

    const session: AmbientSession = { controller: new AbortController() };
    current.current = session;
    try {
      const { echoCancellation, noiseSuppression, autoGainControl } = useStore.getState().voiceConfig;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation, noiseSuppression, autoGainControl } });
      session.stream = stream;
      if (current.current !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      let lastSpeechAt = 0;
      let firstSpeechAt = 0;
      let audibleSamples = 0;
      let containsSynthesis = false;
      let noiseFloor = 0.004;
      const ignoreUntil = performance.now() + 250;
      const nextClip = () => {
        if (current.current !== session) return;
        firstSpeechAt = lastSpeechAt = 0;
        audibleSamples = 0;
        containsSynthesis = false;
        const clip = recordAudio(stream);
        session.recorder = clip;
        const chunks: Blob[] = [];
        const clipStartedAt = performance.now();
        clip.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        clip.onerror = () => {
          if (current.current !== session) return;
          toast.warning('Hands-free recording stopped. Retry or use text input.');
          stopAmbient();
        };
        clip.onstop = async () => {
          if (session.deadline) clearTimeout(session.deadline);
          if (current.current !== session) return;
          if (audibleSamples < 2 || !chunks.length) {
            nextClip();
            return;
          }
          setProcessing(true);
          try {
            const state = useStore.getState();
            const transcript = await transcribeAudio(new Blob(chunks, { type: clip.mimeType }),
              speechLanguageCode(state.voiceConfig.language, state.voiceEngine), state.voiceMode, session.controller.signal, {
                startSeconds: Math.max(0, (firstSpeechAt - clipStartedAt - 250) / 1000),
                endSeconds: (lastSpeechAt - clipStartedAt + 300) / 1000,
              }, state.voiceEngine);
            if (transcript && current.current === session && (!containsSynthesis || matchReflex(transcript.text)?.id === 'STOP_SPEAK')) {
              callback.current(transcript);
            }
          } catch (error) {
            if (current.current !== session) return;
            toast.warning(error instanceof Error ? error.message : 'Local speech recognition is unavailable.');
            if (error instanceof VoiceTranscriptionError && error.code === 'no_speech') {
              if (!containsSynthesis) askToSpeakAgain(useStore.getState().boardLanguage);
            } else stopAmbient();
          } finally {
            if (current.current === session) {
              setProcessing(false);
              nextClip();
            }
          }
        };
        clip.start();
        session.deadline = setTimeout(() => {
          if (clip.state === 'recording') clip.stop();
        }, MAX_CLIP_MS);
      };

      session.stopMeter = monitorAudio(stream, (rms, bins) => {
        setSpectrum(bins);
        const recorder = session.recorder;
        if (recorder?.state !== 'recording') return;
        const now = performance.now();
        if (now < ignoreUntil) return;

        const threshold = Math.max(0.012, noiseFloor * 2.5);
        if (rms >= threshold) {
          if (!audibleSamples) firstSpeechAt = now;
          lastSpeechAt = now;
          audibleSamples++;
          containsSynthesis ||= Boolean(window.speechSynthesis?.speaking);
        } else if (!lastSpeechAt) {
          noiseFloor = noiseFloor * 0.97 + rms * 0.03;
        } else if (now - lastSpeechAt >= SILENCE_MS) {
          recorder.stop();
        }
      });
      nextClip();
      useStore.getState().setHandsFreeListening(true);
      sounds.play('mic_on');
      toast.info('Hands-free voice is on. Speak a command and pause. Audio is transcribed locally.');
    } catch {
      if (current.current !== session) return;
      const hasMicrophone = Boolean(session.stream);
      stopAmbient();
      toast.warning(hasMicrophone
        ? 'Unable to start hands-free recording. Retry or use text input.'
        : 'Allow microphone permission, or type your command.');
    }
  }, [stopAmbient]);

  const toggleAmbient = useCallback(() => {
    if (current.current) stopAmbient();
    else void startAmbient();
  }, [startAmbient, stopAmbient]);

  return { isAmbientActive, isProcessingSnippet, spectrum, stopAmbient, toggleAmbient };
}

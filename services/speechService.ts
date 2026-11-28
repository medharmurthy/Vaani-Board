import { getLanguageProfile } from '../utils/languages';
import type { SupportedLanguage } from '../types';
import { warningText } from '../utils/warningLanguage';

let generation = 0;
let finishActiveUtterance: (() => void) | undefined;

function cancelPlayback() {
  generation++;
  finishActiveUtterance?.();
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
}

export function stopSpeaking(): void {
  cancelPlayback();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('vaani:stop-speaking'));
}

export function askToSpeakAgain(language: SupportedLanguage) {
  if (!window.speechSynthesis?.speaking) {
    void speakText(warningText('noSpeech', language), language, { interruptBoardReader: false }).catch(() => {});
  }
}

async function browserVoices(synthesis: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const available = synthesis.getVoices();
  if (available.length) return available;
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timeout);
      synthesis.removeEventListener('voiceschanged', finish);
      resolve(synthesis.getVoices());
    };
    const timeout = setTimeout(finish, 500);
    synthesis.addEventListener('voiceschanged', finish, { once: true });
  });
}

function speechChunks(text: string) {
  // Short utterances also avoid the time limit imposed by some browser voices.
  return (text.match(/[^।.!?]+[।.!?]*/g) || [text]).flatMap(sentence =>
    sentence.match(/.{1,165}(?:\s|$)|.{1,165}/gs) || [],
  ).map(chunk => chunk.trim()).filter(Boolean);
}

export async function speakText(
  text: string,
  lang = 'en',
  { interruptBoardReader = true } = {},
): Promise<void> {
  if (interruptBoardReader) stopSpeaking();
  else cancelPlayback();
  const version = generation;
  const profile = getLanguageProfile(lang);
  const synthesis = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    throw new Error('Browser read-aloud is unavailable. Read the on-screen captions.');
  }

  const locale = (profile.code === 'od' ? 'or-IN' : profile.bcp47).toLowerCase();
  const prefix = locale.split('-')[0];
  const voices = (await browserVoices(synthesis)).filter(voice => voice.localService);
  if (version !== generation) return;
  const voice = voices.find(candidate => candidate.lang.toLowerCase() === locale)
    || voices.find(candidate => candidate.lang.toLowerCase().split(/[-_]/)[0] === prefix);
  if (!voice) throw new Error(`No installed ${profile.name} voice is available. Read the on-screen captions.`);

  for (const chunk of speechChunks(text)) {
    if (version !== generation) return;
    await new Promise<void>((resolve, reject) => {
      const speech = new SpeechSynthesisUtterance(chunk);
      speech.lang = voice.lang;
      speech.voice = voice;
      const finish = (error?: Error) => {
        if (finishActiveUtterance !== finish) return;
        finishActiveUtterance = undefined;
        if (error) reject(error);
        else resolve();
      };
      finishActiveUtterance = finish;
      speech.onend = () => finish();
      speech.onerror = () => finish(new Error('Browser audio playback failed. Read the on-screen captions.'));
      try { synthesis.speak(speech); }
      catch { finish(new Error('Browser audio playback failed. Read the on-screen captions.')); }
    });
  }
}

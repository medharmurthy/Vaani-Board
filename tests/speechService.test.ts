import { afterEach, describe, expect, it, vi } from 'vitest';
import { speakText, stopSpeaking } from '../services/speechService';

class Utterance {
  onend?: () => void;
  constructor(public text: string) {}
}

afterEach(() => { stopSpeaking(); vi.unstubAllGlobals(); });

describe('installed browser read-aloud', () => {
  it('selects a local voice for the lesson language without a network call', async () => {
    const hindi = { lang: 'hi-IN', localService: true };
    const browserSpeak = vi.fn((utterance: Utterance) => utterance.onend?.());
    vi.stubGlobal('speechSynthesis', {
      speak: browserSpeak, cancel: vi.fn(), getVoices: () => [{ lang: 'en-IN', localService: true }, hindi],
    });
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    const request = vi.fn();
    vi.stubGlobal('fetch', request);

    await speakText('नमस्ते।', 'hi');
    expect(browserSpeak).toHaveBeenCalledWith(expect.objectContaining({ text: 'नमस्ते।', voice: hindi, lang: 'hi-IN' }));
    expect(request).not.toHaveBeenCalled();
  });

  it('preserves captions when a matching installed voice is unavailable', async () => {
    const browserSpeak = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      speak: browserSpeak, cancel: vi.fn(), getVoices: () => [{ lang: 'hi-IN', localService: false }],
    });
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    await expect(speakText('नमस्ते', 'hi')).rejects.toThrow('on-screen captions');
    expect(browserSpeak).not.toHaveBeenCalled();
  });

  it('settles a stopped utterance even if the browser omits end events', async () => {
    const browserSpeak = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      speak: browserSpeak, cancel: vi.fn(), getVoices: () => [{ lang: 'en-IN', localService: true }],
    });
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    const speaking = speakText('Read the board.', 'en');
    await vi.waitFor(() => expect(browserSpeak).toHaveBeenCalledOnce());
    stopSpeaking();
    await expect(speaking).resolves.toBeUndefined();
  });
});

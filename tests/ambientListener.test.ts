import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAmbientListener } from '../hooks/useAmbientListener';
import { monitorAudio, recordAudio, transcribeAudio } from '../services/voiceTranscription';
import { useStore } from '../store';

vi.mock('../services/voiceTranscription', async importOriginal => ({
  ...await importOriginal<typeof import('../services/voiceTranscription')>(),
  recordAudio: vi.fn(), monitorAudio: vi.fn(), transcribeAudio: vi.fn(),
}));
vi.mock('../utils/sounds', () => ({ sounds: { play: vi.fn() } }));

const originalMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalMedia) Object.defineProperty(navigator, 'mediaDevices', originalMedia);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('hands-free Wispr playback', () => {
  it('sends a complete voice clip after 1.5 seconds of silence and releases the microphone when stopped', async () => {
    let audioSample: (rms: number, spectrum: Uint8Array) => void = () => {};
    const endMeter = vi.fn();
    const stopTrack = vi.fn();
    let now = 5_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('MediaRecorder', class {});
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) },
    });
    vi.mocked(monitorAudio).mockImplementation((_stream, sample) => { audioSample = sample; return endMeter; });
    vi.mocked(recordAudio).mockImplementation(() => {
      const recording = {
        state: 'inactive', mimeType: 'audio/webm',
        ondataavailable: (_data: { data: Blob }) => {},
        onstop: () => {},
        start() { this.state = 'recording'; },
        stop() {
          this.state = 'inactive';
          this.ondataavailable({ data: new Blob(['sound']) });
          this.onstop?.();
        },
      };
      return recording as unknown as MediaRecorder;
    });
    const transcript = { text: 'Three-minute timer.', language: 'en' };
    vi.mocked(transcribeAudio).mockResolvedValue(transcript);
    const onTranscript = vi.fn();
    const { result, unmount } = renderHook(() => useAmbientListener(onTranscript));
    await act(async () => result.current.toggleAmbient());
    expect(result.current.isAmbientActive).toBe(true);

    const sample = (time: number, volume: number) => {
      now = time;
      audioSample(volume, new Uint8Array(1));
    };
    act(() => {
      sample(5_500, 0.1);
      sample(5_700, 0.1);
      sample(7_199, 0.001);
    });
    expect(transcribeAudio).not.toHaveBeenCalled();
    await act(async () => sample(7_200, 0.001));
    expect(onTranscript).toHaveBeenCalledExactlyOnceWith(transcript);

    act(() => result.current.stopAmbient());
    expect(useStore.getState().isHandsFreeListening).toBe(false);
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(endMeter).toHaveBeenCalledOnce();
    unmount();
  });
});

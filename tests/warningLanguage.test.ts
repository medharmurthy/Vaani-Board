import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveSpeechLanguage } from '../utils/warningLanguage';
import { useStore } from '../store';
import { toast } from '../utils/toast';

afterEach(() => { useStore.setState({ language: 'en', warningLanguage: 'en' }); });
describe('audio-driven warning language', () => {
  it.each([['hi-IN', 'बोर्ड बनाओ', 'hi'], ['ta-IN', 'வரைபடம்', 'ta'], ['en-IN', 'draw a chart', 'en']])('uses supported single-language metadata %s', (language, text, expected) => {
    expect(resolveSpeechLanguage({ language, text }).warningLanguage).toBe(expected);
  });
  it('uses English for multiple detected languages including code-mixed script evidence', () => {
    expect(resolveSpeechLanguage({ language: 'hi-IN', text: 'बोर्ड पर quiz बनाओ' }).warningLanguage).toBe('en');
    expect(resolveSpeechLanguage({ language: 'hi-IN', detectedLanguages: ['hi-IN', 'ta-IN'], text: 'बोर्ड' }).warningLanguage).toBe('en');
    expect(resolveSpeechLanguage({ language: 'hi-IN', text: 'बोर्ड வரைபடம்' }).warningLanguage).toBe('en');
  });
  it('uses English for missing/unsupported metadata and does not misclassify Marathi script', () => {
    expect(resolveSpeechLanguage({ text: 'बोर्ड' }).warningLanguage).toBe('en');
    expect(resolveSpeechLanguage({ language: 'id-ID', text: 'hello' }).warningLanguage).toBe('en');
    expect(resolveSpeechLanguage({ language: 'mr-IN', text: 'फळा' }).warningLanguage).toBe('mr');
  });
  it('does not claim exhaustive detection of Roman Hinglish', () => {
    const result = resolveSpeechLanguage({ language: 'hi-IN', text: 'board pe likho' });
    expect(result.languageDetection).toBe('provider+script-heuristic');
    expect(result.warningLanguage).toBe('hi');
  });
  it('keeps warnings in English with technical details intact', () => {
    useStore.setState({ warningLanguage: 'ta' });
    const cb = vi.fn(); const unsubscribe = toast.subscribe(cb);
    toast.warning('Wispr Flow speech unavailable.');
    expect(cb.mock.calls[0][0].message).toContain('Wispr Flow speech unavailable.');
    toast.success('Saved.'); expect(cb.mock.calls[1][0].message).toBe('Saved.');
    unsubscribe();
  });
  it('keeps the UI in English when the lesson language changes', () => {
    useStore.getState().setBoardLanguage('bn');
    expect(useStore.getState().language).toBe('en');
    expect(useStore.getState().boardLanguage).toBe('bn');
  });
});

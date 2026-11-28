import {describe,it,expect} from 'vitest';
import {useStore} from '../store';
import {SUPPORTED_LANGUAGES} from '../utils/languages';
describe('voice settings defaults',()=>{
 it('defaults to Wispr Flow recognition',()=>{expect(useStore.getState().transcribeMode).toBe('wispr');});
 it('offers the supported lesson language profiles',()=>{
  expect(SUPPORTED_LANGUAGES.map(p=>p.code)).toEqual(['hi','en','bn','ta','te','mr','gu','kn','ml','od','pa']);
  expect(SUPPORTED_LANGUAGES.every(p=>p.sarvamTts)).toBe(true);
 });
});
import React,{useEffect,useState} from 'react';
import {X} from 'lucide-react';
import {useStore} from '../store';
import {ChatGptAccount} from './ChatGptAccount';
import {SUPPORTED_LANGUAGES} from '../utils/languages';
import type {AiPreference,TranscribeMode,SupportedLanguage} from '../types';
import { useBrowserAiKeys, type BrowserKeyProvider } from '../services/browserAiKeys';
import { checkWhisperDownload, downloadWhisper, useWhisper, whisperSupported } from '../services/whisper';
import { speechLanguageCode } from '../services/voiceTranscription';

type SettingsTab = 'ai' | 'voice' | 'features';

function BrowserAiKeySettings({ provider }: { provider: BrowserKeyProvider }) {
  const activeKey = useBrowserAiKeys(state => state.keys[provider]);
  const setKey = useBrowserAiKeys(state => state.setKey);
  const [draft, setDraft] = useState('');
  const secure = window.isSecureContext &&
    new URL((import.meta as any).env.VITE_API_URL || '/', window.location.href).origin === window.location.origin;
  const valid = /^[!-~]{1,512}$/.test(draft.trim()) && !draft.includes(',');
  return (
    <form onSubmit={event => {
      event.preventDefault();
      if (!secure || !valid) return;
      setKey(provider, draft.trim());
      setDraft('');
    }} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4" autoComplete="off">
      <label className="block font-medium">
        {provider === 'gemini' ? 'Google Gemini' : 'Cline'} API key
        <input type="password" autoComplete="off" value={draft} maxLength={512} disabled={!secure}
          onChange={event => setDraft(event.target.value)} placeholder={activeKey ? 'Enter a replacement key' : 'Paste your API key'}
          className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3" />
      </label>
      <p className="text-sm">
        {secure ? 'The key stays in this tab until you reload. It is sent to the board server for your AI requests.' : 'Adding a key requires HTTPS or localhost and a same-origin AI server.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!secure || !valid} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Use API key</button>
        {activeKey && <button type="button" className="rounded-lg border border-slate-300 px-4 py-2" onClick={() => setKey(provider, '')}>Remove key</button>}
      </div>
      {activeKey && <p role="status" className="text-sm font-medium text-emerald-800">Key set for this tab. The first AI request verifies it.</p>}
    </form>
  );
}

export function SettingsView({onClose, initialTab = 'ai'}:{onClose:()=>void; initialTab?: SettingsTab}) {
 const s=useStore();const [tab,setTab]=useState<SettingsTab>(initialTab);const [notice,setNotice]=useState('');
 const whisper = useWhisper();
 useEffect(() => { void checkWhisperDownload(); }, []);
 const input='w-full border border-slate-300 rounded-lg min-h-12 px-3 mt-1';
 const pull=async()=>{setNotice('Downloading local model…');try{const r=await fetch('/api/ai/pull-model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:s.selectedOllamaModel,ollamaBaseUrl:s.ollamaBaseUrl})});if(!r.ok)throw new Error('Start Ollama locally, then pull the selected model.');setNotice('Download requested. Check Ollama model status before disconnecting.');}catch(e){setNotice(e instanceof Error?e.message:'Download failed.');}};
 return <div className="absolute inset-0 z-50 bg-black/40 flex items-center justify-center p-4"><section role="dialog" aria-modal="true" aria-label="Vaani Board settings" className="bg-white rounded-2xl p-6 w-full max-w-xl max-h-[90vh] overflow-auto text-slate-900"><button aria-label="Close settings" className="float-right min-h-12 min-w-12" onClick={onClose}><X/></button><h1 className="text-2xl font-bold">Vaani Board settings</h1>
 <nav className="flex gap-2 my-4">{(['ai','voice','features'] as const).map(t=><button className="min-h-12 px-4 border rounded-lg" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t.toUpperCase()}</button>)}</nav>
  {tab==='ai'&&<div className="space-y-4"><label className="block">AI provider<select className={input} value={s.aiPreference} onChange={e=>s.setAiPreference(e.target.value as AiPreference)}>{Object.entries({auto:'Automatic (server configuration)',chatgpt:'ChatGPT account',cline:'Cline account credits',gemini:'Google Gemini',vertex:'Google Vertex AI',ollama:'Local Ollama'}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
  {s.aiPreference==='chatgpt' && <ChatGptAccount />}
  {s.aiPreference==='auto' && <p className="text-sm">Choose Google Gemini or Cline to enter your own API key.</p>}
  <p className="text-sm">Choose Ollama for local inference. Counting, letters, maths, and indexed exercises work with local tools.</p>
  {(s.aiPreference==='gemini' || s.aiPreference==='cline') && <BrowserAiKeySettings key={s.aiPreference} provider={s.aiPreference} />}
 <label className="block">Gemini model<input className={input} value={s.selectedGeminiModel} onChange={e=>s.setSelectedGeminiModel(e.target.value)} /></label>
 <label className="block">Vertex model<input className={input} value={s.selectedVertexModel} onChange={e=>s.setSelectedVertexModel(e.target.value)} /></label><p className="text-sm">Vertex needs your GOOGLE_CLOUD_PROJECT and application credentials.</p>
 <label className="block">Local Ollama endpoint<input className={input} placeholder="http://localhost:11434" value={s.ollamaBaseUrl} onChange={e=>s.setOllamaBaseUrl(e.target.value)} /></label>
 <label className="block">Local model<input className={input} value={s.selectedOllamaModel} onChange={e=>s.setSelectedOllamaModel(e.target.value)} /></label><button className={input} onClick={pull}>Download local model</button><p role="status">{notice}</p></div>}
 {tab==='voice'&&<div className="space-y-4">
 <label className="block">Lesson language<select className={input} value={s.boardLanguage} onChange={e=>s.setBoardLanguage(e.target.value as SupportedLanguage)}>{SUPPORTED_LANGUAGES.map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
 <label className="block">Speech recognition model<select className={input} value={s.voiceEngine} onChange={e=>s.setVoiceEngine(e.target.value === 'whisper' ? 'whisper' : 'indicconformer')}><option value="indicconformer">IndicConformer (board server)</option><option value="whisper">Whisper (this device)</option></select></label>
 <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
  <p className="text-sm">Whisper downloads to this browser. Recordings stay on this device when you use it.</p>
  {whisper.state === 'ready' ? <p role="status" className="text-sm font-medium text-emerald-800">Whisper is saved on this device.</p>
    : <button type="button" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
        disabled={!whisperSupported() || whisper.state === 'downloading'} onClick={() => { s.setVoiceEngine('whisper'); void downloadWhisper(); }}>
        {whisper.state === 'downloading' ? `Downloading Whisper… ${whisper.progress}%` : 'Download and use Whisper'}
      </button>}
  {!whisperSupported() && <p className="text-sm">Whisper needs a browser with WebAssembly and cache storage over HTTPS or localhost.</p>}
  {whisper.error && <p role="alert" className="text-sm text-red-700">{whisper.error}</p>}
 </div>
 <label className="block">Spoken language<select className={input} value={speechLanguageCode(s.voiceConfig.language, s.voiceEngine)} onChange={e=>s.setVoiceConfig({language:`${e.target.value}-IN`})}>{SUPPORTED_LANGUAGES.filter(l=>l.code!==(s.voiceEngine==='whisper' ? 'od' : 'en')).map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
 <label className="block">Speech input<select className={input} value={s.transcribeMode} onChange={e=>s.setTranscribeMode(e.target.value as TranscribeMode)}><option value="wispr">Microphone</option><option value="upload_audio">Upload an audio file</option></select></label>
 <p className="text-sm">Choose the language you will speak. It can differ from the lesson language. Read-aloud uses voices installed on this device.</p>
 <label className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.voiceConfig.autoSubmit} onChange={e=>s.setVoiceConfig({autoSubmit:e.target.checked})}/> Submit recognised speech automatically</label>
 {([['noiseSuppression','Noise suppression'],['echoCancellation','Echo cancellation'],['autoGainControl','Automatic microphone gain']] as const).map(([key,label])=><label key={key} className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.voiceConfig[key]} onChange={e=>s.setVoiceConfig({[key]:e.target.checked})}/>{label}</label>)}
 <label className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.highContrast} onChange={e=>s.setHighContrast(e.target.checked)}/> High contrast</label></div>}
 {tab==='features'&&<div className="space-y-2"><p>Existing experimental board features remain optional.</p>{Object.entries(s.experimentalConfig).map(([key,value])=><label key={key} className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={value} onChange={e=>s.setExperimentalConfig({[key]:e.target.checked})}/>{key}</label>)}<p className="text-sm">NIPUN-inspired practice is designed for Classes 1–3.</p></div>}
 <p className="text-xs mt-6 border-t pt-3">Vaani Board · Apache License 2.0</p></section></div>;
}

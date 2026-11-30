import React,{useState} from 'react';
import {X} from 'lucide-react';
import {useStore} from '../store';
import {ChatGptAccount} from './ChatGptAccount';
import {SUPPORTED_LANGUAGES} from '../utils/languages';
import type {AiPreference,TranscribeMode,SupportedLanguage} from '../types';
export function SettingsView({onClose}:{onClose:()=>void}) {
 const s=useStore();const [tab,setTab]=useState<'ai'|'voice'|'features'>('ai');const [notice,setNotice]=useState('');
 const input='w-full border border-slate-300 rounded-lg min-h-12 px-3 mt-1';
 const pull=async()=>{setNotice('Downloading local model…');try{const r=await fetch('/api/ai/pull-model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:s.selectedOllamaModel,ollamaBaseUrl:s.ollamaBaseUrl})});if(!r.ok)throw new Error('Start Ollama locally, then pull the selected model.');setNotice('Download requested. Check Ollama model status before disconnecting.');}catch(e){setNotice(e instanceof Error?e.message:'Download failed.');}};
 return <div className="absolute inset-0 z-50 bg-black/40 flex items-center justify-center p-4"><section role="dialog" aria-modal="true" aria-label="Vaani Board settings" className="bg-white rounded-2xl p-6 w-full max-w-xl max-h-[90vh] overflow-auto text-slate-900"><button aria-label="Close settings" className="float-right min-h-12 min-w-12" onClick={onClose}><X/></button><h1 className="text-2xl font-bold">Vaani Board settings</h1>
 <nav className="flex gap-2 my-4">{(['ai','voice','features'] as const).map(t=><button className="min-h-12 px-4 border rounded-lg" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t.toUpperCase()}</button>)}</nav>
  {tab==='ai'&&<div className="space-y-4"><label className="block">AI provider<select className={input} value={s.aiPreference} onChange={e=>s.setAiPreference(e.target.value as AiPreference)}>{Object.entries({auto:'Automatic (server configuration)',chatgpt:'ChatGPT account',cline:'Cline account credits',gemini:'Google Gemini',sarvam:'Sarvam language model',vertex:'Google Vertex AI',ollama:'Local Ollama'}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
  {s.aiPreference==='chatgpt' && <ChatGptAccount />}
  <p className="text-sm">Choose Ollama for local inference. Counting, letters, maths, and indexed exercises work with local tools.</p>
  {s.aiPreference==='cline' && <p className="text-sm">Connect Cline credits with <code>CLINE_API_KEY</code> in the server <code>.env</code>.</p>}
 {s.aiPreference==='gemini' && <p className="text-sm">Connect Gemini with <code>GEMINI_API_KEY</code> in the server <code>.env</code>.</p>}
 <label className="block">Gemini model<input className={input} value={s.selectedGeminiModel} onChange={e=>s.setSelectedGeminiModel(e.target.value)} /></label>
 <label className="block">Vertex model<input className={input} value={s.selectedVertexModel} onChange={e=>s.setSelectedVertexModel(e.target.value)} /></label><p className="text-sm">Vertex needs your GOOGLE_CLOUD_PROJECT and application credentials. Sarvam needs server SARVAM_API_KEY; SARVAM_MODEL defaults to sarvam-105b.</p>
 <label className="block">Local Ollama endpoint<input className={input} placeholder="http://localhost:11434" value={s.ollamaBaseUrl} onChange={e=>s.setOllamaBaseUrl(e.target.value)} /></label>
 <label className="block">Local model<input className={input} value={s.selectedOllamaModel} onChange={e=>s.setSelectedOllamaModel(e.target.value)} /></label><button className={input} onClick={pull}>Download local model</button><p role="status">{notice}</p></div>}
 {tab==='voice'&&<div className="space-y-4">
 <label className="block">Lesson language<select className={input} value={s.boardLanguage} onChange={e=>s.setBoardLanguage(e.target.value as SupportedLanguage)}>{SUPPORTED_LANGUAGES.map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
 <label className="block">Spoken language<select className={input} value={s.voiceConfig.language.split('-')[0]} onChange={e=>s.setVoiceConfig({language:`${e.target.value}-IN`})}>{SUPPORTED_LANGUAGES.filter(l=>l.code!=='en').map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
 <label className="block">Speech input<select className={input} value={s.transcribeMode} onChange={e=>s.setTranscribeMode(e.target.value as TranscribeMode)}><option value="wispr">Microphone</option><option value="upload_audio">Upload an audio file</option></select></label>
 <p className="text-sm">Microphone transcription uses the local AI4Bharat IndicConformer model for Indian languages. Choose the language you will speak here; it can differ from the lesson language. Start the IndicConformer server before using the mic. Read-aloud uses voices installed on this device.</p>
 <label className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.voiceConfig.autoSubmit} onChange={e=>s.setVoiceConfig({autoSubmit:e.target.checked})}/> Submit recognised speech automatically</label>
 {([['noiseSuppression','Noise suppression'],['echoCancellation','Echo cancellation'],['autoGainControl','Automatic microphone gain']] as const).map(([key,label])=><label key={key} className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.voiceConfig[key]} onChange={e=>s.setVoiceConfig({[key]:e.target.checked})}/>{label}</label>)}
 <label className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={s.highContrast} onChange={e=>s.setHighContrast(e.target.checked)}/> High contrast</label></div>}
 {tab==='features'&&<div className="space-y-2"><p>Existing experimental board features remain optional.</p>{Object.entries(s.experimentalConfig).map(([key,value])=><label key={key} className="flex gap-3 min-h-12 items-center"><input type="checkbox" checked={value} onChange={e=>s.setExperimentalConfig({[key]:e.target.checked})}/>{key}</label>)}<p className="text-sm">NIPUN-inspired practice is designed for Classes 1–3.</p></div>}
 <p className="text-xs mt-6 border-t pt-3">Built on Trido by Ardellio Satria Anindito. MIT attribution retained. No student names or voice recordings are sent to telemetry.</p></section></div>;
}

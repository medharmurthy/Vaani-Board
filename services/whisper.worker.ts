import { AutomaticSpeechRecognitionPipeline, env, WhisperForConditionalGeneration, WhisperProcessor } from '@huggingface/transformers';
import { WHISPER_CACHE, WHISPER_READY_MARKER, type WhisperRequest, type WhisperResponse } from './whisperProtocol';

const model = 'onnx-community/whisper-tiny';
const revision = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
const modelFiles = ['encoder_model_quantized.onnx', 'decoder_model_merged_quantized.onnx'];

async function loadModel(download: boolean, onProgress: (percent: number) => void) {
  env.allowLocalModels = !download;
  env.allowRemoteModels = download;
  const progress = new Map<string, number>();
  const options = {
    revision, local_files_only: !download, device: 'wasm' as const, dtype: 'q8' as const,
    progress_callback: download ? ({ status, ...event }: import('@huggingface/transformers').ProgressInfo) => {
      if (status !== 'progress' && status !== 'done') return;
      if (!('file' in event)) return;
      const file = event.file.split('/').at(-1) ?? '';
      if (!modelFiles.includes(file)) return;
      progress.set(file, 'progress' in event ? event.progress : 100);
      onProgress(Math.round([...progress.values()].reduce((sum, value) => sum + value, 0) / modelFiles.length));
    } : undefined,
  };
  // The general pipeline discovers model files with network metadata requests.
  // Whisper's components are known, so cached sessions can load offline.
  const [processor, whisperModel] = await Promise.all([
    WhisperProcessor.from_pretrained(model, options),
    WhisperForConditionalGeneration.from_pretrained(model, options),
  ]);
  return new AutomaticSpeechRecognitionPipeline({
    task: 'automatic-speech-recognition', model: whisperModel, processor, tokenizer: processor.tokenizer,
  });
}

// The tokenizer registry also checks files without passing a revision.
env.remotePathTemplate = `{model}/resolve/${revision}/`;
env.cacheKey = WHISPER_CACHE;
env.useBrowserCache = true;
env.useWasmCache = true;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

let recognizer: Awaited<ReturnType<typeof loadModel>> | undefined;
let queue = Promise.resolve();
const send = (response: WhisperResponse) => self.postMessage(response);

self.onmessage = ({ data: request }: MessageEvent<WhisperRequest>) => {
  queue = queue.then(async () => {
    const { id } = request;
    try {
      recognizer ??= await loadModel(request.type === 'download', percent => send({ id, type: 'progress', percent }));
      if (request.type === 'download') {
        const cache = await caches.open(WHISPER_CACHE);
        const files = (await cache.keys()).map(file => file.url);
        if (!modelFiles.every(name => files.some(url => url.endsWith(`/${name}`)))) {
          throw new Error('The browser could not save the Whisper model.');
        }
        await cache.put(WHISPER_READY_MARKER, new Response('ready'));
        send({ id, type: 'done' });
        return;
      }
    } catch {
      recognizer = undefined;
      send({ id, type: 'error', code: 'download', message: 'Whisper could not load on this device. Check your connection and browser storage, then download it again in Voice settings.' });
      return;
    }

    try {
      const output = await recognizer(request.samples, {
        language: request.language,
        task: 'transcribe',
        chunk_length_s: 25,
        stride_length_s: 4,
      });
      send({ id, type: 'done', text: output.text.trim() });
    } catch {
      send({ id, type: 'error', code: 'transcribe', message: 'Whisper could not transcribe this recording. Try a shorter clip.' });
    }
  });
};

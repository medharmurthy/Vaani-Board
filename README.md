# Vaani Board

Vaani Board is a voice-first classroom whiteboard for teachers. Teachers can speak or type commands, dictate notes onto the board, create classroom activities, and share a live board with students. The interface is in English; lesson content and speech input support selected Indian languages.

## Features

- Voice commands and dictation with local AI4Bharat IndicConformer speech recognition.
- Classroom tools including timers, quizzes, flashcards, attendance and math practice.
- Lesson generation through a connected AI provider, local Ollama, or built-in classroom tools.
- Live student board sharing, lesson history, and PNG, SVG and PDF export.
- Installable PWA with offline board work.

The frontend is React and TypeScript, served by the Express and Socket.IO app. A separate local FastAPI and PyTorch service runs IndicConformer for speech recognition. The teacher's microphone audio is sent to that local service on the machine running Vaani Board. IndicConformer does not use Wispr API credits. Lesson generation is a separate feature and may use an external provider, depending on Settings.

## Requirements

- Node.js 22 or 24 for Vaani Board.
- Python 3.11 or 3.12 for the IndicConformer service.
- Internet for the initial package and model downloads. After model download, speech recognition runs locally.
- A Hugging Face account with access to the gated IndicConformer checkpoint.

## 1. Install and configure Vaani Board

From the project directory:

```sh
npm ci
cp .env.example .env
```

Edit `.env` to add any provider credentials you use. For Gemini lesson generation, set `GEMINI_API_KEY` to your key. Keep `.env` private; never commit it or paste keys into chat. The local ASR endpoint is already configured by default:

```env
INDIC_ASR_URL=http://127.0.0.1:8081/transcribe
```

If `.env` already exists, preserve it and add `INDIC_ASR_URL` if it is missing.

## 2. Set up AI4Bharat IndicConformer

The model supports 22 scheduled Indian languages. Vaani Board currently offers Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Odia and Punjabi under **Settings → Voice → Spoken language**. Select the language you will speak; it may differ from the lesson language. This integration does not provide English speech recognition.

### Get model access

The Hugging Face checkpoint is gated. Sign in at the [IndicConformer model page](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual) and accept its access terms or request access. Wait for approval if the request is pending.

### Create the Python environment

On Ubuntu, install the venv package matching your Python version. For the Python 3.12 shown on the target setup machine:

```sh
sudo apt update
sudo apt install python3.12-venv
```

From the Vaani Board project directory, create the environment and install CPU PyTorch and the ASR dependencies:

```sh
python3 -m venv .venv-asr
source .venv-asr/bin/activate
python -m pip install --upgrade pip
python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r asr/requirements.txt
hf auth login
```

`hf auth login` opens the Hugging Face sign-in flow (or prompts for a read token). The CLI saves the credential locally; do not put the token in `.env` or commit it. The model weights download the first time the ASR service starts. This is a large checkpoint and may take several minutes. Once downloaded, it is cached locally.

## 3. Run the services

Use two terminals, both in the Vaani Board project directory.

**Terminal 1: start speech recognition** and leave it open:

```sh
source .venv-asr/bin/activate
python -m uvicorn asr.indic_server:app --host 127.0.0.1 --port 8081 --workers 1
```

Wait for the model to finish loading. The ASR service binds to loopback port 8081; do not expose that port publicly.

**Terminal 2: start Vaani Board** and leave it open:

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). If port 3000 is already in use, stop the other Vaani Board process with Ctrl+C or run this instance on port 3001:

```sh
SERVER_PORT=3001 npm start
```

For production mode, build the app first with `npm run build:all`. After code or `.env` changes, restart the Vaani Board process. The mic readiness indicator checks the IndicConformer service and enables the mic once the model is ready.

## 4. Use the board

In **Settings → Voice**, choose the language you will speak. This is separate from the lesson language. Select **Command** to speak board commands or **Dictate** to add spoken notes. Tap the mic to record and stop; hands-free mode submits after a pause. Keep phrases short and rehearse commands with the actual microphone before a demo.

Try these commands by typing or speaking in the selected supported language:

1. `Start a three-minute timer.`
2. `Draw a labelled diagram of the digestive system.`
3. `Write on the board. The small intestine absorbs nutrients.`
4. `Next line.` Add another note, then say `Stop writing.`
5. `Read the board aloud.`

Open **Tools** in the board header for the calculator, attendance, quizzes and other classroom tools. If a transcript is wrong, tap it to edit and resend; use **Undo and resend** to recover from a misheard command.

## Lesson AI providers

Speech recognition and lesson generation are separate:

- **Gemini**: add `GEMINI_API_KEY` to the server `.env`, restart Vaani Board, then select Gemini in **Settings → AI**.
- **Local Ollama**: install and run Ollama, pull a model such as `gemma4:e2b`, and select **Local Ollama** in **Settings → AI**. Configure `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in `.env` if needed.
- **ChatGPT account**: enable `CHATGPT_ACCOUNT_ENABLED=true`, restart, and connect from **Settings → AI**. See the [sign-in guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in). Linux requires an unlocked Secret Service keyring.
- Other configured providers and their environment variables are listed in `.env.example`.

Some local classroom activities work without a connected generation provider.

## Curriculum and sharing

Run `npm run ingest:syllabus` to build the local index for NCERT Class 9 *Exploration* and *Ganita Manjari Part I*. It reads source PDFs from `data/syllabus/raw/ncert/class9` and fetches missing chapters from [NCERT](https://ncert.nic.in/textbook.php). Keep textbook PDFs and the derived index local.

Choose **Share** to create a live student link. Students can follow the teacher's board and answer published quizzes. The student browser needs network access to the Vaani Board server. For internet-facing deployments, use HTTPS and restrict AI and voice routes to authorised teachers.

Lessons save to IndexedDB and can be reopened from History. The production build creates the installable PWA and caches board work for offline use. Live sharing needs a connection; voice transcription needs the local IndicConformer service running.

## Development commands

```sh
npm run check
npm test
npm run build:all
npm start
```

The Python ASR service requirements are in `asr/requirements.txt`. MIT-licensed; see [LICENSE](LICENSE) for attribution.

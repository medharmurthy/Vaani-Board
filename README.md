# Vaani Board

A voice-first classroom whiteboard for teachers. The interface is in English. The lesson language controls generated content and read-aloud, and the board bundles fonts for the supported Indian scripts. Students can follow a shared board in a browser without accounts.

## Run locally

Use Node.js 22 or 24.

```sh
npm ci
cp .env.example .env
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try the keyboard icon beside the mic to enter these commands without setting up a provider:

1. `Start a three-minute timer.`
2. `Draw a labelled diagram of the digestive system in Hindi.`
3. `Write on the board. The small intestine absorbs nutrients.`
4. `Next line.` Then enter more notes, followed by `Stop writing.`
5. `Read the board aloud.`

Tap the mic to record or stop. Hold and release Space when focus is outside a text field. Hands-free mode submits after 1.5 seconds of silence. Tap the last transcript to correct and resend it. If a misheard command changed the board, use **Undo and resend**. Voice commands such as `move item 2 left` use the item badges, and `delete item 2` waits for confirmation.

Open **Tools** in the board header for the calculator, attendance, quizzes, and other classroom tools. You can create quizzes and flashcards manually.

## Local multilingual speech recognition

The built in microphone uses [whisper.cpp](https://github.com/ggml-org/whisper.cpp), a local open-source speech recognition server. It does not require API keys or credits. Vaani Board currently offers Hindi, English, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Odia and Punjabi. Transcription asks the multilingual model to detect the spoken language, rather than forcing the selected lesson language.

Build whisper.cpp and download a multilingual model on the same machine that runs the Vaani Board Express server. For example, on Linux or macOS with CMake and a C++ compiler installed:

```sh
git clone https://github.com/ggml-org/whisper.cpp.git
cd whisper.cpp
cmake -B build
cmake --build build -j --config Release
sh ./models/download-ggml-model.sh large-v3-turbo-q5_0
./build/bin/whisper-server -m models/ggml-large-v3-turbo-q5_0.bin --host 127.0.0.1 --port 8080 -t 4
```

Keep that process running, then start Vaani Board in a second terminal with `npm run dev`. Set `LOCAL_ASR_URL` in `.env` if the Whisper server uses a different host or port. The app checks that the local server is reachable and enables the mic when it is ready. Audio stays on the machine running the Express server. For a remote deployment, run whisper.cpp on that server and protect its network access; do not expose the inference port publicly.

Before the demo, rehearse the exact commands in each language you plan to show. Accuracy and latency vary by language, accent, microphone and hardware. `large-v3-turbo-q5_0` is a multilingual quantized model; a smaller model can reduce setup and memory needs, while a GPU build can improve transcription speed.

Read-aloud uses voices installed on the teacher's device, with captions available for each segment.

## Choose a lesson provider

- **ChatGPT account**. Set `CHATGPT_ACCOUNT_ENABLED=true` in `.env`, restart, and open the app directly on localhost. In **Settings → AI**, select **ChatGPT account**, then **Continue with ChatGPT**. Grant plan usage if your account is eligible. Credentials stay in the local OS credential store and encrypted vault. Linux requires an unlocked Secret Service keyring. [OpenAI account sign-in guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- **Local Ollama**. Keep the existing Ollama install, start it, and pull the configured model with `ollama pull gemma4:e2b`. Select **Local Ollama** under **Settings → AI**. Use `OLLAMA_BASE_URL` and `OLLAMA_MODEL` for a different install.
- **Cloud SDK providers**. Set the provider's server environment variables from `.env.example` and choose it under **Settings → AI**. Local commands, math practice and built-in diagram templates are available without a model key.

Select the lesson language in **Classroom tools** or **Settings → Voice**. Dictation keeps the transcript's words and script and displays digits using the lesson language. Installed voice coverage depends on the device.

## Curriculum and sharing

Run `npm run ingest:syllabus` to build the local index for NCERT Class 9 *Exploration* and *Ganita Manjari Part I*. It reads chapter PDFs already in `data/syllabus/raw/ncert/class9` and fetches missing ones from NCERT. If downloads are blocked, save the official chapter PDFs in that directory and run `npm run ingest:syllabus -- --local` to index the chapters available on disk. Keep textbook PDFs and the derived index local. When indexed, select a chapter in **Classroom → Curriculum** to open original exercises with printed page references. [NCERT textbooks](https://ncert.nic.in/textbook.php)

Choose **Share** to create a live student link. Students follow the teacher’s board and can answer published quizzes, with feedback on their own devices. Teacher proposals, attendance and the scoreboard stay private. The student browser needs network access to the Express server. For an internet-facing deployment use HTTPS and restrict the AI and voice API routes to authorised teachers.

Lessons save to IndexedDB and can be reopened from History. Export supports PNG, SVG and PDF. A production build makes the board installable as a PWA and caches the app for offline board work. Live sharing requires a connection; speech transcription requires the local Whisper service to be running.

```sh
npm run check
npm test
npm run build:all
npm start
```

MIT-licensed. See [LICENSE](LICENSE) for the original attribution.

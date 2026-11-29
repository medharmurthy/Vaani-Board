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

## Get Wispr Flow API access

1. Sign in to the [Wispr Developer Platform](https://platform.wisprflow.ai). Wispr approves organizations for Voice Interface API access. For access questions, email [enterprise@wisprflow.ai](mailto:enterprise@wisprflow.ai). [Official quickstart](https://api-docs.wisprflow.ai/quickstart)
2. Once approved, open **API Keys**, choose **Create new key**, and put the key in `WISPR_API_KEY` in the project's `.env` file. Restart the server. The browser records and resamples audio on-device, then Express sends it to Wispr for a final transcript. [REST contract](https://api-docs.wisprflow.ai/rest_api_transcribe)
3. The [Scaler dashboard](https://hackos.scaler.com/wispr/dashboard.html) lists a Flow Pro reward for the Flow app. Developer API credits are separate and have not been confirmed. Ask [Scaler hackathon support](mailto:wispr.support@scaler.com) whether your team has API access or credits.

Without a key, the board's mic button opens the command field. Dictate into it with the [Wispr Flow app](https://wisprflow.ai/downloads), then submit the text. The built-in mic needs a key, an internet connection and a browser on localhost or HTTPS. Read-aloud uses the voices installed on the teacher's device, with captions available for each segment.

## Choose a lesson provider

- **ChatGPT account**. Set `CHATGPT_ACCOUNT_ENABLED=true` in `.env`, restart, and open the app directly on localhost. In **Settings → AI**, select **ChatGPT account**, then **Continue with ChatGPT**. Grant plan usage if your account is eligible. Credentials stay in the local OS credential store and encrypted vault. Linux requires an unlocked Secret Service keyring. [OpenAI account sign-in guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- **Local Ollama**. Keep the existing Ollama install, start it, and pull the configured model with `ollama pull gemma4:e2b`. Select **Local Ollama** under **Settings → AI**. Use `OLLAMA_BASE_URL` and `OLLAMA_MODEL` for a different install.
- **Cloud SDK providers**. Set the provider's server environment variables from `.env.example` and choose it under **Settings → AI**. Local commands, math practice and built-in diagram templates are available without a model key.

Select the lesson language in **Classroom tools** or **Settings → Voice**. Dictation keeps the transcript's words and script and displays digits using the lesson language. Installed voice coverage depends on the device.

## Curriculum and sharing

Run `npm run ingest:syllabus` to build the local index for NCERT Class 9 *Exploration* and *Ganita Manjari Part I*. It reads chapter PDFs already in `data/syllabus/raw/ncert/class9` and fetches missing ones from NCERT. If downloads are blocked, save the official chapter PDFs in that directory and run `npm run ingest:syllabus -- --local` to index the chapters available on disk. Keep textbook PDFs and the derived index local. When indexed, select a chapter in **Classroom → Curriculum** to open original exercises with printed page references. [NCERT textbooks](https://ncert.nic.in/textbook.php)

Choose **Share** to create a live student link. Students follow the teacher’s board and can answer published quizzes, with feedback on their own devices. Teacher proposals, attendance and the scoreboard stay private. The student browser needs network access to the Express server. For an internet-facing deployment use HTTPS and restrict the AI and voice API routes to authorised teachers.

Lessons save to IndexedDB and can be reopened from History. Export supports PNG, SVG and PDF. A production build makes the board installable as a PWA and caches the app for offline board work. Live sharing and Wispr transcription require a connection.

```sh
npm run check
npm test
npm run build:all
npm start
```

MIT-licensed. See [LICENSE](LICENSE) for the original attribution.

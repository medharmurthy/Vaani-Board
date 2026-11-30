# Vaani Board

Vaani Board is a voice-first classroom whiteboard for teachers. Teachers can speak or type commands, dictate notes onto the board, create classroom activities, and share a live board with students. The interface is in English. Lesson content and speech input support selected Indian languages.

## Features

- Voice commands and dictation with downloadable browser Whisper or a local AI4Bharat IndicConformer service.
- Classroom tools including timers, quizzes, flashcards, attendance and math practice.
- Lesson generation through a connected AI provider, local Ollama, or built-in classroom tools.
- Live student board sharing, lesson history, and PNG, SVG and PDF export.
- Installable PWA with offline board work.

The frontend is React and TypeScript, served by the Express and Socket.IO app. A separate local FastAPI and PyTorch service runs IndicConformer for speech recognition. The teacher's microphone audio is sent to that local service on the machine running Vaani Board. IndicConformer does not use Wispr API credits. Lesson generation is a separate feature and may use an external provider, depending on Settings.

## Quick start with Docker

Install [Docker](https://docs.docker.com/get-docker/), clone the repository, and run this from the project folder:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). The board starts without a `.env` file or API keys. Dismiss the setup card to use typed commands and local classroom tools. You can return to setup in **Settings**.

- In **Settings → AI**, select **Google Gemini** or **Cline account credits** and use your own API key. It stays in the current tab until you reload or remove it. The board sends the key to its same-origin server when using that provider. Use a board you trust over HTTPS or localhost.
- In **Settings → Voice**, choose **Download and use Whisper**. The first download needs internet access and browser storage. Whisper uses this device for microphone recordings and audio uploads. The downloaded model is reused after reloads on the same site while the browser retains its cache. Use HTTPS or localhost for microphone access.

To enable more features, copy `.env.example` to `.env`, fill in the values you need, and run `docker compose up --build` again. Docker Compose reads `.env` automatically. A local [Ollama](https://ollama.com) server on the host is reached at `host.docker.internal:11434`.

The optional microphone service needs a Hugging Face read token with access to the [IndicConformer model](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual). Set `HF_TOKEN` in `.env`, then start it with the board:

```sh
docker compose --profile voice up --build
```

The first voice launch downloads a multi-gigabyte model into a Docker volume. Stop everything with `docker compose down`.

## 1. Start the board

Install [Node.js 24 LTS](https://nodejs.org/en/download). Node.js 22 also works. Download and extract the project ZIP, or clone the repository with `git clone https://github.com/medharmurthy/wispr.git`. Open a terminal in the folder containing `package.json` and `asr/`.

Run only the block for your operating system. The board, typed commands, and local classroom tools can start without Python, model access, or API keys.

| Operating system | Board setup | Optional microphone setup |
| --- | --- | --- |
| macOS | [Terminal](#macos-terminal) | [macOS voice](#macos-voice-terminal) |
| Windows | [PowerShell](#windows-powershell) | [Windows voice](#windows-voice-powershell) |
| Linux | [Terminal](#linux-terminal) | [Linux voice](#linux-voice-terminal) |

### macOS (Terminal)

For a ZIP extracted into Downloads, run `cd "$HOME/Downloads/wispr-main"`. Use your actual folder path if you saved or cloned it elsewhere. Then run:

```sh
node --version
npm ci
[ -f .env ] || cp .env.example .env
npm run dev
```

### Windows (PowerShell)

For a ZIP extracted into Downloads, run `Set-Location "$HOME\Downloads\wispr-main"`. Use your actual folder path if you saved or cloned it elsewhere. Then run:

```powershell
node --version
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run dev
```

### Linux (Terminal)

From the project directory, run:

```sh
node --version
npm ci
[ -f .env ] || cp .env.example .env
npm run dev
```

Leave this terminal open. Visit [http://localhost:3000](http://localhost:3000) and try typing `Start a three-minute timer.` in **Assistant**. Open **Tools** for attendance, calculator, quizzes, and more. If the port is busy, set `SERVER_PORT=3001` in `.env`, restart, and open [http://localhost:3001](http://localhost:3001). Use the address printed by the server if you picked another port.

## 2. Optional microphone setup

For the server-based option, choose **IndicConformer (board server)** in **Settings → Voice**. This model offers Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Odia and Punjabi. Browser Whisper offers English speech and the same listed Indian languages except Odia. The spoken language and the lesson language are separate settings.

Use **64-bit Python 3.11 or 3.12**. Open a second terminal for the voice service. The commands use the virtual environment's executables directly, so activation is optional.

Before starting the voice service, sign in to [Hugging Face](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual), accept the checkpoint's access terms, and create a [read token](https://huggingface.co/settings/tokens) on the same account. Paste the token into Terminal when `hf auth login` prompts you. Hugging Face stores the token locally for the Python service. Keep it out of Git.

### macOS voice (Terminal)

```sh
cd "$HOME/Downloads/wispr-main"
python3 -m venv .venv-asr
./.venv-asr/bin/python -m pip install --upgrade pip
./.venv-asr/bin/python -m pip install "torch==2.10.0" "torchaudio==2.10.0" -r asr/requirements.txt
./.venv-asr/bin/hf auth login
./.venv-asr/bin/python -m uvicorn asr.indic_server:app --host 127.0.0.1 --port 8081 --workers 1
```

If you cloned the repo or extracted it elsewhere, change the first line to your project path. If `python3 --version` reports a different version, install Python 3.12 with `brew install python@3.12` or use the [Python installer](https://www.python.org/downloads/macos/), then run `python3.12 -m venv .venv-asr` in place of the second line. Use macOS 13 or newer for the pinned ONNX Runtime wheel. On Apple Silicon, use native ARM64 Python. [Homebrew Python formula](https://formulae.brew.sh/formula/python%403.12) · [ONNX Runtime wheels](https://pypi.org/project/onnxruntime/1.20.1/#files)

The macOS commands use a matched PyTorch and TorchAudio pair from PyPI. On an Intel Mac, use the matching 2.2.2 Intel wheels. Replace the dependency install line above with:

```sh
./.venv-asr/bin/python -m pip install "torch==2.2.2" "torchaudio==2.2.2" -r asr/requirements.txt
```

[PyTorch Intel macOS wheels](https://pypi.org/project/torch/2.2.2/#files) · [TorchAudio Intel macOS wheels](https://pypi.org/project/torchaudio/2.2.2/#files)

### Windows voice (PowerShell)

Open PowerShell in the project directory. Install [64-bit Python](https://www.python.org/downloads/windows/) and open a new PowerShell window so `py` is available. The pinned ONNX Runtime has a Windows x64 wheel. On Windows on ARM, use an x64 Python under emulation or run the voice service in a supported Linux environment. If you installed Python 3.11, replace `-3.12` with `-3.11`. [ONNX Runtime wheels](https://pypi.org/project/onnxruntime/1.20.1/#files)

```powershell
py -3.12 -m venv .venv-asr
.\.venv-asr\Scripts\python.exe -m pip install --upgrade pip
.\.venv-asr\Scripts\python.exe -m pip install "torch==2.10.0" "torchaudio==2.10.0" --index-url https://download.pytorch.org/whl/cpu
.\.venv-asr\Scripts\python.exe -m pip install -r asr/requirements.txt
.\.venv-asr\Scripts\hf.exe auth login
.\.venv-asr\Scripts\python.exe -m uvicorn asr.indic_server:app --host 127.0.0.1 --port 8081 --workers 1
```

If PowerShell blocks an activation script, use the direct executable commands above. They work without changing the execution policy. [Python virtual environments](https://docs.python.org/3.12/library/venv.html)

### Linux voice (Terminal)

Open a terminal in the project directory. Check `python3 --version`. On Ubuntu 24.04 or Debian 12, install Python with its matching virtual environment package:

```sh
sudo apt update
sudo apt install python3 python3-venv
```

Other distributions can use their package manager to install Python 3.11 or 3.12 and its `venv` support. If `python3` points to another version, substitute the explicit interpreter `python3.12` or `python3.11` below. [Ubuntu virtual environment package](https://packages.ubuntu.com/noble/python3-venv)

```sh
python3 -m venv .venv-asr
./.venv-asr/bin/python -m pip install --upgrade pip
./.venv-asr/bin/python -m pip install "torch==2.10.0" "torchaudio==2.10.0" --index-url https://download.pytorch.org/whl/cpu
./.venv-asr/bin/python -m pip install -r asr/requirements.txt
./.venv-asr/bin/hf auth login
./.venv-asr/bin/python -m uvicorn asr.indic_server:app --host 127.0.0.1 --port 8081 --workers 1
```

If the PyTorch CPU index has no matching wheel for your Linux architecture, use the [official PyTorch installer selector](https://pytorch.org/get-started/locally/) to install matching Torch and TorchAudio builds before installing the requirements.

Use matching Torch and TorchAudio releases when changing either version. [PyTorch release installation commands](https://pytorch.org/get-started/previous-versions/)

### Verify the mic

The first launch downloads a multi-gigabyte model. Keep the voice terminal open until Uvicorn reports that startup is complete. Later launches use the cached model.

1. Open [http://127.0.0.1:8081/health](http://127.0.0.1:8081/health). Look for `"ready":true`. The health endpoint becomes available after the model loads.
2. Open [http://localhost:3000/api/voice/status](http://localhost:3000/api/voice/status). Look for `"configured":true`. Adjust the port in the link if you changed the board port.
3. Reload Vaani Board, allow microphone access, and select your language in **Settings → Voice → Spoken language**. Try **Command** or **Dictate**. For example, with Hindi selected, try saying “Teen minute ka timer lagao.”

Keep both services running while you use the mic. If you changed the Python service's port, set `INDIC_ASR_URL=http://127.0.0.1:NEW_PORT/transcribe` in `.env` and restart the board.

### Troubleshooting setup errors

| What you see | What to do |
| --- | --- |
| `sudo: apt: command not found` on macOS | Use the [macOS voice commands](#macos-voice-terminal). `apt` is the Ubuntu and Debian system package manager. |
| `pip install apt` reports no matching distribution | Stop that command. Install the Python version for your operating system, then install only the ASR requirements inside the virtual environment. |
| `package.json` or `asr/requirements.txt` is missing | Change into the extracted or cloned project folder before running the commands. |
| PowerShell says `npm.ps1` cannot run | Use `npm.cmd` as shown above. |
| `ensurepip is not available` on Ubuntu or Debian | Install the `venv` package for the Python interpreter you are using, then create the virtual environment again. |
| No matching distribution for `onnxruntime==1.20.1` | Check that the virtual environment uses 64-bit Python 3.11 or 3.12 and a platform with a [matching wheel](https://pypi.org/project/onnxruntime/1.20.1/#files). If you created it with a different interpreter, create a new environment with the supported interpreter. |
| ONNX Runtime reports a DLL load error on Windows | Install the [Microsoft Visual C++ Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) for your Python architecture, then retry. [ONNX Runtime setup](https://onnxruntime.ai/docs/install/) |
| Hugging Face returns 401 or 403 | Confirm that the model page grants your account access. Run `hf auth whoami` using the virtual environment's `hf` executable to confirm you signed in with that account. [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli) |
| The microphone stays unavailable | Check the Python terminal for download or startup errors, then check both health URLs above. Use localhost and grant microphone permission in the browser. |
| Port 8081 or 3000 is already in use | Stop the earlier instance with Ctrl+C in its terminal, or choose another port and update the matching `.env` setting. |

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

Lessons save to IndexedDB and can be reopened from History. The production build creates the installable PWA and caches board work for offline use. Live sharing needs a connection. Browser Whisper can transcribe on the device after download. The IndicConformer option needs its local service running.

## Development and production

On macOS and Linux:

```sh
npm run check
npm test
npm run build:all
npm start
```

On Windows PowerShell:

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build:all
$env:NODE_ENV = 'production'
npm.cmd exec -- tsx server.ts
Remove-Item Env:NODE_ENV
```

Stop the dev server before starting production on the same port. The production build provides the installable PWA.

Vaani Board is licensed under the [Apache License 2.0](LICENSE).

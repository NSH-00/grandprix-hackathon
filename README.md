# Silent Co-Driver

Silent Co-Driver is a local pit-wall dashboard that analyzes driver radio audio, transcribes the call, estimates the speaker’s emotional state, and compares that state with manually entered lap-time telemetry.

The project is designed for analysis only. It does not control a car, send commands to a driver, or replace a race engineer’s judgment.

## What it does

- Accepts `.mp3` and `.wav` radio clips.
- Records a live microphone clip in the browser.
- Converts live recordings to WAV before upload.
- Runs speech-to-text locally with Whisper Small English.
- Estimates calm, tired, or stressed state with a local Wav2Vec2 emotion model.
- Stores processed audio and metadata in browser IndexedDB.
- Keeps the newest radio call at the top of the race archive.
- Allows playback of the current and previously stored calls.
- Accepts lap number and lap time manually.
- Plots lap time against detected mood.
- Calculates pace loss against the calm-lap average when enough telemetry exists.

## Project structure

```text
.
├── main.py                         # FastAPI backend and local AI inference
├── requirements.txt                 # Python dependencies
├── models/hf-hub/                   # Local model files; ignored by Git
└── silent-driver-coach-main/
    └── silent-driver-coach-main/
        ├── src/routes/index.tsx     # Dashboard state and API connection
        ├── src/components/pitwall/  # Audio, mood, and telemetry panels
        └── package.json             # Frontend scripts and dependencies
```

## Requirements

- Windows, macOS, or Linux
- Python 3.10 or newer
- Node.js 18 or newer
- A browser with microphone support
- Approximately 2 GB of storage for the local models

The app runs on CPU. An i5 laptop can run it, but Whisper Small may take noticeably longer than the duration of the audio clip.

## Models

The backend uses:

- `openai/whisper-small.en` for English speech recognition.
- `superb/wav2vec2-base-superb-er` for speech-emotion classification.

The model files are expected under `models/hf-hub/`. They should not be committed to GitHub. If they are missing, download them with:

```powershell
python -c "from huggingface_hub import snapshot_download; snapshot_download('openai/whisper-small.en', local_dir='models/hf-hub/models--openai--whisper-small.en')"
python -c "from huggingface_hub import snapshot_download; snapshot_download('superb/wav2vec2-base-superb-er', local_dir='models/hf-hub/models--superb--wav2vec2-base-superb-er')"
```

## Installation

From the project root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Install frontend dependencies:

```powershell
cd .\silent-driver-coach-main\silent-driver-coach-main
npm install
```

## Run locally

Open two terminals.

Terminal 1 — backend:

```powershell
cd "C:\path\to\GRANDPRIX HACKATHON"
python -m uvicorn main:app --reload --port 8000
```

Terminal 2 — frontend:

```powershell
cd "C:\path\to\GRANDPRIX HACKATHON\silent-driver-coach-main\silent-driver-coach-main"
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

The frontend calls:

```text
POST http://localhost:8000/api/process-audio
GET  http://localhost:8000/api/health
```

## Using the dashboard

1. Enter a lap number.
2. Enter a lap time such as `1:33.780`.
3. Click `COMMIT LAP TELEMETRY` to add the point to the chart.
4. Upload an MP3/WAV file or click `START LIVE RECORDING`.
5. Stop a recording to send it to the local backend.
6. Wait for transcription and mood analysis to finish.
7. Use the themed playback control to replay the current call.
8. Select an item from the race archive to restore its transcript and replay its audio.

The archive is stored in the browser’s IndexedDB database named `silent-co-driver-race`. It survives page reloads but is removed if browser site data is cleared. Use `CLEAR ARCHIVE` to remove the stored race calls from the app.

## API response

`POST /api/process-audio` returns data shaped like:

```json
{
  "original_transcript": "RADIO MESSAGE",
  "transcript": "RADIO MESSAGE",
  "mood": "CALM",
  "stress": 34,
  "pitch": 34,
  "duration": 13.2
}
```

## Troubleshooting

### The app says it cannot fetch audio

Make sure both terminals are running. The backend must be on port `8000`, and the frontend must be opened from the local Vite URL rather than a hosted Lovable preview.

### The app accepts audio but appears to do nothing

Whisper Small runs on the CPU. Keep the page open and wait for the processing banner to finish. Check the FastAPI terminal for the actual exception if it fails.

### The chart is empty

Enter both lap number and lap time, then click `COMMIT LAP TELEMETRY`. A mood-only audio result cannot produce a lap-time point without a lap time.

### Old calls still appear

Click `CLEAR ARCHIVE`, or clear the browser site data for the local frontend. Restarting the terminal does not clear IndexedDB.

### Microphone recording does not start

Allow microphone access for the local site. Browser microphone access normally requires `localhost` or HTTPS.

## Speaker identification

The current emotion model does not identify speaker roles. A diarization model can separate audio into anonymous speakers such as `SPEAKER_00` and `SPEAKER_01`, but assigning those labels to “driver” and “pit crew” requires labeled reference recordings or a voice-enrollment step. This is a separate feature from transcription and mood estimation.

## Limitations

- Whisper accuracy depends on radio noise, accents, overlapping speech, and audio quality.
- Emotion classification is a general speech-emotion estimate, not a medical or psychological diagnosis.
- Lap telemetry is manually entered unless a future telemetry-data adapter is added.
- Browser IndexedDB is local to one browser profile and is not a multi-device database.
- The current system is a prototype for pit-wall analysis, not an FIA-certified operational system.

## Development checks

```powershell
# Frontend production build
cd .\silent-driver-coach-main\silent-driver-coach-main
npm run build

# Backend syntax check
cd ..\..
python -m py_compile main.py
```

## License and model terms

Review the licenses and usage terms for the application code and each downloaded model before distributing the project or deploying it commercially.

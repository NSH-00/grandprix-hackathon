from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from transformers import pipeline
import os
import shutil
import tempfile
import torch
import librosa
from pathlib import Path


app = FastAPI(title="Silent Co-Driver API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL_CACHE_DIR = os.path.join(PROJECT_ROOT, "models", "hf-hub")
WHISPER_DIR = Path(MODEL_CACHE_DIR) / "models--openai--whisper-small.en"
if not WHISPER_DIR.exists():
    WHISPER_DIR = Path(MODEL_CACHE_DIR) / "models--openai--whisper-base.en"
MOOD_DIR = next(Path(MODEL_CACHE_DIR).glob("models--superb--wav2vec2-base-superb-er\\snapshots\\*"), Path(MODEL_CACHE_DIR))
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
PIPELINE_DEVICE = 0 if DEVICE == "cuda" else -1

print("Loading Silent Co-Driver AI models...")

try:
    mood_model = pipeline(
        "audio-classification",
        model=str(MOOD_DIR),
        device=PIPELINE_DEVICE,
    )
    asr_model = pipeline(
        "automatic-speech-recognition",
        model=str(WHISPER_DIR),
        device=PIPELINE_DEVICE,
    )
    print("Silent Co-Driver AI models loaded.")
except Exception as error:
    mood_model = None
    asr_model = None
    print(f"Critical error loading AI models: {error}")


def classify_driver_state(predictions):
    scores = {item["label"].lower(): float(item["score"]) for item in predictions}
    stress_score = scores.get("ang", 0.0) + scores.get("sad", 0.0) * 0.35
    tired_score = scores.get("sad", 0.0)
    if stress_score >= 0.45:
        mood = "STRESSED"
        confidence = stress_score
    elif tired_score >= 0.45:
        mood = "TIRED"
        confidence = tired_score
    else:
        mood = "CALM"
        confidence = scores.get("neu", max(scores.values(), default=0.0))

    stress = round(min(100, max(0, confidence * 100)))
    pitch_by_mood = {"CALM": 34, "TIRED": 46, "STRESSED": 91}

    return mood, stress, pitch_by_mood[mood]


@app.get("/api/health")
async def health():
    return {
        "status": "ok" if mood_model and asr_model else "model_error",
        "device": DEVICE,
        "model_cache_dir": MODEL_CACHE_DIR,
    }


@app.post("/api/process-audio")
async def process_audio(file: UploadFile = File(...)):
    if mood_model is None or asr_model is None:
        raise HTTPException(status_code=503, detail="AI models are not loaded.")

    suffix = os.path.splitext(file.filename or "")[1].lower()
    if suffix not in {".wav", ".mp3"}:
        raise HTTPException(status_code=400, detail="Upload a .wav or .mp3 radio clip.")

    file_location = None

    try:
        fd, file_location = tempfile.mkstemp(prefix="radio_", suffix=suffix)
        os.close(fd)

        with open(file_location, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        audio, sample_rate = librosa.load(file_location, sr=16000, mono=True)
        duration = round(float(len(audio) / sample_rate), 2)
        audio_input = {"raw": audio, "sampling_rate": sample_rate}

        mood_predictions = mood_model(audio_input)
        detected_mood, stress, pitch = classify_driver_state(mood_predictions)

        transcription = asr_model(audio_input)
        transcript = transcription["text"].strip().upper() or "> NO SPEECH DETECTED"

        return {
            "original_transcript": transcript,
            "transcript": transcript,
            "mood": detected_mood,
            "stress": stress,
            "pitch": pitch,
            "duration": duration,
        }

    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error))
    finally:
        if file_location and os.path.exists(file_location):
            os.remove(file_location)

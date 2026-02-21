import os
import tempfile
import time

from fastapi import FastAPI, File, UploadFile
from fastapi.responses import JSONResponse
from faster_whisper import WhisperModel

MODEL_SIZE = os.environ.get("WHISPER_MODEL", "base")
LANGUAGE = os.environ.get("WHISPER_LANGUAGE", "pt")

app = FastAPI(title="Whisper Transcription Service")

model: WhisperModel | None = None


@app.on_event("startup")
def load_model():
    global model
    model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")


@app.get("/health")
def health():
    return {"status": "ok", "model": MODEL_SIZE, "language": LANGUAGE}


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    if model is None:
        return JSONResponse({"error": "Model not loaded"}, status_code=503)

    suffix = os.path.splitext(file.filename or "audio.webm")[1] or ".webm"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        content = await file.read()
        tmp.write(content)
        tmp.flush()
        tmp.close()

        start = time.time()
        segments_gen, info = model.transcribe(
            tmp.name,
            language=LANGUAGE if LANGUAGE != "auto" else None,
            beam_size=5,
            vad_filter=True,
        )
        segments = []
        full_text_parts = []
        for seg in segments_gen:
            segments.append({
                "start": round(seg.start, 2),
                "end": round(seg.end, 2),
                "text": seg.text.strip(),
            })
            full_text_parts.append(seg.text.strip())

        elapsed = round(time.time() - start, 2)

        return {
            "text": " ".join(full_text_parts),
            "language": info.language,
            "language_probability": round(info.language_probability, 2),
            "duration": round(info.duration, 2),
            "processing_time": elapsed,
            "segments": segments,
        }
    finally:
        os.unlink(tmp.name)

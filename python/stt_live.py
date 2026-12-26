"""Live speech-to-text for the teleprompter (faster-whisper, with the model kept loaded).

usage: python python/stt_live.py [--model base.en]

Reads one JSON request per line on stdin:  {"id": 1, "audio": "<base64 16 kHz mono int16>", "prompt": "words said just before"}
Writes one JSON reply per line on stdout:  {"id": 1, "text": "what was heard", "ms": 140}
Prints {"ready": true, "device": "cuda"} once the model is loaded. Exits when stdin closes.
"""
import argparse
import base64
import json
import sys
import time

import numpy as np

from stt_worker import hard_exit, load_model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="base.en")
    args = ap.parse_args()
    model, device = load_model(args.model)
    print(json.dumps({"ready": True, "device": device, "model": args.model}), flush=True)

    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            req = json.loads(line)
            t0 = time.perf_counter()
            audio = np.frombuffer(base64.b64decode(req["audio"]), dtype=np.int16).astype(np.float32) / 32768
            segments, _ = model.transcribe(
                audio,
                language="en",
                beam_size=1,
                vad_filter=False,
                condition_on_previous_text=False,
                without_timestamps=True,
                # Context that helps it hear names and made-up words. It must be text that was already said: with the
                # text that comes next, Whisper finishes half-heard lines by itself and the teleprompter runs ahead.
                initial_prompt=(req.get("prompt") or None),
            )
            text = " ".join(s.text.strip() for s in segments).strip()
            reply = {"id": req.get("id"), "text": text, "ms": round((time.perf_counter() - t0) * 1000)}
        except Exception as e:  # noqa: BLE001
            reply = {"id": req.get("id") if isinstance(req, dict) else None, "error": str(e)}
        print(json.dumps(reply), flush=True)
    hard_exit()


if __name__ == "__main__":
    main()

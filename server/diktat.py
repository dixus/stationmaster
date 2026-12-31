"""diktat.py model: writes down what is spoken into the page (faster-whisper, local, on the processor).
stdin: per recording 4 bytes length (little endian), then 16 kHz mono as 16-bit samples. stdout: {"ready": true} once, then {"text": …} or {"error": …} per recording.
Nothing is written to disk and nothing leaves this computer. Ends when stdin does."""
import json, os, struct, sys


def say(x):
    sys.stdout.write(json.dumps(x) + "\n")
    sys.stdout.flush()


def main():
    os.environ["HF_HUB_OFFLINE"], os.environ["CUDA_VISIBLE_DEVICES"] = "1", ""
    import numpy
    from faster_whisper import WhisperModel
    ears = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=min(8, os.cpu_count() or 4))
    say({"ready": True})
    names, inp = os.environ.get("DIKTAT_WOERTER") or None, sys.stdin.buffer
    while len(head := inp.read(4)) == 4:
        size = struct.unpack("<I", head)[0]
        raw = inp.read(size)
        if len(raw) < size:
            return
        try:
            # (vad: silence is left out, else the listener makes up words for it)
            heard, _ = ears.transcribe(numpy.frombuffer(raw, dtype="<i2").astype("float32") / 32768, language="de", beam_size=1, condition_on_previous_text=False, vad_filter=True, initial_prompt=names)
            say({"text": " ".join(s.text.strip() for s in heard).strip()})
        except Exception as e:
            say({"error": type(e).__name__})


if __name__ == "__main__":
    main()

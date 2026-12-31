"""Build VU levels from a local recording library arranged by deck.json part path."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess
from urllib.parse import unquote

DECK = Path(__file__).resolve().parent
RATE = 8000
FRAMES = RATE // 25  # one stereo level pair every 40 ms


def measure(recording):
    command = ["ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
               "-i", str(recording), "-map", "0:a:0", "-ac", "2", "-ar", str(RATE),
               "-f", "s16le", "pipe:1"]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        result = bytearray()
        while block := process.stdout.read(FRAMES * 4):
            samples = list(struct.iter_unpack("<hh", block))
            for channel in range(2):
                rms = math.sqrt(sum(pair[channel] ** 2 for pair in samples) / len(samples))
                # Full pointer travel at -9 dBFS RMS. Zero samples park the needle.
                result.append(min(255, round(255 * rms / 11627)))
        if process.wait() or not result:
            raise ValueError(f"Could not measure {recording}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path)
    parser.add_argument("--catalog", type=Path, default=DECK.parent / "deck.json")
    parser.add_argument("--output", type=Path, default=DECK / "levels")
    args = parser.parse_args()
    library = args.library.resolve(strict=True)
    args.output.mkdir(parents=True, exist_ok=True)
    index = args.output / "index.json"
    entries = json.loads(index.read_text()) if index.exists() else {}
    paths = {part["path"] for row in json.loads(args.catalog.read_text()) for part in row["parts"]}
    count = 0
    for path in sorted(paths):
        recording = (library / unquote(path)).resolve()
        if not recording.is_relative_to(library) or not recording.is_file():
            continue
        levels = measure(recording)
        filename = hashlib.sha256(levels).hexdigest() + ".vu"
        (args.output / filename).write_bytes(levels)
        entries[path] = filename
        count += 1
    temporary = index.with_suffix(".tmp")
    temporary.write_text(json.dumps(entries, sort_keys=True, indent=2) + "\n")
    os.replace(temporary, index)
    print(f"Measured {count} of {len(paths)} recording parts.")


if __name__ == "__main__":
    main()

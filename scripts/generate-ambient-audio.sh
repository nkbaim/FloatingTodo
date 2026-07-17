#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT_DIR="$ROOT/Sources/FloatingTodo/Resources/audio"
mkdir -p "$OUTPUT_DIR"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "需要 ffmpeg 才能重新生成环境音。" >&2
  exit 1
fi

COMMON_METADATA=(
  -metadata "artist=FloatingTodo Contributors"
  -metadata "album=FloatingTodo Original Ambience"
  -metadata "comment=Procedurally generated for the MIT-licensed FloatingTodo project"
)

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=pink:duration=60:amplitude=0.12:sample_rate=44100" \
  -af "highpass=f=80,lowpass=f=1800,afade=t=in:st=0:d=2,afade=t=out:st=58:d=2" \
  -c:a aac -b:a 128k "${COMMON_METADATA[@]}" \
  -metadata "title=Midnight Forest — Procedural Ambience" \
  "$OUTPUT_DIR/forest.m4a"

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=white:duration=60:amplitude=0.10:sample_rate=44100" \
  -af "highpass=f=700,lowpass=f=7000,tremolo=f=0.18:d=0.15,afade=t=in:st=0:d=2,afade=t=out:st=58:d=2" \
  -c:a aac -b:a 128k "${COMMON_METADATA[@]}" \
  -metadata "title=Rhythmic Rain — Procedural Ambience" \
  "$OUTPUT_DIR/rain.m4a"

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=brown:duration=60:amplitude=0.16:sample_rate=44100" \
  -af "highpass=f=25,lowpass=f=650,tremolo=f=0.1:d=0.65,afade=t=in:st=0:d=2,afade=t=out:st=58:d=2" \
  -c:a aac -b:a 128k "${COMMON_METADATA[@]}" \
  -metadata "title=Distant Thunder — Procedural Ambience" \
  "$OUTPUT_DIR/thunder.m4a"

echo "$OUTPUT_DIR"

#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$ROOT/.build"
STAGE_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/floatingtodo-build.XXXXXX")"
ICONSET="$BUILD_DIR/AppIcon.iconset"
MASTER_ICON="$BUILD_DIR/AppIcon-1024.png"
CUSTOM_ICON="$ROOT/Sources/FloatingTodo/Resources/AppIcon.png"
ORIGINAL_ICON="$ROOT/Sources/FloatingTodo/Resources/AppIcon.svg"
PUBLIC_AUDIO_DIR="$ROOT/Sources/FloatingTodo/Resources/audio"
PRIVATE_AUDIO_DIR="${FLOATINGTODO_PRIVATE_AUDIO_DIR:-$ROOT/data/private-audio-backup}"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
read -r -a ARCHES <<< "${FLOATINGTODO_ARCHES:-arm64 x86_64}"
if [[ -n "${FLOATINGTODO_CHANNELS:-}" ]]; then
  read -r -a CHANNELS <<< "$FLOATINGTODO_CHANNELS"
elif [[ -d "$PRIVATE_AUDIO_DIR" ]]; then
  CHANNELS=(public private)
else
  CHANNELS=(public)
fi
DEPLOYMENT_TARGET="${FLOATINGTODO_DEPLOYMENT_TARGET:-13.0}"
trap 'rm -rf "$STAGE_ROOT"' EXIT

rm -rf "$ICONSET"
mkdir -p "$BUILD_DIR" "$ICONSET"

if [[ "${FLOATINGTODO_USE_TEST_ICON:-0}" == "1" && -f "$CUSTOM_ICON" ]]; then
  sips -z 1024 1024 "$CUSTOM_ICON" --out "$MASTER_ICON" >/dev/null
elif command -v rsvg-convert >/dev/null 2>&1; then
  rsvg-convert -w 1024 -h 1024 "$ORIGINAL_ICON" -o "$MASTER_ICON"
elif command -v magick >/dev/null 2>&1; then
  magick -background none "$ORIGINAL_ICON" -resize 1024x1024 "$MASTER_ICON"
elif [[ -f "$MASTER_ICON" ]]; then
  echo "未找到 SVG 转换工具，复用缓存的应用图标。" >&2
else
  echo "需要 rsvg-convert 或 ImageMagick 来生成应用图标。" >&2
  exit 1
fi

make_icon() {
  local pixels="$1"
  local filename="$2"
  sips -z "$pixels" "$pixels" "$MASTER_ICON" --out "$ICONSET/$filename" >/dev/null
}

make_icon 16 icon_16x16.png
make_icon 32 icon_16x16@2x.png
make_icon 32 icon_32x32.png
make_icon 64 icon_32x32@2x.png
make_icon 128 icon_128x128.png
make_icon 256 icon_128x128@2x.png
make_icon 256 icon_256x256.png
make_icon 512 icon_256x256@2x.png
make_icon 512 icon_512x512.png
cp "$MASTER_ICON" "$ICONSET/icon_512x512@2x.png"
/usr/bin/python3 "$ROOT/scripts/make_icns.py" "$ICONSET" "$BUILD_DIR/AppIcon.icns"

build_app() {
  local arch="$1"
  local platform="$2"
  local channel="$3"
  local edition="mac-$platform-$channel"
  local audio_dir
  local app_dir="$STAGE_ROOT/FloatingTodo-$edition.app"
  local contents="$app_dir/Contents"
  local macos_dir="$contents/MacOS"
  local resources_dir="$contents/Resources"
  local module_cache="$BUILD_DIR/module-cache-$arch"
  local output_app_dir="$ROOT/dist/FloatingTodo-$edition.app"
  local output_zip="$ROOT/dist/FloatingTodo-$edition.zip"

  case "$channel" in
    public) audio_dir="$PUBLIC_AUDIO_DIR" ;;
    private) audio_dir="$PRIVATE_AUDIO_DIR" ;;
    *) echo "不支持的构建渠道：$channel" >&2; exit 1 ;;
  esac
  for audio_file in forest.m4a rain.m4a thunder.m4a; do
    if [[ ! -s "$audio_dir/$audio_file" ]]; then
      echo "$channel 构建缺少音频：$audio_dir/$audio_file" >&2
      exit 1
    fi
  done

  mkdir -p "$macos_dir" "$resources_dir" "$module_cache"

  clang \
    -arch "$arch" \
    -fobjc-arc \
    -fmodules \
    -fmodules-cache-path="$module_cache" \
    -mmacosx-version-min="$DEPLOYMENT_TARGET" \
    -O2 \
    -Wall \
    -Wextra \
    -isysroot "$SDK" \
    "$ROOT/Sources/FloatingTodo/main.m" \
    -framework Cocoa \
    -framework EventKit \
    -framework WebKit \
    -framework ServiceManagement \
    -framework Carbon \
    -o "$macos_dir/FloatingTodo"

  cp "$ROOT/Sources/FloatingTodo/Resources/Info.plist" "$contents/Info.plist"
  cp "$ROOT/Sources/FloatingTodo/Resources/index.html" "$resources_dir/index.html"
  cp "$ROOT/Sources/FloatingTodo/Resources/styles.css" "$resources_dir/styles.css"
  cp "$ROOT/Sources/FloatingTodo/Resources/native-bridge.js" "$resources_dir/native-bridge.js"
  cp "$ROOT/Sources/FloatingTodo/Resources/app.js" "$resources_dir/app.js"
  cp -R "$audio_dir" "$resources_dir/audio"
  cp "$BUILD_DIR/AppIcon.icns" "$resources_dir/AppIcon.icns"

  xattr -cr "$app_dir"
  codesign --force --deep --sign - "$app_dir" >/dev/null
  xattr -cr "$app_dir"
  codesign --verify --deep --strict "$app_dir"
  rm -rf "$output_app_dir"
  mkdir -p "$(dirname "$output_app_dir")"
  /usr/bin/ditto --noextattr --noqtn "$app_dir" "$output_app_dir"
  rm -f "$output_zip"
  /usr/bin/ditto -c -k --keepParent --noextattr --noqtn "$app_dir" "$output_zip"
  echo "$output_app_dir"
  echo "$output_zip"
}

for channel in "${CHANNELS[@]}"; do
  for arch in "${ARCHES[@]}"; do
    case "$arch" in
      arm64) build_app "$arch" "arm64" "$channel" ;;
      x86_64) build_app "$arch" "x86" "$channel" ;;
      *) echo "不支持的架构：$arch" >&2; exit 1 ;;
    esac
  done
done

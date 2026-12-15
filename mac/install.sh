#!/bin/bash
# Clearflow installer for macOS.
# Copies the app to ~/Applications/Clearflow, makes a private Python environment,
# builds Clearflow.app and puts the `clearflow` command in ~/.local/bin.
# CLEARFLOW_UNATTENDED=1 (set when Clearflow updates itself) skips the rendering test and opening the app.
set -euo pipefail
TARGET="${1:-$HOME/Applications/Clearflow}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/../app"; [ -d "$SRC" ] || SRC="$HERE/app"
EXAMPLES="$HERE/../examples"; [ -d "$EXAMPLES" ] || EXAMPLES="$HERE/examples"
VERSION="$(sed -n 's/^__version__ = "\([^"]*\)".*/\1/p' "$SRC/clearflow/__init__.py")"

PY=""
for c in python3.13 python3.12 python3.11 python3.10 python3; do
  if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)'; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then echo "Python 3.10 or newer is needed: brew install python@3.12 (or python.org), then run this again."; exit 1; fi

echo "Installing Clearflow to $TARGET"
mkdir -p "$TARGET"; rm -rf "$TARGET/app"; cp -R "$SRC" "$TARGET/app"
[ -d "$EXAMPLES" ] && { rm -rf "$TARGET/examples"; cp -R "$EXAMPLES" "$TARGET/examples"; }
for f in README.md LICENSE; do cp "$HERE/$f" "$TARGET/" 2>/dev/null || cp "$HERE/../$f" "$TARGET/" 2>/dev/null || true; done
[ -x "$TARGET/.venv/bin/python" ] || "$PY" -m venv "$TARGET/.venv"
"$TARGET/.venv/bin/python" -m pip install --quiet --upgrade pip
"$TARGET/.venv/bin/python" -m pip install --quiet -r "$TARGET/app/requirements.txt"

# Rendering uses Google Chrome or Microsoft Edge if one is installed; otherwise fetch a private Chromium.
if [ ! -d "/Applications/Google Chrome.app" ] && [ ! -d "/Applications/Microsoft Edge.app" ] && [ ! -d "$HOME/Applications/Google Chrome.app" ]; then
  echo "No Chrome or Edge found, downloading a private Chromium for rendering (about 150 MB)..."
  "$TARGET/.venv/bin/python" -m playwright install chromium
fi

# The `clearflow` command
mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/clearflow" <<EOS
#!/bin/bash
exec "$TARGET/.venv/bin/python" "$TARGET/app/launch.pyw" "\$@"
EOS
chmod +x "$HOME/.local/bin/clearflow"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *)
  if ! grep -q '.local/bin' "$HOME/.zprofile" 2>/dev/null; then echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.zprofile"; fi
  echo "Added ~/.local/bin to your PATH in ~/.zprofile (open a new terminal to use 'clearflow')." ;;
esac

# Clearflow.app: opens the editor in its own window (WebKit, through pywebview)
APP="$TARGET/Clearflow.app"
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cat > "$APP/Contents/MacOS/Clearflow" <<EOS
#!/bin/bash
cd "$TARGET/app" && exec "$TARGET/.venv/bin/python" "$TARGET/app/launch.pyw" edit "\$@"
EOS
chmod +x "$APP/Contents/MacOS/Clearflow"
cat > "$APP/Contents/Info.plist" <<EOS
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Clearflow</string>
  <key>CFBundleIdentifier</key><string>io.github.srivar-burla.clearflow</string>
  <key>CFBundleExecutable</key><string>Clearflow</string>
  <key>CFBundleIconFile</key><string>Clearflow</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
EOS
PNG="$TARGET/app/clearflow/static/icon-512.png"
if [ -f "$PNG" ] && command -v iconutil >/dev/null; then
  SET="$(mktemp -d)/Clearflow.iconset"; mkdir -p "$SET"
  for s in 16 32 64 128 256 512; do sips -z $s $s "$PNG" --out "$SET/icon_${s}x${s}.png" >/dev/null; done
  for s in 16 32 128 256; do cp "$SET/icon_$((s*2))x$((s*2)).png" "$SET/icon_${s}x${s}@2x.png"; done
  iconutil -c icns "$SET" -o "$APP/Contents/Resources/Clearflow.icns" || true
fi
xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true
codesign --force --deep --sign - "$APP" 2>/dev/null || true

# Check rendering works, then open the editor (not when Clearflow is updating itself: it opens the app afterwards)
if [ -n "${CLEARFLOW_UNATTENDED:-}" ]; then echo "Clearflow updated in $TARGET."; exit 0; fi
if [ -f "$TARGET/examples/checkout.mmd" ]; then
  "$HOME/.local/bin/clearflow" render "$TARGET/examples/checkout.mmd" -o "$TARGET/examples/checkout.png" || echo "Rendering test failed. The editor still works; see README for help."
fi
open "$APP"
echo "Done. Clearflow.app is in $TARGET. Drag it to the Dock to keep it handy."

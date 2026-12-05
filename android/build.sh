#!/usr/bin/env bash
# Build with a standard Android SDK, JDK and a stable release keystore.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
: "${RADAR_KEYSTORE:?Set RADAR_KEYSTORE to the release PKCS12 or JKS file}"
: "${RADAR_STORE_PASS:?Set RADAR_STORE_PASS}"
export RADAR_STORE_PASS
BT="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
JAR="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
ANDROID_OUT="${RADAR_BUILD_DIR:-out}"
mkdir -p "$ANDROID_OUT"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/classes" "$STAGE/dex"
"$BT/aapt2" compile --dir res -o "$STAGE/resources.zip"
BUILD_ARGS=()
RADAR_WEB_DIR="${RADAR_WEB_DIR:-../www}"
if [[ -f "$RADAR_WEB_DIR/index.html" ]]; then
 mkdir -p "$STAGE/assets/site"
 # Whitelist public runtime assets; the installer must never contain a copy of itself.
 (cd "$RADAR_WEB_DIR" && tar --exclude='./downloads' --exclude='*.apk' --exclude='.*.swp' -cf - .) | tar -xf - -C "$STAGE/assets/site"
 BUILD_ARGS+=(-A "$STAGE/assets")
fi
if [[ -n "${RADAR_VERSION_CODE:-}" ]]; then BUILD_ARGS+=(--version-code "$RADAR_VERSION_CODE" --replace-version); fi
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --java "$STAGE" "${BUILD_ARGS[@]}" -o "$STAGE/base.apk" "$STAGE/resources.zip"
find src "$STAGE/nl" -name '*.java' > "$STAGE/sources.txt"
if [[ -n "${RADAR_ECJ:-}" ]]; then
 java -jar "$RADAR_ECJ" -source 1.8 -target 1.8 -encoding UTF-8 -proc:none -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" -d "$STAGE/classes" @"$STAGE/sources.txt"
else
 javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" -d "$STAGE/classes" @"$STAGE/sources.txt"
fi
(cd "$STAGE/classes" && zip -q -r "$STAGE/classes.jar" .)
"$BT/d8" --min-api 26 --lib "$JAR" --output "$STAGE/dex" "$STAGE/classes.jar"
(cd "$STAGE/dex" && zip -q -0 "$STAGE/base.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$STAGE/base.apk" "$STAGE/aligned.apk"
"$BT/apksigner" sign --ks "$RADAR_KEYSTORE" --ks-key-alias "${RADAR_KEY_ALIAS:-cyclusradar}" --ks-pass env:RADAR_STORE_PASS --out "$ANDROID_OUT/cyclusradar.apk" "$STAGE/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$ANDROID_OUT/cyclusradar.apk"

#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
exec bash limited.sh bash -eu <<'BUILD'
dir="$HOME/.config/opscenter-signing"
export OPS_KEYSTORE="$dir/android.p12" OPS_KEY_ALIAS=opscenter
OPS_STORE_PASSWORD=$(cat "$dir/password")
export OPS_STORE_PASSWORD OPS_KEY_PASSWORD="$OPS_STORE_PASSWORD"
umask 077
symbols=$(mktemp -d "$dir/release-XXXXXXXX")
flutter build apk --release --target-platform android-arm64 --obfuscate --split-debug-info="$symbols"
apk=build/app/outputs/flutter-apk/app-release.apk
test -s "$symbols/app.android-arm64.symbols"
cp build/app/outputs/mapping/release/mapping.txt "$symbols/"
sha256sum "$apk" > "$symbols/apk.sha256"
echo "Private release symbols: $symbols"
BUILD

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
# Keep the Dart compiler out of Gradle's peak memory window.
flutter build apk --config-only --release --target-platform android-arm64
out="$PWD/build/app/intermediates/flutter/release"
flutter assemble --no-version-check --depfile "$out/flutter_build.d" --output "$out" \
  -dTargetFile=lib/main.dart -dTargetPlatform=android -dBuildMode=release \
  -dTrackWidgetCreation=true -dSplitDebugInfo="$symbols" -dTreeShakeIcons=true \
  -dDartObfuscation=true -dAndroidArchs=android-arm64 -dMinSdkVersion=33 \
  android_aot_bundle_release_android-arm64
test -s "$symbols/app.android-arm64.symbols"
android/gradlew -p android --max-workers=1 -Ptarget-platform=android-arm64 \
  -Psplit-per-abi=true -Pforce-version-code-ignoring-abi=true -Ptarget=lib/main.dart \
  -Pdart-obfuscation=true -Psplit-debug-info="$symbols" -Ptree-shake-icons=true \
  :app:assembleRelease -x :app:compileFlutterBuildRelease
apk=build/app/outputs/flutter-apk/app-release.apk
cp build/app/outputs/flutter-apk/app-arm64-v8a-release.apk "$apk"
cp build/app/outputs/mapping/release/mapping.txt "$symbols/"
sha256sum "$apk" > "$symbols/apk.sha256"
echo "Private release symbols: $symbols"
BUILD

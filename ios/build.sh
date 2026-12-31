#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
xcodebuild -version
app=build/Payload/ZoomPDV.app
mkdir -p "$app"
sdk=$(xcrun --sdk iphoneos --show-sdk-path)
xcrun --sdk iphoneos swiftc -swift-version 5 -O -parse-as-library -sdk "$sdk" -target arm64-apple-ios16.4 ios/ZoomPDV.swift -o "$app/ZoomPDV"
cp ios/Info.plist "$app/"
plutil -lint "$app/Info.plist"
xcrun swift ios/Icon.swift "$app"
lipo "$app/ZoomPDV" -verify_arch arm64
cd build
/usr/bin/ditto -c -k --keepParent Payload ZoomPDV.ipa
unzip -t ZoomPDV.ipa

# Oratiq for Android

A camera that shows your script right below the lens and scrolls it as you speak, so you can read without looking away.

- Follows your voice in English, Hindi, Hinglish and Bengali
- Records in HD or 4K where the phone supports it, with focus, exposure and zoom controls
- Saves videos to your gallery

Looking for the iPhone version? See [oratiq-iOS](https://github.com/ItzSouraseez/oratiq-iOS).

## What you need

- A Mac, Windows or Linux computer
- [Node.js](https://nodejs.org) 24 (22.13 or newer also works)
- [Android Studio](https://developer.android.com/studio), which installs the Android SDK
- JDK 17 or 21, with `JAVA_HOME` pointing to it
- `ANDROID_HOME` pointing to the Android SDK
- A phone with Android 13 or newer. Older phones can record, but the script does not follow your voice.

Expo's guide explains how to [set up Android Studio, `JAVA_HOME` and `ANDROID_HOME`](https://docs.expo.dev/get-started/set-up-your-environment/).

## Build the app

```bash
git clone https://github.com/ItzSouraseez/oratiq-Android.git
cd oratiq-Android
npm ci
npx expo prebuild -p android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

On Windows, use `gradlew.bat` instead of `./gradlew`. The first build downloads a lot and takes a while.

The app is saved as `android/app/build/outputs/apk/release/app-release.apk`. It works on nearly all current phones. Leave out `-PreactNativeArchitectures=arm64-v8a` to support emulators and older phones too.

## Install it

Turn on **USB debugging** in the phone's developer options, connect the phone, and run this in the `android` folder:

```bash
adb install -r app/build/outputs/apk/release/app-release.apk
```

You can also copy the file to the phone and open it there.

## Package it for other people

This file is signed with a public test key, which is fine for your own phone. Before you share the app, change `package` in `app.json` to a name of your own and [sign it with your own key](https://reactnative.dev/docs/signed-apk-android).

## Change the code

```bash
npx expo run:android --device
```

This installs a development version that updates as you edit. Run `npm test` and `npm run typecheck` before you share a change.

`android/` is generated. Change `app.json` instead, because `npx expo prebuild` replaces the folder.

## Privacy

Oratiq has no server. Speech goes to the speech service on your phone, usually Google's, which may process it online.

## Licence

You can build, use, change and share Oratiq for noncommercial purposes, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Selling it, or using it for commercial work, needs permission from the author.

# SATORO GOJO Android preview release

## What the workflow does

The manual GitHub Actions workflow `.github/workflows/android-apk.yml`:

1. Installs the app dependencies with Node.js 22.
2. Installs a pinned EAS CLI version.
3. Fails early with a clear message if the repository secret `EXPO_TOKEN` is missing.
4. Initializes or links the Expo project under the configured `satorogojo` owner.
5. Resolves the Android preview configuration.
6. Starts an Android preview APK build and waits for EAS to finish.
7. Reads the completed build details, validates the HTTPS artifact URL and downloads the APK.
8. Checks the downloaded archive, file size and Android manifest.
9. Uploads `satoro-gojo-preview.apk` as the GitHub Actions artifact `satoro-gojo-preview-apk` for 14 days.

The workflow does not submit the app to Google Play or publish it publicly.

## Required setup

- A valid Expo access token stored as the GitHub Actions repository secret `EXPO_TOKEN`.
- Access to the Expo account configured as the app owner (`satorogojo`).
- A linked/initialized EAS project and valid Android build credentials.
- The preview profile in `eas.json`, which is configured for APK output.

Never commit the token or paste it into a chat, issue, workflow log or source file. The workflow only checks that the secret is present; it does not print the value.

## How to run it

After the workflow changes are merged to the default branch and the Expo secret is configured:

1. Open the repository's Actions tab.
2. Select **Build SATORO GOJO Android APK**.
3. Choose **Run workflow**.
4. Wait for the EAS build and artifact verification steps to finish.
5. Open the successful workflow run and download the `satoro-gojo-preview-apk` artifact.

The workflow is manual to avoid spending build quota on every code change.

## Release acceptance still required

A successful workflow run proves that an APK was built and structurally checked; it does not prove that the app works correctly on a real device. Install the APK on the target Android phone and verify:

- First launch, navigation and screen rendering.
- Login, token refresh and logout behavior.
- Backend URL configuration and live AI response.
- Cloud workspace loading/saving and conflict warning behavior.
- Offline/local data persistence.
- No crash during normal navigation or after returning from background.

Record the device model, Android version, APK build ID, commit SHA, test date and any failures in `docs/PROJECT_STATUS.md`. Do not mark Android release acceptance complete until physical-device testing passes.

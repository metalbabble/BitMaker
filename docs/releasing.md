# Releasing

`.github/workflows/build.yml` builds, tests and packages the app for macOS (Apple silicon and Intel), Windows and
Linux on every push to GitHub. When `main` has a
version that is not released yet, it also publishes a [release](https://github.com/metalbabble/BitMaker/releases) with
the installers.

## Sign the Mac app (not set up yet)

Without this, macOS makes people choose **Open Anyway** in System Settings the first time.

1. Join the [Apple Developer Program](https://developer.apple.com/programs/).
2. Create a **Developer ID Application** certificate, and export it with its key from Keychain Access as a `.p12` file
   with a password.
3. In App Store Connect, under Users and Access, Integrations, make a **team API key** with the Developer role. Note
   its key ID and the issuer ID, and download the `.p8` file.
4. In the GitHub repository, under Settings, Secrets and variables, Actions, add:

   | Secret | Value |
   |---|---|
   | `MAC_CERTIFICATE` | The `.p12` file as text: `base64 -i certificate.p12` |
   | `MAC_CERTIFICATE_PASSWORD` | Its password |
   | `APPLE_API_KEY` | The contents of the `.p8` file |
   | `APPLE_API_KEY_ID` | The key ID |
   | `APPLE_API_ISSUER` | The issuer ID |

Never put these in the repository, a chat or an issue.

Once `MAC_CERTIFICATE` is there, a build that cannot be signed and notarized fails. Then take the Mac warning out of
`docs/download-notes.md`.

## Each release

1. After changes to the engine, run `pnpm test:mesen` and the [hardware test](hardware-test.md). GitHub runs neither.
2. Set the version, in both `package.json` files, with one of these:

   ```bash
   pnpm bump patch
   ```

   `minor`, `major` and exact versions such as `1.0.0` or `1.0.0-beta.1` work too. One with `-beta` is published as a
   pre-release.
3. Write what changed in the new section of `CHANGELOG.md`. A test fails while it is empty.
4. Commit and push to `main`. The release appears in 10 minutes or so, once every system has built and passed its
   tests. If any fails, nothing is published: fix it and push again, with the same version.
5. Download a file or two and make a game from a sample.

Pushes that keep the version only build and test. The notes are that section and `docs/download-notes.md`. To see them:
`node scripts/release.ts notes`. Never replace the files of a release: publish a new version.

## Details

- `electron-builder.config.mjs` signs when `CSC_LINK` or `CSC_NAME` is set, and notarizes when Apple's credentials
  are too. electron-builder signs `ca65` and `ld65` with the app.
- **cc65 is built from source** in the workflow. Homebrew's copy only starts on the macOS it was built for, so
  `pnpm package` prints a note when it includes one, and fails if `BITMAKER_RELEASE` is set.
- **Windows** packages are not signed. SmartScreen warns about them until enough people have used them.
- **Linux** gets an AppImage and a `.deb`. Ubuntu 24.04 and later stop AppImages of Electron apps from starting
  their sandbox; the `.deb` installs what is needed.
- The name: on 23 December 2026 the US trademark register (tmsearch.uspto.gov) had no mark with the word
  "bitmaker", live or dead. Searching "bit maker" as two words gave thousands of loose matches, which nobody has gone
  through. Web searches found no software of that name. The nearest were Bit Game Maker, a
  mobile app, and Bitmaker, a coding school in Toronto that took another name in 2019. This is not legal advice, and
  no other country's register was searched.

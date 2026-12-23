# Releasing

`.github/workflows/build.yml` builds, tests and packages the app for macOS (Apple silicon and Intel), Windows and
Linux on every push to GitHub. A version tag also makes a **draft** release, which a person checks and publishes.
Gitea keeps running its own quick check, `.gitea/workflows/ci.yml`.

## Set up once

1. **GitHub.** Make an empty public repository and push to it. Actions are free for public ones. The commit history
   becomes public too.
2. **Apple.** Join the [Apple Developer Program](https://developer.apple.com/programs/). Then:
   - Create a **Developer ID Application** certificate, and export it with its key from Keychain Access as a `.p12`
     file with a password.
   - In App Store Connect, under Users and Access, Integrations, make a **team API key** with the Developer role.
     Note its key ID and the issuer ID, and download the `.p8` file.
3. **Secrets.** In the GitHub repository, under Settings, Secrets and variables, Actions, add:

   | Secret | Value |
   |---|---|
   | `MAC_CERTIFICATE` | The `.p12` file as text: `base64 -i certificate.p12` |
   | `MAC_CERTIFICATE_PASSWORD` | Its password |
   | `APPLE_API_KEY` | The contents of the `.p8` file |
   | `APPLE_API_KEY_ID` | The key ID |
   | `APPLE_API_ISSUER` | The issuer ID |

Never put these in the repository, a chat or an issue.

Without the secrets, packages get an ad-hoc signature. A tag then fails on purpose, so that an unsigned Mac app is
never released by accident.

## Each release

1. Run the [hardware test](hardware-test.md) and write down the result.
2. Set the version in `package.json` and `apps/desktop/package.json`; a test checks that they agree. Write
   `docs/release-notes.md`.
3. Run `pnpm verify`, `pnpm test:app` and `pnpm test:mesen`, and commit.
4. Tag it: `git tag v0.9.0`, then push the tag to GitHub.
5. When the build is done, download each file from the draft release, open it on its system, and make a game from a
   sample. Then publish the draft.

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

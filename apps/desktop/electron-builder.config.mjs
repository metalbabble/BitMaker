/** How installers are made. Releasing, and what the environment variables are for: docs/releasing.md. */
const env = process.env;
/** A Developer ID certificate, from a file (CSC_LINK) or the keychain (CSC_NAME). */
const signed = Boolean(env.CSC_LINK || env.CSC_NAME);
const notarized = signed && Boolean(env.APPLE_API_KEY || env.APPLE_ID || env.APPLE_KEYCHAIN_PROFILE);
if (env.BITMAKER_REQUIRE_SIGNING && process.platform === 'darwin' && !notarized) {
  throw new Error('This build must be signed and notarized, but the certificate or Apple credentials are missing. See docs/releasing.md.');
}

export default {
  appId: 'com.bitmaker.app',
  productName: 'BitMaker',
  copyright: 'Copyright © 2026 metalbabble.com. MIT License.',
  artifactName: 'BitMaker-${version}-${os}-${arch}.${ext}',
  directories: { output: 'release', buildResources: 'resources' },
  // Everything is bundled into dist/, so no node_modules are needed.
  files: ['dist/**/*', 'package.json'],
  // Where installing the packages put Electron, already checked against its published checksums.
  electronDist: 'node_modules/electron/dist',
  extraResources: [
    { from: 'vendor/cc65', to: 'cc65' },
    { from: '../../packages/target-nes/runtime', to: 'runtime' },
    { from: '../../samples', to: 'samples', filter: ['**/*.json', '!**/build/**'] },
    { from: 'dist/THIRD-PARTY.txt', to: 'THIRD-PARTY.txt' },
    { from: '../../LICENSE', to: 'LICENSE.txt' },
  ],
  mac: {
    // The other systems get these beside the program without asking.
    extraResources: [
      { from: 'node_modules/electron/dist/LICENSE', to: 'LICENSE.electron.txt' },
      { from: 'node_modules/electron/dist/LICENSES.chromium.html', to: 'LICENSES.chromium.html' },
    ],
    category: 'public.app-category.developer-tools',
    target: ['dmg'],
    // Without a certificate, an ad-hoc signature: it runs here, and elsewhere after a warning.
    ...(signed ? { hardenedRuntime: true, notarize: notarized } : { identity: '-', hardenedRuntime: false, notarize: false }),
  },
  win: { target: ['nsis'] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
  linux: { target: ['AppImage', 'deb'], category: 'Development', executableName: 'bitmaker', maintainer: 'metalbabble.com' },
};

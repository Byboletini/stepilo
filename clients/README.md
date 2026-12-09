# Hirlo apps

The desktop and iPhone apps use the production workspace and the existing Hirlo account at `https://hirlo.work`.

## Desktop

Run `npm ci` from `clients/desktop`. The `npm run mac` and `npm run windows` commands build a universal macOS DMG and a Windows x64 installer. Release builds require signing. The Mac build also requires notarization using the Miku AS Apple Developer team. For local packaging tests, use `npm run mac:preview` and `npm run windows:preview`. Preview artifacts have no public download link.

On Mac, verify the app signature and stapled notarization ticket, then install from the finished DMG. On Windows, verify Authenticode and install on a clean Windows machine. Check sign-in, CV import and download, and the application workspace on both platforms.

Upload verified artifacts to the existing private Hirlo bucket. Point the applicable Worker variable at the released version:

| Worker variable | Object key |
| --- | --- |
| `HIRLO_MAC_RELEASE` | `releases/<version>/Hirlo-mac.dmg` |
| `HIRLO_WINDOWS_RELEASE` | `releases/<version>/Hirlo-Setup.exe` |

The download page requires both the release setting and its object. The Worker serves only the two named installers as attachments. User documents keep their existing authenticated routes.

### Fyll ut og send i Hirlo-appen

When a job is "Klar – trykk send", the Hirlo page in the desktop app shows **Fyll ut og send i Hirlo-appen**. The app opens the employer's form in its own window on the user's computer (`portal.cjs`, persistent session `persist:hirlo-portals`), fills in name, contact details, letter and CV (`POST /api/portal/desktop`), and the user completes any security check and presses send. Hirlo never presses send. When a confirmation page appears after the form, the page records the application as sent by the user, with the confirmation text as evidence. Only Hirlo's own top-level page gets the bridge (`preload.cjs`), and packets are validated in `portal-rules.cjs`.

Checks, from `hirlo-source` after `npm ci` in `clients/desktop`:

- `node tests/desktop-portal.mjs` runs the rules, the server packet and the fill against synthetic Greenhouse, Lever and Ashby forms.
- `clients/desktop/node_modules/.bin/electron clients/desktop/smoke/portal-smoke.cjs <packet.json>` and `smoke/bridge-smoke.cjs` run the real window offline against a synthetic form.
- `node scripts/check-portal-forms.mjs` opens one real public form per Greenhouse, Lever and Ashby board (read-only, nothing filled or sent) and lists what Hirlo recognises. Run it after each release.

## Microsoft Store

Build the package on Windows. In Microsoft Partner Center, reserve the Hirlo name and copy the Package/Identity Name and Publisher to `HIRLO_WINDOWS_STORE_IDENTITY` and `HIRLO_WINDOWS_STORE_PUBLISHER`. Run `npm ci` and `npm run windows:store` in `clients/desktop`, then upload `dist/Hirlo-Store.appx` for certification. Microsoft signs the app package after certification.

Run `npm run windows:store:preview` for the unsigned test package. The preview uses a test identity. The existing EXE installer remains available through the desktop release process.

## iPhone

Open `clients/ios/Hirlo.xcodeproj` in Xcode 26 or later. Select the Miku AS team for the proposed bundle ID `work.hirlo.ios`. Run on an iPhone or simulator and confirm that the native Jobs and Applications tabs reflect the signed-in workspace. Check WebKit sign-in, account switching, CV import and exported documents. Create the App Store Connect app record for the same bundle ID before uploading the signed archive.

Before App Review, provide the public privacy policy, an in-app account deletion path that deletes the account itself, the App Store privacy disclosures, and a review account that works without private user data. After approval and public availability, set `HIRLO_APP_STORE_URL` to the actual Apple product page.

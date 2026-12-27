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

Before App Review, provide the public privacy policy, an in-app account deletion path that deletes the account itself, and the App Store privacy disclosures. For review access, provide a dedicated review account or obtain Apple's approval to use the built-in demo. After approval and public availability, set `HIRLO_APP_STORE_URL` to the actual Apple product page.

## Mac App Store

Use the Mac Catalyst destination in the Hirlo Xcode scheme to build the Mac App Store app. It shares the iPhone bundle ID `work.hirlo.ios` and the existing Hirlo record in App Store Connect. The target builds a sandboxed Mac app with outbound network access and access to files the user selects.

The Electron desktop project still builds the direct-download Mac version and the Windows version. Archive and sign the Mac Catalyst app with the Miku AS distribution identity before uploading it to the macOS platform in App Store Connect.

### Built-in demo

On the Jobs tab, choose **Try demo** in the toolbar. Open Financial Analyst, choose **Open demo application**, select Oslo or Bergen, and send the demo application to see a local receipt. In Workspace, generate an English or Norwegian sample CV, edit it, and export it as a PDF. Exiting the demo discards its working state. Include these steps in the App Review notes and describe the sample drafts and on-device simulation.

Run the demo state checks from the repository root.

```sh
xcrun swiftc clients/ios/Hirlo/HirloDemoData.swift clients/ios/tests/demo-smoke.swift -o /tmp/hirlo-demo-smoke
/tmp/hirlo-demo-smoke
```

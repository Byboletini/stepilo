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

## iPhone

Open `clients/ios/Hirlo.xcodeproj` in Xcode 26 or later. Select the Miku AS team for the proposed bundle ID `work.hirlo.ios`. Run on an iPhone or simulator and confirm that the native Jobs and Applications tabs reflect the signed-in workspace. Check WebKit sign-in, account switching, CV import and exported documents. Create the App Store Connect app record for the same bundle ID before uploading the signed archive.

Before App Review, provide the public privacy policy, an in-app account deletion path that deletes the account itself, the App Store privacy disclosures, and a review account that works without private user data. After approval and public availability, set `HIRLO_APP_STORE_URL` to the actual Apple product page.

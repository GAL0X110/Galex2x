# Galex2x Android test port

Based on desktop 0.4.2 at 3e5885efa2940061dc4210e33555393c4574e4d9. This is a test build for Android 8+ with a recent Android System WebView. Use an updated WebView with WebAssembly, Promise.withResolvers, DecompressionStream deflate-raw and media support. No JNI or CPU-specific libraries.

Paste an authorized HTTPS class or ZIP link. If necessary use the sign-in control, verify the displayed university origin, authenticate and return to the player. Alternatively choose an authorized ZIP or previously saved .galex. The low bandwidth option requires range support. Standard playback falls back to a complete ZIP when ranges are unavailable. Use Save to select an offline destination in the Android document picker. Local storage is recommended. No media upload service or Galex account.

## Build on Linux

Use Java 21, Python 3, zip, unzip, openssl and a writable SDK directory outside the repository. Set SDK to its absolute path. Extract these official archives there with their original directory names.

* https://dl.google.com/android/repository/build-tools_r34-linux.zip (android-14)
* https://dl.google.com/android/repository/platform-34-ext7_r03.zip (android-34)
* Save https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.38.0/ecj-3.38.0.jar as ecj.jar
* Save https://github.com/GAL0X110/Galex2x/releases/download/v0.4.2/Galex2x-Chrome-0.4.2.zip as ext.zip. Its digest is checked before extracting the omitted WASM, icons and font files.

Run bash build.sh in android. Output is out/Galex2x-0.4.2-mobile.2.apk. Keep the generated SDK/test.p12 and SDK/pass private. A new key cannot update a previous installation signed with another key.

## Design and limits

adapt.py patches a staging copy only. The app intercepts its own HTTPS asset origin, and only the bundled player has a Java interface. The isolated login and Presenter WebViews have no bridge. Media GETs are constrained to the selected HTTPS origin, use the WebView cookie jar and respect HTTP denial. Cross-origin media redirects, HTTP-only services, popup SSO, CAPTCHA or Presenter consent prompts may require an authorized local file. Keep links private. Site cookies and site storage may persist. The app does not intentionally retain class files outside an explicit export. Cancellation cleanup depends on document-provider support.

The adapted deck driver prepares JPEGs at recorded slide and build positions, including separate clicks on the same slide. It does not record the device screen or reproduce continuous Presenter video/animation. Unsupported decks or protected layers may leave missing stages. Preparation is skippable. PDF, whiteboard and shared-screen rendering use the existing player. Large recordings and saves can exhaust WebView memory. Playback pauses in background. Process termination requires reopening the file.

## Test

Run python test.py after building with CHROME set to a Chrome executable, plus Playwright, reportlab and ffmpeg. Temporary synthetic data only. It reads assets from the signed APK, simulates the native callbacks and HTTP responses, and exercises the Presenter driver separately. Device validation remains necessary for installation, lifecycle, university login, WebView interception, storage providers, remote Presenter layouts, performance and long recordings. No production release intended.

## Mobile build 2

Landscape enters immersive playback automatically. Tap to reveal transport controls. They stay visible when paused. Android Back or the corner control leaves immersive mode without closing playback. Portrait restores the full toolbar. The controls drive the same media element throughout.

The Android network endpoint validates each redirect before returning PDF data. The Presenter driver also looks inside same-origin frames and checks readiness independently of remaining page requests. The first stage can start playback while later stages prepare. Tap the local slide diagnostics disclosure outside immersive mode for a bounded list of request statuses, slide/build positions and render outcomes. AUTH and HTTP 401/403 require university access. LOADING indicates a missing Presenter view, SEEK a position that was not reached, CAPTURE a failed composite, and RENDER a PDF rendering failure. Sign in and Retry are explicit actions. Logs remain in the current player and never include addresses, cookies, file names or page content.

# ClipForge

Local-first short-form video editing for desktop Chrome. Import media, generate timed words with Whisper, edit a multi-track sequence and download a composited MP4 or WebM. Free editing includes manual captions and watermarked exports. A $10 USD monthly subscription or [complimentary Premium grant](BILLING.md#complimentary-premium-by-email) unlocks on-device auto captions and watermark-free exports. See [account and billing setup](BILLING.md).

## Run locally

Use Node.js 24 or 26 with npm. From this directory run the following commands.

```sh
npm ci
npm run setup
npm run dev -- --host 127.0.0.1
```

Open the URL Vite prints. Keep using the same browser profile, host and port to see the same projects. For the preinstalled workspace, run only the last command, or run `npm run preview` to serve an existing production build. Opening index.html directly cannot start workers or load the model.

Setup copies the ONNX WebAssembly runtime and downloads approximately 44 MB of [Xenova Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny) from a pinned revision. Files already present are reused. The browser requests those assets from this app's origin when transcribing. Your audio stays on the device. Single-threaded CPU inference runs in a worker. Expect slower operation on older laptops. No GPU or API key is required.

## Try a complete edit

1. Choose **Try sample project** to explore the narrated mountain clip. For your own footage choose **Start editing — Free**. Import through Media or drop a file. The first visual file sets the original ratio.
2. Select a clip and open **Captions**. Add words manually or import subtitles for free. With Premium, choose a language and click **Generate Auto Captions**. Whisper processes the source audio. Review the words, click a word to seek, or change its source times in milliseconds. Use the scissors between words to break a phrase. Change Group size under Layout and click Regroup to rebuild phrases.
3. Choose **Templates** and select one of 15 presets. Adjust color, position, mode and animation on the right. Drag on the preview in Captions or Templates to position captions. Other tools move the selected visual. Text and overlays have drag handles for rotation and scaling.
4. Drag clip edges to trim. Drag the middle to move. Scroll vertically for additional tracks. Drop library items on V2 or A2 to layer them. To dissolve, overlap two videos and apply Crossfade to the upper incoming clip. Join split works on successive source-contiguous pieces at the same speed, retaining the first piece's visual settings.
5. Under Audio, review quiet ranges before applying cuts. Click a time to listen or uncheck a cut to keep it. Higher thresholds are more sensitive. Import MP3 or WAV and enable Duck music on the music clip. Add images using Overlays. Use Background for canvas color, custom dimensions and blur behind footage set to Fit.
6. Choose **Export video** and set the format, frame rate, quality and short edge. At 9:16, 1080 means 1080 × 1920. For a custom size choose the custom short edge from the list. Click Start export, then Download video. The size estimate uses nominal bitrates. Stay on the page during rendering.

Drag the horizontal divider above the timeline to see more tracks. Drag either side divider to change the tools and properties widths. Double-click to reset. Focus a divider and press arrow keys for fine control. Layout preferences persist on this device.

Space plays or pauses. S splits at the playhead. Delete removes a clip. Left and right step at 30 fps. Ctrl or Cmd with Z undoes, Shift+Z redoes, and S saves. The ripple delete button closes the gap on that lane.

## Storage and privacy

Project snapshots and original files live in IndexedDB. Autosave waits 350 ms after an edit. Refresh resumes the current project in that tab. Closing the tab, a crash before autosave, private browsing, quota eviction or clearing site data can lose changes or projects. Use My projects → Back up project to download a .clipforge archive containing the originals and edit metadata. Import project creates a separate copy. Treat archives as private media. Use trusted archives only. Avoid editing the same project in two tabs.

## Verification

Install desktop Chrome and put ffmpeg and ffprobe on PATH for end-to-end testing. Use Chrome with H.264 and AAC support. Port 5213 must be available. The integration test imports a source module and uses the Vite development server.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
```

For a production bundle browser test in PowerShell, run `$env:PRODUCTION='1'; npx playwright test editor` after building, then clear the environment variable. The tests decode rendered pixels, inspect tracks and durations, test real Whisper separately, and check IndexedDB recovery and backup restoration. No speech data is mocked for imported media.

## Deploy on Cloudflare Pages

Connect the ClipForge GitHub repository to Pages, production branch `main`, root directory, build command `npm run build`, output `dist`. Use Node 24 as specified in .node-version. The root `functions` directory and `wrangler.jsonc` are required for billing and account deletion. Uploading only the static directory does not install these APIs. Only /api/* invokes Pages Functions. The build splits the packaged Whisper decoder into two static assets to respect the 25 MiB limit.

Add encrypted Production secrets `STRIPE_SECRET_KEY` and `SUPABASE_SECRET_KEY` in the Cloudflare Pages project settings, then redeploy. Keep secrets out of the repository, browser and Preview. The existing public Supabase configuration and Stripe price, product and portal IDs are built in. Production redirects to the requesting site unless APP_URL is set. Do not copy a Vercel return URL. Preview billing and account deletion are disabled.

In Supabase Authentication URL Configuration, allow the new HTTPS origin with a trailing slash and set the Site URL after verifying the new site. Confirm password recovery with a test mailbox and check the Stripe portal return. Update Stripe public business links and any redirect settings referencing the old domain. Before closing the old site, back up each local project there and import it on the new domain. Accounts and subscriptions use the same services, but browser projects and login sessions do not move between origins.

Run `npm run build` then `npm run pages:dev` for local Pages. To run the production browser tests including packaged speech inference in PowerShell, run `$env:PAGES='1'; npm run e2e` with the local server stopped. Clear PAGES afterward.

## Deploy on Vercel

Import the GitHub repository with the repository root as the project directory. Keep the settings in vercel.json. The build runs setup automatically to prepare Whisper and the WebAssembly runtime. Configure the Stripe server variables and Supabase redirect URLs in [BILLING.md](BILLING.md) to enable paid features. The build needs network access to npm and Hugging Face. After deployment, open the sample project and try Generate Auto Captions in Chrome.

## Other static hosting

Use npm ci, npm run setup and npm run build. Serve the entire dist directory at the origin root over HTTPS with standard JS, WASM and video MIME types and support for byte-range requests. Avoid rewriting missing model requests to index.html. Use long-lived cache headers for hashed assets, revalidate index.html and unversioned model paths. Static hosting alone supports free editing. Paid features require the Vercel billing endpoint. No media upload endpoint is involved.

Optional Docker setup builds the same static app. Internet access is required during build. Run `docker build -t clipforge .` then `docker run --rm -p 127.0.0.1:8080:80 clipforge`. Open http://127.0.0.1:8080. Docker is optional and the image has not been exercised on this workstation.

## Practical limits

- Designed for short projects on a desktop, with an editor minimum of 1080 × 640. The marketing site is responsive. Test coverage centers on Windows Chrome. Browser decoders determine supported codecs inside MP4, MOV and WebM. Prefer H.264/AAC MP4. An undecodable audio stream is flagged and plays silently.
- Per-source limits are 512 MiB and 30 minutes. Raw PCM, active decoders and encoded output consume memory. Many layers, long files and 4K can exhaust resources. Export checks encoder availability. Use lower resolutions or WebM if MP4 encoding is unavailable. Frame seeking on long GOP footage can be slow. No full proxy generation or server fallback is included.
- The timeline has two picture tracks, two audio lanes, an overlay lane, a title lane and a source-linked caption lane. Overlapping items share a row. Silence cuts ripple the selected lane. Detached audio is independent. Cut before detaching to keep dialogue synchronized. Playback speed changes pitch. Ducking uses signal levels and can respond to loud non-speech sounds.
- Whisper Tiny is fallible. Automatic detection scores language tokens on the first 30 seconds. Set the language manually for noisy intros. No confidence is invented. SRT/VTT import keeps one item per timed cue. Phrase-only cues do not gain individual word timing. Import against the original source clock. Subtitle export maps visible time intervals through edits. Caption styling is project-wide. Font fallback, emoji, Arabic shaping, and mixed-direction text vary by system.
- Commercial release would still need broader device, accessibility, localization, long-media and resource testing. See ARCHITECTURE.md and IMPLEMENTATION_PLAN.md.

## Assets

The original Summit.mp4 example combines a generated mountain image, an FFmpeg camera move and locally synthesized narration of an original script. Its authored sample timings are separate from transcription. Inter and Anton are bundled through Fontsource. The public directory includes license notices for both fonts, Whisper, ONNX Runtime, Transformers.js, React, Lucide, Zustand, idb and Mediabunny. Dependency versions are recorded in package-lock.json.

# ClipForge implementation plan
Inspection found an empty workspace, Node 26, Chrome and native FFmpeg. Use strict TypeScript, Vite and React for a static, account-free application. No server routes are needed. IndexedDB stores media separately from immutable project snapshots. Integer milliseconds anchor source in/out and project placement. Derive captions from source time across every edit. Reuse canvas compositing with timeline-derived animation for playback and frame-stepped WebCodecs export via Mediabunny. Decode PCM once for mixing, waveforms and silence analysis. Run multilingual Whisper in a browser worker. FFmpeg prepares sample media and independently verifies encoded outputs.
 
Risks and mitigations
- Model download, alignment and CPU cost — test real speech separately, report failures and allow subtitle import.
- Seek latency and drift — wait for decoded frames during export, schedule audio on a project clock, inspect muxed durations.
- Browser codec, memory and storage limits — surface errors and document tested boundaries.
- Destructive edits — immutable history, retain original blobs and persist edits automatically.

## Stages and checks
- [x] 1 Foundation — install and check compiler
- [x] 2 Import and playback — inspect fixture metadata and validation
- [x] 3 Timeline — test mapping, trim, split, move and history
- [x] 4 Transcription — worker and timed import tests
- [x] 5 Captions — seeking, gaps, presets and layout
- [x] 6 AV — silence, mixing, transforms and transitions
- [x] 7 Export — frame and audio encoding
- [x] 8 Projects — reload and storage checks
- [x] 9 Marketing and demo — responsive visual review
- [x] 10 QA — Playwright, FFprobe, lint, typecheck, production build and documentation



## Validation notes

- The initial ONNX export could not produce aligned word timings. Switched to the attention-enabled Xenova export and tested real speech. The library defaulted to English without an explicit language, so detection now scores language tokens directly.
- A Chrome test caught an animation callback surviving page navigation. Guarded the callback and reran browser tests.
- Final run passed eight unit tests, four production browser tests and one development-server speech integration test. TypeScript, lint and the production build passed. Lucide client directive warnings remain during bundling.
- Checkmarks denote completed implementation stages. Device, format, resource and editing limitations are detailed in README.md.

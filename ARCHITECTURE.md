# Architecture and extension points

## Runtime

CutFlint is a React application with Cloudflare Pages Functions for billing and account deletion. Vite compiles strict TypeScript and creates separate entry points for the editor, export panel and inference worker. Supabase Auth handles identity. The billing function combines active Supabase grants with paid Stripe subscriptions. Row-level security restricts grant reads to the authenticated user. See BILLING.md for the server boundary. Projects and media remain in IndexedDB. A thin dedicated CSS layer controls the responsive home page and desktop workspace. A local deployment serves the same static assets as a hosted one.

## Project clock and editing

The Zustand store in src/model.ts owns a serializable project, selection, transport clock, undo history and redo history. Timeline coordinates use integer milliseconds. Placement is an inclusive start and exclusive end. The ruler snaps to a 30 fps editing clock. Encoded frame indices use the requested output frame rate independently. Source time equals source offset plus elapsed project time multiplied by playback speed. An inverse mapping positions subtitle cues.

Trimming changes the offset and duration. Splitting copies the source reference and rebases the second piece. Ripple operations affect later placements in the same lane. Silence detection scans peak bins in source time and returns proposed project-time intervals. Applying approved cuts creates a list of retained source ranges in one history operation. No source pixels or samples are overwritten. Each piece retains a source-relative word list, so later transcript corrections on one piece do not change another.

## Media and rendering

The media layer checks extension, MIME where available, header bytes and browser decoder readiness. It caches thumbnails, sparse filmstrips and 20 ms peak bins. Browser resources, PCM, object URLs and a bounded inactive video cache live outside serializable editor state. The browser decodes at 48 kHz. Preview playback uses an AudioContext clock. Muted video elements decode visual layers and correct drift against this clock. The audio scheduler applies speed, gain, fades and optional ducking. An offline context uses that same scheduling function during export.

The compositor in src/render.ts sorts visible layers and applies placement, crop, effects, transitions and alpha before caption rendering. src/captions.ts determines the active word from the requested instant, measures text, arranges lines, and computes animation phase from source time. An empty interval renders no words. Neither caption playback nor seeking depends on animation timers.

The export module checks WebCodecs availability, requests each frame at its derived time, waits for media seeks and composites on a dedicated output canvas. Mediabunny encodes and muxes H.264/AAC or VP9/Opus. Audio is rendered in one-second windows clipped to project duration. Encoded bytes accumulate in memory. An AbortController interrupts between frame operations. Progress measures submitted frames and final muxing follows.

## Inference

The browser downmixes source audio to mono 16 kHz PCM and transfers it into a dedicated Worker. Transformers.js runs local quantized multilingual Whisper Tiny on ONNX Runtime. Auto detect uses the decoder start token, ranks language token logits, and passes the winning language into transcription. The Xenova export includes the attention tensors needed for timestamp alignment. Speech inference processes 25-second chunks with overlap. Word IDs and phrase IDs are generated locally. No token probabilities are displayed as confidence. A canceled or completed job terminates its worker.

## Persistence and future services

src/storage.ts separates file blobs and project snapshots in IndexedDB. Duplicate projects can share original files. Project deletion collects unused media. Backup files start with CLIP01, a four-byte big-endian metadata length, JSON metadata and sequential media payloads. Restoration decodes each source, regenerates derived data and assigns new identifiers in a write transaction.

Future implementations can replace storage behind the same project boundary, add a new transcript provider returning Word arrays, or hand immutable project snapshots to a remote renderer. A remote deployment of processing would require its own access control, job isolation, retention policy and resource controls. The current deployment sends only account and billing requests to external services.

## Verification scope

Vitest covers file signatures, timeline arithmetic, editing history, gaps, seeking, subtitle mapping, silence padding and local storage. Playwright drives actual browser media import, UI edits, color verification on decoded output, audio and video duration comparison, WebM export with generated captions, and a backup round trip. A distinct test runs Whisper with automatic detection and checks recognized words and increasing timestamps. These fixtures establish short-clip behavior on Chrome. They do not measure lip-sync accuracy on diverse footage or certify all codecs, languages, resolutions and devices.

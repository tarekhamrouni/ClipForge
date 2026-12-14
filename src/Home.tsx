import { monthlyPrice } from "./pricing";
import { ThemeButton } from "./ThemeButton";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Captions,
  ChevronDown,
  Clapperboard,
  FolderOpen,
  Menu,
  Pause,
  Play,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { type Style, time } from "./model";
import { drawWords, presets, sampleWords } from "./captions";
import { Gallery, Icon, Logo } from "./ui";
const featured = [presets[0], presets[1], presets[9], presets[6], presets[2], presets[5]];
const transcript = Array.from({ length: 5 }, (_, i) => sampleWords.filter((w) => w.segment === String(i)));
function Demo({ s, choose, open }: { s: Style; choose: (s: Style) => void; open: () => void }) {
  const ref = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [playing, play] = useState(false),
    [t, tick] = useState(920),
    [after, compare] = useState(true),
    [muted, mute] = useState(false);
  const position = useRef(920);
  const loading = useRef<Promise<void> | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  // A local URL keeps seeking reliable on hosts that serve the entire preview for range requests.
  function prepare(video: HTMLVideoElement) {
    if (!loading.current) {
      setUnavailable(false);
      loading.current = fetch("/summit-preview.mp4")
        .then((response) => {
          if (!response.ok) throw Error("Preview unavailable");
          return response.blob();
        })
        .then((blob) => {
          if (ref.current === video) video.src = URL.createObjectURL(blob);
        })
        .catch(() => {
          loading.current = null;
          if (ref.current === video) setUnavailable(true);
        });
    }
    return loading.current;
  }
  useEffect(() => {
    const video = ref.current!;
    return () => {
      video.pause();
      if (video.src.startsWith("blob:")) URL.revokeObjectURL(video.src);
    };
  }, []);
  const jump = (n: number) => {
    position.current = n;
    tick(n);
    const video = ref.current!;
    if (video.readyState >= 1) video.currentTime = n / 1000;
    else void prepare(video);
  };
  async function toggle() {
    const video = ref.current!;
    if (!video.paused) return video.pause();
    if (!video.src) await prepare(video);
    if (!video.src || ref.current !== video) return;
    try {
      await video.play();
    } catch {
      play(false);
    }
  }
  useEffect(() => {
    const video = ref.current!;
    const ctx = canvas.current!.getContext("2d")!;
    let id = 0;
    let disposed = false;
    function paint() {
      if (disposed) return;
      if (video.readyState >= 2 && !video.seeking) {
        position.current = Math.round(video.currentTime * 1000);
        tick(position.current);
      }
      ctx.clearRect(0, 0, 1000, 570);
      if (after) drawWords(ctx, sampleWords, position.current, { ...s, size: s.size * 1.35, y: 73 });
    }
    function frame() {
      paint();
      if (playing && !disposed) id = requestAnimationFrame(frame);
    }
    frame();
    video.addEventListener("seeked", paint);
    void document.fonts.ready.then(paint);
    return () => {
      disposed = true;
      video.removeEventListener("seeked", paint);
      cancelAnimationFrame(id);
    };
  }, [s, after, playing]);
  return (
    <div className="demo" id="demo">
      <div className="demoTop row spread">
        <span className="row">
          <Clapperboard size={16} />
          {unavailable ? "Preview unavailable. Press play to retry." : "Summit.mp4"}
        </span>
        <div className="switch">
          <button type="button" className={!after ? "active" : ""} onClick={() => compare(false)}>
            Before
          </button>
          <button type="button" className={after ? "active" : ""} onClick={() => compare(true)}>
            After
          </button>
        </div>
        <button type="button" onClick={open}>
          Open in editor <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="demoBody">
        <section>
          <h4>
            <Sparkles size={16} />
            Caption styles
          </h4>
          <Gallery
            items={featured}
            value={s.preset}
            choose={(v) => {
              choose(v);
              compare(true);
              if (ref.current?.hasAttribute("src")) jump(930);
            }}
          />
        </section>
        <div className="player">
          <video
            ref={ref}
            playsInline
            muted={muted}
            loop
            poster="/summit-poster.webp"
            onLoadedMetadata={() => jump(position.current)}
            onPlay={() => play(true)}
            onPause={() => play(false)}
            aria-label="Mountain adventure example"
          />
          <canvas
            ref={canvas}
            width="1000"
            height="570"
            onClick={toggle}
          />
          <div className="row">
            <Icon
              label={playing ? "Pause demo" : "Play demo"}
              icon={playing ? Pause : Play}
              action={toggle}
            />
            <small>{time(t).slice(0, 5)}</small>
            <input
              type="range"
              min="0"
              max="8433"
              aria-label="Demo position"
              value={t}
              onChange={(e) => jump(+e.target.value)}
            />
            <small>00:08</small>
            <Icon label="Toggle sound" icon={muted ? VolumeX : Volume2} action={() => mute(!muted)} />
          </div>
        </div>
        <section className="script">
          <h4>
            <Captions size={17} />
            Transcript
          </h4>
          {transcript.map((words, i) => {
            return (
              <div
                className={t >= words[0].start && t < words[words.length - 1].end ? "current" : ""}
                key={i}
              >
                <small>{time(words[0].start).slice(0, 7)}</small>
                <div>
                  {words.map((w) => (
                    <button
                      type="button"
                      key={w.id}
                      className={t >= w.start && t < w.end ? "on" : ""}
                      onClick={() => jump(w.start + 50)}
                    >
                      {w.text}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
import { AccountButton, upgrade, usePlan, showAccount } from "./account";
import { PolicyLinks } from "./Policy";
const faq: [string, React.ReactNode][] = [
  [
    "Is CutFlint free to use?",
    <>Yes. Create a free account to edit and export up to 720p at 30 fps and 10 Mbps with a moving CutFlint watermark. Premium costs {monthlyPrice} USD a month and includes automatic captions and watermark-free exports.</>,
  ],
  [
    "Which files can I import?",
    "You can import MP4, MOV, WebM, MP3, WAV, PNG, JPG and WebP files. If a video won’t open, try saving it as an MP4 and opening it in desktop Chrome.",
  ],
  [
    "Where are my projects stored?",
    "Projects stay in the browser you used to edit them. Before clearing site data or switching devices, choose Back up project in My projects. Use Import project to pick up where you left off.",
  ],
  [
    "Can I edit automatic captions?",
    "Yes. With Premium, you can generate captions from speech, correct individual words and adjust their timing. You can also import subtitles for free.",
  ],
  [
    "What can I export?",
    "Save your video as MP4 or WebM, depending on your browser. You can also download subtitles separately as SRT or VTT.",
  ],
  [
    "How do I cancel Premium?",
    "Open Billing, select Cancel plan and confirm. You’ll keep Premium until the end of your paid period, then return to the free plan.",
  ],
];
export default function Home({
  start,
  projects,
  sample,
}: {
  start: () => void;
  projects: () => void;
  sample: (s: Style) => void;
}) {
  const premium = usePlan((state) => state.premium);
  const [s, choose] = useState(presets[0]),
    [menu, expand] = useState(false);
  return (
    <div className="home">
      <header>
        <nav className="row spread">
          <Logo />
          <div className={"navlinks " + (menu ? "expanded" : "")}>
            {["Features", "Templates", "Pricing", "How it works", "FAQ"].map((n) => (
              <a key={n} onClick={() => expand(false)} href={"#" + n.replaceAll(" ", "")}>
                {n}
              </a>
            ))}
            <a href="/support">Support</a>
          </div>
          <div className="row">
            <ThemeButton />
            <AccountButton />
            <button type="button" className="quiet" onClick={projects}>
              <FolderOpen size={16} />
              My projects
            </button>
            <button type="button" className="primary" onClick={start}>
              Start editing <ArrowUpRight size={16} />
            </button>
            <span className="mobile">
              <Icon icon={menu ? X : Menu} action={() => expand(!menu)} label="Navigation" />
            </span>
          </div>
        </nav>
      </header>
      <main>
        <section className="hero">
          <svg className="waves" viewBox="0 0 1600 600" preserveAspectRatio="none" aria-hidden="true">
            {Array.from(
              { length: 26 },
              (_, i) =>
                "M-100 " +
                (80 + i * 9) +
                " C200 " +
                (80 + i * 4) +
                " 230 " +
                (540 - i * 7) +
                " 800 440 S1350 " +
                (60 + i * 6) +
                " 1700 " +
                (170 - i * 5),
            ).map((path) => (
              <path key={path} d={path} />
            ))}
          </svg>
          <div className="eyebrow">
            <Sparkles size={14} /> AI-powered video editor
          </div>
          <h1>
            Turn raw videos into
            <br />
            <span>scroll-stopping content.</span>
          </h1>
          <p>
            Edit videos, generate animated captions, and cut silent moments. <br />
            Create a free account to start editing. No card required.
          </p>
          <div className="row actions">
            <button type="button" className="primary" onClick={start}>
              Start editing — Free <ArrowRight size={18} />
            </button>
            <button type="button" onClick={() => sample(s)}>
              <Play size={16} fill="currentColor" />
              Try sample project
            </button>
          </div>
          <Demo s={s} choose={choose} open={() => sample(s)} />
        </section>
        <section className="block" id="Features">
          <div className="kicker">Editing tools</div>
          <h2>Make every second count.</h2>
          <div className="columns">
            {(
              [
                [
                  AudioLines,
                  "Auto captions · Premium",
                  "Generate captions from speech, then fine-tune the words, timing and style.",
                ],
                [
                  Scissors,
                  "Cut the pauses",
                  "Review quiet sections, trim clips and arrange multiple tracks.",
                ],
                [
                  SlidersHorizontal,
                  "Dial in the look",
                  "Mix music, layer titles and adjust framing, color and motion.",
                ],
              ] as const
            ).map(([I, title, copy]) => (
              <article key={title}>
                <I />
                <h3>{title}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="block" id="Templates">
          <div className="kicker">Caption templates</div>
          <h2>Find your style.</h2>
          <Gallery value={s.preset} choose={choose} />
          <button type="button" className="primary" onClick={() => sample(s)}>
            Try {s.preset} <ArrowRight size={16} />
          </button>
        </section>
        <section className="block pricing" id="Pricing">
          <div>
            <div className="kicker">Pricing</div>
            <h2>Start free.</h2>
            <p>
              Cut clips, layer music and text, and import subtitles with a free account. Export up to 720p at 30 fps and 10 Mbps
              with a moving CutFlint watermark.
            </p>
            <button type="button" onClick={start}>
              Edit for free
            </button>
          </div>
          <div className="offer">
            <h3>CutFlint Premium</h3>
            <strong>
              {monthlyPrice} <small>USD / month</small>
            </strong>
            <p>
              Everything in Free, plus automatic AI captions and watermark-free exports up to 4K at 60 fps and 60 Mbps. Cancel anytime.
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => (premium ? showAccount("billing") : upgrade())}
            >
              {premium ? "View my plan" : "View Premium"}
            </button>
          </div>
        </section>
        <section className="block" id="Howitworks">
          <h2>How it works</h2>
          <div className="columns">
            {["Drop in your clips", "Edit and caption", "Export your video"].map((n, i) => (
              <article key={n}>
                <span className="kicker">0{i + 1}</span>
                <h3>{n}</h3>
                <p>
                  {
                    [
                      "Import footage, images and music from your device.",
                      "Trim your clips, add subtitles and choose a caption style.",
                      "Choose your format, resolution and frame rate, then download.",
                    ][i]
                  }
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="block faq" id="FAQ">
          <h2>Frequently asked questions</h2>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown size={16} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className="block">
        <Logo />
        <PolicyLinks />
      </footer>
    </div>
  );
}

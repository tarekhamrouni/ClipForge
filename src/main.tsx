import { ThemeButton } from "./ThemeButton";
import { createRoot } from "react-dom/client";
import { lazy, useCallback, Suspense, useEffect, useState } from "react";
import { ArrowLeft, Download, Copy, Trash2, Pencil, Plus } from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/anton/latin-400.css";
import "./style.css";
import "./billing.css";
import { AccountDialog, AccountButton, UpgradeButton, showAccount, usePlan } from "./account";
import { HomeNavigation, Icon, Logo } from "./ui";
import { project, state, type Style, type Project, set } from "./model";
import { archive, unpack, demo, list, removeProject, restore, save } from "./storage";
import { download, release, uid } from "./media";
import Home from "./Home";
import { Info, isInfo } from "./Info";
const Editor = lazy(() => import("./Editor"));
function App() {
  const [page, go] = useState("home"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [all, projects] = useState<Project[]>([]);
  const run = useCallback(async (fn: () => Promise<void>) => {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (err) {
      fail(String(err));
    } finally {
      wait(false);
    }
  }, []);
  const open = useCallback(
    (p?: Project, s?: Style) => {
      void run(async () => {
        const owner = usePlan.getState().session?.user.id;
        if (!owner) return;
        if (p) await restore(p);
        const next = p ?? (s ? { ...(await demo()), style: s } : project());
        await save(next);
        if (owner !== usePlan.getState().session?.user.id) return;
        state().open(next);
        if (s) set({ t: 920 });
        sessionStorage.setItem("current", next.id);
        go("editor");
      });
    },
    [run],
  );
  useEffect(() => usePlan.subscribe((next, prev) => {
    if (!prev.session || prev.session.user.id === next.session?.user.id) return;
    if (sessionStorage.getItem("current") === state().p.id) {
      set({ playing: false });
      void save(state().p).catch((e) => fail(String(e)));
      release();
    }
    sessionStorage.removeItem("current");
    projects([]);
    go("home");
  }), []);
  const user = usePlan((s) => s.session?.user.id);
  function enter(action: () => void) {
    if (usePlan.getState().session) return action();
    usePlan.setState({ afterLogin: action });
    showAccount("signup");
  }
  function dashboard() {
    sessionStorage.removeItem("current");
    set({ playing: false });
    release();
    go("projects");
    void run(async () => projects(await list()));
  }
  function home() {
    if (busy) return;
    void run(async () => {
      if (page === "editor") {
        set({ playing: false });
        await save(state().p);
        release();
      }
      sessionStorage.removeItem("current");
      showAccount(null);
      history.replaceState(null, "", "/");
      go("home");
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }
  useEffect(() => {
    if (!user) {
      go("home");
      return;
    }
    const id = sessionStorage.getItem("current");
    if (id)
      void list()
        .then((rows) => {
          const p = rows.find((p) => p.id === id);
          if (p && usePlan.getState().session?.user.id === user) open(p);
        })
        .catch((e) => fail(String(e)));
  }, [open, user]);
  return (
    <HomeNavigation.Provider value={home}>
      {user && page === "editor" ? (
        <Suspense fallback={<div className="toast">Loading editor…</div>}>
          <Editor leave={dashboard} />
        </Suspense>
      ) : !user || page === "home" ? (
        <Home start={() => enter(() => open())} sample={(s) => enter(() => open(undefined, s))} projects={() => enter(dashboard)} />
      ) : (
        <main className="dashboard">
          <header className="row">
            <Icon label="Home" icon={ArrowLeft} action={() => go("home")} />
            <Logo />
            <span className="grow" />
            <UpgradeButton />
            <ThemeButton />
            <AccountButton />
          </header>
          <div className="row spread">
            <h1>My projects</h1>
            <div className="row">
              <label className="button">
                Import project
                <input
                  type="file"
                  hidden
                  aria-label="Import project"
                  accept=".cutflint,.clipforge"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f)
                      void run(async () => {
                        await unpack(f);
                        projects(await list());
                      });
                  }}
                />
              </label>
              <button type="button" className="primary" onClick={() => open()}>
                <Plus size={16} />
                New project
              </button>
            </div>
          </div>
          <p>
            Projects stay in this browser. Use Back up project before clearing site data or changing devices.
          </p>
          {!all.length && <p>No projects yet. Create one to start editing.</p>}
          <div className="projects">
            {all.map((p) => (
              <article key={p.id}>
                <button type="button" onClick={() => open(p)}>
                  {p.assets.find((a) => a.thumb) ? (
                    <img src={p.assets.find((a) => a.thumb)?.thumb} alt="" />
                  ) : (
                    <div className="blank" />
                  )}
                  <strong>{p.name || "Untitled"}</strong>
                </button>
                <div className="row">
                  <small className="grow">{new Date(p.modified).toLocaleString()}</small>
                  <Icon
                    icon={Download}
                    label="Back up project"
                    action={() => void run(async () => download(await archive(p), p.name + ".cutflint"))}
                  />
                  <Icon
                    icon={Pencil}
                    label="Rename"
                    action={() => {
                      const name = prompt("Project name", p.name);
                      if (name)
                        void run(async () => {
                          await save({ ...p, name, modified: Date.now() });
                          projects(await list());
                        });
                    }}
                  />
                  <Icon
                    icon={Copy}
                    label="Duplicate"
                    action={() =>
                      void run(async () => {
                        await save({ ...p, id: uid(), name: p.name + " copy", modified: Date.now() });
                        projects(await list());
                      })
                    }
                  />
                  <Icon
                    icon={Trash2}
                    label="Delete"
                    action={() => {
                      if (confirm("Permanently delete this project?"))
                        void run(async () => {
                          await removeProject(p.id);
                          projects(await list());
                        });
                    }}
                  />
                </div>
              </article>
            ))}
          </div>
        </main>
      )}
      <AccountDialog />
      {busy && <div className="loading">Opening CutFlint…</div>}
      {error && (
        <button type="button" className="toast" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
    </HomeNavigation.Provider>
  );
}
createRoot(document.getElementById("root")!).render(isInfo ? <Info /> : <App />);

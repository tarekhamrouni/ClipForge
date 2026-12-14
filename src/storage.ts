import { openDB } from "idb";
import { type Project, clip, project, track, kinds, legacyKinds } from "./model";
import { inspect, release, uid } from "./media";
import { sampleWords } from "./captions";
const db = () =>
  openDB("clipforge", 1, {
    upgrade(db) {
      db.createObjectStore("projects");
      db.createObjectStore("files");
    },
  });
export async function save(p: Project) {
  const d = await db();
  await d.put("projects", p, p.id);
  d.close();
}
export async function loadProject(id: string): Promise<Project | undefined> {
  const d = await db();
  try {
    return await d.get("projects", id);
  } finally {
    d.close();
  }
}
export async function list(): Promise<Project[]> {
  const d = await db();
  const all = await d.getAll("projects");
  d.close();
  return all.sort((a, b) => b.modified - a.modified);
}
export async function removeProject(id: string) {
  const d = await db(),
    tx = d.transaction(["projects", "files"], "readwrite");
  const projects = tx.objectStore("projects"),
    files = tx.objectStore("files");
  await projects.delete(id);
  const inUse = new Set(((await projects.getAll()) as Project[]).flatMap((p) => p.assets.map((a) => a.id)));
  for (const key of await files.getAllKeys()) if (!inUse.has(String(key))) await files.delete(key);
  await tx.done;
  d.close();
}
export async function storeFile(id: string, file: File) {
  const d = await db();
  await d.put("files", file, id);
  d.close();
}
export async function restore(p: Project) {
  release();
  const d = await db();
  try {
    for (const a of p.assets) {
      const f = await d.get("files", a.id);
      if (!f) throw Error("Missing media: " + a.name);
      await inspect(f, a);
    }
  } finally {
    d.close();
  }
}
export async function demo() {
  const p = project("Chase the horizon");
  const file = new File([await (await fetch("/Summit.mp4")).blob()], "Summit.mp4", { type: "video/mp4" });
  const a = await inspect(file);
  await storeFile(a.id, file);
  p.assets = [a];
  p.tracks = [track(), track("captions")];
  p.clips = [{ ...clip(a.id, 0, 0, a.duration), words: sampleWords.map((w) => ({ ...w, id: uid() })) }];
  return p;
}
export async function archive(p: Project) {
  const d = await db();
  const files: File[] = [];
  try {
    for (const asset of p.assets) {
      const f = await d.get("files", asset.id);
      if (!f) throw Error("Missing media: " + asset.name);
      files.push(f);
    }
  } finally {
    d.close();
  }
  const header = new TextEncoder().encode(
    JSON.stringify({
      ...p,
      assets: p.assets.map((a, i) => ({ name: a.name, id: a.id, size: files[i].size })),
    }),
  );
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, header.length);
  return new Blob(["CLIP01", length, header, ...files], { type: "application/octet-stream" });
}
function checkShape(actual: unknown, expected: unknown) {
  if (Array.isArray(expected)) return Array.isArray(actual);
  if (typeof expected === "object" && expected !== null) {
    if (!actual || typeof actual !== "object") return false;
    for (const [k, v] of Object.entries(expected)) if (!checkShape(Reflect.get(actual, k), v)) return false;
    return true;
  }
  return typeof actual === typeof expected && (typeof actual !== "number" || Number.isFinite(actual));
}
export async function unpack(file: Blob) {
  const bad = Error("Invalid or incompatible CutFlint archive");
  if ((await file.slice(0, 6).text()) !== "CLIP01") throw bad;
  let offset = 10 + new DataView(await file.slice(6, 10).arrayBuffer()).getUint32(0);
  if (offset > 16000000 || offset > file.size) throw bad;
  const record = JSON.parse(await file.slice(10, offset).text()) as Omit<Project, "assets"> & {
    assets: { name: string; id: string; size: number }[];
  };
  if (
    !checkShape(record, project()) ||
    record.tracks.length > 10000 ||
    record.tracks.some(
      (t, i) =>
        !checkShape(t, { hidden: false, locked: false, muted: false }) ||
        (t.kind === undefined ? !legacyKinds[i] : !checkShape(t, track()) || !kinds.includes(t.kind)) ||
        (t.kind === "effects" && (!Number.isInteger(t.target) || !record.tracks[t.target])),
    ) ||
    record.w < 1 ||
    record.h < 1 ||
    record.w > 32768 ||
    record.h > 32768 ||
    record.assets.length > 500 ||
    record.clips.length > 5000
  )
    throw bad;
  const p: Project = { ...record, assets: [], id: uid(), modified: Date.now() };
  const map = new Map<string, string>(),
    files: File[] = [];
  try {
    for (const a of record.assets) {
      if (
        typeof a.name !== "string" ||
        !Number.isSafeInteger(a.size) ||
        a.size < 1 ||
        offset + a.size > file.size
      )
        throw bad;
      const f = new File([file.slice(offset, offset + a.size)], a.name);
      const asset = await inspect(f);
      files.push(f);
      p.assets.push(asset);
      map.set(a.id, asset.id);
      offset += a.size;
    }
    if (offset !== file.size) throw bad;
    for (const c of p.clips) {
      if (
        !checkShape(c, clip()) ||
        c.lane < 0 ||
        c.lane >= p.tracks.length ||
        p.tracks[c.lane]?.kind === "captions" ||
        !Number.isInteger(c.lane) ||
        c.len <= 0 ||
        c.start < 0 ||
        c.start + c.len > 86400000 ||
        c.offset < 0 ||
        c.speed < 0.25 ||
        c.speed > 4 ||
        c.words.some((w) => !checkShape(w, { id: "", text: "", segment: "", start: 0, end: 0 }))
      )
        throw bad;
      c.id = uid();
      if (c.asset) {
        const id = map.get(c.asset);
        if (!id) throw bad;
        c.asset = id;
      }
    }
    const d = await db(),
      tx = d.transaction(["projects", "files"], "readwrite");
    files.forEach((f, i) => void tx.objectStore("files").put(f, p.assets[i].id));
    await tx.objectStore("projects").put(p, p.id);
    await tx.done;
    d.close();
    return p;
  } finally {
    release();
  }
}

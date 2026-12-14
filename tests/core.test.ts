import { exportOptions, settings } from "../src/export";
import { test, expect } from "vitest";
import { signature } from "../src/media";
import { readFileSync } from "node:fs";
import { editSelection, selectClip } from "../src/selection";
import { project, track, clip, split, state, source, trim, move, local, cut } from "../src/model";
test("checks media bytes", () => {
  expect(signature(readFileSync("public/Summit.mp4"))).toContain("mp4");
  expect(signature(new Uint8Array(30))).toEqual([]);
});
test("trim split move on source clock", () => {
  const c = { ...clip(), speed: 2 };
  const [, b] = split(trim(c, 100, 2000), 600);
  expect(b.offset).toBe(1200);
  expect(source(move(b, 5000), 5100)).toBe(1400);
  expect(local(b, 1400)).toBe(700);
});
test("history", () => {
  state().edit({ name: "Cut" });
  state().undo();
  expect(state().p.name).toBe("Untitled project");
  state().redo();
  expect(state().p.name).toBe("Cut");
});
test("removing gaps retains offsets", () => {
  const parts = cut(clip(), [
    [100, 300],
    [600, 900],
  ]);
  expect(parts[2].start).toBe(400);
  expect(parts[2].offset).toBe(900);
});
import { activeWord, visible, sampleWords, presets } from "../src/captions";
import { readSubs, writeSubs } from "../src/subtitles";
test("seeking and gaps", () => {
  expect(presets.length).toBe(15);
  for (const [t, n] of [
    [1000, 1],
    [1900, 0],
    [120, 1],
    [119, 0],
  ])
    expect(visible(sampleWords, t, "Single Word")).toHaveLength(n);
  expect(visible(sampleWords, 520, "Progressive")).toHaveLength(2);
});
test("source cues mapped back after trim", () => {
  const words = readSubs("1\n00:00:00,300 --> 00:00:00,800\nTest");
  const p = { ...state().p, clips: [{ ...clip(), offset: 200, words }] };
  expect(readSubs(writeSubs(p, true))[0].start).toBe(100);
});
import { silence } from "../src/audio";
test("threshold padding", () =>
  expect(silence(clip("", 0, 0, 200), [1, 1, 0, 0, 0, 0, 0, 0, 1, 1], -30, 100, 20)).toEqual([[60, 140]]));
import "fake-indexeddb/auto";
import { save, list, removeProject } from "../src/storage";
test("round trip IndexedDB", async () => {
  const p = state().p;
  await save(p);
  expect((await list())[0]).toEqual(p);
  await removeProject(p.id);
  expect(await list()).toHaveLength(0);
});
import { premiumActive } from "../api/billing";
test("only the owner's active monthly CutFlint subscription qualifies", () => {
  const plan = {
    status: "active",
    pause_collection: null,
    metadata: { clipforge_uid: "a" },
    items: {
      data: [
        {
          price: {
            id: "monthly",
            unit_amount: 1000,
            currency: "usd",
            recurring: { interval: "month", interval_count: 1 },
          },
        },
      ],
    },
  } as unknown as Parameters<typeof premiumActive>[0];
  expect(premiumActive(plan, "a", "monthly")).toBe(true);
  expect(premiumActive(plan, "a", "annual")).toBe(false);
  expect(premiumActive(plan, "b", "monthly")).toBe(false);
  expect(premiumActive({ ...plan, status: "past_due" }, "a", "monthly")).toBe(false);
  expect(premiumActive({ ...plan, status: "canceled" }, "a", "monthly")).toBe(false);
});
test("free encoding caps both formats without changing Premium or lower settings", () => {
  for (const format of ["MP4", "WebM"]) {
    const high = { ...settings, format, resolution: 2160, fps: 60, video: 80 };
    const low = { ...settings, format, resolution: 360, fps: 24 };
    expect(exportOptions(high, false)).toEqual({ ...high, resolution: 720, fps: 30, video: 10 });
    expect(exportOptions(high, true)).toMatchObject({ resolution: 2160, fps: 60, video: 60 });
    expect(exportOptions(low, false)).toEqual(low);
  }
});
test("long transcripts preserve overlapping cues, gaps and unsorted archive order", () => {
  const words = Array.from({ length: 300 }, (_, i) => ({
    id: String(i), segment: String(Math.floor(i / 3)), text: String(i),
    start: 100 * i, end: 100 * i + (i % 5 === 0 ? 175 : 80),
  }));
  for (const cues of [words, [...words].reverse()]) {
    for (let t = -1; t <= 30100; t += 41) {
      const hit = cues.find((w) => w.start <= t && t < w.end);
      expect(activeWord(cues, t)).toBe(hit);
      expect(visible(cues, t, "Highlight")).toEqual(cues.filter((w) => w.segment === hit?.segment));
    }
  }
});
test("group operations respect locked layers and overlapping ranges", () => {
  const p = project();
  p.tracks = [track("media"), track("media"), { ...track("media"), locked: true }];
  const a = clip("a", 0, 0, 2000), b = clip("b", 0, 1000, 2000);
  const c = clip("c", 1, 200, 2000), locked = clip("locked", 2);
  const later = clip("later", 0, 4000), other = clip("other", 1, 4000);
  p.clips = [a, b, c, locked, later, other];
  const ids = [a.id, b.id, c.id, locked.id];
  const ripple = editSelection(p, ids, "Ripple delete", 0)!;
  expect(ripple.clips).toEqual([locked, move(later, 1000), move(other, 2000)]);
  const splitGroup = editSelection(p, ids.slice(0, 3), "Split", 1500)!;
  expect(splitGroup.clips.filter((v) => splitGroup.selection.includes(v.id)).map((v) => v.start))
    .toEqual([1500, 1500, 1500]);
  const duplicate = editSelection(p, ids, "Duplicate", 0)!;
  expect(duplicate.clips.slice(-3).map((v) => v.start)).toEqual([3000, 4000, 3200]);
  expect(duplicate.clips).toContain(locked);
  const cmd = { ctrlKey: false, metaKey: true, shiftKey: false };
  expect(selectClip(p, [a.id], c, cmd)).toEqual([a.id, c.id]);
  expect(selectClip(p, [a.id], locked, cmd)).toEqual([a.id]);
});

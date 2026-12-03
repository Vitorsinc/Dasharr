import { bazarr, type ExistingSub } from "./bazarr";
import { mockBackend } from "@/test/utils";

const sub = (p: Partial<ExistingSub> = {}): ExistingSub => ({
  name: "Spanish",
  code2: "es",
  path: "/subs/Dune.es.srt",
  forced: false,
  hi: true,
  ...p,
});

function capture() {
  const calls: any[] = [];
  mockBackend({ api: { bazarr: (req) => (calls.push(req), "") } });
  return calls;
}

test("sincronizar: PATCH /api/subtitles con action=sync y True/False con mayúscula", async () => {
  const calls = capture();
  await bazarr.syncSubtitle({ kind: "movie", radarrId: 5 }, sub());
  expect(calls[0].method).toBe("PATCH");
  expect(calls[0].path).toBe("/api/subtitles");
  expect(Object.fromEntries(calls[0].query)).toEqual({
    action: "sync",
    language: "es",
    path: "/subs/Dune.es.srt",
    type: "movie",
    id: "5",
    forced: "False",
    hi: "True",
  });
  await bazarr.syncSubtitle({ kind: "episode", seriesId: 2, episodeId: 9 }, sub({ forced: true, hi: false }));
  expect(Object.fromEntries(calls[1].query)).toMatchObject({ type: "episode", id: "9", forced: "True", hi: "False" });
});

test("borrar: DELETE con los ids de película o de serie y episodio", async () => {
  const calls = capture();
  await bazarr.deleteSubtitle({ kind: "movie", radarrId: 5 }, sub());
  expect(calls[0].method).toBe("DELETE");
  expect(calls[0].path).toBe("/api/movies/subtitles");
  expect(Object.fromEntries(calls[0].query)).toEqual({
    radarrid: "5",
    language: "es",
    forced: "false",
    hi: "true",
    path: "/subs/Dune.es.srt",
  });
  await bazarr.deleteSubtitle({ kind: "episode", seriesId: 2, episodeId: 9 }, sub());
  expect(calls[1].path).toBe("/api/episodes/subtitles");
  expect(Object.fromEntries(calls[1].query)).toMatchObject({ seriesid: "2", episodeid: "9" });
});

test("subir: multipart con el archivo en `file` y forced/hi en minúscula", async () => {
  const calls = capture();
  await bazarr.uploadSubtitle(
    { kind: "movie", radarrId: 5 },
    { file: { filename: "Dune.srt", base64: "QQ==" }, language: "es", forced: true, hi: false },
  );
  expect(calls[0].method).toBe("POST");
  expect(calls[0].path).toBe("/api/movies/subtitles");
  expect(calls[0].body.type).toBe("multipart");
  expect(Object.fromEntries(calls[0].body.value.fields)).toEqual({ radarrid: "5", language: "es", forced: "true", hi: "false" });
  expect(calls[0].body.value.files).toEqual([{ field: "file", filename: "Dune.srt", base64: "QQ==" }]);
  await bazarr.uploadSubtitle(
    { kind: "episode", seriesId: 2, episodeId: 9 },
    { file: { filename: "x.ass", base64: "QQ==" }, language: "en", forced: false, hi: true },
  );
  expect(calls[1].path).toBe("/api/episodes/subtitles");
  expect(Object.fromEntries(calls[1].body.value.fields)).toMatchObject({ seriesid: "2", episodeid: "9", hi: "true" });
});

test("episodios de una serie: se piden como seriesid[]", async () => {
  const calls = capture();
  await bazarr.getLibraryEpisodes(7);
  expect(calls[0].path).toBe("/api/episodes");
  expect(calls[0].query).toEqual([["seriesid[]", "7"]]);
});

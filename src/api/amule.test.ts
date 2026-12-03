import { AddRejectedError, amule, createQbit, qbit, qbitFor, toMularrUrls } from "./qbit";
import { mockBackend } from "@/test/utils";

const ED2K = "ed2k://|file|Big%20Buck%20Bunny.avi|12345|0123456789ABCDEF0123456789ABCDEF|/";

test("toMularrUrls envuelve los ed2k en un magnet con el enlace codificado dos veces", () => {
  const { urls, invalid } = toMularrUrls([ED2K]);
  expect(invalid).toEqual([]);
  expect(urls).toHaveLength(1);
  // Lo que hace Mularr: URLSearchParams.get y luego decodeURIComponent. Debe quedar el enlace tal cual.
  const dn = new URLSearchParams(urls[0].slice("magnet:?".length)).get("dn")!;
  expect(decodeURIComponent(dn)).toBe(ED2K);
  expect(urls[0]).toMatch(/^magnet:\?xt=urn:btih:0123456789abcdef0123456789abcdef00000000&dn=/);
});

test("toMularrUrls deja pasar los magnets de Mularr y rechaza el resto", () => {
  const mularrMagnet = `magnet:?xt=urn:btih:${"a".repeat(40)}&dn=${encodeURIComponent(ED2K)}`;
  const { urls, invalid } = toMularrUrls([mularrMagnet, "magnet:?xt=urn:btih:abc&dn=Ubuntu", "ed2k://|server|1.2.3.4|4661|/", "hola"]);
  expect(urls).toEqual([mularrMagnet]);
  expect(invalid).toEqual(["magnet:?xt=urn:btih:abc&dn=Ubuntu", "ed2k://|server|1.2.3.4|4661|/", "hola"]);
});

test("addUrls de aMule manda formulario normal (no multipart) al servicio amule", async () => {
  const calls: { service: string; req: any }[] = [];
  mockBackend({
    api: {
      amule: (req) => {
        calls.push({ service: "amule", req });
        return "Ok.";
      },
    },
  });
  await amule.addUrls([ED2K], "radarr");
  expect(calls).toHaveLength(1);
  const { req } = calls[0];
  expect(req.path).toBe("/api/v2/torrents/add");
  expect(req.body.type).toBe("form");
  const fields = Object.fromEntries(req.body.value);
  expect(fields.category).toBe("radarr");
  expect(fields.urls).toMatch(/^magnet:\?xt=urn:btih:/);
});

test("addUrls de aMule rechaza líneas que no son ed2k sin llamar a Mularr", async () => {
  const handler = vi.fn(() => "Ok.");
  mockBackend({ api: { amule: handler } });
  await expect(amule.addUrls(["magnet:?xt=urn:btih:abc"])).rejects.toBeInstanceOf(AddRejectedError);
  await expect(amule.addUrls(["magnet:?xt=urn:btih:abc"])).rejects.toThrow(/no es un enlace ed2k/);
  expect(handler).not.toHaveBeenCalled();
});

test("getTorrents de aMule completa los campos que Mularr no da", async () => {
  mockBackend({
    api: {
      amule: () => [{ hash: "b1", name: "a.avi", size: 1000, progress: 0.25, dlspeed: 10, upspeed: 0, eta: 5, state: "downloading", num_seeds: 3, num_leechers: 2 }],
    },
  });
  const [t] = await amule.getTorrents();
  expect(t).toMatchObject({ hash: "b1", category: "", num_leechs: 2, amount_left: 750, completion_on: 0, ratio: 0, tags: "" });
});

test("getServerState de aMule sale de /api/amule/status y no de sync/maindata", async () => {
  const paths: string[] = [];
  mockBackend({
    api: {
      amule: (req) => {
        paths.push(req.path);
        return {
          downloadSpeed: 2048,
          uploadSpeed: 4096,
          isHighID: true,
          connectedServer: { name: "eMule Security" },
          connectionState: { ed2kConnected: true, kadConnected: true, kadFirewalled: false },
        };
      },
    },
  });
  expect(await amule.getServerState()).toEqual({
    dl_info_speed: 2048,
    up_info_speed: 4096,
    amule: { ed2k: true, kad: true, kadFirewalled: false, highId: true, server: "eMule Security" },
  });
  expect(paths).toEqual(["/api/amule/status"]);
});

test("getServerState de aMule no falla si Mularr no responde a su estado", async () => {
  mockBackend({ api: { amule: () => Promise.reject({ kind: "Http", status: 404, message: "" }) } });
  expect(await amule.getServerState()).toEqual({});
});

test("cada cliente habla con su servicio y qbit sigue siendo qBittorrent", async () => {
  const seen: string[] = [];
  mockBackend({
    api: {
      qbittorrent: () => (seen.push("qbittorrent"), { radarr: {} }),
      amule: () => (seen.push("amule"), { all: {}, sonarr: {} }),
    },
  });
  expect(await qbit.getCategories()).toEqual(["radarr"]);
  expect(await qbitFor("amule").getCategories()).toEqual(["all", "sonarr"]);
  expect(await createQbit("qbittorrent").getCategories()).toEqual(["radarr"]);
  expect(seen).toEqual(["qbittorrent", "amule", "qbittorrent"]);
  expect(qbit.caps.control).toBe(true);
  expect(amule.caps).toMatchObject({ control: false, tags: false, trackers: false, torrentFiles: false, keepFiles: false });
});

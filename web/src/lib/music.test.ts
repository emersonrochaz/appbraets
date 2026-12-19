// Testes da busca de músicas e dos arquivos das publicações: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseItunes, toMusic } from "./music.ts";
import { filesByBucket } from "./post-files.ts";

const sample = {
  resultCount: 4,
  results: [
    {
      wrapperType: "track", kind: "song", trackId: 1440818839, artistName: "Anitta", trackName: "Envolver",
      collectionName: "Versions of Me", previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/a.m4a",
      artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg",
      trackViewUrl: "https://music.apple.com/br/album/envolver/1?i=2&uo=4", trackTimeMillis: 193000, trackExplicitness: "notExplicit",
    },
    { wrapperType: "track", kind: "song", trackId: 1440818839, trackName: "Repetida", previewUrl: "https://audio-ssl.itunes.apple.com/b.m4a" },
    { wrapperType: "track", kind: "music-video", trackId: 5, trackName: "Clipe", previewUrl: "https://video-ssl.itunes.apple.com/c.m4v" },
    { wrapperType: "track", kind: "song", trackId: 6, trackName: "Fora da Apple", previewUrl: "https://example.com/a.m4a" },
  ],
};

test("parseItunes: só músicas com prévia da Apple, sem repetidas, capa 300 px", () => {
  const r = parseItunes(sample);
  assert.equal(r.length, 1);
  assert.equal(r[0].track_id, "1440818839");
  assert.equal(r[0].title, "Envolver");
  assert.equal(r[0].cover, "https://is1-ssl.mzstatic.com/image/thumb/Music/x/300x300bb.jpg");
  assert.equal(r[0].url, "https://music.apple.com/br/album/envolver/1");
  assert.deepEqual(parseItunes(null), []);
  assert.deepEqual(parseItunes({ results: "x" }), []);
});

test("toMusic limita o início do trecho", () => {
  const [m] = parseItunes(sample);
  assert.equal(toMusic(m, 40).start, 29);
  assert.equal(toMusic(m, -3).start, 0);
  assert.equal(toMusic(m, 7.26).start, 7.3);
  assert.equal("duration_ms" in toMusic(m, 0), false);
});

test("filesByBucket separa fotos e vídeos", () => {
  const m = filesByBucket(["a/b/0.webp", "reels:a/b/video.mp4", "a/b/poster.jpg", "/liga/x.webp"]);
  assert.deepEqual(m.get("posts"), ["a/b/0.webp", "a/b/poster.jpg"]);
  assert.deepEqual(m.get("reels"), ["a/b/video.mp4"]);
  assert.equal(m.size, 2);
});

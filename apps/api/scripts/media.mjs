// Builds the media set into ./assets, which wrangler deploys with the Worker as Static Assets.
//
//   node scripts/media.mjs make                         # (re)write every file in ./assets (needs ffmpeg)
//   node scripts/media.mjs make image/photo video/hls   # only the files whose path starts with a prefix
//
// The output is committed, so deploys and CI do not need ffmpeg; rerun only to change the set.
// The prefix form exists so one group can be rebuilt without rewriting the others: ffmpeg
// versions differ in their output bytes, and an unchanged file should stay unchanged in git.
// Why generate instead of downloading: the spec allows only CC0 or self-made media and wants
// a source + license for every file. Everything here is synthesised by ffmpeg from test
// sources (testsrc2 pattern, sine tone, fractal, gradients), so it is our own work, released as
// CC0, and anyone can rebuild the set. The file paths match what src/routes/media.ts and
// src/routes/mediaPlus.ts serve.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dirname, "..", "assets");

// path under ./assets → ffmpeg arguments that produce it. Sizes mirror IMAGE_SIZES in routes/media.ts.
const IMAGE_SIZES = ["128x128", "320x240", "640x480", "800x600", "1280x720", "1920x1080"];
const TONE = ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=5"];
const FILES = {
  ...Object.fromEntries(
    IMAGE_SIZES.map((s) => [
      `image/${s}.jpg`,
      ["-f", "lavfi", "-i", `testsrc2=size=${s}:rate=1`, "-frames:v", "1", "-q:v", "4"],
    ]),
  ),
  // 10 s, 640x360, H.264 + AAC. +faststart puts the index first so players can seek with Range.
  "video/sample.mp4": [
    "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=10",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=10",
    "-c:v", "libx264", "-crf", "30", "-preset", "veryfast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart",
  ],
  "audio/sample.mp3": [...TONE, "-c:a", "libmp3lame", "-b:a", "96k"],
  "audio/sample.wav": [...TONE, "-c:a", "pcm_s16le"],
  "audio/sample.ogg": [...TONE, "-c:a", "libvorbis", "-q:a", "3"],
};

// --- /v1/image/photo/{seed} -------------------------------------------------------------------
// Names and widths mirror PHOTOS and PHOTO_WIDTHS in routes/mediaPlus.ts. Each picture is drawn
// once at 1600x1200 (4:3) and scaled down, so every width of one name shows the same picture
// (what an <img srcset> test expects). gradients gets a fixed seed: without one it picks
// random colours and the rebuild would not be reproducible.
const PHOTO_SOURCES = {
  mandelbrot: "mandelbrot=size=1600x1200:start_x=-0.55:start_y=0:start_scale=1.6:maxiter=256:outer=normalized_iteration_count:inner=black",
  sunset: "gradients=size=1600x1200:c0=0x0b1d51:c1=0xff7b54:c2=0xffd56b:nb_colors=3:x0=0:y0=1200:x1=1600:y1=0:type=linear:seed=1",
  spiral: "gradients=size=1600x1200:c0=0x2e1a47:c1=0x7a2e8e:c2=0x19c3c3:c3=0xf5f0e1:nb_colors=4:type=spiral:seed=7",
  ocean: "gradients=size=1600x1200:c0=0x0b3c5d:c1=0x3d9fd1:c2=0xe0fbfc:nb_colors=3:x0=0:y0=1200:x1=900:y1=200:type=radial:seed=3",
  spectrum: "colorspectrum=size=1600x1200:type=all",
  // geq paints each pixel from a formula: three slow sine fields make a soft "plasma".
  plasma: "nullsrc=size=1600x1200,geq=r='128+127*sin(X/97+sin(Y/131))':g='128+127*sin(Y/89+cos(X/151))':b='128+127*sin((X+Y)/113)'",
};
const PHOTO_WIDTHS = [400, 800, 1200, 1600];
for (const [name, source] of Object.entries(PHOTO_SOURCES)) {
  for (const w of PHOTO_WIDTHS) {
    FILES[`image/photo/${name}-${w}.jpg`] = [
      "-f", "lavfi", "-i", source, "-vf", `scale=${w}:${(w * 3) / 4}:flags=lanczos`,
      "-frames:v", "1", "-update", "1", "-q:v", "3",
    ];
  }
}

// --- /v1/audio/tone ---------------------------------------------------------------------------
// Frequencies mirror TONE_FREQS in routes/mediaPlus.ts. Each file is exactly ONE second of raw
// PCM (signed 16-bit little-endian, mono, 44.1 kHz, no header). With a whole-number frequency a
// second holds a whole number of cycles, so the second loops without a click; the route repeats
// it to the requested length and puts a WAV header in front. That keeps the set at 88 KB per
// frequency instead of a 2.6 MB file per frequency for the 30 s maximum.
const TONE_FREQS = [110, 220, 440, 880, 1000, 2000, 4000];
for (const f of TONE_FREQS) {
  FILES[`audio/tone/${f}.pcm`] = [
    "-f", "lavfi", "-i", `sine=frequency=${f}:sample_rate=44100:duration=1`,
    "-ac", "1", "-c:a", "pcm_s16le", "-f", "s16le",
  ];
}

// --- /v1/video/hls/master.m3u8 ----------------------------------------------------------------
// A 10 s VOD ladder for adaptive-bitrate tests. Every rung uses 24 fps and a keyframe exactly
// every 2 s (GOP 48, no scene-cut keyframes), so segment boundaries line up across rungs and a
// player can switch at any segment. Each frame is labelled with its rung so a tester can see the
// switch on screen. Bitrates are low on purpose: the whole ladder stays near 4 MB, and the steps
// still straddle typical "3G" throttling (≈0.4–1.6 Mbps). No audio track: it is not needed to
// test bitrate switching and would add a codec to every rung. `level` is the H.264 level_idc;
// it is fixed per rung so the CODECS string in the master playlist is known exactly.
const HLS_DIR = "video/hls";
const HLS_SECONDS = 10;
const HLS = [
  { name: "240p", w: 426, h: 240, kbps: 150, level: 30 },
  { name: "360p", w: 640, h: 360, kbps: 280, level: 30 },
  { name: "480p", w: 854, h: 480, kbps: 450, level: 30 },
  { name: "720p", w: 1280, h: 720, kbps: 800, level: 31 },
  { name: "1080p", w: 1920, h: 1080, kbps: 1400, level: 40 },
];
// drawtext needs a font file (the Windows ffmpeg builds have no fontconfig defaults). The glyphs
// are only rendered into the video pixels; the font itself is not shipped. Set FONT to override.
const FONT =
  process.env.FONT ??
  [
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  ].find((p) => existsSync(p));
// Filter arguments treat ":" as a separator, so the drive colon in C:/... must be escaped.
const filterPath = (p) => `'${p.replace(/\\/g, "/").replace(/:/g, "\\:")}'`;
for (const r of HLS) {
  const label =
    `drawtext=fontfile=${filterPath(FONT ?? "")}:text='${r.name}':fontsize=h/8:fontcolor=white` +
    ":box=1:boxcolor=black@0.6:boxborderw=h/60:x=h/30:y=h-th-h/30";
  FILES[`${HLS_DIR}/${r.name}.m3u8`] = [
    "-f", "lavfi", "-i", `testsrc2=size=${r.w}x${r.h}:rate=24:duration=${HLS_SECONDS}`, "-vf", label,
    "-c:v", "libx264", "-preset", "slow", "-profile:v", "main", "-level:v", (r.level / 10).toFixed(1),
    "-pix_fmt", "yuv420p", "-b:v", `${r.kbps}k`, "-maxrate", `${r.kbps}k`, "-bufsize", `${r.kbps * 2}k`,
    "-g", "48", "-keyint_min", "48", "-sc_threshold", "0", "-an",
    "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
    "-hls_segment_filename", join(OUT, HLS_DIR, `${r.name}_%03d.ts`),
  ];
}

/**
 * Writes video/hls/master.m3u8 from the rung playlists on disk. BANDWIDTH must be the peak
 * segment bitrate (RFC 8216 §4.3.4.2), so it is measured from the real segment sizes and their
 * EXTINF durations instead of trusting the encoder's target, which a segment can overshoot.
 */
function writeMaster() {
  const dir = join(OUT, HLS_DIR);
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"];
  for (const r of HLS) {
    const playlist = readFileSync(join(dir, `${r.name}.m3u8`), "utf8").split(/\r?\n/);
    let peak = 0, bits = 0, seconds = 0;
    playlist.forEach((line, i) => {
      if (!line.startsWith("#EXTINF:")) return;
      const dur = Number.parseFloat(line.slice("#EXTINF:".length));
      const size = statSync(join(dir, playlist[i + 1])).size * 8;
      peak = Math.max(peak, size / dur);
      bits += size;
      seconds += dur;
    });
    // avc1.<profile_idc><constraint flags><level_idc>: Main profile (0x4d) as x264 writes it (0x40).
    const codecs = `avc1.4d40${r.level.toString(16).padStart(2, "0")}`;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${Math.ceil(peak)},AVERAGE-BANDWIDTH=${Math.ceil(bits / seconds)},` +
        `CODECS="${codecs}",RESOLUTION=${r.w}x${r.h},FRAME-RATE=24.000`,
      `${r.name}.m3u8`,
    );
  }
  writeFileSync(join(dir, "master.m3u8"), lines.join("\n") + "\n");
  console.log("made", `${HLS_DIR}/master.m3u8`);
}

function make(prefixes) {
  const keys = Object.keys(FILES).filter((k) => prefixes.length === 0 || prefixes.some((p) => k.startsWith(p)));
  if (keys.length === 0) throw new Error(`no asset path starts with: ${prefixes.join(", ")}`);
  for (const key of keys) {
    const file = join(OUT, key);
    mkdirSync(join(file, ".."), { recursive: true });
    if (key.startsWith(`${HLS_DIR}/`)) {
      if (!FONT) throw new Error("no font found for the HLS labels; set FONT=/path/to/a.ttf");
      // A rerun with other settings could leave stale segments behind, so clear this rung first.
      const rung = key.slice(HLS_DIR.length + 1, -".m3u8".length);
      for (const f of readdirSync(join(OUT, HLS_DIR))) {
        if (f.startsWith(`${rung}_`) && f.endsWith(".ts")) rmSync(join(OUT, HLS_DIR, f));
      }
    }
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...FILES[key], file], { stdio: "inherit" });
    console.log("made", key);
  }
  if (keys.some((k) => k.startsWith(`${HLS_DIR}/`))) writeMaster();
}

if (process.argv[2] === "make") make(process.argv.slice(3));
else {
  console.error("usage: node scripts/media.mjs make [path-prefix ...]");
  process.exit(1);
}

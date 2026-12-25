import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { settings } from '@/settings.js';

const execFileP = promisify(execFile);

/** Where in a video to look, as fractions of its length. The first is also the
 * thumbnail; none is the very start, which is often black or blurry. */
export const FRAME_POSITIONS = [0.1, 0.5, 0.9];

export const FFMPEG_MISSING =
  'Videos need ffmpeg, which isn’t installed. Run: brew install ffmpeg';

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await Promise.all([
      execFileP('ffmpeg', ['-version']),
      execFileP('ffprobe', ['-version']),
    ]);
    return true;
  } catch {
    return false;
  }
}

export interface VideoInfo {
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  hdr: boolean;
}

export async function probeVideo(file: string): Promise<VideoInfo> {
  const { stdout } = await execFileP('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,color_transfer:format=duration',
    '-of', 'json',
    file,
  ]);
  const { streams = [], format = {} } = JSON.parse(stdout);
  const duration = Number(format.duration);
  if (!streams[0] || !(duration > 0)) throw new Error('not a readable video');
  return {
    width: streams[0].width,
    height: streams[0].height,
    duration,
    hdr: ['smpte2084', 'arib-std-b67'].includes(streams[0].color_transfer),
  };
}

/** Convert to an H.264 MP4 that plays everywhere, never larger than the
 * configured resolution. All metadata (location included) is dropped. */
export async function transcodeVideo(
  input: string,
  output: string,
  info: VideoInfo,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const { shortEdge, crf, maxBitrateMbps } = settings.videos;
  const longEdge = Math.round((shortEdge * 16) / 9);
  const filters = [
    // Square pixels first, then fit (either orientation) without enlarging.
    'scale=trunc(iw*sar/2)*2:ih',
    'setsar=1',
    `scale=w='min(iw,if(gte(iw,ih),${longEdge},${shortEdge}))':h='min(ih,if(gte(iw,ih),${shortEdge},${longEdge}))':force_original_aspect_ratio=decrease:force_divisible_by=2`,
  ];
  if (info.hdr) {
    // iPhones film in HDR; without this it looks washed out on normal screens.
    filters.push(
      'scale=out_primaries=bt709:out_transfer=bt709:out_color_matrix=bt709:out_range=tv',
    );
  }
  filters.push('format=yuv420p');

  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', filters.join(','),
    '-fpsmax', '60',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf),
    '-maxrate', `${maxBitrateMbps}M`, '-bufsize', `${maxBitrateMbps * 2}M`,
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    // Index at the front, so it starts playing before it has fully loaded.
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    output,
  ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let errors = '';
    child.stderr.on('data', (d) => {
      errors = (errors + d).slice(-2000);
    });
    child.stdout.on('data', (d) => {
      const us = [...String(d).matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1];
      if (us) onProgress(Math.min(1, Number(us) / 1e6 / info.duration));
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(errors.trim() || `ffmpeg exited with ${code}`)),
    );
  });
}

/** One frame as a JPEG, `position` (0-1) of the way in. */
export async function videoFrame(
  file: string,
  duration: number,
  position: number,
): Promise<Buffer> {
  // A very short clip may have no frame that late, so fall back to the first.
  for (const at of [duration * position, 0]) {
    const { stdout } = await execFileP(
      'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-ss', at.toFixed(3),
        '-i', file,
        '-frames:v', '1', '-q:v', '2',
        '-f', 'image2pipe', '-c:v', 'mjpeg', '-',
      ],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
    );
    if (stdout.length > 0) return stdout;
  }
  throw new Error(`no frame could be read from ${file}`);
}

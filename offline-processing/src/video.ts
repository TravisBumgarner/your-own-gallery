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
  /** Of the whole file, in Mbps. */
  mbps: number;
}

export async function probeVideo(file: string): Promise<VideoInfo> {
  const { stdout } = await execFileP('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,color_transfer:format=duration,bit_rate',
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
    mbps: Number(format.bit_rate) / 1e6 || Number.POSITIVE_INFINITY,
    hdr: ['smpte2084', 'arib-std-b67'].includes(streams[0].color_transfer),
  };
}

/** Convert to an H.264 MP4 that plays everywhere, never larger than the
 * configured resolution. All metadata (location included) is dropped. Macs do it
 * on their video chip, which is much faster; otherwise the CPU does it. */
export async function transcodeVideo(
  input: string,
  output: string,
  info: VideoInfo,
  onProgress: (fraction: number) => void,
): Promise<void> {
  if (process.platform === 'darwin') {
    try {
      return await convert(input, output, info, onProgress, 'h264_videotoolbox');
    } catch (err) {
      console.log(`  The video chip couldn’t convert it, using the CPU: ${err}`);
    }
  }
  await convert(input, output, info, onProgress, 'libx264');
}

async function convert(
  input: string,
  output: string,
  info: VideoInfo,
  onProgress: (fraction: number) => void,
  encoder: 'h264_videotoolbox' | 'libx264',
): Promise<void> {
  const { shortEdge, maxBitrateMbps } = settings.videos;
  // No point in spending more than the original did.
  const kbps = Math.round(Math.min(maxBitrateMbps, info.mbps) * 1000);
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
    ...(encoder === 'libx264' ? [] : ['-hwaccel', 'videotoolbox']),
    '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', filters.join(','),
    '-fpsmax', '60',
    '-c:v', encoder, '-b:v', `${kbps}k`,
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
  // The picture can end before the sound does, leaving no frame that late, so
  // fall back to the first. Some ffmpeg versions call that an error.
  let error: unknown;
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
    ).catch((err) => {
      error = err;
      return { stdout: Buffer.alloc(0) };
    });
    if (stdout.length > 0) return stdout;
  }
  throw new Error(`no frame could be read from ${file}`, { cause: error });
}

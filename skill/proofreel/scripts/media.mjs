import fs from 'node:fs';
import path from 'node:path';
import { exists, runCapture, which } from './util.mjs';

export function hasFfmpeg() {
  return Boolean(which('ffmpeg'));
}

export async function toMp4(input, output) {
  if (!hasFfmpeg()) {
    if (input !== output) fs.copyFileSync(input, output.replace(/\.mp4$/, path.extname(input)));
    return exists(output) ? output : input;
  }
  const result = await runCapture('ffmpeg', [
    '-y',
    '-i',
    input,
    '-an',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '28',
    '-movflags',
    '+faststart',
    output,
  ]);
  if (result.code !== 0 || !exists(output)) return input;
  return output;
}

async function videoSize(file) {
  const probe = await runCapture('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height',
    '-of',
    'csv=p=0',
    file,
  ]);
  const [width, height] = probe.stdout.trim().split(',').map(Number);
  return { width: width || 1280, height: height || 720 };
}

export async function sideBySide(before, after, output) {
  if (!hasFfmpeg()) return null;
  const size = await videoSize(before);
  const portrait = size.height > size.width;
  const boxW = portrait ? 390 : 640;
  const boxH = portrait ? 720 : 360;
  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  const label = exists(font)
    ? `drawtext=fontfile=${font}:fontsize=18:fontcolor=white:x=12:y=10:box=1:boxcolor=black@0.55:boxborderw=6`
    : null;
  const fit = `scale=${boxW}:${boxH}:force_original_aspect_ratio=decrease,pad=${boxW}:${boxH}:(ow-iw)/2:(oh-ih)/2:color=0x111111,pad=${boxW}:${boxH + 36}:0:36:color=0x111111`;
  const left = label ? `[0:v]${fit},${label}:text='before':y=8[l]` : `[0:v]${fit}[l]`;
  const right = label ? `[1:v]${fit},${label}:text='after':y=8[r]` : `[1:v]${fit}[r]`;
  const result = await runCapture('ffmpeg', [
    '-y',
    '-i',
    before,
    '-i',
    after,
    '-filter_complex',
    `${left};${right};[l][r]hstack=inputs=2`,
    '-an',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '28',
    '-movflags',
    '+faststart',
    output,
  ]);
  if (result.code !== 0) return null;
  return output;
}

export async function toGif(input, output) {
  if (!hasFfmpeg()) return null;
  const palette = `${output}.png`;
  const first = await runCapture('ffmpeg', [
    '-y',
    '-i',
    input,
    '-vf',
    'fps=8,scale=780:-1:flags=lanczos,palettegen',
    palette,
  ]);
  if (first.code !== 0) return null;
  const second = await runCapture('ffmpeg', [
    '-y',
    '-i',
    input,
    '-i',
    palette,
    '-lavfi',
    'fps=8,scale=780:-1:flags=lanczos[x];[x][1:v]paletteuse',
    output,
  ]);
  fs.rmSync(palette, { force: true });
  if (second.code !== 0) return null;
  return output;
}

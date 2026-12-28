import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { extractExifData } from '@/exif.js';
import { hashFile } from '@/hash.js';
import {
  approximateAspectRatio,
  createThumbnail,
  generateBlurhash,
  transferFullImage,
} from '@/image.js';
import { deriveTagsFromPath } from '@/scan.js';
import {
  FRAME_POSITIONS,
  probeVideo,
  transcodeVideo,
  videoFrame,
} from '@/video.js';

export interface PhotoRecord {
  uuid: string;
  contentHash: string;
  filename: string;
  originalPath: string;
  thumbnailPath: string;
  blurhash: string;
  width: number;
  height: number;
  aspectRatio: number;
  fileSize: number;
  mimeType: string;
  camera: string | null;
  lens: string | null;
  dateCaptured: Date | null;
  iso: number | null;
  shutterSpeed: string | null;
  aperture: number | null;
  focalLength: number | null;
  rating: number | null;
  label: string | null;
  keywords: string | null;
  /** Seconds; null for photos. */
  duration: number | null;
}

export function generateUUID(
  relativePath: string,
  dateCaptured: Date | null,
): string {
  const dateStr = dateCaptured ? dateCaptured.toISOString() : 'no-date';
  const uniqueString = `${relativePath}-${dateStr}`;
  return createHash('sha256')
    .update(uniqueString)
    .digest('hex')
    .substring(0, 32);
}

/** Returns null when the photo is already in the gallery, or another copy of it
 * came earlier in this import. Adds the photo to `knownHashes`. */
export async function processImage(
  imagePath: string,
  sourceDir: string,
  outputDir: string,
  thumbnailDir: string,
  knownHashes: Set<string>,
): Promise<PhotoRecord | null> {
  // Content hash of the source bytes — the stable anchor for reattaching labels
  // across re-clustering (see shared/labels.ts).
  const contentHash = await hashFile(imagePath);

  // This exact file is already in the gallery, whatever its name or folder.
  if (knownHashes.has(contentHash)) return null;
  // Added before the slow work: photos run several at a time, so a second copy
  // may be checked before this one is done.
  knownHashes.add(contentHash);
  try {
    return await storeImage(
      imagePath,
      sourceDir,
      outputDir,
      thumbnailDir,
      contentHash,
    );
  } catch (err) {
    knownHashes.delete(contentHash);
    throw err;
  }
}

async function storeImage(
  imagePath: string,
  sourceDir: string,
  outputDir: string,
  thumbnailDir: string,
  contentHash: string,
): Promise<PhotoRecord> {
  const filename = path.basename(imagePath);
  const imageMetadata = await sharp(imagePath).metadata();
  const { width = 0, height = 0, size = 0, format } = imageMetadata;

  // Extract EXIF data (keywords come from folder path, not EXIF)
  const exifData = await extractExifData(imagePath);

  // Generate UUID early — used for hash-based output filenames
  const relativePath = path.relative(sourceDir, imagePath);
  const uuid = generateUUID(relativePath, exifData.dateCaptured);
  const ext = path.extname(filename);
  const hashFilename = `${uuid}${ext}`;
  const thumbnailFilename = `thumb_${uuid}.jpg`;

  // Check for duplicate on disk
  const outputImagePath = path.join(outputDir, hashFilename);
  try {
    await fs.access(outputImagePath);
    console.warn(`Duplicate found: ${filename} → ${uuid} (already exists)`);
  } catch {
    // File doesn't exist — expected path, continue
  }

  // Generate thumbnail from source before moving
  const thumbnailPath = path.join(thumbnailDir, thumbnailFilename);
  await createThumbnail(imagePath, thumbnailPath);

  // Generate blurhash from source
  const blurhash = await generateBlurhash(imagePath);

  // Transfer original to output with hash-based name (optionally downscaled
  // per images.full.maxDimension). Returns new metadata only when re-encoded.
  const transferred = await transferFullImage(imagePath, outputImagePath);
  const outWidth = transferred?.width ?? width;
  const outHeight = transferred?.height ?? height;
  const outSize = transferred?.size ?? size;

  // Derive tags from folder structure
  const tags = deriveTagsFromPath(imagePath, sourceDir);
  const keywords = tags.length > 0 ? JSON.stringify(tags) : null;

  // Calculate aspect ratio
  const aspectRatio =
    outWidth && outHeight ? approximateAspectRatio(outWidth, outHeight) : 1;

  return {
    uuid,
    contentHash,
    filename,
    originalPath: hashFilename,
    thumbnailPath: `thumbnails/${thumbnailFilename}`,
    blurhash,
    width: outWidth,
    height: outHeight,
    aspectRatio,
    fileSize: outSize,
    mimeType: format ? `image/${format}` : 'image/jpeg',
    ...exifData,
    keywords,
    duration: null,
  };
}

/** The video counterpart of processImage: stores a web-friendly copy, with its
 * thumbnail taken from a little way in. Returns null when it's already in the
 * gallery. */
export async function processVideo(
  videoPath: string,
  sourceDir: string,
  outputDir: string,
  thumbnailDir: string,
  knownHashes: ReadonlySet<string>,
  onProgress: (fraction: number) => void,
): Promise<PhotoRecord | null> {
  // Of the source, not the converted copy, so a re-export is recognized.
  const contentHash = await hashFile(videoPath);
  if (knownHashes.has(contentHash)) return null;

  const source = await probeVideo(videoPath);
  const exifData = await extractExifData(videoPath);
  // No date inside the video: go by the file's own.
  exifData.dateCaptured ??= (await fs.stat(videoPath)).mtime;
  const uuid = generateUUID(
    path.relative(sourceDir, videoPath),
    exifData.dateCaptured,
  );
  const videoFilename = `${uuid}.mp4`;
  const thumbnailFilename = `thumb_${uuid}.jpg`;

  // Converted outside the gallery, so an interrupted run leaves no half file.
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gallery-video-'));
  try {
    const converted = path.join(workDir, videoFilename);
    await transcodeVideo(videoPath, converted, source, onProgress);
    const { width, height, duration } = await probeVideo(converted);
    const { size } = await fs.stat(converted);

    const frame = await videoFrame(converted, duration, FRAME_POSITIONS[0]);
    await createThumbnail(frame, path.join(thumbnailDir, thumbnailFilename));
    const blurhash = await generateBlurhash(frame);

    await fs.copyFile(converted, path.join(outputDir, videoFilename));

    const tags = deriveTagsFromPath(videoPath, sourceDir);
    return {
      uuid,
      contentHash,
      filename: path.basename(videoPath),
      originalPath: videoFilename,
      thumbnailPath: `thumbnails/${thumbnailFilename}`,
      blurhash,
      width,
      height,
      aspectRatio: approximateAspectRatio(width, height),
      fileSize: size,
      mimeType: 'video/mp4',
      ...exifData,
      keywords: tags.length > 0 ? JSON.stringify(tags) : null,
      duration,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

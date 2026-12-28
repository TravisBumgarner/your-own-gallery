import { imageUrl, thumbnailUrl } from '../lib/api';
import type { Photo } from '../lib/types';

/** The browser's own player: play, scrub, volume and full screen. */
export default function VideoPlayer({ photo }: { photo: Photo }) {
  return (
    <video
      src={imageUrl(photo.originalPath)}
      poster={thumbnailUrl(photo.thumbnailPath)}
      controls
      // Without this, iPhones jump to full screen on play.
      playsInline
      preload="metadata"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'contain',
      }}
    />
  );
}

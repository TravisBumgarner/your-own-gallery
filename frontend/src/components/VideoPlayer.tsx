import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { thumbnailUrl } from '../lib/api';
import type { Photo } from '../lib/types';

/** Native builds only show the thumbnail; the gallery is used as a web app,
 * which resolves VideoPlayer.web.tsx instead. */
export default function VideoPlayer({ photo }: { photo: Photo }) {
  return (
    <Image
      source={{ uri: thumbnailUrl(photo.thumbnailPath) }}
      contentFit="contain"
      style={StyleSheet.absoluteFill}
    />
  );
}

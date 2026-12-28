import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { thumbnailUrl } from '../lib/api';
import type { Photo } from '../lib/types';
import { formatDuration, isVideo } from '../lib/video';
import { FONT_SIZES } from '../styles/styleConsts';
import { thumbnailPosition } from '../utils/thumbnailFocus';

interface PhotoCardProps {
  photo: Photo;
  size: number;
  onPress: (photo: Photo) => void;
}

const PhotoCard = memo(function PhotoCard({
  photo,
  size,
  onPress,
}: PhotoCardProps) {
  const uri = thumbnailUrl(photo.thumbnailPath);
  return (
    <Pressable
      onPress={() => onPress(photo)}
      // Thumbnails stay square-cornered in every theme — the photos are the
      // content, not chrome.
      style={[styles.card, { width: size, height: size }]}
    >
      <Image
        source={{ uri }}
        placeholder={photo.blurhash ? { blurhash: photo.blurhash } : undefined}
        placeholderContentFit="cover"
        contentFit="cover"
        contentPosition={thumbnailPosition(photo)}
        transition={150}
        style={StyleSheet.absoluteFill}
        recyclingKey={String(photo.id)}
      />
      {isVideo(photo) && (
        <View style={styles.videoBadge}>
          <MaterialIcons name="play-arrow" size={14} color="#fff" />
          <Text style={styles.videoBadgeText}>
            {formatDuration(photo.duration)}
          </Text>
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    position: 'relative',
  },
  videoBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 2,
    paddingRight: 5,
    borderRadius: 4,
    // Dark in every theme: it sits on the picture, not on the page.
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  videoBadgeText: {
    color: '#fff',
    fontSize: FONT_SIZES.TINY,
  },
});

export default PhotoCard;

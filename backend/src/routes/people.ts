import { desc, eq, isNotNull, sql } from 'drizzle-orm';
import { Router } from 'express';
import { createDb } from 'shared/db';
import { faceClusters, faces } from 'shared/db/schema';
import { config } from '../config.js';

const db = createDb(config.DATABASE_URL);

export const router = Router();

// GET /api/people/labels — distinct labels in use with face counts, for the
// People filter sidebar. If two clusters share a label (after labeling or
// merging in offline-processing), counts are summed.
//
// The serving app is read-only: face detection, clustering, and the labeling /
// merging of clusters all happen offline in `offline-processing` (its label-app),
// so this router only exposes the read used to filter the gallery.
router.get('/people/labels', async (_req, res) => {
  try {
    const rows = await db
      .select({
        personLabel: faceClusters.personLabel,
        // Photos, not faces: someone appearing twice in a photo counts once.
        photoCount: sql<number>`count(distinct ${faces.photoUuid})`,
      })
      .from(faceClusters)
      .leftJoin(faces, eq(faces.clusterId, faceClusters.id))
      .where(isNotNull(faceClusters.personLabel))
      .groupBy(faceClusters.personLabel)
      .orderBy(desc(sql`count(distinct ${faces.photoUuid})`));
    res.json({ labels: rows });
  } catch (err) {
    console.error('GET /people/labels failed:', err);
    res.status(500).json({ error: 'Failed to fetch labels' });
  }
});

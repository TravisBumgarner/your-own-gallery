import {
  type AnyColumn,
  type SQL,
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  like,
  lt,
  lte,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { Router } from 'express';
import { createDb } from 'shared/db';
import {
  dogClusters,
  dogs as dogsTable,
  faceClusters,
  faces,
  isVideo,
  photos,
} from 'shared/db/schema';
import { photoFiltersSchema, statsFiltersSchema } from 'shared/schemas';
import {
  ASPECT_RATIO_OPTIONS,
  type FilterCounts,
  ORIENTATION_OPTIONS,
  type StatsResponse,
  UNKNOWN_CAMERA,
} from 'shared/types';
import { config } from '../config.js';
import { searchByQuery } from '../contentSearch.js';

const db = createDb(config.DATABASE_URL);

export const router = Router();

/** Build WHERE conditions from filter params. Used by /photos and /photos/stats. */
/** "3:2" or a plain number -> width / height. Null if it isn't a ratio. */
function parseAspectRatio(value: string): number | null {
  const [w, h] = value.split(':').map(Number);
  if (h === undefined) return w > 0 ? w : null;
  return w > 0 && h > 0 ? w / h : null;
}

// Tight enough that neighbouring options (2:3 = 0.667, 3:4 = 0.75) never
// both claim the same photo.
const ASPECT_TOLERANCE = 0.04;
const SQUARE_TOLERANCE = 0.05;

/** Photos whose shape is this width:height ratio, in this orientation. */
function aspectRatioCondition(value: string): SQL | undefined {
  const ratio = parseAspectRatio(value);
  if (ratio === null) return undefined;
  return and(
    gte(photos.aspectRatio, ratio - ASPECT_TOLERANCE),
    lte(photos.aspectRatio, ratio + ASPECT_TOLERANCE),
  );
}

function orientationCondition(orientation: string): SQL | undefined {
  if (orientation === 'square') {
    return and(
      gte(photos.aspectRatio, 1 - SQUARE_TOLERANCE),
      lte(photos.aspectRatio, 1 + SQUARE_TOLERANCE),
    );
  }
  if (orientation === 'portrait') {
    return lte(photos.aspectRatio, 1 - SQUARE_TOLERANCE);
  }
  return gte(photos.aspectRatio, 1 + SQUARE_TOLERANCE);
}

const noCamera = sql`(${photos.camera} IS NULL OR ${photos.camera} = '')`;

export type FilterInput = Parameters<typeof buildFilterConditions>[0];

export function buildFilterConditions(filters: {
  search?: string;
  filename?: string;
  camera?: string;
  lens?: string;
  minIso?: number;
  maxIso?: number;
  minAperture?: number;
  maxAperture?: number;
  minFocalLength?: number;
  maxFocalLength?: number;
  startDate?: string;
  endDate?: string;
  selectedMonths?: string;
  selectedDates?: string;
  aspectRatio?: string;
  orientation?: string;
  mediaType?: 'photo' | 'video';
  keyword?: string;
  folder?: string;
  people?: string;
  dogs?: string;
}): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];

  if (filters.search) {
    conditions.push(
      or(
        like(photos.filename, `%${filters.search}%`),
        like(photos.keywords, `%${filters.search}%`),
        like(photos.camera, `%${filters.search}%`),
      ),
    );
  }

  if (filters.filename) {
    conditions.push(like(photos.filename, `%${filters.filename}%`));
  }

  if (filters.camera) {
    const cameras = filters.camera
      .split(',')
      .filter(Boolean)
      .map((c) =>
        c === UNKNOWN_CAMERA ? noCamera : sql`${photos.camera} = ${c}`,
      );
    if (cameras.length === 1) {
      conditions.push(cameras[0]);
    } else if (cameras.length > 1) {
      conditions.push(or(...cameras));
    }
  }

  if (filters.lens) {
    const lenses = filters.lens.split(',').filter(Boolean);
    if (lenses.length === 1) {
      conditions.push(sql`${photos.lens} = ${lenses[0]}`);
    } else if (lenses.length > 1) {
      conditions.push(or(...lenses.map((l) => sql`${photos.lens} = ${l}`)));
    }
  }

  if (filters.minIso !== undefined) {
    conditions.push(gte(photos.iso, filters.minIso));
  }
  if (filters.maxIso !== undefined) {
    conditions.push(lte(photos.iso, filters.maxIso));
  }

  if (filters.minAperture !== undefined) {
    conditions.push(gte(photos.aperture, filters.minAperture));
  }
  if (filters.maxAperture !== undefined) {
    conditions.push(lte(photos.aperture, filters.maxAperture));
  }

  if (filters.minFocalLength !== undefined) {
    conditions.push(gte(photos.focalLength, filters.minFocalLength));
  }
  if (filters.maxFocalLength !== undefined) {
    conditions.push(lte(photos.focalLength, filters.maxFocalLength));
  }

  // New multi-select date fields take precedence over startDate/endDate
  if (filters.selectedMonths || filters.selectedDates) {
    const dateConditions: (SQL | undefined)[] = [];

    if (filters.selectedMonths) {
      const months = filters.selectedMonths.split(',').filter(Boolean);
      for (const month of months) {
        const start = Math.floor(
          new Date(`${month}-01T00:00:00Z`).getTime() / 1000,
        );
        // Get the last day of the month
        const [year, mon] = month.split('-').map(Number);
        const lastDay = new Date(Date.UTC(year, mon, 0)).getDate();
        const end =
          Math.floor(
            new Date(
              `${month}-${String(lastDay).padStart(2, '0')}T00:00:00Z`,
            ).getTime() / 1000,
          ) + 86399;
        dateConditions.push(
          and(
            sql`${photos.dateCaptured} >= ${start}`,
            sql`${photos.dateCaptured} <= ${end}`,
          ),
        );
      }
    }

    if (filters.selectedDates) {
      const dates = filters.selectedDates.split(',').filter(Boolean);
      for (const date of dates) {
        const start = Math.floor(
          new Date(`${date}T00:00:00Z`).getTime() / 1000,
        );
        const end = start + 86399;
        dateConditions.push(
          and(
            sql`${photos.dateCaptured} >= ${start}`,
            sql`${photos.dateCaptured} <= ${end}`,
          ),
        );
      }
    }

    if (dateConditions.length === 1) {
      conditions.push(dateConditions[0]);
    } else if (dateConditions.length > 1) {
      conditions.push(or(...dateConditions));
    }
  } else {
    if (filters.startDate) {
      const startTimestamp = Math.floor(
        new Date(filters.startDate).getTime() / 1000,
      );
      conditions.push(sql`${photos.dateCaptured} >= ${startTimestamp}`);
    }
    if (filters.endDate) {
      const endTimestamp =
        Math.floor(new Date(filters.endDate).getTime() / 1000) + 86399;
      conditions.push(sql`${photos.dateCaptured} <= ${endTimestamp}`);
    }
  }

  if (filters.aspectRatio) {
    const ratioConditions = filters.aspectRatio
      .split(',')
      .filter(Boolean)
      .map(aspectRatioCondition)
      .filter((c): c is SQL => c !== undefined);
    if (ratioConditions.length === 1) {
      conditions.push(ratioConditions[0]);
    } else if (ratioConditions.length > 1) {
      conditions.push(or(...ratioConditions));
    }
  }

  if (filters.orientation) {
    const orientationConditions = filters.orientation
      .split(',')
      .filter(Boolean)
      .map(orientationCondition);
    if (orientationConditions.length === 1) {
      conditions.push(orientationConditions[0]);
    } else if (orientationConditions.length > 1) {
      conditions.push(or(...orientationConditions));
    }
  }

  if (filters.mediaType) {
    conditions.push(filters.mediaType === 'video' ? isVideo : not(isVideo));
  }

  if (filters.keyword) {
    const keywords = filters.keyword.split(',').filter(Boolean);
    // Every picked keyword must be on the photo, like people and dogs.
    for (const keyword of keywords) {
      conditions.push(like(photos.keywords, `%"${keyword}"%`));
    }
  }

  if (filters.folder) {
    const escapeLike = (s: string) =>
      s.replace(/%/g, '\\%').replace(/_/g, '\\_');
    const segments = filters.folder.split('/').map(escapeLike);
    const jsonPrefix = `["${segments.join('","')}"`;
    conditions.push(like(photos.keywords, `${jsonPrefix}%`));
  }

  if (filters.people) {
    const labels = filters.people.split(',').filter(Boolean);
    if (labels.length > 0) {
      // AND semantics: photo must contain a face for every selected label.
      // GROUP BY photo + HAVING distinct-label-count = N enforces this with a
      // single subquery.
      conditions.push(sql`${photos.uuid} IN (
        SELECT f.photo_uuid
        FROM faces f
        JOIN face_clusters c ON c.id = f.cluster_id
        WHERE c.person_label IN (${sql.join(
          labels.map((l) => sql`${l}`),
          sql`, `,
        )})
        GROUP BY f.photo_uuid
        HAVING COUNT(DISTINCT c.person_label) = ${labels.length}
      )`);
    }
  }

  if (filters.dogs) {
    const labels = filters.dogs.split(',').filter(Boolean);
    if (labels.length > 0) {
      conditions.push(sql`${photos.uuid} IN (
        SELECT d.photo_uuid
        FROM dogs d
        JOIN dog_clusters c ON c.id = d.cluster_id
        WHERE c.dog_label IN (${sql.join(
          labels.map((l) => sql`${l}`),
          sql`, `,
        )})
        GROUP BY d.photo_uuid
        HAVING COUNT(DISTINCT c.dog_label) = ${labels.length}
      )`);
    }
  }

  if (conditions.length === 0) {
    return undefined;
  }

  return and(...conditions);
}

/**
 * Sort expression per sortBy value. Filename sorts case-insensitively so the
 * grid's first-letter sections (which uppercase the letter) stay contiguous —
 * under binary collation 'B1.jpg' < 'a2.jpg' < 'b3.jpg' would interleave the
 * A and B sections.
 */
function sortColumn(sortBy: string): AnyColumn | SQL {
  const columns: Record<string, AnyColumn | SQL> = {
    dateCaptured: photos.dateCaptured,
    filename: sql`${photos.filename} COLLATE NOCASE`,
    createdAt: photos.createdAt,
    iso: photos.iso,
    aperture: photos.aperture,
    camera: photos.camera,
  };
  return columns[sortBy] ?? photos.dateCaptured;
}

/**
 * Adds each photo's detected face boxes as `faceBoxes`: [x, y, width, height],
 * each 0..1 of the photo's size, measured from its top-left corner. The grid
 * uses them to keep faces inside its square thumbnail crop.
 */
export async function attachFaceBoxes<T extends { uuid: string }>(
  dbConn: typeof db,
  rows: T[],
): Promise<(T & { faceBoxes: number[][] })[]> {
  if (rows.length === 0) return [];
  const boxes = await dbConn
    .select({
      photoUuid: faces.photoUuid,
      x: faces.bboxX,
      y: faces.bboxY,
      w: faces.bboxW,
      h: faces.bboxH,
    })
    .from(faces)
    .where(
      inArray(
        faces.photoUuid,
        rows.map((r) => r.uuid),
      ),
    );
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const byPhoto = new Map<string, number[][]>();
  for (const b of boxes) {
    const list = byPhoto.get(b.photoUuid) ?? [];
    list.push([round(b.x), round(b.y), round(b.w), round(b.h)]);
    byPhoto.set(b.photoUuid, list);
  }
  return rows.map((r) => ({ ...r, faceBoxes: byPhoto.get(r.uuid) ?? [] }));
}

// In-memory metadata cache
let metadataCache: {
  data: Record<string, unknown>;
  timestamp: number;
} | null = null;
const METADATA_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export function invalidateMetadataCache() {
  metadataCache = null;
}

// Get photos with pagination, filters, and search

router.get('/photos', async (req, res) => {
  try {
    const parsed = photoFiltersSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsed.error.flatten(),
      });
      return;
    }

    const {
      page: pageNum,
      limit: limitNum,
      offset: offsetParam,
      sortBy,
      sortOrder,
      contentSearch,
      ...filterParams
    } = parsed.data;

    const offset = offsetParam ?? (pageNum - 1) * limitNum;

    if (contentSearch && contentSearch.length > 0) {
      // Filter-first, rank-second: apply non-content filters in SQL to get a
      // candidate UUID set, then score just those by content embedding. The
      // old top-K-then-intersect approach silently dropped filter matches
      // that fell outside the global top-K (e.g. a labeled person whose
      // photos weren't all in the top 200 by content match).
      const baseWhere = buildFilterConditions(filterParams);
      let candidateUuids: Set<string> | undefined;
      if (baseWhere) {
        const candidates = await db
          .select({ uuid: photos.uuid })
          .from(photos)
          .where(baseWhere);
        candidateUuids = new Set(candidates.map((r) => r.uuid));
        if (candidateUuids.size === 0) {
          res.json({
            photos: [],
            pagination: {
              page: pageNum,
              limit: limitNum,
              total: 0,
              totalPages: 0,
              hasMore: false,
            },
          });
          return;
        }
      }

      // No top-K cap — pagination on the client side handles slicing. The
      // sort is sub-100ms over ~30k embeddings, so cost is negligible.
      const ranked = await searchByQuery(
        contentSearch,
        undefined,
        candidateUuids,
      );
      if (ranked.length === 0) {
        res.json({
          photos: [],
          pagination: {
            page: pageNum,
            offset,
            limit: limitNum,
            total: 0,
            totalPages: 0,
            hasMore: false,
          },
        });
        return;
      }

      const rankByUuid = new Map<string, number>();
      ranked.forEach((r, i) => rankByUuid.set(r.uuid, i));

      const matching = await db
        .select(getTableColumns(photos))
        .from(photos)
        .where(
          inArray(
            photos.uuid,
            ranked.map((r) => r.uuid),
          ),
        );

      matching.sort(
        (a, b) =>
          (rankByUuid.get(a.uuid) ?? Infinity) -
          (rankByUuid.get(b.uuid) ?? Infinity),
      );

      const total = matching.length;
      const paginated = matching.slice(offset, offset + limitNum);

      res.json({
        photos: await attachFaceBoxes(db, paginated),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
          hasMore: offset + paginated.length < total,
        },
      });
      return;
    }

    const whereClause = buildFilterConditions(filterParams);

    const orderFn = sortOrder === 'asc' ? asc : desc;
    const orderByColumn = sortColumn(sortBy);

    // Execute query with window function to get total count in a single pass.
    // The id tiebreaker makes the order deterministic across page fetches AND
    // keeps it in lockstep with /photos/sections — without it, ties in the
    // primary sort column (e.g. dateCaptured) could resolve differently between
    // queries, so jump-to-section's firstOffset would land on the wrong page.
    const rows = await db
      .select({
        ...getTableColumns(photos),
        totalCount: sql<number>`count(*) over()`.as('totalCount'),
      })
      .from(photos)
      .where(whereClause)
      .orderBy(orderFn(orderByColumn), asc(photos.id))
      .limit(limitNum)
      .offset(offset);

    const total = rows.length > 0 ? rows[0].totalCount : 0;
    // Strip totalCount from response rows
    const allPhotos = rows.map(({ totalCount: _, ...photo }) => photo);

    res.json({
      photos: await attachFaceBoxes(db, allPhotos),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
        hasMore: offset + allPhotos.length < total,
      },
    });
  } catch (error) {
    console.error('Error fetching photos:', error);
    res.status(500).json({ error: 'Failed to fetch photos' });
  }
});

// Section outline for the current filters + sort: every group the grid will
// render, in the exact order /photos emits photos, with per-group counts.
// The client uses the cumulative counts as offsets to skip collapsed sections
// instead of paging through them. Group keys mirror the frontend's
// groupPhotosBySort: months for date sorts, raw values otherwise.
export async function querySections(
  dbConn: typeof db,
  sortBy: string,
  sortOrder: 'asc' | 'desc',
  whereClause: SQL | undefined,
): Promise<{ key: string | number | null; count: number }[]> {
  const groupExprs: Record<string, SQL> = {
    dateCaptured: sql`strftime('%Y-%m', ${photos.dateCaptured}, 'unixepoch')`,
    createdAt: sql`strftime('%Y-%m', ${photos.createdAt}, 'unixepoch')`,
    iso: sql`${photos.iso}`,
    aperture: sql`${photos.aperture}`,
    camera: sql`${photos.camera}`,
    filename: sql`upper(substr(${photos.filename}, 1, 1))`,
  };
  const groupExpr = groupExprs[sortBy] ?? groupExprs.dateCaptured;

  // Ordering by the group key matches photo order because every key is a
  // monotonic function of its sort column, and SQLite places NULL keys
  // exactly where it places NULL sort values (first asc, last desc).
  const orderFn = sortOrder === 'asc' ? asc : desc;
  return dbConn
    .select({
      key: sql<string | number | null>`${groupExpr}`,
      count: sql<number>`count(*)`,
    })
    .from(photos)
    .where(whereClause)
    .groupBy(groupExpr)
    .orderBy(orderFn(groupExpr));
}

router.get('/photos/sections', async (req, res) => {
  try {
    const parsed = photoFiltersSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsed.error.flatten(),
      });
      return;
    }
    const {
      page: _page,
      limit: _limit,
      offset: _offset,
      sortBy,
      sortOrder,
      contentSearch: _contentSearch,
      ...filterParams
    } = parsed.data;

    const sections = await querySections(
      db,
      sortBy,
      sortOrder,
      buildFilterConditions(filterParams),
    );
    res.json({ sections });
  } catch (error) {
    console.error('Error fetching sections:', error);
    res.status(500).json({ error: 'Failed to fetch sections' });
  }
});

/**
 * Result counts for every filter option under the current filters, for
 * /photos/counts. See FilterCounts for what each group's numbers mean.
 * AI search (`contentSearch`) only reorders results, so it plays no part.
 */
export async function queryFilterCounts(
  dbConn: typeof db,
  filters: FilterInput,
): Promise<FilterCounts> {
  const all = buildFilterConditions(filters);
  /** The current filters with one group's own selection left out. */
  const without = (...keys: (keyof FilterInput)[]) => {
    const rest = { ...filters };
    for (const key of keys) delete rest[key];
    return buildFilterConditions(rest);
  };
  const toRecord = (rows: { value: string | number | null; n: number }[]) => {
    const record: Record<string, number> = {};
    for (const row of rows) {
      if (row.value !== null && row.value !== '') record[row.value] = row.n;
    }
    return record;
  };
  const countIf = (condition: SQL | undefined) =>
    sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`;

  const [{ total }] = await dbConn
    .select({ total: sql<number>`count(*)` })
    .from(photos)
    .where(all);

  // Photos, not faces: someone appearing twice in a photo counts once.
  const people = await dbConn
    .select({
      value: faceClusters.personLabel,
      n: sql<number>`count(distinct ${faces.photoUuid})`,
    })
    .from(faces)
    .innerJoin(faceClusters, eq(faceClusters.id, faces.clusterId))
    .innerJoin(photos, eq(photos.uuid, faces.photoUuid))
    .where(and(isNotNull(faceClusters.personLabel), all))
    .groupBy(faceClusters.personLabel);

  const dogCounts = await dbConn
    .select({
      value: dogClusters.dogLabel,
      n: sql<number>`count(distinct ${dogsTable.photoUuid})`,
    })
    .from(dogsTable)
    .innerJoin(dogClusters, eq(dogClusters.id, dogsTable.clusterId))
    .innerJoin(photos, eq(photos.uuid, dogsTable.photoUuid))
    .where(and(isNotNull(dogClusters.dogLabel), all))
    .groupBy(dogClusters.dogLabel);

  const keywords = dbConn.all<{ value: string; n: number }>(
    sql`SELECT je.value AS value, count(distinct ${photos.id}) AS n
        FROM ${photos}, json_each(${photos.keywords}) je
        WHERE ${photos.keywords} IS NOT NULL AND ${all ?? sql`1`}
        GROUP BY je.value`,
  );

  const cameraValue = sql<string>`coalesce(nullif(${photos.camera}, ''), ${UNKNOWN_CAMERA})`;
  const cameras = await dbConn
    .select({ value: cameraValue, n: sql<number>`count(*)` })
    .from(photos)
    .where(without('camera'))
    .groupBy(cameraValue);

  const lenses = await dbConn
    .select({ value: photos.lens, n: sql<number>`count(*)` })
    .from(photos)
    .where(without('lens'))
    .groupBy(photos.lens);

  const [mediaTypes] = await dbConn
    .select({ photo: countIf(not(isVideo)), video: countIf(isVideo) })
    .from(photos)
    .where(without('mediaType'));

  // Orientation and aspect ratio are one choice ("shape"), so each ignores
  // both: you can switch from 3:2 straight to Portrait.
  const [orientations] = await dbConn
    .select({
      landscape: countIf(orientationCondition(ORIENTATION_OPTIONS[0])),
      portrait: countIf(orientationCondition(ORIENTATION_OPTIONS[1])),
      square: countIf(orientationCondition(ORIENTATION_OPTIONS[2])),
    })
    .from(photos)
    .where(without('orientation', 'aspectRatio'));

  const [aspectRatios] = await dbConn
    .select(
      Object.fromEntries(
        ASPECT_RATIO_OPTIONS.map((r) => [r, countIf(aspectRatioCondition(r))]),
      ),
    )
    .from(photos)
    .where(without('orientation', 'aspectRatio'));

  // A photo's keyword list is its folder path, so it counts toward every
  // prefix of it: ["Trips","Mexico"] is in both "Trips" and "Trips/Mexico".
  const folderRows = await dbConn
    .select({ keywords: photos.keywords })
    .from(photos)
    .where(and(isNotNull(photos.keywords), without('folder')));
  const [{ allFolders }] = await dbConn
    .select({ allFolders: sql<number>`count(*)` })
    .from(photos)
    .where(without('folder'));
  const folders: Record<string, number> = {};
  for (const row of folderRows) {
    let path: unknown;
    try {
      path = JSON.parse(row.keywords ?? '');
    } catch {
      continue;
    }
    if (!Array.isArray(path)) continue;
    for (let i = 1; i <= path.length; i++) {
      const folder = path.slice(0, i).join('/');
      folders[folder] = (folders[folder] ?? 0) + 1;
    }
  }

  const day = sql<string>`DATE(${photos.dateCaptured}, 'unixepoch')`;
  const days = await dbConn
    .select({ value: day, n: sql<number>`count(*)` })
    .from(photos)
    .where(
      and(
        isNotNull(photos.dateCaptured),
        without('startDate', 'endDate', 'selectedMonths', 'selectedDates'),
      ),
    )
    .groupBy(day);

  const iso = await dbConn
    .select({ value: photos.iso, n: sql<number>`count(*)` })
    .from(photos)
    .where(and(isNotNull(photos.iso), without('minIso', 'maxIso')))
    .groupBy(photos.iso);

  const aperture = await dbConn
    .select({ value: photos.aperture, n: sql<number>`count(*)` })
    .from(photos)
    .where(
      and(isNotNull(photos.aperture), without('minAperture', 'maxAperture')),
    )
    .groupBy(photos.aperture);

  const focalLength = await dbConn
    .select({ value: photos.focalLength, n: sql<number>`count(*)` })
    .from(photos)
    .where(
      and(
        isNotNull(photos.focalLength),
        without('minFocalLength', 'maxFocalLength'),
      ),
    )
    .groupBy(photos.focalLength);

  return {
    total,
    people: toRecord(people),
    dogs: toRecord(dogCounts),
    keywords: toRecord(keywords),
    cameras: toRecord(cameras),
    lenses: toRecord(lenses),
    mediaTypes,
    orientations,
    aspectRatios: aspectRatios as Record<string, number>,
    folders,
    allFolders,
    days: toRecord(days),
    iso: toRecord(iso),
    aperture: toRecord(aperture),
    focalLength: toRecord(focalLength),
  };
}

router.get('/photos/counts', async (req, res) => {
  try {
    const parsed = photoFiltersSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsed.error.flatten(),
      });
      return;
    }
    const {
      page: _page,
      limit: _limit,
      offset: _offset,
      sortBy: _sortBy,
      sortOrder: _sortOrder,
      contentSearch: _contentSearch,
      ...filterParams
    } = parsed.data;
    res.json(await queryFilterCounts(db, filterParams));
  } catch (error) {
    console.error('Error fetching filter counts:', error);
    res.status(500).json({ error: 'Failed to fetch filter counts' });
  }
});

// Get autocomplete suggestions (must be before /photos/:id)
router.get('/photos/autocomplete', async (req, res) => {
  try {
    const { query = '' } = req.query;
    const searchTerm = query as string;

    if (!searchTerm || searchTerm.length < 2) {
      return res.json([]);
    }

    // Get matching filenames
    const filenameMatches = await db
      .selectDistinct({ value: photos.filename })
      .from(photos)
      .where(like(photos.filename, `%${searchTerm}%`))
      .limit(10);

    // Get matching cameras
    const cameraMatches = await db
      .selectDistinct({ value: photos.camera })
      .from(photos)
      .where(
        and(
          sql`${photos.camera} IS NOT NULL`,
          like(photos.camera, `%${searchTerm}%`),
        ),
      )
      .limit(5);

    // Get matching keywords
    const keywordMatches = await db
      .selectDistinct({ value: photos.keywords })
      .from(photos)
      .where(
        and(
          sql`${photos.keywords} IS NOT NULL`,
          like(photos.keywords, `%${searchTerm}%`),
        ),
      )
      .limit(10);

    // Extract and flatten keywords
    const keywords = new Set<string>();
    keywordMatches.forEach((row) => {
      if (row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (Array.isArray(parsed)) {
            parsed.forEach((kw: string) => {
              if (kw.toLowerCase().includes(searchTerm.toLowerCase())) {
                keywords.add(kw);
              }
            });
          }
        } catch (_e) {
          // Skip invalid JSON
        }
      }
    });

    // Get matching people labels
    const personMatches = await db
      .selectDistinct({ value: faceClusters.personLabel })
      .from(faceClusters)
      .where(
        and(
          isNotNull(faceClusters.personLabel),
          like(faceClusters.personLabel, `%${searchTerm}%`),
        ),
      )
      .limit(10);

    // Get matching dog labels
    const dogMatches = await db
      .selectDistinct({ value: dogClusters.dogLabel })
      .from(dogClusters)
      .where(
        and(
          isNotNull(dogClusters.dogLabel),
          like(dogClusters.dogLabel, `%${searchTerm}%`),
        ),
      )
      .limit(10);

    // Combine all suggestions (tagged with kind so the client knows whether to
    // treat the selection as a text query or a structured filter).
    type Suggestion = {
      value: string;
      kind: 'file' | 'camera' | 'keyword' | 'person' | 'dog';
    };
    const suggestions: Suggestion[] = [
      ...personMatches
        .filter((p) => p.value)
        .map((p) => ({ value: p.value as string, kind: 'person' as const })),
      ...dogMatches
        .filter((d) => d.value)
        .map((d) => ({ value: d.value as string, kind: 'dog' as const })),
      ...Array.from(keywords)
        .slice(0, 10)
        .map((k) => ({ value: k, kind: 'keyword' as const })),
      ...cameraMatches
        .filter((c) => c.value)
        .map((c) => ({ value: c.value as string, kind: 'camera' as const })),
      ...filenameMatches
        .filter((f) => f.value)
        .map((f) => ({ value: f.value as string, kind: 'file' as const })),
    ].slice(0, 20);

    res.json(suggestions);
  } catch (error) {
    console.error('Error fetching autocomplete suggestions:', error);
    res.status(500).json({ error: 'Failed to fetch suggestions' });
  }
});

// Get grouped suggestions for search (when focused)
router.get('/photos/suggestions', async (_req, res) => {
  try {
    // Get top cameras
    const topCameras = await db
      .select({
        value: photos.camera,
        count: sql<number>`count(*) as count`,
      })
      .from(photos)
      .where(sql`${photos.camera} IS NOT NULL`)
      .groupBy(photos.camera)
      .orderBy(desc(sql`count(*)`))
      .limit(8);

    // Get popular keywords
    const allKeywords = await db
      .select({ value: photos.keywords })
      .from(photos)
      .where(sql`${photos.keywords} IS NOT NULL`)
      .limit(100);

    const keywordCounts = new Map<string, number>();
    allKeywords.forEach((row) => {
      if (row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (Array.isArray(parsed)) {
            parsed.forEach((kw: string) => {
              keywordCounts.set(kw, (keywordCounts.get(kw) || 0) + 1);
            });
          }
        } catch (_e) {
          // Skip invalid JSON
        }
      }
    });

    const topKeywords = Array.from(keywordCounts.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 12)
      .map(([keyword]) => keyword);

    // Get recent files (sample of filenames)
    const recentFiles = await db
      .select({ value: photos.filename })
      .from(photos)
      .orderBy(desc(photos.createdAt))
      .limit(6);

    // Top people by face count
    const topPeople = await db
      .select({
        value: faceClusters.personLabel,
        count: sql<number>`count(${faces.id})`,
      })
      .from(faceClusters)
      .leftJoin(faces, eq(faces.clusterId, faceClusters.id))
      .where(isNotNull(faceClusters.personLabel))
      .groupBy(faceClusters.personLabel)
      .orderBy(desc(sql`count(${faces.id})`))
      .limit(8);

    // Top dogs by detection count
    const topDogs = await db
      .select({
        value: dogClusters.dogLabel,
        count: sql<number>`count(${dogsTable.id})`,
      })
      .from(dogClusters)
      .leftJoin(dogsTable, eq(dogsTable.clusterId, dogClusters.id))
      .where(isNotNull(dogClusters.dogLabel))
      .groupBy(dogClusters.dogLabel)
      .orderBy(desc(sql`count(${dogsTable.id})`))
      .limit(8);

    res.json({
      cameras: topCameras.map((c) => c.value),
      keywords: topKeywords,
      files: recentFiles.map((f) => f.value),
      people: topPeople.map((p) => p.value).filter(Boolean),
      dogs: topDogs.map((d) => d.value).filter(Boolean),
    });
  } catch (error) {
    console.error('Error fetching suggestions:', error);
    res.status(500).json({ error: 'Failed to fetch suggestions' });
  }
});

// Consolidated metadata endpoint — replaces individual meta/* endpoints
router.get('/photos/meta', async (req, res) => {
  try {
    const parsed = statsFiltersSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsed.error.flatten(),
      });
      return;
    }

    const filterCondition = buildFilterConditions(parsed.data);
    const hasFilters = filterCondition !== undefined;

    // Return cached data if still valid and no filters are applied
    if (
      !hasFilters &&
      metadataCache &&
      Date.now() - metadataCache.timestamp < METADATA_CACHE_TTL
    ) {
      return res.json(metadataCache.data);
    }

    // Combine filter condition with NOT NULL checks
    const withFilter = (notNullCondition: SQL) =>
      filterCondition
        ? and(notNullCondition, filterCondition)
        : notNullCondition;

    const cameraGroups = await db
      .select({
        value: photos.camera,
        count: sql<number>`count(*)`,
      })
      .from(photos)
      .where(withFilter(sql`${photos.camera} IS NOT NULL`))
      .groupBy(photos.camera)
      .orderBy(asc(photos.camera));

    const lensGroups = await db
      .select({
        value: photos.lens,
        count: sql<number>`count(*)`,
      })
      .from(photos)
      .where(withFilter(sql`${photos.lens} IS NOT NULL`))
      .groupBy(photos.lens)
      .orderBy(asc(photos.lens));

    const isoValues = await db
      .selectDistinct({ iso: photos.iso })
      .from(photos)
      .where(withFilter(sql`${photos.iso} IS NOT NULL`))
      .orderBy(asc(photos.iso));

    const apertureValues = await db
      .selectDistinct({ aperture: photos.aperture })
      .from(photos)
      .where(withFilter(sql`${photos.aperture} IS NOT NULL`))
      .orderBy(asc(photos.aperture));

    const focalLengthValues = await db
      .selectDistinct({ focalLength: photos.focalLength })
      .from(photos)
      .where(withFilter(sql`${photos.focalLength} IS NOT NULL`))
      .orderBy(asc(photos.focalLength));

    const dates = await db
      .selectDistinct({
        date: sql<string>`DATE(${photos.dateCaptured}, 'unixepoch')`,
      })
      .from(photos)
      .where(withFilter(sql`${photos.dateCaptured} IS NOT NULL`))
      .orderBy(desc(sql`DATE(${photos.dateCaptured}, 'unixepoch')`));

    const dateGroups = await db
      .select({
        date: sql<string>`DATE(date_captured, 'unixepoch')`,
        count: sql<number>`count(*)`,
      })
      .from(photos)
      .where(withFilter(sql`${photos.dateCaptured} IS NOT NULL`))
      .groupBy(sql`DATE(date_captured, 'unixepoch')`)
      .orderBy(desc(sql`DATE(date_captured, 'unixepoch')`));

    // Use filtered IDs approach for raw SQL queries when filters are active
    let keywordRows: { value: string; count: number }[];
    let folderRows: { keywords: string }[];

    if (hasFilters) {
      const filteredIds = db
        .select({ id: photos.id })
        .from(photos)
        .where(filterCondition)
        .all()
        .map((r) => r.id);

      if (filteredIds.length === 0) {
        const emptyData = {
          cameras: [],
          cameraCounts: {},
          lenses: [],
          lensCounts: {},
          isoValues: [],
          apertureValues: [],
          focalLengthValues: [],
          dates: [],
          dateCounts: {},
          keywords: [],
          keywordCounts: {},
          folders: [],
        };
        return res.json(emptyData);
      }

      const idList = filteredIds.join(',');
      keywordRows = db.$client
        .prepare(
          `SELECT value, COUNT(*) as count FROM photos, json_each(photos.keywords) WHERE keywords IS NOT NULL AND photos.id IN (${idList}) GROUP BY value ORDER BY value`,
        )
        .all() as { value: string; count: number }[];
      folderRows = db.$client
        .prepare(
          `SELECT keywords FROM photos WHERE keywords IS NOT NULL AND id IN (${idList})`,
        )
        .all() as { keywords: string }[];
    } else {
      keywordRows = db.$client
        .prepare(
          'SELECT value, COUNT(*) as count FROM photos, json_each(photos.keywords) WHERE keywords IS NOT NULL GROUP BY value ORDER BY value',
        )
        .all() as { value: string; count: number }[];
      folderRows = db.$client
        .prepare('SELECT keywords FROM photos WHERE keywords IS NOT NULL')
        .all() as { keywords: string }[];
    }

    const dateCounts: Record<string, number> = {};
    dateGroups.forEach((item) => {
      dateCounts[item.date] = item.count;
    });

    // Build folder paths from keyword arrays (each keyword array represents a folder hierarchy)
    const folderSet = new Set<string>();
    folderRows.forEach((row) => {
      try {
        const parsed = JSON.parse(row.keywords);
        if (Array.isArray(parsed)) {
          for (let i = 1; i <= parsed.length; i++) {
            folderSet.add(parsed.slice(0, i).join('/'));
          }
        }
      } catch {
        // Skip invalid JSON
      }
    });
    const folders = Array.from(folderSet).sort((a, b) => a.localeCompare(b));

    const cameraCounts: Record<string, number> = {};
    cameraGroups.forEach((g) => {
      if (g.value) cameraCounts[g.value] = g.count;
    });
    const lensCounts: Record<string, number> = {};
    lensGroups.forEach((g) => {
      if (g.value) lensCounts[g.value] = g.count;
    });
    const keywordCounts: Record<string, number> = {};
    keywordRows.forEach((r) => {
      keywordCounts[r.value] = r.count;
    });

    const [{ count: noCameraCount }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(photos)
      .where(withFilter(noCamera));
    if (noCameraCount > 0) cameraCounts[UNKNOWN_CAMERA] = noCameraCount;

    const data = {
      cameras: [
        ...cameraGroups.map((g) => g.value).filter(Boolean),
        ...(noCameraCount > 0 ? [UNKNOWN_CAMERA] : []),
      ],
      cameraCounts,
      lenses: lensGroups.map((g) => g.value).filter(Boolean),
      lensCounts,
      isoValues: isoValues.map((i) => i.iso),
      apertureValues: apertureValues.map((a) => a.aperture),
      focalLengthValues: focalLengthValues.map((f) => f.focalLength),
      dates: dates.map((d) => d.date),
      dateCounts,
      keywords: keywordRows.map((r) => r.value),
      keywordCounts,
      folders,
    };

    // Only cache unfiltered results
    if (!hasFilters) {
      metadataCache = { data, timestamp: Date.now() };
    }
    res.json(data);
  } catch (error) {
    console.error('Error fetching metadata:', error);
    res.status(500).json({ error: 'Failed to fetch metadata' });
  }
});

// Stats endpoint — aggregated photo statistics with filters
router.get('/photos/stats', async (req, res) => {
  try {
    const parsed = statsFiltersSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsed.error.flatten(),
      });
      return;
    }

    const whereCondition = buildFilterConditions(parsed.data);
    const client = db.$client;

    // Use a CTE (Common Table Expression) to apply drizzle-built WHERE once,
    // then run all aggregation queries against the filtered set.
    // First, get the filtered IDs using drizzle, then use raw SQL for aggregations.
    const filteredRows = db
      .select({ id: photos.id })
      .from(photos)
      .where(whereCondition)
      .all();
    const filteredIds = filteredRows.map((r) => r.id);

    // If no photos match filters, return empty result
    if (filteredIds.length === 0 && whereCondition) {
      const result: StatsResponse = {
        totalPhotos: 0,
        photosOverTime: [],
        cameraDistribution: [],
        lensDistribution: [],
        focalLengthDistribution: [],
        apertureDistribution: [],
        isoDistribution: [],
        aspectRatioDistribution: [],
        shutterSpeedDistribution: [],
        photosByDayOfWeek: [],
        photosByHourOfDay: [],
        photosByYear: [],
        yearOverYear: [],
        cameraLensCombinations: [],
        photosByDate: [],
        topDays: [],
        cameraUsageOverTime: [],
        lensUsageOverTime: [],
        focalLengthVsAperture: [],
      };
      return res.json(result);
    }

    // Build a WHERE clause for raw SQL using the filtered IDs
    const idFilter = whereCondition
      ? `WHERE id IN (${filteredIds.join(',')})`
      : '';
    const idFilterAnd = whereCondition
      ? `WHERE id IN (${filteredIds.join(',')}) AND`
      : 'WHERE';

    // 1. Total photos
    const totalPhotos =
      filteredIds.length > 0 || !whereCondition
        ? whereCondition
          ? filteredIds.length
          : (
              client.prepare('SELECT count(*) as count FROM photos').get() as {
                count: number;
              }
            ).count
        : 0;

    // 2. Photos over time (by month)
    const photosOverTime = client
      .prepare(
        `SELECT strftime('%Y-%m', date_captured, 'unixepoch') as month, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY month ORDER BY month`,
      )
      .all() as { month: string; count: number }[];

    // 3. Camera distribution
    const cameraDistribution = client
      .prepare(
        `SELECT camera, count(*) as count FROM photos
         ${idFilterAnd} camera IS NOT NULL
         GROUP BY camera ORDER BY count DESC`,
      )
      .all() as { camera: string; count: number }[];

    // 4. Lens distribution
    const lensDistribution = client
      .prepare(
        `SELECT lens, count(*) as count FROM photos
         ${idFilterAnd} lens IS NOT NULL
         GROUP BY lens ORDER BY count DESC`,
      )
      .all() as { lens: string; count: number }[];

    // 5. Focal length distribution
    const focalLengthDistribution = client
      .prepare(
        `SELECT focal_length as focalLength, count(*) as count FROM photos
         ${idFilterAnd} focal_length IS NOT NULL
         GROUP BY focal_length ORDER BY focal_length`,
      )
      .all() as { focalLength: number; count: number }[];

    // 6. Aperture distribution
    const apertureDistribution = client
      .prepare(
        `SELECT aperture, count(*) as count FROM photos
         ${idFilterAnd} aperture IS NOT NULL
         GROUP BY aperture ORDER BY aperture`,
      )
      .all() as { aperture: number; count: number }[];

    // 7. ISO distribution
    const isoDistribution = client
      .prepare(
        `SELECT iso, count(*) as count FROM photos
         ${idFilterAnd} iso IS NOT NULL
         GROUP BY iso ORDER BY iso`,
      )
      .all() as { iso: number; count: number }[];

    // 8. Aspect ratio distribution (bucketed into named groups)
    const aspectRatioDistribution = client
      .prepare(
        `SELECT
          CASE
            WHEN abs(aspect_ratio - 1.0) < 0.05 THEN '1:1'
            WHEN abs(aspect_ratio - 1.5) < 0.1 OR abs(aspect_ratio - 0.667) < 0.1 THEN '3:2'
            WHEN abs(aspect_ratio - 1.778) < 0.1 OR abs(aspect_ratio - 0.5625) < 0.1 THEN '16:9'
            WHEN abs(aspect_ratio - 1.25) < 0.1 OR abs(aspect_ratio - 0.8) < 0.1 THEN '4:5'
            ELSE 'Other'
          END as aspectRatio,
          count(*) as count
        FROM photos
        ${idFilter}
        GROUP BY aspectRatio
        ORDER BY count DESC`,
      )
      .all() as { aspectRatio: string; count: number }[];

    // 10. Shutter speed distribution
    const shutterSpeedDistribution = client
      .prepare(
        `SELECT shutter_speed as shutterSpeed, count(*) as count FROM photos
         ${idFilterAnd} shutter_speed IS NOT NULL
         GROUP BY shutter_speed ORDER BY count DESC`,
      )
      .all() as { shutterSpeed: string; count: number }[];

    // 11. Photos by day of week
    const photosByDayOfWeek = client
      .prepare(
        `SELECT strftime('%w', date_captured, 'unixepoch') as day, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY day ORDER BY day`,
      )
      .all() as { day: string; count: number }[];

    // 12. Photos by hour of day
    const photosByHourOfDay = client
      .prepare(
        `SELECT CAST(strftime('%H', date_captured, 'unixepoch') AS INTEGER) as hour, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY hour ORDER BY hour`,
      )
      .all() as { hour: number; count: number }[];

    // 13. Photos by year
    const photosByYear = client
      .prepare(
        `SELECT strftime('%Y', date_captured, 'unixepoch') as year, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY year ORDER BY year`,
      )
      .all() as { year: string; count: number }[];

    // 14. Year-over-year comparison (photos per month, grouped by year)
    const yearOverYearRaw = client
      .prepare(
        `SELECT
           CAST(strftime('%m', date_captured, 'unixepoch') AS INTEGER) as month,
           strftime('%Y', date_captured, 'unixepoch') as year,
           count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY year, month
         ORDER BY month, year`,
      )
      .all() as { month: number; year: string; count: number }[];

    // Transform into format suitable for multi-line chart
    type YearOverYearEntry = { month: number; [year: string]: number };
    const yearOverYearMap = new Map<number, YearOverYearEntry>();
    yearOverYearRaw.forEach(({ month, year, count }) => {
      if (!yearOverYearMap.has(month)) {
        yearOverYearMap.set(month, { month });
      }
      yearOverYearMap.get(month)![year] = count;
    });
    const yearOverYear = Array.from(yearOverYearMap.values()).sort(
      (a, b) => a.month - b.month,
    );

    // 15. Camera + Lens combinations
    const cameraLensCombinations = client
      .prepare(
        `SELECT camera, lens, count(*) as count
         FROM photos
         ${idFilterAnd} camera IS NOT NULL AND lens IS NOT NULL
         GROUP BY camera, lens
         ORDER BY count DESC
         LIMIT 50`,
      )
      .all() as { camera: string; lens: string; count: number }[];

    // 16. Photos by date (for calendar heatmap)
    const photosByDate = client
      .prepare(
        `SELECT DATE(date_captured, 'unixepoch') as date, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY date
         ORDER BY date`,
      )
      .all() as { date: string; count: number }[];

    // 17. Top 10 most productive days
    const topDays = client
      .prepare(
        `SELECT DATE(date_captured, 'unixepoch') as date, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL
         GROUP BY date
         ORDER BY count DESC
         LIMIT 10`,
      )
      .all() as { date: string; count: number }[];

    // 18. Camera usage over time (monthly)
    const cameraUsageOverTime = client
      .prepare(
        `SELECT strftime('%Y-%m', date_captured, 'unixepoch') as month, camera, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL AND camera IS NOT NULL
         GROUP BY month, camera
         ORDER BY month, count DESC`,
      )
      .all() as { month: string; camera: string; count: number }[];

    // 19. Lens usage over time (monthly)
    const lensUsageOverTime = client
      .prepare(
        `SELECT strftime('%Y-%m', date_captured, 'unixepoch') as month, lens, count(*) as count
         FROM photos
         ${idFilterAnd} date_captured IS NOT NULL AND lens IS NOT NULL
         GROUP BY month, lens
         ORDER BY month, count DESC`,
      )
      .all() as { month: string; lens: string; count: number }[];

    // 20. Focal length vs aperture scatter data
    const focalLengthVsAperture = client
      .prepare(
        `SELECT focal_length as focalLength, aperture, count(*) as count
         FROM photos
         ${idFilterAnd} focal_length IS NOT NULL AND aperture IS NOT NULL
         GROUP BY focal_length, aperture
         ORDER BY count DESC
         LIMIT 500`,
      )
      .all() as { focalLength: number; aperture: number; count: number }[];

    const result: StatsResponse = {
      totalPhotos,
      photosOverTime,
      cameraDistribution,
      lensDistribution,
      focalLengthDistribution,
      apertureDistribution,
      isoDistribution,
      aspectRatioDistribution,
      shutterSpeedDistribution,
      photosByDayOfWeek,
      photosByHourOfDay,
      photosByYear,
      yearOverYear,
      cameraLensCombinations,
      photosByDate,
      topDays,
      cameraUsageOverTime,
      lensUsageOverTime,
      focalLengthVsAperture,
    };

    res.json(result);
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Get chronological neighbors of a photo (ignores filters by design — this is
// the "what was happening around this shot" view that escapes the search).
router.get('/photos/:id/neighbors', async (req, res) => {
  try {
    const { id } = req.params;
    const requested = parseInt((req.query.window as string) ?? '', 10);
    const window =
      Number.isFinite(requested) && requested > 0
        ? Math.min(requested, 50)
        : 10;

    const targetRows = await db
      .select({ id: photos.id, dateCaptured: photos.dateCaptured })
      .from(photos)
      .where(eq(photos.id, Number(id)))
      .limit(1);

    if (targetRows.length === 0) {
      return res.status(404).json({ error: 'Photo not found' });
    }

    const target = targetRows[0];
    if (!target.dateCaptured) {
      return res.json({ before: [], after: [] });
    }

    // Tiebreak on id so photos sharing a timestamp have a stable order.
    const before = await db
      .select(getTableColumns(photos))
      .from(photos)
      .where(
        or(
          lt(photos.dateCaptured, target.dateCaptured),
          and(
            eq(photos.dateCaptured, target.dateCaptured),
            lt(photos.id, target.id),
          ),
        ),
      )
      .orderBy(desc(photos.dateCaptured), desc(photos.id))
      .limit(window);

    const after = await db
      .select(getTableColumns(photos))
      .from(photos)
      .where(
        or(
          gt(photos.dateCaptured, target.dateCaptured),
          and(
            eq(photos.dateCaptured, target.dateCaptured),
            gt(photos.id, target.id),
          ),
        ),
      )
      .orderBy(asc(photos.dateCaptured), asc(photos.id))
      .limit(window);

    res.json({ before: before.reverse(), after });
  } catch (error) {
    console.error('Error fetching neighbors:', error);
    res.status(500).json({ error: 'Failed to fetch neighbors' });
  }
});

// Get single photo by ID (must be after specific routes)
router.get('/photos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const photo = await db
      .select()
      .from(photos)
      .where(sql`${photos.id} = ${id}`)
      .limit(1);

    if (photo.length === 0) {
      return res.status(404).json({ error: 'Photo not found' });
    }

    res.json(photo[0]);
  } catch (error) {
    console.error('Error fetching photo:', error);
    res.status(500).json({ error: 'Failed to fetch photo' });
  }
});

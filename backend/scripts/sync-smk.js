import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Op } from 'sequelize'

import sequelize, { ensureDatabase } from '../config/db.js'
import SyncLog from '../models/SyncLog.js'
import Room from '../models/Room.js'
import ArtworkRoomMapping from '../models/ArtworkRoomMapping.js'
import Artwork from '../models/Artwork.js'

const SMK_API_BASE = process.env.SMK_API_BASE || 'https://api.smk.dk/api/v1/art/search/'
const IMAGE_BASE_URL = process.env.SMK_IMAGE_BASE || 'https://api.smk.dk/api/v1/art/image/'
const ROWS_PER_PAGE = parseInt(process.env.SMK_ROWS_PER_PAGE || '2000', 10)
const API_CONCURRENCY = parseInt(process.env.API_CONCURRENCY || '8', 10)
const IMAGE_DOWNLOAD_CONCURRENCY = parseInt(process.env.IMAGE_DOWNLOAD_CONCURRENCY || '20', 10)
const IMAGE_SYNC_INTERVAL_DAYS = 30
const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
]

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Download image from a URL as a Buffer
async function downloadImage(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url)
      if (!response.ok) return null
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length === 0) return null
      return buffer
    } catch {
      if (attempt < 3) await sleep(1000 * attempt)
      else return null
    }
  }
  return null
}

// Concurrent pool executor
async function concurrentMap(items, fn, concurrency) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < items.length) {
      const i = nextIndex++
      results[i] = await fn(items[i], i)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  await Promise.all(workers)
  return results
}

// MySQL-compatible datetime string: '2026-11-27 10:48:51'
function mysqlNow() {
  const d = new Date()
  return d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '')
}

// Recursively flatten arrays/objects to a string for DB storage
function sanitize(val) {
  if (val == null) return null
  if (Array.isArray(val)) {
    val = val.flat(Infinity)
    return val.map(item => {
      if (typeof item === 'object' && item !== null) {
        return item.name || item.artist || item.title || item.display || ''
      }
      return String(item)
    }).filter(Boolean).join('; ') || null
  }
  if (typeof val === 'object') {
    return val.name || val.artist || val.title || val.display || null
  }
  return String(val) || null
}

// Escape a value for raw SQL string literals
function sqlEscape(val) {
  if (val === null) return 'NULL'
  const str = String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')
  return `'${str}'`
}

// Convert raw API item to DB record shape
function itemToRecord(item) {
  const smkId = item.object_number || (item.id ? `KMS${item.id}` : null)
  if (!smkId) return null

  const titles = item.titles?.[0]?.title || 'Untitled'
  const artistVal = sanitize(item.artist) || null
  const year = sanitize(item.year_of_publication) || null
  const descriptionEn = sanitize(item.descriptions?.en || item.description_en || null)
const descriptionDa = sanitize(
  item.labels?.find(label => label.type === 'CATALOGUETEXT')?.text ||
  item.labels?.find(label => label.type === 'EXHIBITIONTEXT')?.text ||
  item.labels?.find(label => label.type === 'OTHERTEXT')?.text ||
  item.descriptions?.da ||
  item.description_da ||
  null
)

const webUrl = sanitize(item.frontend_url) || null
  const locationName = sanitize(item.current_location_name)?.trim() || null
  const imageThumbnail = item.image_thumbnail || null

  return { smkId, title: titles, artist: artistVal, year, description_en: descriptionEn, description_da: descriptionDa, web_url: webUrl, current_location_name: locationName, image_thumbnail: imageThumbnail }
}

async function fetchPage(offset) {
  const url = `${SMK_API_BASE}?keys=*&offset=${offset}&rows=${ROWS_PER_PAGE}`
  let response
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      response = await fetch(url)
      if (response.ok) break
      console.warn(`  [offset ${offset}] API returned ${response.status}, retry ${attempt}/5...`)
      await sleep(2000 * attempt)
    } catch (err) {
      console.warn(`  [offset ${offset}] Fetch error: ${err.message}, retry ${attempt}/5...`)
      await sleep(2000 * attempt)
    }
  }
  if (!response?.ok) return null

  let data
  const body = await response.text()
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      data = JSON.parse(body)
      break
    } catch (err) {
      console.warn(`  [offset ${offset}] JSON parse error, retry ${attempt}/3...`)
      await sleep(1000)
    }
  }
  return data
}

function buildUpsertSql(records) {
  const now = mysqlNow()
  const columns = ['smk_id', 'title', 'artist', 'year', 'description_en', 'description_da', 'web_url', 'current_location_name', 'last_synced_at']
  const updateFields = ['title', 'artist', 'year', 'description_en', 'description_da', 'web_url', 'current_location_name', 'last_synced_at']

  // Build VALUES clause
  const values = records.map(r => {
    return `(${sqlEscape(r.smkId)}, ${sqlEscape(r.title)}, ${sqlEscape(r.artist)}, ${sqlEscape(r.year)}, ${sqlEscape(r.description_en)}, ${sqlEscape(r.description_da)}, ${sqlEscape(r.web_url)}, ${sqlEscape(r.current_location_name)}, '${now}')`
  }).join(', ')

  return `INSERT INTO artworks (${columns.join(', ')}) VALUES ${values} ON DUPLICATE KEY UPDATE ${updateFields.map(f => `${f}=VALUES(${f})`).join(', ')}`
}

async function syncMissingArtworkImages(records) {
  const lastImageSync = await SyncLog.findOne({
    where: { status: { [Op.in]: ['image_success', 'image_partial_error', 'image_error'] } },
    order: [['last_sync_at', 'DESC']]
  })

  const daysSinceImageSync = lastImageSync
    ? (Date.now() - new Date(lastImageSync.last_sync_at).getTime()) / (1000 * 60 * 60 * 24)
    : Infinity

  if (daysSinceImageSync < IMAGE_SYNC_INTERVAL_DAYS) {
    console.log(`Skipping image sync; last image sync was ${daysSinceImageSync.toFixed(1)} days ago.`)
    return 0
  }

  const smkIds = records.map(record => record.smkId)
  const missingImages = smkIds.length
    ? await Artwork.findAll({
        attributes: ['smk_id'],
        where: {
          smk_id: { [Op.in]: smkIds },
          image_data: null
        },
        raw: true
      })
    : []
  const missingIds = new Set(missingImages.map(artwork => artwork.smk_id))
  const imageTasks = records
    .filter(record => missingIds.has(record.smkId) && record.image_thumbnail)
    .map(record => ({ smkId: record.smkId, url: record.image_thumbnail }))

  console.log(`Image sync due; downloading images for ${imageTasks.length} artworks without stored images.`)

  let downloaded = 0
  let failed = 0
  await concurrentMap(imageTasks, async ({ smkId, url }) => {
    const imageBuffer = await downloadImage(url)
    if (!imageBuffer) {
      failed++
      return
    }

    const [updated] = await Artwork.update(
      { image_data: imageBuffer },
      { where: { smk_id: smkId, image_data: null } }
    )
    downloaded += updated
  }, IMAGE_DOWNLOAD_CONCURRENCY)

  await SyncLog.create({
    last_sync_at: new Date(),
    status: failed > 0 ? 'image_partial_error' : 'image_success',
    records_fetched: downloaded,
    error_message: failed > 0 ? `${failed} images failed to download` : null
  })

  console.log(`Image sync complete: ${downloaded} downloaded, ${failed} failed.`)
  return downloaded
}

function normalizeRoomName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function createSyntheticOsmWayId(locationName) {
  let hash = 2166136261
  for (let i = 0; i < locationName.length; i++) {
    hash ^= locationName.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const unsignedHash = (hash >>> 0)
  return String(9000000000000000 + unsignedHash)
}

function getLevelFromRoomName(locationName) {
  // SMK's 1xx, 2xx, and 3xx room numbers map to floors 0, 1, and 2.
  const floorPrefix = locationName.match(/(?:^|\b)sal\s+([1-3])\d{2}/i)?.[1]
  return floorPrefix ? Number(floorPrefix) - 1 : 0
}

async function fetchOverpassRooms() {
  const query = `
    [out:json][timeout:25];
    way["indoor"~"^(room|area)$"](55.6870,12.5760,55.6900,12.5800);
    out tags center;
  `

  for (const url of OVERPASS_URLS) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query })
      })
      if (!response.ok) throw new Error(`Overpass returned ${response.status}`)
      const data = await response.json()
      if (!Array.isArray(data.elements)) throw new Error('Overpass returned invalid data')
      return data.elements
        .filter(element => element.type === 'way')
        .map(element => {
          const tags = element.tags || {}
          const name = String(tags.name || tags.ref || '').trim()
          if (!name) return null

          const levels = String(tags.level || '0')
            .split(';')
            .map(value => parseInt(value.trim(), 10))
            .filter(Number.isFinite)

          return {
            osm_way_id: String(element.id),
            name,
            ref: tags.ref ? String(tags.ref).trim() : null,
            level: (levels[0] ?? 1) - 1,
            smk_room_name: null
          }
        })
        .filter(Boolean)
    } catch (err) {
      console.warn(`  Overpass room sync failed at ${url}: ${err.message}`)
    }
  }

  return null
}

async function syncRoomsAndArtworkMappings(records) {
  const elements = await fetchOverpassRooms()

  const existingRooms = await Room.findAll()
  const roomsByOsmId = new Map(existingRooms.map(room => [String(room.osm_way_id), room]))
  const roomRecords = []

  if (elements) {
    for (const element of elements) {
      const existing = roomsByOsmId.get(element.osm_way_id)
      if (existing) {
        await existing.update(element)
        roomRecords.push(existing)
      } else {
        roomRecords.push(await Room.create(element))
      }
    }
  }

  const locationNames = [...new Set(records
    .map(record => String(record.current_location_name || '').trim())
    .filter(Boolean))]

  for (const locationName of locationNames) {
    const syntheticId = createSyntheticOsmWayId(locationName)
    let room = roomsByOsmId.get(syntheticId)

    if (!room) {
      const matchingOsmRoom = roomRecords.find(candidate => {
        const name = normalizeRoomName(candidate.name)
        const ref = normalizeRoomName(candidate.ref)
        const smkName = normalizeRoomName(locationName)
        return (name && (smkName.includes(name) || name.includes(smkName))) ||
          (ref && (smkName.includes(ref) || ref.includes(smkName)))
      })

      if (matchingOsmRoom) {
        await matchingOsmRoom.update({ smk_room_name: locationName })
        room = matchingOsmRoom
      } else {
        room = await Room.create({
          osm_way_id: syntheticId,
          name: locationName,
          ref: null,
          level: getLevelFromRoomName(locationName),
          smk_room_name: locationName
        })
        roomsByOsmId.set(syntheticId, room)
      }
    } else {
      await room.update({
        name: locationName,
        level: getLevelFromRoomName(locationName),
        smk_room_name: locationName
      })
    }

    if (!roomRecords.includes(room)) roomRecords.push(room)
  }

  await ArtworkRoomMapping.destroy({ where: {} })

  const roomAliases = new Map()
  for (const room of roomRecords) {
    for (const alias of [room.name, room.ref, room.smk_room_name]) {
      const normalized = normalizeRoomName(alias)
      if (normalized && !roomAliases.has(normalized)) roomAliases.set(normalized, room)
    }
  }

  const mappings = []
  for (const record of records) {
    const locationName = normalizeRoomName(record.current_location_name)
    if (!locationName) continue

    let room = roomAliases.get(locationName)
    if (!room) {
      room = roomRecords.find(candidate => {
        const candidateName = normalizeRoomName(candidate.name)
        const candidateRef = normalizeRoomName(candidate.ref)
        return locationName.includes(candidateName) ||
          (candidateName && candidateName.includes(locationName)) ||
          (candidateRef && (locationName.includes(candidateRef) || candidateRef.includes(locationName)))
      })
    }

    if (room) mappings.push({
      artwork_smk_id: record.smkId,
      room_id: room.id
    })
  }

  if (mappings.length > 0) {
    await ArtworkRoomMapping.bulkCreate(mappings, {
      ignoreDuplicates: true,
      updateOnDuplicate: ['room_id']
    })
  }

  return { rooms: roomRecords.length, mappings: mappings.length }
}

async function syncFromSmkApi() {
  const allRecords = []

  console.log('Starting SMK API sync...')
  console.log(`API Base: ${SMK_API_BASE}`)
  console.log(`Rows per page: ${ROWS_PER_PAGE}, API concurrency: ${API_CONCURRENCY}`)

  // Ensure database exists
  await ensureDatabase()
  await sequelize.authenticate()
  await sequelize.sync()
  console.log('Connected to MySQL successfully.')

  const startTime = Date.now()

  // ── Phase 1: Parallel fetch all records from SMK API ──
  console.log('\nPhase 1: Fetching all records (parallel)...')

  // SMK API often returns total=0, so we fetch until we get an empty page.
  // We use a growing window approach: keep fetching offsets until a page returns < ROWS_PER_PAGE items.
  const fetchedOffsets = new Set()
  let lastBatchSize = ROWS_PER_PAGE // start by fetching page 0
  let consecutiveEmpties = 0

  async function fetchWindow(startOffset) {
    const promises = []
    for (let offset = startOffset; offset < startOffset + ROWS_PER_PAGE * 10 && consecutiveEmpties < 3; offset += ROWS_PER_PAGE) {
      if (fetchedOffsets.has(offset)) continue
      fetchedOffsets.add(offset)
      promises.push(fetchPage(offset))
    }
    const results = await Promise.allSettled(promises)
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value?.items?.length > 0) {
        const data = result.value
        for (const item of data.items) {
          const record = itemToRecord(item)
          if (record && record.current_location_name) allRecords.push(record)
        }
        consecutiveEmpties = 0 // reset on successful fetch
      } else {
        consecutiveEmpties++
      }
    }
  }

  // Fetch in overlapping windows of 10 pages at a time, with concurrency control
  let currentOffset = 0
  while (consecutiveEmpties < 3) {
    const windowRecordsBefore = allRecords.length
    await fetchWindow(currentOffset)
    currentOffset += ROWS_PER_PAGE * 5 // advance by 5 pages each round (overlap handles gaps)

    if (allRecords.length === windowRecordsBefore) {
      consecutiveEmpties++
    } else {
      consecutiveEmpties = 0
    }

    console.log(`  Fetched ${allRecords.length} records so far...`)
  }

  // Deduplicate by smk_id (parallel fetches may overlap)
  const deduped = new Map()
  for (const record of allRecords) {
    deduped.set(record.smkId, record)
  }
  const uniqueRecords = Array.from(deduped.values())
  console.log(`\nFetched ${allRecords.length} total, ${uniqueRecords.length} unique records.`)

  // ── Phase 2: Upsert artwork metadata without modifying existing images ──
  const BATCH_SIZE = parseInt(process.env.UPSERT_BATCH_SIZE || '3000', 10)

  console.log(`\nPhase 2: Upserting ${uniqueRecords.length} records in batches of ${BATCH_SIZE}...`)

  let successCount = 0
  let failedRecords = []

  for (let i = 0; i < uniqueRecords.length; i += BATCH_SIZE) {
    const batch = uniqueRecords.slice(i, i + BATCH_SIZE)
    const batchNum = Math.floor(i / BATCH_SIZE) + 1
    console.log(`  Upserting batch ${batchNum} (${batch.length} records)...`)

    try {
      // Direct insert — no transaction wrapper (avoids MySQL/Sequelize transaction issues)
      await sequelize.query(buildUpsertSql(batch))
      successCount += batch.length
    } catch (err) {
      const batchErr = err instanceof Error ? err.message : String(err)
      console.warn(`  Batch ${batchNum} failed (${batchErr}), retrying individually...`)

      for (const record of batch) {
        try {
          await sequelize.query(buildUpsertSql([record]))
          successCount++
        } catch (recordErr) {
          const recordMsg = recordErr instanceof Error ? recordErr.message : String(recordErr)
          failedRecords.push({ smkId: record.smkId, error: recordMsg })
        }
      }
    }

    // Progress every batch
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0)
    console.log(`  ✓ Batch ${batchNum} done — ${successCount}/${uniqueRecords.length} upserted (${elapsed}s)`)
  }

  if (failedRecords.length > 0) {
    const failureSummary = `${failedRecords.length} records skipped: ${failedRecords.slice(0, 20).map(r => `${r.smkId}: ${r.error.slice(0, 80)}`).join('; ')}`
    console.warn(`\nTotal failed: ${failedRecords.length}`)
    console.warn(failureSummary)
  } else {
    console.log(`Bulk upsert complete. ${successCount} records processed.`)
  }

  let imagesStored = 0
  try {
    imagesStored = await syncMissingArtworkImages(uniqueRecords)
  } catch (err) {
    console.error(`Image sync failed: ${err.message}`)
    await SyncLog.create({
      last_sync_at: new Date(),
      status: 'image_error',
      records_fetched: 0,
      error_message: err.message
    })
  }

  console.log('\nSynchronizing rooms and artwork-room mappings...')
  let roomSync = { rooms: 0, mappings: 0 }
  try {
    roomSync = await syncRoomsAndArtworkMappings(uniqueRecords)
    console.log(`Room sync complete: ${roomSync.rooms} rooms, ${roomSync.mappings} artwork mappings.`)
  } catch (err) {
    console.warn(`Room and artwork mapping sync failed: ${err.message}`)
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
  const finalStatus = failedRecords.length > 0 ? 'partial_error' : 'success'
  const finalMessage = failedRecords.length > 0
    ? `${failedRecords.length} records skipped: ${failedRecords.slice(0, 20).map(r => `${r.smkId}: ${r.error.slice(0, 80)}`).join('; ')}`
    : null

  try {
    await SyncLog.create({
      last_sync_at: new Date(),
      status: finalStatus,
      records_fetched: successCount || uniqueRecords.length,
      error_message: finalMessage
    })
  } catch (err) { /* ignore sync log errors */ }

  console.log(`\nSync complete in ${elapsed}s`)
  console.log(`  Total fetched: ${allRecords.length}`)
  console.log(`  Unique records: ${uniqueRecords.length}`)
  console.log(`  Successfully upserted: ${successCount}`)
  console.log(`  Failed/skipped: ${failedRecords.length}`)
  console.log(`  Images stored: ${imagesStored}/${uniqueRecords.length}`)

  return { success: failedRecords.length === 0, count: successCount || uniqueRecords.length, imagesStored }
}

// Run if called directly (not imported)
const isDirectRun = process.argv[1]
  ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
  : false

if (isDirectRun) {
  syncFromSmkApi()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Sync failed:', err.message)
      SyncLog.create({
        last_sync_at: new Date(),
        status: 'error',
        records_fetched: 0,
        error_message: err.message
      }).finally(() => process.exit(1))
    })
}

export { syncFromSmkApi, syncRoomsAndArtworkMappings }

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Op } from 'sequelize'

import sequelize from '../config/db.js'
import Artwork from '../models/Artwork.js'
import SyncLog from '../models/SyncLog.js'

const IMAGE_SYNC_INTERVAL_DAYS = 30

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function downloadImage(url) {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length === 0) return null
    return buffer
  } catch {
    return null
  }
}

async function downloadMissingImages() {
  const CONCURRENCY = parseInt(process.env.IMAGE_CONCURRENCY || '50', 10)
  const MAX_RETRIES = 3
  const BATCH_SIZE = parseInt(process.env.IMAGE_DOWNLOAD_BATCH_SIZE || '200', 10)

  console.log('Starting image download for artworks missing images...')
  console.log(`Concurrency: ${CONCURRENCY}, Batch size: ${BATCH_SIZE}`)

  await sequelize.authenticate()
  await sequelize.sync()
  console.log('Connected to MySQL successfully.')

  const lastImageSync = await SyncLog.findOne({
    where: { status: { [Op.in]: ['image_success', 'image_partial_error', 'image_error'] } },
    order: [['last_sync_at', 'DESC']]
  })
  const daysSinceImageSync = lastImageSync
    ? (Date.now() - new Date(lastImageSync.last_sync_at).getTime()) / (1000 * 60 * 60 * 24)
    : Infinity

  if (daysSinceImageSync < IMAGE_SYNC_INTERVAL_DAYS) {
    console.log(`Skipping image download; last image sync was ${daysSinceImageSync.toFixed(1)} days ago.`)
    await sequelize.close()
    return { success: true, count: 0, skipped: true }
  }

  const startTime = Date.now()

  // Fetch all artworks that don't have image_data yet
  let artworks = await Artwork.findAll({
    attributes: ['smk_id', 'title'],
    where: {
      image_data: null
    },
    order: sequelize.literal('RAND()') // random order to avoid hotspots
  })

  console.log(`Found ${artworks.length} artworks without images.`)

  if (artworks.length === 0) {
    console.log('All artworks already have images. Nothing to do.')
    await SyncLog.create({
      last_sync_at: new Date(),
      status: 'image_success',
      records_fetched: 0,
      error_message: null
    })
    await sequelize.close()
    return { success: true, count: 0 }
  }

  const SMK_API_BASE = process.env.SMK_API_BASE || 'https://api.smk.dk/api/v1/art/search/'

  // Fetch thumbnail URLs from SMK API for these artworks
  const smkIds = artworks.map(a => a.smk_id)
  console.log(`Fetching thumbnail URLs from SMK API...`)

  // Query SMK API in chunks to get thumbnail URLs
  const artworkUrls = new Map() // smkId -> thumbnailUrl
  let hasMore = true
  let offset = 0

  while (hasMore && artworkUrls.size < smkIds.length) {
    const url = `${SMK_API_BASE}?keys=*&offset=${offset}&rows=1000`
    try {
      const response = await fetch(url)
      if (!response.ok) {
        console.warn(`  API returned ${response.status}, skipping...`)
        hasMore = false
        break
      }
      const data = await response.json()
      const items = data.items || []

      for (const item of items) {
        const smkId = item.object_number || (item.id ? `KMS${item.id}` : null)
        if (smkId && item.image_thumbnail) {
          artworkUrls.set(smkId, item.image_thumbnail)
        }
      }

      offset += 1000
      hasMore = items.length >= 1000
    } catch (err) {
      console.warn(`  Failed to fetch from SMK API: ${err.message}`)
      break
    }
  }

  // Build download queue
  const downloadQueue = artworks
    .filter(a => artworkUrls.has(a.smk_id))
    .map(a => ({ smkId: a.smk_id, url: artworkUrls.get(a.smk_id), title: a.title }))

  console.log(`Downloading ${downloadQueue.length} images with concurrency ${CONCURRENCY}...`)

  // Simple concurrency pool
  async function* chunks(arr, size) {
    for (let i = 0; i < arr.length; i += size) {
      yield arr.slice(i, i + size)
    }
  }

  let downloadedSoFar = 0
  let failedCount = 0
  const poolSize = Math.min(CONCURRENCY, downloadQueue.length)
  console.log(`  Starting ${poolSize} concurrent workers...`)

  for await (const chunk of chunks(downloadQueue, poolSize)) {
    await Promise.all(chunk.map(async ({ smkId, url, title }) => {
      let downloaded = false
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const imageBuffer = await downloadImage(url)
        if (imageBuffer && imageBuffer.length > 0) {
          const [updated] = await Artwork.update(
            { image_data: imageBuffer },
            { where: { smk_id: smkId, image_data: null } }
          )
          if (updated > 0) downloadedSoFar++
          downloaded = true
          break
        }
        if (attempt < MAX_RETRIES) await sleep(Math.pow(2, attempt) * 1000)
      }

      if (!downloaded) {
        failedCount++
        console.warn(`  Failed to download image for ${smkId} ("${title}") after ${MAX_RETRIES} attempts.`)
      }
    }))

    if (downloadedSoFar % 100 === 0 || downloadedSoFar === downloadQueue.length) {
      console.log(`  Downloaded ${downloadedSoFar}/${downloadQueue.length} images (${failedCount} failed)...`)
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)

  await SyncLog.create({
    last_sync_at: new Date(),
    status: failedCount > 0 ? 'image_partial_error' : 'image_success',
    records_fetched: downloadedSoFar,
    error_message: failedCount > 0 ? `${failedCount} images failed to download` : null
  })

  console.log(`\nImage download complete in ${elapsed}s`)
  console.log(`  Downloaded: ${downloadedSoFar}`)
  console.log(`  Failed: ${failedCount}`)

  return { success: failedCount === 0, count: downloadedSoFar }
}

// Run if called directly
const isDirectRun = process.argv[1]
  ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
  : false

if (isDirectRun) {
  downloadMissingImages()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Image download failed:', err.message)
      SyncLog.create({
        last_sync_at: new Date(),
        status: 'image_error',
        records_fetched: 0,
        error_message: err.message
      }).finally(() => process.exit(1))
    })
}

export { downloadMissingImages }

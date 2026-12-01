import { Router } from 'express'
import { authenticate } from '../middleware/auth.js'
import UserVisit from '../models/UserVisit.js'
import Artwork from '../models/Artwork.js'

const router = Router()

router.get('/me', authenticate, async (req, res) => {
  try {
    const visits = await UserVisit.findAll({
      where: { user_id: req.user.id },
      order: [['scanned_at', 'DESC']]
    })

    const latestRoom = visits.find(visit => visit.room_osm_id || visit.room_name)
    const latestArtwork = visits.find(visit => visit.artwork_smk_id)
    const visitedRooms = []
    const seen = new Set()

    for (const visit of visits) {
      if (!visit.room_osm_id && !visit.room_name) continue
      const key = visit.room_osm_id || visit.room_name
      if (key && !seen.has(key)) {
        seen.add(key)
        visitedRooms.push({
          room_osm_id: visit.room_osm_id,
          room_name: visit.room_name
        })
      }
    }

    res.json({
      currentRoom: latestRoom ? {
        room_osm_id: latestRoom.room_osm_id,
        room_name: latestRoom.room_name
      } : null,
      selectedArtworkId: latestArtwork?.artwork_smk_id || null,
      visitedRooms
    })
  } catch (err) {
    console.error('Failed to load visit state:', err.message)
    res.status(500).json({ error: 'Failed to load visit state.' })
  }
})

router.post('/', authenticate, async (req, res) => {
  try {
    const body = req.body ?? {}
    if (typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Invalid visit state.' })
    }

    const { room_osm_id, room_name, artwork_smk_id } = body
    if (
      [room_osm_id, room_name, artwork_smk_id]
        .some(value => value !== undefined && typeof value !== 'string')
    ) {
      return res.status(400).json({ error: 'Invalid visit state.' })
    }

    const visitState = {
      room_osm_id: room_osm_id?.trim() || null,
      room_name: room_name?.trim() || null,
      artwork_smk_id: artwork_smk_id?.trim() || null
    }

    if (
      (visitState.room_osm_id?.length || 0) > 100 ||
      (visitState.room_name?.length || 0) > 200 ||
      (visitState.artwork_smk_id?.length || 0) > 255
    ) {
      return res.status(400).json({ error: 'Visit state values are too long.' })
    }

    if (!visitState.room_osm_id && !visitState.room_name && !visitState.artwork_smk_id) {
      return res.status(400).json({ error: 'Provide a room or artwork.' })
    }

    if (visitState.artwork_smk_id) {
      const artwork = await Artwork.findByPk(visitState.artwork_smk_id)
      if (!artwork) return res.status(404).json({ error: 'Artwork not found.' })
    }

    await UserVisit.create({
      user_id: req.user.id,
      ...visitState
    })

    res.status(201).json({ message: 'Visit state saved.' })
  } catch (err) {
    console.error('Failed to save visit state:', err.message)
    res.status(500).json({ error: 'Failed to save visit state.' })
  }
})

export default router

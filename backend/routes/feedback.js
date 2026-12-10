import { Router } from 'express'
import { authenticate } from '../middleware/auth.js'
import Feedback from '../models/Feedback.js'

const router = Router()

function authenticateIfProvided(req, res, next) {
  if (!req.headers.authorization) return next()
  return authenticate(req, res, next)
}

router.post('/', authenticateIfProvided, async (req, res) => {
  try {
    const body = req.body ?? {}
    if (typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Invalid feedback.' })
    }

    const { age, gender, feedback_comment } = body
    if (
      (age !== undefined && age !== null && (!Number.isInteger(age) || age < 0)) ||
      (gender !== undefined && gender !== null && typeof gender !== 'string') ||
      typeof feedback_comment !== 'string' ||
      !feedback_comment.trim() ||
      feedback_comment.length > 5000
    ) {
      return res.status(400).json({ error: 'Provide a valid feedback comment and optional age and gender.' })
    }

    const normalizedGender = gender?.trim() || null
    if (normalizedGender?.length > 25) {
      return res.status(400).json({ error: 'Gender must be 25 characters or fewer.' })
    }

    await Feedback.create({
      age: age ?? null,
      gender: normalizedGender,
      feedback_comment: feedback_comment.trim(),
      user_id: req.user?.id ?? null
    })

    res.status(201).json({ message: 'Feedback submitted.' })
  } catch (err) {
    console.error('Error submitting feedback:', err.message)
    res.status(500).json({ error: 'Failed to submit feedback.' })
  }
})

export default router

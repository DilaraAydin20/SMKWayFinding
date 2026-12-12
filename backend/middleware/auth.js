import jwt from 'jsonwebtoken'
import User from '../models/User.js'

export function authenticate(req, res, next) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Access required. Provide a Bearer token.' })
  }
  try {
    req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET)
    next()
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' })
  }
}

export function authenticateAdmin(req, res, next) {
  if (
    process.env.NODE_ENV === 'development' &&
    process.env.ALLOW_LOCAL_ADMIN_SYNC === 'true'
  ) {
    return next()
  }

  return authenticate(req, res, () => requireAdmin(req, res, next))
}

export async function requireAdmin(req, res, next) {
  try {
    const user = await User.findByPk(req.user?.id, {
      attributes: ['role']
    })

    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' })
    }

    req.user.role = user.role
    next()
  } catch (err) {
    console.error('Admin authorization failed:', err.message)
    return res.status(500).json({ error: 'Failed to verify admin access.' })
  }
}

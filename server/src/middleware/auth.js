const jwt = require('jsonwebtoken');
const db = require('../db');

/**
 * Authenticates incoming requests using a Bearer JWT in the Authorization header.
 * Populates req.user with { id, userId, email, role, firstName, lastName }.
 */
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Access token required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('JWT_SECRET environment variable is not configured');
    return res.status(500).json({ error: 'Authentication configuration error' });
  }

  try {
    const decoded = jwt.verify(token, secret);
    if (!decoded || typeof decoded !== 'object') {
      return res.status(401).json({ error: 'Invalid token payload' });
    }

    const currentUser = await db.prepare('SELECT id, user_id, email, role, first_name, last_name, is_active FROM users WHERE id = ?').get(decoded.id);
    if (!currentUser || !currentUser.is_active) {
      return res.status(401).json({ error: 'Account is unavailable' });
    }

    req.user = {
      id: currentUser.id,
      userId: currentUser.user_id,
      email: currentUser.email,
      role: currentUser.role,
      firstName: currentUser.first_name,
      lastName: currentUser.last_name,
    };

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/**
 * Authorizes requests only if req.user.role matches one of the allowed roles.
 * @param {...string} roles - Allowed user roles
 */
function authorizeRoles(...roles) {
  const allowedRoles = roles.flat();

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied: insufficient permissions' });
    }

    return next();
  };
}

/**
 * Ensures a student can only access their own resources by matching
 * req.params.studentId against req.user.id.
 */
function authorizeStudent(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (req.user.role === 'student') {
    const { studentId } = req.params;
    if (studentId === undefined || req.user.id === undefined || String(studentId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Access denied: students can only access their own data' });
    }
  }

  return next();
}

module.exports = {
  authenticateToken,
  authorizeRoles,
  authorizeStudent,
};

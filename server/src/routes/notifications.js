const express = require('express');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken);

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Parse a route parameter as a strictly positive integer.
 */
function parsePositiveId(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Parse an optional boolean-like query parameter into 0, 1, or null.
 * Returns undefined when the value is invalid.
 */
function parseIsReadFilter(value) {
  if (value === undefined || value === '') {
    return null;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '1' || normalized === 'true') {
    return 1;
  }
  if (normalized === '0' || normalized === 'false') {
    return 0;
  }
  return undefined;
}

/**
 * Fetch a notification by ID and verify it belongs to the given user.
 */
async function getOwnedNotification(notificationId, userId) {
  const notification = await db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(notificationId);

  if (!notification) {
    return { status: 404, error: 'Notification not found' };
  }
  if (notification.user_id !== userId) {
    return { status: 403, error: 'You do not have permission to access this notification' };
  }
  return { notification };
}

/**
 * GET /
 * List notifications for the authenticated user with optional filtering and pagination.
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const isReadFilter = parseIsReadFilter(req.query.is_read);

    if (isReadFilter === undefined) {
      return res.status(400).json({
        error: 'Invalid is_read query parameter. Expected 0, 1, true, or false.',
      });
    }

    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = Number.isInteger(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

    const parsedOffset = parseInt(req.query.offset, 10);
    const offset = Number.isInteger(parsedOffset) && parsedOffset >= 0
      ? parsedOffset
      : 0;

    const conditions = ['user_id = ?'];
    const params = [userId];

    if (isReadFilter !== null) {
      conditions.push('is_read = ?');
      params.push(isReadFilter);
    }

    const whereClause = conditions.join(' AND ');

    const countRow = await db
      .prepare(`SELECT COUNT(*) AS total FROM notifications WHERE ${whereClause}`)
      .get(...params);

    const notifications = await db
      .prepare(
        `SELECT * FROM notifications
         WHERE ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return res.json({
      notifications,
      total: countRow.total,
      limit,
      offset,
    });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    return res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

/**
 * GET /unread-count
 * Get the count of unread notifications for the authenticated user.
 */
router.get('/unread-count', async (req, res) => {
  try {
    const row = await db
      .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user.id);

    return res.json({
      unread_count: row.count,
      count: row.count,
    });
  } catch (err) {
    console.error('Error fetching unread notification count:', err);
    return res.status(500).json({ error: 'Failed to fetch unread notification count' });
  }
});

/**
 * PUT /mark-all-read
 * Mark all notifications for the authenticated user as read.
 */
router.put('/mark-all-read', async (req, res) => {
  try {
    const result = await db
      .prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
      .run(req.user.id);

    return res.json({
      message: 'All notifications marked as read',
      updated_count: result.changes,
    });
  } catch (err) {
    console.error('Error marking all notifications as read:', err);
    return res.status(500).json({ error: 'Failed to mark all notifications as read' });
  }
});

/**
 * PUT /:id/read
 * Mark a specific notification as read after verifying ownership.
 */
router.put('/:id/read', async (req, res) => {
  try {
    const notificationId = parsePositiveId(req.params.id);
    if (!notificationId) {
      return res.status(400).json({ error: 'Invalid notification ID' });
    }

    const { status, error } = await getOwnedNotification(notificationId, req.user.id);
    if (error) {
      return res.status(status).json({ error });
    }

    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
      .run(notificationId, req.user.id);

    const updated = await db
      .prepare('SELECT * FROM notifications WHERE id = ?')
      .get(notificationId);

    return res.json({
      message: 'Notification marked as read',
      notification: updated,
    });
  } catch (err) {
    console.error('Error marking notification as read:', err);
    return res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

/**
 * DELETE /:id
 * Delete a specific notification after verifying ownership.
 */
router.delete('/:id', async (req, res) => {
  try {
    const notificationId = parsePositiveId(req.params.id);
    if (!notificationId) {
      return res.status(400).json({ error: 'Invalid notification ID' });
    }

    const { status, error } = await getOwnedNotification(notificationId, req.user.id);
    if (error) {
      return res.status(status).json({ error });
    }

    await db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')
      .run(notificationId, req.user.id);

    return res.json({
      message: 'Notification deleted successfully',
    });
  } catch (err) {
    console.error('Error deleting notification:', err);
    return res.status(500).json({ error: 'Failed to delete notification' });
  }
});

module.exports = router;

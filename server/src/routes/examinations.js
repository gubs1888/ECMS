const express = require('express');
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

const VALID_EXAM_STATUSES = [
  'draft',
  'registration_open',
  'registration_closed',
  'ongoing',
  'completed',
  'results_published',
];

const STUDENT_VISIBLE_STATUSES = [
  'registration_open',
  'ongoing',
  'completed',
  'results_published',
];

/**
 * Parse a value into a positive integer, or return null if invalid.
 */
function parsePositiveInt(value) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    return null;
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

/**
 * Normalize optional nullable field values (undefined stays undefined, '' becomes null).
 */
function normalizeNullable(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return value;
}

/**
 * Validate YYYY-MM-DD date string and calendar validity.
 */
function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validate time string (HH:MM, HH:MM:SS, or 12-hour with AM/PM).
 */
function isValidTimeString(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?(\s?[APap][Mm])?$/.test(trimmed);
}

/**
 * Parse a non-negative or positive finite number.
 */
function parseNumber(value) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return null;
  }
  return num;
}

/**
 * Record an audit log entry without failing the request on log errors.
 */
async function logAudit(req, action, entityType, entityId, details) {
  try {
    const userId = req.user ? (req.user.id ?? req.user.userId ?? null) : null;
    const ipAddress = req.ip || req.connection?.remoteAddress || null;
    await db.prepare(`
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      action,
      entityType,
      entityId,
      details ? JSON.stringify(details) : null,
      ipAddress
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

/**
 * Fetch a single active examination with joined metadata.
 */
async function fetchExaminationById(examId) {
  return await db.prepare(`
    SELECT
      e.*,
      et.name AS examination_type_name,
      et.description AS examination_type_description,
      s.name AS academic_session_name,
      s.start_date AS academic_session_start_date,
      s.end_date AS academic_session_end_date,
      s.is_current AS academic_session_is_current,
      sem.name AS semester_name,
      sem.number AS semester_number,
      d.name AS department_name,
      d.code AS department_code,
      (SELECT COUNT(*) FROM examination_courses ec WHERE ec.examination_id = e.id) AS course_count
    FROM examinations e
    LEFT JOIN examination_types et ON e.examination_type_id = et.id
    LEFT JOIN academic_sessions s ON e.academic_session_id = s.id
    LEFT JOIN semesters sem ON e.semester_id = sem.id
    LEFT JOIN departments d ON e.department_id = d.id
    WHERE e.id = ? AND e.is_active = 1
  `).get(examId);
}

/**
 * Fetch all courses scheduled for an examination.
 */
async function fetchExaminationCourses(examId) {
  return await db.prepare(`
    SELECT
      ec.id,
      ec.examination_id,
      ec.course_id,
      ec.exam_date,
      ec.exam_time,
      ec.duration_minutes,
      ec.hall_id,
      COALESCE(ec.max_marks, c.max_marks) AS max_marks,
      COALESCE(ec.passing_marks, c.passing_marks) AS passing_marks,
      ec.max_marks AS custom_max_marks,
      ec.passing_marks AS custom_passing_marks,
      ec.created_at,
      c.code AS course_code,
      c.name AS course_name,
      c.credits,
      c.semester_number,
      c.department_id AS course_department_id,
      d.name AS course_department_name,
      d.code AS course_department_code,
      h.name AS hall_name,
      h.code AS hall_code,
      h.building AS hall_building,
      h.floor AS hall_floor,
      h.capacity AS hall_capacity
    FROM examination_courses ec
    INNER JOIN courses c ON ec.course_id = c.id
    LEFT JOIN departments d ON c.department_id = d.id
    LEFT JOIN halls h ON ec.hall_id = h.id
    WHERE ec.examination_id = ?
    ORDER BY
      CASE WHEN ec.exam_date IS NULL THEN 1 ELSE 0 END,
      ec.exam_date ASC,
      CASE WHEN ec.exam_time IS NULL THEN 1 ELSE 0 END,
      ec.exam_time ASC,
      c.code ASC
  `).all(examId);
}

/**
 * Fetch a single examination-course record with joined details.
 */
async function fetchExaminationCourse(examId, courseId) {
  return await db.prepare(`
    SELECT
      ec.id,
      ec.examination_id,
      ec.course_id,
      ec.exam_date,
      ec.exam_time,
      ec.duration_minutes,
      ec.hall_id,
      COALESCE(ec.max_marks, c.max_marks) AS max_marks,
      COALESCE(ec.passing_marks, c.passing_marks) AS passing_marks,
      ec.max_marks AS custom_max_marks,
      ec.passing_marks AS custom_passing_marks,
      ec.created_at,
      c.code AS course_code,
      c.name AS course_name,
      c.credits,
      c.semester_number,
      c.department_id AS course_department_id,
      d.name AS course_department_name,
      d.code AS course_department_code,
      h.name AS hall_name,
      h.code AS hall_code,
      h.building AS hall_building,
      h.floor AS hall_floor,
      h.capacity AS hall_capacity
    FROM examination_courses ec
    INNER JOIN courses c ON ec.course_id = c.id
    LEFT JOIN departments d ON c.department_id = d.id
    LEFT JOIN halls h ON ec.hall_id = h.id
    WHERE ec.examination_id = ? AND ec.course_id = ?
  `).get(examId, courseId);
}

// All examination routes require authentication
router.use(authenticateToken);

// =====================================================
// EXAMINATIONS ROUTES
// =====================================================

/**
 * GET / - List examinations (role-filtered with optional query filters)
 */
router.get('/', async (req, res) => {
  try {
    const { status, session_id, department_id } = req.query;
    const role = req.user.role;
    const userId = req.user.id ?? req.user.userId;

    const conditions = ['e.is_active = 1'];
    const params = [];

    if (role === 'admin') {
      // Admin sees all active examinations
    } else if (role === 'faculty') {
      if (!userId) {
        return res.status(401).json({ error: 'Invalid user token' });
      }
      conditions.push(`
        EXISTS (
          SELECT 1
          FROM examination_courses ec
          INNER JOIN course_faculty cf ON ec.course_id = cf.course_id
          WHERE ec.examination_id = e.id
            AND cf.faculty_id = ?
            AND cf.academic_session_id = e.academic_session_id
        )
      `);
      params.push(userId);
    } else if (role === 'student') {
      const placeholders = STUDENT_VISIBLE_STATUSES.map(() => '?').join(', ');
      conditions.push(`e.status IN (${placeholders})`);
      params.push(...STUDENT_VISIBLE_STATUSES);
    } else {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (status !== undefined && status !== '') {
      if (!VALID_EXAM_STATUSES.includes(status)) {
        return res.status(400).json({
          error: `Invalid status filter. Must be one of: ${VALID_EXAM_STATUSES.join(', ')}`,
        });
      }
      conditions.push('e.status = ?');
      params.push(status);
    }

    if (session_id !== undefined && session_id !== '') {
      const parsedSessionId = parsePositiveInt(session_id);
      if (!parsedSessionId) {
        return res.status(400).json({ error: 'Invalid session_id filter' });
      }
      conditions.push('e.academic_session_id = ?');
      params.push(parsedSessionId);
    }

    if (department_id !== undefined && department_id !== '') {
      const parsedDeptId = parsePositiveInt(department_id);
      if (!parsedDeptId) {
        return res.status(400).json({ error: 'Invalid department_id filter' });
      }
      conditions.push('e.department_id = ?');
      params.push(parsedDeptId);
    }

    const query = `
      SELECT
        e.*,
        et.name AS examination_type_name,
        s.name AS academic_session_name,
        s.start_date AS academic_session_start_date,
        s.end_date AS academic_session_end_date,
        s.is_current AS academic_session_is_current,
        sem.name AS semester_name,
        sem.number AS semester_number,
        d.name AS department_name,
        d.code AS department_code,
        (SELECT COUNT(*) FROM examination_courses ec WHERE ec.examination_id = e.id) AS course_count
      FROM examinations e
      LEFT JOIN examination_types et ON e.examination_type_id = et.id
      LEFT JOIN academic_sessions s ON e.academic_session_id = s.id
      LEFT JOIN semesters sem ON e.semester_id = sem.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY e.start_date DESC, e.created_at DESC, e.id DESC
    `;

    const examinations = await db.prepare(query).all(...params);
    return res.json({ examinations });
  } catch (err) {
    console.error('Error listing examinations:', err);
    return res.status(500).json({ error: 'Failed to retrieve examinations' });
  }
});

/**
 * GET /:id - Get single examination with its courses (JOIN examination_courses, courses, halls)
 */
router.get('/:id', async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.id);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const examination = await fetchExaminationById(examId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const courses = await fetchExaminationCourses(examId);
    return res.json({
      examination: {
        ...examination,
        courses,
      },
    });
  } catch (err) {
    console.error('Error fetching examination:', err);
    return res.status(500).json({ error: 'Failed to retrieve examination' });
  }
});

/**
 * POST / - Admin only. Create examination
 */
router.post('/', authorizeRoles('admin'), async (req, res) => {
  try {
    const {
      name,
      examination_type_id,
      academic_session_id,
      semester_id,
      department_id,
      start_date,
      end_date,
      registration_start_date,
      registration_end_date,
      status,
    } = req.body;

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Examination name is required' });
    }
    const trimmedName = name.trim();

    const parsedSessionId = parsePositiveInt(academic_session_id);
    if (!parsedSessionId) {
      return res.status(400).json({ error: 'Valid academic_session_id is required' });
    }
    const session = await db.prepare('SELECT id FROM academic_sessions WHERE id = ? AND is_active = 1').get(parsedSessionId);
    if (!session) {
      return res.status(400).json({ error: 'Academic session not found or inactive' });
    }

    let parsedTypeId = null;
    if (examination_type_id !== undefined && examination_type_id !== null && examination_type_id !== '') {
      parsedTypeId = parsePositiveInt(examination_type_id);
      if (!parsedTypeId) {
        return res.status(400).json({ error: 'Invalid examination_type_id' });
      }
      const examType = await db.prepare('SELECT id FROM examination_types WHERE id = ? AND is_active = 1').get(parsedTypeId);
      if (!examType) {
        return res.status(400).json({ error: 'Examination type not found or inactive' });
      }
    }

    let parsedSemesterId = null;
    if (semester_id !== undefined && semester_id !== null && semester_id !== '') {
      parsedSemesterId = parsePositiveInt(semester_id);
      if (!parsedSemesterId) {
        return res.status(400).json({ error: 'Invalid semester_id' });
      }
      const semester = await db.prepare('SELECT id, academic_session_id FROM semesters WHERE id = ? AND is_active = 1').get(parsedSemesterId);
      if (!semester) {
        return res.status(400).json({ error: 'Semester not found or inactive' });
      }
      if (semester.academic_session_id !== parsedSessionId) {
        return res.status(400).json({ error: 'Semester does not belong to the selected academic session' });
      }
    }

    let parsedDeptId = null;
    if (department_id !== undefined && department_id !== null && department_id !== '') {
      parsedDeptId = parsePositiveInt(department_id);
      if (!parsedDeptId) {
        return res.status(400).json({ error: 'Invalid department_id' });
      }
      const department = await db.prepare('SELECT id FROM departments WHERE id = ? AND is_active = 1').get(parsedDeptId);
      if (!department) {
        return res.status(400).json({ error: 'Department not found or inactive' });
      }
    }

    const examStatus = status !== undefined && status !== '' ? status : 'draft';
    if (!VALID_EXAM_STATUSES.includes(examStatus)) {
      return res.status(400).json({
        error: `Invalid status. Must be one of: ${VALID_EXAM_STATUSES.join(', ')}`,
      });
    }

    const normStartDate = normalizeNullable(start_date) ?? null;
    const normEndDate = normalizeNullable(end_date) ?? null;
    const normRegStart = normalizeNullable(registration_start_date) ?? null;
    const normRegEnd = normalizeNullable(registration_end_date) ?? null;

    if (normStartDate !== null && !isValidDateString(normStartDate)) {
      return res.status(400).json({ error: 'Invalid start_date format. Expected YYYY-MM-DD' });
    }
    if (normEndDate !== null && !isValidDateString(normEndDate)) {
      return res.status(400).json({ error: 'Invalid end_date format. Expected YYYY-MM-DD' });
    }
    if (normStartDate && normEndDate && normStartDate > normEndDate) {
      return res.status(400).json({ error: 'start_date cannot be after end_date' });
    }

    if (normRegStart !== null && !isValidDateString(normRegStart)) {
      return res.status(400).json({ error: 'Invalid registration_start_date format. Expected YYYY-MM-DD' });
    }
    if (normRegEnd !== null && !isValidDateString(normRegEnd)) {
      return res.status(400).json({ error: 'Invalid registration_end_date format. Expected YYYY-MM-DD' });
    }
    if (normRegStart && normRegEnd && normRegStart > normRegEnd) {
      return res.status(400).json({ error: 'registration_start_date cannot be after registration_end_date' });
    }

    const result = await db.prepare(`
      INSERT INTO examinations (
        name,
        examination_type_id,
        academic_session_id,
        semester_id,
        department_id,
        start_date,
        end_date,
        registration_start_date,
        registration_end_date,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).run(
      trimmedName,
      parsedTypeId,
      parsedSessionId,
      parsedSemesterId,
      parsedDeptId,
      normStartDate,
      normEndDate,
      normRegStart,
      normRegEnd,
      examStatus
    );

    const created = await fetchExaminationById(result.insertedId);
    await logAudit(req, 'CREATE_EXAMINATION', 'examination', result.insertedId, { name: trimmedName, status: examStatus });

    return res.status(201).json({
      message: 'Examination created successfully',
      examination: created,
    });
  } catch (err) {
    console.error('Error creating examination:', err);
    return res.status(500).json({ error: 'Failed to create examination' });
  }
});

/**
 * PUT /:id - Admin only. Update examination
 */
router.put('/:id', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.id);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const existing = await db.prepare('SELECT * FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!existing) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const has = (field) => Object.prototype.hasOwnProperty.call(req.body, field);

    let nextName = existing.name;
    if (has('name')) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
        return res.status(400).json({ error: 'Examination name cannot be empty' });
      }
      nextName = req.body.name.trim();
    }

    let nextSessionId = existing.academic_session_id;
    if (has('academic_session_id')) {
      const parsedSessionId = parsePositiveInt(req.body.academic_session_id);
      if (!parsedSessionId) {
        return res.status(400).json({ error: 'Invalid academic_session_id' });
      }
      const session = await db.prepare('SELECT id FROM academic_sessions WHERE id = ? AND is_active = 1').get(parsedSessionId);
      if (!session) {
        return res.status(400).json({ error: 'Academic session not found or inactive' });
      }
      nextSessionId = parsedSessionId;
    }

    let nextTypeId = existing.examination_type_id;
    if (has('examination_type_id')) {
      const raw = normalizeNullable(req.body.examination_type_id);
      if (raw === null) {
        nextTypeId = null;
      } else {
        const parsedTypeId = parsePositiveInt(raw);
        if (!parsedTypeId) {
          return res.status(400).json({ error: 'Invalid examination_type_id' });
        }
        const examType = await db.prepare('SELECT id FROM examination_types WHERE id = ? AND is_active = 1').get(parsedTypeId);
        if (!examType) {
          return res.status(400).json({ error: 'Examination type not found or inactive' });
        }
        nextTypeId = parsedTypeId;
      }
    }

    let nextSemesterId = existing.semester_id;
    if (has('semester_id')) {
      const raw = normalizeNullable(req.body.semester_id);
      if (raw === null) {
        nextSemesterId = null;
      } else {
        const parsedSemesterId = parsePositiveInt(raw);
        if (!parsedSemesterId) {
          return res.status(400).json({ error: 'Invalid semester_id' });
        }
        nextSemesterId = parsedSemesterId;
      }
    }

    if (nextSemesterId !== null) {
      const semester = await db.prepare('SELECT id, academic_session_id FROM semesters WHERE id = ? AND is_active = 1').get(nextSemesterId);
      if (!semester) {
        return res.status(400).json({ error: 'Semester not found or inactive' });
      }
      if (semester.academic_session_id !== nextSessionId) {
        return res.status(400).json({ error: 'Semester does not belong to the selected academic session' });
      }
    }

    let nextDeptId = existing.department_id;
    if (has('department_id')) {
      const raw = normalizeNullable(req.body.department_id);
      if (raw === null) {
        nextDeptId = null;
      } else {
        const parsedDeptId = parsePositiveInt(raw);
        if (!parsedDeptId) {
          return res.status(400).json({ error: 'Invalid department_id' });
        }
        const department = await db.prepare('SELECT id FROM departments WHERE id = ? AND is_active = 1').get(parsedDeptId);
        if (!department) {
          return res.status(400).json({ error: 'Department not found or inactive' });
        }
        nextDeptId = parsedDeptId;
      }
    }

    let nextStatus = existing.status;
    if (has('status')) {
      if (!VALID_EXAM_STATUSES.includes(req.body.status)) {
        return res.status(400).json({
          error: `Invalid status. Must be one of: ${VALID_EXAM_STATUSES.join(', ')}`,
        });
      }
      nextStatus = req.body.status;
    }

    const nextStartDate = has('start_date') ? normalizeNullable(req.body.start_date) : existing.start_date;
    const nextEndDate = has('end_date') ? normalizeNullable(req.body.end_date) : existing.end_date;
    const nextRegStart = has('registration_start_date')
      ? normalizeNullable(req.body.registration_start_date)
      : existing.registration_start_date;
    const nextRegEnd = has('registration_end_date')
      ? normalizeNullable(req.body.registration_end_date)
      : existing.registration_end_date;

    if (nextStartDate !== null && !isValidDateString(nextStartDate)) {
      return res.status(400).json({ error: 'Invalid start_date format. Expected YYYY-MM-DD' });
    }
    if (nextEndDate !== null && !isValidDateString(nextEndDate)) {
      return res.status(400).json({ error: 'Invalid end_date format. Expected YYYY-MM-DD' });
    }
    if (nextStartDate && nextEndDate && nextStartDate > nextEndDate) {
      return res.status(400).json({ error: 'start_date cannot be after end_date' });
    }

    if (nextRegStart !== null && !isValidDateString(nextRegStart)) {
      return res.status(400).json({ error: 'Invalid registration_start_date format. Expected YYYY-MM-DD' });
    }
    if (nextRegEnd !== null && !isValidDateString(nextRegEnd)) {
      return res.status(400).json({ error: 'Invalid registration_end_date format. Expected YYYY-MM-DD' });
    }
    if (nextRegStart && nextRegEnd && nextRegStart > nextRegEnd) {
      return res.status(400).json({ error: 'registration_start_date cannot be after registration_end_date' });
    }

    await db.prepare(`
      UPDATE examinations
      SET
        name = ?,
        examination_type_id = ?,
        academic_session_id = ?,
        semester_id = ?,
        department_id = ?,
        start_date = ?,
        end_date = ?,
        registration_start_date = ?,
        registration_end_date = ?,
        status = ?,
        updated_at = ecms_timestamp()
      WHERE id = ?
    `).run(
      nextName,
      nextTypeId,
      nextSessionId,
      nextSemesterId,
      nextDeptId,
      nextStartDate,
      nextEndDate,
      nextRegStart,
      nextRegEnd,
      nextStatus,
      examId
    );

    const updated = await fetchExaminationById(examId);
    await logAudit(req, 'UPDATE_EXAMINATION', 'examination', examId, { name: nextName, status: nextStatus });

    return res.json({
      message: 'Examination updated successfully',
      examination: updated,
    });
  } catch (err) {
    console.error('Error updating examination:', err);
    return res.status(500).json({ error: 'Failed to update examination' });
  }
});

/**
 * DELETE /:id - Admin only. Soft delete
 */
router.delete('/:id', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.id);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const existing = await db.prepare('SELECT id, name FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!existing) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    await db.prepare(`
      UPDATE examinations
      SET is_active = 0, updated_at = ecms_timestamp()
      WHERE id = ?
    `).run(examId);

    await logAudit(req, 'DELETE_EXAMINATION', 'examination', examId, { name: existing.name });

    return res.json({
      message: 'Examination deleted successfully',
      id: examId,
    });
  } catch (err) {
    console.error('Error deleting examination:', err);
    return res.status(500).json({ error: 'Failed to delete examination' });
  }
});

/**
 * PUT /:id/status - Admin only. Update examination status
 */
router.put('/:id/status', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.id);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const { status } = req.body;
    if (!status || !VALID_EXAM_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Must be one of: ${VALID_EXAM_STATUSES.join(', ')}`,
      });
    }

    const existing = await db.prepare('SELECT id, status FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!existing) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    await db.prepare(`
      UPDATE examinations
      SET status = ?, updated_at = ecms_timestamp()
      WHERE id = ?
    `).run(status, examId);

    const updated = await fetchExaminationById(examId);
    await logAudit(req, 'UPDATE_EXAMINATION_STATUS', 'examination', examId, {
      previous_status: existing.status,
      new_status: status,
    });

    return res.json({
      message: 'Examination status updated successfully',
      examination: updated,
    });
  } catch (err) {
    console.error('Error updating examination status:', err);
    return res.status(500).json({ error: 'Failed to update examination status' });
  }
});

// =====================================================
// EXAMINATION COURSES ROUTES (admin only)
// =====================================================

/**
 * GET /:examId/courses - Admin only. List courses for an exam with schedule info
 */
router.get('/:examId/courses', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const courses = await fetchExaminationCourses(examId);
    return res.json({ courses });
  } catch (err) {
    console.error('Error listing examination courses:', err);
    return res.status(500).json({ error: 'Failed to retrieve examination courses' });
  }
});

/**
 * POST /:examId/courses - Admin only. Add course to exam
 */
router.post('/:examId/courses', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const {
      course_id,
      exam_date,
      exam_time,
      duration_minutes,
      hall_id,
      max_marks,
      passing_marks,
    } = req.body;

    const parsedCourseId = parsePositiveInt(course_id);
    if (!parsedCourseId) {
      return res.status(400).json({ error: 'Valid course_id is required' });
    }

    const course = await db.prepare('SELECT id, max_marks, passing_marks FROM courses WHERE id = ? AND is_active = 1').get(parsedCourseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found or inactive' });
    }

    const duplicate = await db.prepare(
      'SELECT id FROM examination_courses WHERE examination_id = ? AND course_id = ?'
    ).get(examId, parsedCourseId);
    if (duplicate) {
      return res.status(409).json({ error: 'Course is already added to this examination' });
    }

    const normDate = normalizeNullable(exam_date) ?? null;
    if (normDate !== null && !isValidDateString(normDate)) {
      return res.status(400).json({ error: 'Invalid exam_date format. Expected YYYY-MM-DD' });
    }

    const normTime = normalizeNullable(exam_time) ?? null;
    if (normTime !== null && !isValidTimeString(normTime)) {
      return res.status(400).json({ error: 'Invalid exam_time format' });
    }

    let parsedDuration = 180;
    if (duration_minutes !== undefined && duration_minutes !== null && duration_minutes !== '') {
      parsedDuration = parsePositiveInt(duration_minutes);
      if (!parsedDuration || parsedDuration > 1440) {
        return res.status(400).json({ error: 'duration_minutes must be an integer between 1 and 1440' });
      }
    }

    let parsedHallId = null;
    if (hall_id !== undefined && hall_id !== null && hall_id !== '') {
      parsedHallId = parsePositiveInt(hall_id);
      if (!parsedHallId) {
        return res.status(400).json({ error: 'Invalid hall_id' });
      }
      const hall = await db.prepare('SELECT id FROM halls WHERE id = ? AND is_active = 1').get(parsedHallId);
      if (!hall) {
        return res.status(400).json({ error: 'Hall not found or inactive' });
      }
    }

    let parsedMaxMarks = course.max_marks ?? null;
    if (max_marks !== undefined && max_marks !== null && max_marks !== '') {
      parsedMaxMarks = parseNumber(max_marks);
      if (parsedMaxMarks === null || parsedMaxMarks <= 0) {
        return res.status(400).json({ error: 'max_marks must be a positive number' });
      }
    }

    let parsedPassingMarks = course.passing_marks ?? null;
    if (passing_marks !== undefined && passing_marks !== null && passing_marks !== '') {
      parsedPassingMarks = parseNumber(passing_marks);
      if (parsedPassingMarks === null || parsedPassingMarks < 0) {
        return res.status(400).json({ error: 'passing_marks must be a non-negative number' });
      }
    }

    if (parsedMaxMarks !== null && parsedPassingMarks !== null && parsedPassingMarks > parsedMaxMarks) {
      return res.status(400).json({ error: 'passing_marks cannot exceed max_marks' });
    }

    await db.prepare(`
      INSERT INTO examination_courses (
        examination_id,
        course_id,
        exam_date,
        exam_time,
        duration_minutes,
        hall_id,
        max_marks,
        passing_marks
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      examId,
      parsedCourseId,
      normDate,
      normTime ? normTime.trim() : null,
      parsedDuration,
      parsedHallId,
      parsedMaxMarks,
      parsedPassingMarks
    );

    const created = await fetchExaminationCourse(examId, parsedCourseId);
    await logAudit(req, 'ADD_EXAM_COURSE', 'examination_course', created.id, {
      examination_id: examId,
      course_id: parsedCourseId,
    });

    return res.status(201).json({
      message: 'Course added to examination successfully',
      course: created,
    });
  } catch (err) {
    console.error('Error adding course to examination:', err);
    return res.status(500).json({ error: 'Failed to add course to examination' });
  }
});

/**
 * PUT /:examId/courses/:courseId - Admin only. Update exam-course schedule
 */
router.put('/:examId/courses/:courseId', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    const courseId = parsePositiveInt(req.params.courseId);
    if (!examId || !courseId) {
      return res.status(400).json({ error: 'Invalid examination ID or course ID' });
    }

    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const existing = await db.prepare(`
      SELECT ec.*, c.max_marks AS course_max_marks, c.passing_marks AS course_passing_marks
      FROM examination_courses ec
      INNER JOIN courses c ON ec.course_id = c.id
      WHERE ec.examination_id = ? AND ec.course_id = ?
    `).get(examId, courseId);

    if (!existing) {
      return res.status(404).json({ error: 'Course is not scheduled in this examination' });
    }

    const has = (field) => Object.prototype.hasOwnProperty.call(req.body, field);

    const nextDate = has('exam_date') ? normalizeNullable(req.body.exam_date) : existing.exam_date;
    if (nextDate !== null && !isValidDateString(nextDate)) {
      return res.status(400).json({ error: 'Invalid exam_date format. Expected YYYY-MM-DD' });
    }

    let nextTime = existing.exam_time;
    if (has('exam_time')) {
      const rawTime = normalizeNullable(req.body.exam_time);
      if (rawTime === null) {
        nextTime = null;
      } else {
        if (!isValidTimeString(rawTime)) {
          return res.status(400).json({ error: 'Invalid exam_time format' });
        }
        nextTime = rawTime.trim();
      }
    }

    let nextDuration = existing.duration_minutes;
    if (has('duration_minutes')) {
      const parsedDuration = parsePositiveInt(req.body.duration_minutes);
      if (!parsedDuration || parsedDuration > 1440) {
        return res.status(400).json({ error: 'duration_minutes must be an integer between 1 and 1440' });
      }
      nextDuration = parsedDuration;
    }

    let nextHallId = existing.hall_id;
    if (has('hall_id')) {
      const rawHall = normalizeNullable(req.body.hall_id);
      if (rawHall === null) {
        nextHallId = null;
      } else {
        const parsedHallId = parsePositiveInt(rawHall);
        if (!parsedHallId) {
          return res.status(400).json({ error: 'Invalid hall_id' });
        }
        const hall = await db.prepare('SELECT id FROM halls WHERE id = ? AND is_active = 1').get(parsedHallId);
        if (!hall) {
          return res.status(400).json({ error: 'Hall not found or inactive' });
        }
        nextHallId = parsedHallId;
      }
    }

    let nextMaxMarks = existing.max_marks;
    if (has('max_marks')) {
      const rawMax = normalizeNullable(req.body.max_marks);
      if (rawMax === null) {
        nextMaxMarks = null;
      } else {
        const parsedMax = parseNumber(rawMax);
        if (parsedMax === null || parsedMax <= 0) {
          return res.status(400).json({ error: 'max_marks must be a positive number' });
        }
        nextMaxMarks = parsedMax;
      }
    }

    let nextPassingMarks = existing.passing_marks;
    if (has('passing_marks')) {
      const rawPass = normalizeNullable(req.body.passing_marks);
      if (rawPass === null) {
        nextPassingMarks = null;
      } else {
        const parsedPass = parseNumber(rawPass);
        if (parsedPass === null || parsedPass < 0) {
          return res.status(400).json({ error: 'passing_marks must be a non-negative number' });
        }
        nextPassingMarks = parsedPass;
      }
    }

    const effectiveMax = nextMaxMarks ?? existing.course_max_marks;
    const effectivePass = nextPassingMarks ?? existing.course_passing_marks;
    if (effectiveMax !== null && effectivePass !== null && effectivePass > effectiveMax) {
      return res.status(400).json({ error: 'passing_marks cannot exceed max_marks' });
    }

    await db.prepare(`
      UPDATE examination_courses
      SET
        exam_date = ?,
        exam_time = ?,
        duration_minutes = ?,
        hall_id = ?,
        max_marks = ?,
        passing_marks = ?
      WHERE examination_id = ? AND course_id = ?
    `).run(
      nextDate,
      nextTime,
      nextDuration,
      nextHallId,
      nextMaxMarks,
      nextPassingMarks,
      examId,
      courseId
    );

    const updated = await fetchExaminationCourse(examId, courseId);
    await logAudit(req, 'UPDATE_EXAM_COURSE', 'examination_course', existing.id, {
      examination_id: examId,
      course_id: courseId,
    });

    return res.json({
      message: 'Examination course schedule updated successfully',
      course: updated,
    });
  } catch (err) {
    console.error('Error updating examination course:', err);
    return res.status(500).json({ error: 'Failed to update examination course' });
  }
});

/**
 * DELETE /:examId/courses/:courseId - Admin only. Remove course from exam
 */
router.delete('/:examId/courses/:courseId', authorizeRoles('admin'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    const courseId = parsePositiveInt(req.params.courseId);
    if (!examId || !courseId) {
      return res.status(400).json({ error: 'Invalid examination ID or course ID' });
    }

    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ? AND is_active = 1').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const existing = await db.prepare(
      'SELECT id FROM examination_courses WHERE examination_id = ? AND course_id = ?'
    ).get(examId, courseId);

    if (!existing) {
      return res.status(404).json({ error: 'Course is not scheduled in this examination' });
    }

    await db.prepare('DELETE FROM examination_courses WHERE examination_id = ? AND course_id = ?').run(examId, courseId);

    await logAudit(req, 'REMOVE_EXAM_COURSE', 'examination_course', existing.id, {
      examination_id: examId,
      course_id: courseId,
    });

    return res.json({
      message: 'Course removed from examination successfully',
    });
  } catch (err) {
    console.error('Error removing course from examination:', err);
    return res.status(500).json({ error: 'Failed to remove course from examination' });
  }
});

// =====================================================
// EXAMINATION TIMETABLE ROUTE
// =====================================================

/**
 * GET /:examId/timetable - Public (authenticated)
 * Returns the timetable for an exam with course names, dates, times, hall info
 */
router.get('/:examId/timetable', async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid examination ID' });
    }

    const examination = await fetchExaminationById(examId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const timetable = await db.prepare(`
      SELECT
        ec.id,
        ec.examination_id,
        ec.course_id,
        c.code AS course_code,
        c.name AS course_name,
        c.credits,
        c.semester_number,
        d.name AS department_name,
        d.code AS department_code,
        ec.exam_date,
        ec.exam_time,
        ec.duration_minutes,
        ec.hall_id,
        h.name AS hall_name,
        h.code AS hall_code,
        h.building AS hall_building,
        h.floor AS hall_floor,
        h.capacity AS hall_capacity,
        COALESCE(ec.max_marks, c.max_marks) AS max_marks,
        COALESCE(ec.passing_marks, c.passing_marks) AS passing_marks
      FROM examination_courses ec
      INNER JOIN courses c ON ec.course_id = c.id
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN halls h ON ec.hall_id = h.id
      WHERE ec.examination_id = ?
      ORDER BY
        CASE WHEN ec.exam_date IS NULL THEN 1 ELSE 0 END,
        ec.exam_date ASC,
        CASE WHEN ec.exam_time IS NULL THEN 1 ELSE 0 END,
        ec.exam_time ASC,
        c.code ASC
    `).all(examId);

    return res.json({
      examination: {
        id: examination.id,
        name: examination.name,
        status: examination.status,
        start_date: examination.start_date,
        end_date: examination.end_date,
        examination_type_name: examination.examination_type_name,
        academic_session_name: examination.academic_session_name,
        semester_name: examination.semester_name,
        department_name: examination.department_name,
      },
      timetable,
    });
  } catch (err) {
    console.error('Error fetching examination timetable:', err);
    return res.status(500).json({ error: 'Failed to retrieve examination timetable' });
  }
});

module.exports = router;

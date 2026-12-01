const express = require('express');
const path = require('path');
const multer = require('multer');
const db = require('../db');
const { MAX_FILE_SIZE, fileKey, saveFile, loadFile, sendFile } = require('../files');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// All routes in this router require authentication
router.use(authenticateToken);

// =====================================================
// HELPERS & CONFIGURATION
// =====================================================

const VALID_ATTENDANCE_STATUSES = new Set(['present', 'absent']);
const VALID_PLAN_STATUSES = new Set(['draft', 'published']);
const VALID_UFM_STATUSES = new Set([
  'reported',
  'under_investigation',
  'confirmed',
  'dismissed',
]);

function getAuthUserId(req) {
  return req.user?.id ?? null;
}

function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed);
}

// Configure multer for UFM evidence uploads
const ALLOWED_EVIDENCE_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
]);

const uploadEvidence = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EVIDENCE_EXTS.has(ext)) {
      return cb(
        new Error(
          'Invalid file type. Allowed types: jpg, jpeg, png, gif, webp, pdf, doc, docx, txt'
        )
      );
    }
    cb(null, true);
  },
});

function handleEvidenceUpload(req, res, next) {
  uploadEvidence.single('evidence_file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: `Evidence file exceeds maximum size of ${MAX_FILE_SIZE} bytes`,
        });
      }
      return res.status(400).json({ error: err.message });
    }
    return res.status(400).json({ error: err.message || 'File upload failed' });
  });
}

async function validateAllocations(allocations) {
  if (!Array.isArray(allocations)) {
    return { error: 'allocations must be an array' };
  }

  const seenStudentIds = new Set();
  const normalized = [];

  for (let i = 0; i < allocations.length; i++) {
    const item = allocations[i];
    if (!item || typeof item !== 'object') {
      return { error: `allocations[${i}] must be an object` };
    }

    const studentId = parsePositiveInt(item.student_id);
    if (!studentId) {
      return { error: `allocations[${i}].student_id must be a positive integer` };
    }
    if (seenStudentIds.has(studentId)) {
      return { error: `Duplicate student_id ${studentId} in allocations` };
    }
    seenStudentIds.add(studentId);

    const seatNumber =
      item.seat_number !== undefined && item.seat_number !== null
        ? String(item.seat_number).trim()
        : null;
    const rowNumber =
      item.row_number !== undefined && item.row_number !== null
        ? String(item.row_number).trim()
        : null;

    normalized.push({
      student_id: studentId,
      seat_number: seatNumber || null,
      row_number: rowNumber || null,
    });
  }

  if (normalized.length > 0) {
    const checkStudentStmt = db.prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'student'"
    );
    for (const alloc of normalized) {
      const student = await checkStudentStmt.get(alloc.student_id);
      if (!student) {
        return { error: `Student with ID ${alloc.student_id} not found` };
      }
    }
  }

  return { data: normalized };
}

async function getSeatingPlanWithAllocations(planId) {
  const plan = await db
    .prepare(
      `
      SELECT
        sp.*,
        e.name AS examination_name,
        h.name AS hall_name,
        h.code AS hall_code,
        h.building AS hall_building,
        h.floor AS hall_floor,
        h.capacity AS hall_capacity,
        c.name AS course_name,
        c.code AS course_code,
        u.first_name || ' ' || u.last_name AS created_by_name
      FROM seating_plans sp
      JOIN examinations e ON sp.examination_id = e.id
      JOIN halls h ON sp.hall_id = h.id
      LEFT JOIN courses c ON sp.course_id = c.id
      JOIN users u ON sp.created_by = u.id
      WHERE sp.id = ?
      `
    )
    .get(planId);

  if (!plan) return null;

  const allocations = await db
    .prepare(
      `
      SELECT
        sa.id,
        sa.seating_plan_id,
        sa.student_id,
        sa.seat_number,
        sa.row_number,
        sa.created_at,
        u.first_name || ' ' || u.last_name AS student_name,
        u.first_name,
        u.last_name,
        u.user_id AS user_code,
        u.email,
        stp.student_id AS roll_number
      FROM seating_allocations sa
      JOIN users u ON sa.student_id = u.id
      LEFT JOIN student_profiles stp ON stp.user_id = u.id
      WHERE sa.seating_plan_id = ?
      ORDER BY sa.row_number ASC, sa.seat_number ASC, sa.id ASC
      `
    )
    .all(planId);

  return { ...plan, allocations };
}

async function isFacultyAssignedToCourse(facultyId, courseId) {
  const assignment = await db
    .prepare(
      'SELECT id FROM course_faculty WHERE course_id = ? AND faculty_id = ? LIMIT 1'
    )
    .get(courseId, facultyId);
  return Boolean(assignment);
}

// =====================================================
// SEATING PLANS ROUTES
// =====================================================

// GET /plans - List seating plans (admin sees all, faculty sees own)
router.get('/plans', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push('sp.created_by = ?');
      params.push(userId);
    }

    if (req.query.examination_id !== undefined && req.query.examination_id !== '') {
      const examinationId = parsePositiveInt(req.query.examination_id);
      if (!examinationId) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('sp.examination_id = ?');
      params.push(examinationId);
    }

    if (req.query.status !== undefined && req.query.status !== '') {
      if (!VALID_PLAN_STATUSES.has(req.query.status)) {
        return res.status(400).json({ error: 'Invalid status filter' });
      }
      conditions.push('sp.status = ?');
      params.push(req.query.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const plans = await db
      .prepare(
        `
        SELECT
          sp.*,
          e.name AS examination_name,
          h.name AS hall_name,
          h.code AS hall_code,
          h.building AS hall_building,
          h.floor AS hall_floor,
          h.capacity AS hall_capacity,
          c.name AS course_name,
          c.code AS course_code,
          u.first_name || ' ' || u.last_name AS created_by_name,
          (
            SELECT COUNT(*)
            FROM seating_allocations sa
            WHERE sa.seating_plan_id = sp.id
          ) AS allocation_count
        FROM seating_plans sp
        JOIN examinations e ON sp.examination_id = e.id
        JOIN halls h ON sp.hall_id = h.id
        LEFT JOIN courses c ON sp.course_id = c.id
        JOIN users u ON sp.created_by = u.id
        ${whereClause}
        ORDER BY sp.exam_date DESC, sp.created_at DESC
        `
      )
      .all(...params);

    res.json({ plans });
  } catch (err) {
    console.error('Error fetching seating plans:', err);
    res.status(500).json({ error: 'Failed to fetch seating plans' });
  }
});

// POST /plans - Faculty/admin creates seating plan with allocations
router.post('/plans', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    const { examination_id, course_id, hall_id, exam_date, notes, allocations = [] } =
      req.body || {};

    const examId = parsePositiveInt(examination_id);
    if (!examId) {
      return res.status(400).json({ error: 'Valid examination_id is required' });
    }

    const parsedHallId = parsePositiveInt(hall_id);
    if (!parsedHallId) {
      return res.status(400).json({ error: 'Valid hall_id is required' });
    }

    if (!isValidDateString(exam_date)) {
      return res.status(400).json({ error: 'Valid exam_date is required' });
    }

    let parsedCourseId = null;
    if (course_id !== undefined && course_id !== null && course_id !== '') {
      parsedCourseId = parsePositiveInt(course_id);
      if (!parsedCourseId) {
        return res.status(400).json({ error: 'Invalid course_id' });
      }
    }

    // 1. Validate exam, hall, and optional course exist
    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ?').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const hall = await db.prepare('SELECT id, capacity FROM halls WHERE id = ?').get(parsedHallId);
    if (!hall) {
      return res.status(404).json({ error: 'Hall not found' });
    }

    if (parsedCourseId) {
      const course = await db.prepare('SELECT id FROM courses WHERE id = ?').get(parsedCourseId);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }
    }

    const allocResult = await validateAllocations(allocations);
    if (allocResult.error) {
      return res.status(400).json({ error: allocResult.error });
    }
    const validAllocations = allocResult.data;

    if (hall.capacity > 0 && validAllocations.length > hall.capacity) {
      return res.status(400).json({
        error: `Allocations count (${validAllocations.length}) exceeds hall capacity (${hall.capacity})`,
      });
    }

    // 2-4. Create seating_plan and seating_allocations inside a transaction
    const insertPlan = db.prepare(
      `
      INSERT INTO seating_plans (examination_id, course_id, hall_id, exam_date, created_by, status, notes)
      VALUES (?, ?, ?, ?, ?, 'draft', ?) RETURNING id
      `
    );
    const insertAllocation = db.prepare(
      `
      INSERT INTO seating_allocations (seating_plan_id, student_id, seat_number, row_number)
      VALUES (?, ?, ?, ?)
      `
    );

    const createPlanTx = db.transaction(async () => {
      const planRes = await insertPlan.run(
        examId,
        parsedCourseId,
        parsedHallId,
        exam_date.trim(),
        userId,
        notes !== undefined && notes !== null ? String(notes).trim() : null
      );
      const planId = planRes.insertedId;

      for (const alloc of validAllocations) {
        await insertAllocation.run(planId, alloc.student_id, alloc.seat_number, alloc.row_number);
      }

      return planId;
    });

    const createdPlanId = await createPlanTx();
    const createdPlan = await getSeatingPlanWithAllocations(createdPlanId);

    res.status(201).json({
      message: 'Seating plan created successfully',
      plan: createdPlan,
    });
  } catch (err) {
    console.error('Error creating seating plan:', err);
    res.status(500).json({ error: 'Failed to create seating plan' });
  }
});

// GET /plans/:id - Get seating plan with allocations
router.get('/plans/:id', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) {
      return res.status(400).json({ error: 'Invalid seating plan ID' });
    }

    const plan = await getSeatingPlanWithAllocations(planId);
    if (!plan) {
      return res.status(404).json({ error: 'Seating plan not found' });
    }

    const userId = getAuthUserId(req);
    if (req.user.role === 'faculty' && plan.created_by !== userId) {
      return res.status(403).json({ error: 'Access denied to this seating plan' });
    }

    res.json({ plan });
  } catch (err) {
    console.error('Error fetching seating plan:', err);
    res.status(500).json({ error: 'Failed to fetch seating plan' });
  }
});

// PUT /plans/:id - Update seating plan
router.put('/plans/:id', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) {
      return res.status(400).json({ error: 'Invalid seating plan ID' });
    }

    const existing = await db.prepare('SELECT * FROM seating_plans WHERE id = ?').get(planId);
    if (!existing) {
      return res.status(404).json({ error: 'Seating plan not found' });
    }

    const userId = getAuthUserId(req);
    if (req.user.role === 'faculty' && existing.created_by !== userId) {
      return res.status(403).json({ error: 'Access denied to update this seating plan' });
    }

    const body = req.body || {};

    let nextExamId = existing.examination_id;
    if (Object.prototype.hasOwnProperty.call(body, 'examination_id')) {
      nextExamId = parsePositiveInt(body.examination_id);
      if (!nextExamId) {
        return res.status(400).json({ error: 'Invalid examination_id' });
      }
      const exam = await db.prepare('SELECT id FROM examinations WHERE id = ?').get(nextExamId);
      if (!exam) {
        return res.status(404).json({ error: 'Examination not found' });
      }
    }

    let nextCourseId = existing.course_id;
    if (Object.prototype.hasOwnProperty.call(body, 'course_id')) {
      if (body.course_id === null || body.course_id === '') {
        nextCourseId = null;
      } else {
        nextCourseId = parsePositiveInt(body.course_id);
        if (!nextCourseId) {
          return res.status(400).json({ error: 'Invalid course_id' });
        }
        const course = await db.prepare('SELECT id FROM courses WHERE id = ?').get(nextCourseId);
        if (!course) {
          return res.status(404).json({ error: 'Course not found' });
        }
      }
    }

    let nextHallId = existing.hall_id;
    if (Object.prototype.hasOwnProperty.call(body, 'hall_id')) {
      nextHallId = parsePositiveInt(body.hall_id);
      if (!nextHallId) {
        return res.status(400).json({ error: 'Invalid hall_id' });
      }
    }
    const hall = await db.prepare('SELECT id, capacity FROM halls WHERE id = ?').get(nextHallId);
    if (!hall) {
      return res.status(404).json({ error: 'Hall not found' });
    }

    let nextExamDate = existing.exam_date;
    if (Object.prototype.hasOwnProperty.call(body, 'exam_date')) {
      if (!isValidDateString(body.exam_date)) {
        return res.status(400).json({ error: 'Invalid exam_date' });
      }
      nextExamDate = body.exam_date.trim();
    }

    let nextStatus = existing.status;
    if (Object.prototype.hasOwnProperty.call(body, 'status')) {
      if (!VALID_PLAN_STATUSES.has(body.status)) {
        return res.status(400).json({ error: "status must be 'draft' or 'published'" });
      }
      nextStatus = body.status;
    }

    let nextNotes = existing.notes;
    if (Object.prototype.hasOwnProperty.call(body, 'notes')) {
      nextNotes =
        body.notes !== undefined && body.notes !== null ? String(body.notes).trim() : null;
    }

    let nextAllocations = null;
    if (Object.prototype.hasOwnProperty.call(body, 'allocations')) {
      const allocResult = await validateAllocations(body.allocations);
      if (allocResult.error) {
        return res.status(400).json({ error: allocResult.error });
      }
      nextAllocations = allocResult.data;

      if (hall.capacity > 0 && nextAllocations.length > hall.capacity) {
        return res.status(400).json({
          error: `Allocations count (${nextAllocations.length}) exceeds hall capacity (${hall.capacity})`,
        });
      }
    } else if (hall.capacity > 0) {
      const currentCount = (await db
        .prepare('SELECT COUNT(*) AS count FROM seating_allocations WHERE seating_plan_id = ?')
        .get(planId)).count;
      if (currentCount > hall.capacity) {
        return res.status(400).json({
          error: `Existing allocations count (${currentCount}) exceeds selected hall capacity (${hall.capacity})`,
        });
      }
    }

    const updatePlanStmt = db.prepare(
      `
      UPDATE seating_plans
      SET examination_id = ?,
          course_id = ?,
          hall_id = ?,
          exam_date = ?,
          status = ?,
          notes = ?,
          updated_at = ecms_timestamp()
      WHERE id = ?
      `
    );
    const deleteAllocStmt = db.prepare(
      'DELETE FROM seating_allocations WHERE seating_plan_id = ?'
    );
    const insertAllocStmt = db.prepare(
      `
      INSERT INTO seating_allocations (seating_plan_id, student_id, seat_number, row_number)
      VALUES (?, ?, ?, ?)
      `
    );

    const updatePlanTx = db.transaction(async () => {
      await updatePlanStmt.run(
        nextExamId,
        nextCourseId,
        nextHallId,
        nextExamDate,
        nextStatus,
        nextNotes,
        planId
      );

      if (nextAllocations !== null) {
        await deleteAllocStmt.run(planId);
        for (const alloc of nextAllocations) {
          await insertAllocStmt.run(planId, alloc.student_id, alloc.seat_number, alloc.row_number);
        }
      }
    });

    await updatePlanTx();
    const updatedPlan = await getSeatingPlanWithAllocations(planId);

    res.json({
      message: 'Seating plan updated successfully',
      plan: updatedPlan,
    });
  } catch (err) {
    console.error('Error updating seating plan:', err);
    res.status(500).json({ error: 'Failed to update seating plan' });
  }
});

// PUT /plans/:id/publish - Publish seating plan
router.put('/plans/:id/publish', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) {
      return res.status(400).json({ error: 'Invalid seating plan ID' });
    }

    const existing = await db.prepare('SELECT * FROM seating_plans WHERE id = ?').get(planId);
    if (!existing) {
      return res.status(404).json({ error: 'Seating plan not found' });
    }

    const userId = getAuthUserId(req);
    if (req.user.role === 'faculty' && existing.created_by !== userId) {
      return res.status(403).json({ error: 'Access denied to publish this seating plan' });
    }

    await db.prepare(
      `
      UPDATE seating_plans
      SET status = 'published',
          updated_at = ecms_timestamp()
      WHERE id = ?
      `
    ).run(planId);

    const updatedPlan = await getSeatingPlanWithAllocations(planId);

    res.json({
      message: 'Seating plan published successfully',
      plan: updatedPlan,
    });
  } catch (err) {
    console.error('Error publishing seating plan:', err);
    res.status(500).json({ error: 'Failed to publish seating plan' });
  }
});

// DELETE /plans/:id - Delete seating plan (cascade deletes allocations)
router.delete('/plans/:id', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) {
      return res.status(400).json({ error: 'Invalid seating plan ID' });
    }

    const existing = await db.prepare('SELECT * FROM seating_plans WHERE id = ?').get(planId);
    if (!existing) {
      return res.status(404).json({ error: 'Seating plan not found' });
    }

    const userId = getAuthUserId(req);
    if (req.user.role === 'faculty' && existing.created_by !== userId) {
      return res.status(403).json({ error: 'Access denied to delete this seating plan' });
    }

    await db.prepare('DELETE FROM seating_plans WHERE id = ?').run(planId);

    res.json({ message: 'Seating plan deleted successfully' });
  } catch (err) {
    console.error('Error deleting seating plan:', err);
    res.status(500).json({ error: 'Failed to delete seating plan' });
  }
});

// =====================================================
// STUDENT SEATING INFO ROUTE
// =====================================================

// GET /my-seating - Student gets their published seating allocations
router.get('/my-seating', authorizeRoles('student'), async (req, res) => {
  try {
    const studentId = getAuthUserId(req);
    const conditions = ['sa.student_id = ?', "sp.status = 'published'"];
    const params = [studentId];

    if (req.query.examination_id !== undefined && req.query.examination_id !== '') {
      const examinationId = parsePositiveInt(req.query.examination_id);
      if (!examinationId) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('sp.examination_id = ?');
      params.push(examinationId);
    }

    const seating = await db
      .prepare(
        `
        SELECT
          sa.id AS allocation_id,
          sa.seating_plan_id,
          sa.student_id,
          sa.seat_number,
          sa.row_number,
          sp.examination_id,
          e.name AS examination_name,
          sp.course_id,
          c.name AS course_name,
          c.code AS course_code,
          sp.exam_date,
          sp.notes,
          sp.status,
          h.id AS hall_id,
          h.name AS hall_name,
          h.code AS hall_code,
          h.building,
          h.floor
        FROM seating_allocations sa
        JOIN seating_plans sp ON sa.seating_plan_id = sp.id
        JOIN halls h ON sp.hall_id = h.id
        JOIN examinations e ON sp.examination_id = e.id
        LEFT JOIN courses c ON sp.course_id = c.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY sp.exam_date ASC, sp.id ASC
        `
      )
      .all(...params);

    res.json({ seating });
  } catch (err) {
    console.error('Error fetching student seating info:', err);
    res.status(500).json({ error: 'Failed to fetch seating information' });
  }
});

// =====================================================
// ATTENDANCE ROUTES
// =====================================================

// List student registrations for one scheduled course.
router.get('/roster/:examId/:courseId', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    const courseId = parsePositiveInt(req.params.courseId);
    if (!examId || !courseId) {
      return res.status(400).json({ error: 'Valid examination and course IDs are required' });
    }

    const scheduledCourse = await db.prepare(`
      SELECT e.academic_session_id
      FROM examination_courses ec
      JOIN examinations e ON e.id = ec.examination_id
      WHERE ec.examination_id = ? AND ec.course_id = ? AND e.is_active = 1
    `).get(examId, courseId);
    if (!scheduledCourse) {
      return res.status(404).json({ error: 'Course is not scheduled for this examination' });
    }

    if (req.user.role === 'faculty' && !await db.prepare(`
      SELECT 1 FROM course_faculty
      WHERE course_id = ? AND faculty_id = ? AND academic_session_id = ?
    `).get(courseId, getAuthUserId(req), scheduledCourse.academic_session_id)) {
      return res.status(403).json({ error: 'You are not assigned to this course in this session' });
    }

    const students = await db.prepare(`
      SELECT r.student_id, r.registration_status, u.user_id AS student_user_id,
             u.first_name || ' ' || u.last_name AS student_name, sp.student_id AS roll_number
      FROM exam_registrations r
      JOIN exam_registration_courses rc ON rc.registration_id = r.id
      JOIN users u ON u.id = r.student_id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE r.examination_id = ? AND rc.course_id = ?
        AND r.registration_status NOT IN ('cancelled', 'rejected')
      ORDER BY u.first_name, u.last_name, u.id
    `).all(examId, courseId);

    return res.json({ students });
  } catch (err) {
    console.error('Error fetching examination course roster:', err);
    return res.status(500).json({ error: 'Failed to load examination course roster' });
  }
});

// POST /attendance - Faculty submits attendance
router.post('/attendance', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    const { examination_id, course_id, records } = req.body || {};

    const examId = parsePositiveInt(examination_id);
    if (!examId) {
      return res.status(400).json({ error: 'Valid examination_id is required' });
    }

    const parsedCourseId = parsePositiveInt(course_id);
    if (!parsedCourseId) {
      return res.status(400).json({ error: 'Valid course_id is required' });
    }

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ error: 'records must be a non-empty array' });
    }

    const exam = await db.prepare('SELECT id FROM examinations WHERE id = ?').get(examId);
    if (!exam) {
      return res.status(404).json({ error: 'Examination not found' });
    }

    const course = await db.prepare('SELECT id FROM courses WHERE id = ?').get(parsedCourseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }

    // 1. Verify faculty is assigned to course
    if (req.user.role === 'faculty' && !await isFacultyAssignedToCourse(userId, parsedCourseId)) {
      return res.status(403).json({
        error: 'You are not assigned to this course to submit attendance',
      });
    }

    // Validate all records
    const seenStudents = new Set();
    const normalizedRecords = [];
    const checkStudentStmt = db.prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'student'"
    );

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec || typeof rec !== 'object') {
        return res.status(400).json({ error: `records[${i}] must be an object` });
      }

      const studentId = parsePositiveInt(rec.student_id);
      if (!studentId) {
        return res.status(400).json({ error: `records[${i}].student_id must be a positive integer` });
      }
      if (seenStudents.has(studentId)) {
        return res.status(400).json({ error: `Duplicate student_id ${studentId} in records` });
      }
      seenStudents.add(studentId);

      if (!VALID_ATTENDANCE_STATUSES.has(rec.status)) {
        return res.status(400).json({
          error: `records[${i}].status must be 'present' or 'absent'`,
        });
      }

      const student = await checkStudentStmt.get(studentId);
      if (!student) {
        return res.status(404).json({ error: `Student with ID ${studentId} not found` });
      }

      normalizedRecords.push({
        student_id: studentId,
        status: rec.status,
        remarks:
          rec.remarks !== undefined && rec.remarks !== null
            ? String(rec.remarks).trim()
            : null,
      });
    }

    // 2 & 3. Upsert attendance_records with ON CONFLICT inside a transaction
    const upsertStmt = db.prepare(
      `
      INSERT INTO attendance_records
        (examination_id, course_id, student_id, faculty_id, status, remarks, recorded_date)
      VALUES (?, ?, ?, ?, ?, ?, ecms_timestamp())
      ON CONFLICT (examination_id, course_id, student_id) DO UPDATE SET
        faculty_id = EXCLUDED.faculty_id,
        status = EXCLUDED.status,
        remarks = EXCLUDED.remarks,
        recorded_date = EXCLUDED.recorded_date
      `
    );

    const submitAttendanceTx = db.transaction(async () => {
      for (const rec of normalizedRecords) {
        await upsertStmt.run(
          examId,
          parsedCourseId,
          rec.student_id,
          userId,
          rec.status,
          rec.remarks
        );
      }
    });

    await submitAttendanceTx();

    const savedRecords = await db
      .prepare(
        `
        SELECT
          ar.*,
          u.first_name || ' ' || u.last_name AS student_name,
          stp.student_id AS roll_number,
          c.name AS course_name,
          c.code AS course_code
        FROM attendance_records ar
        JOIN users u ON ar.student_id = u.id
        LEFT JOIN student_profiles stp ON stp.user_id = u.id
        JOIN courses c ON ar.course_id = c.id
        WHERE ar.examination_id = ? AND ar.course_id = ?
        ORDER BY u.first_name ASC, u.last_name ASC
        `
      )
      .all(examId, parsedCourseId);

    res.status(201).json({
      message: 'Attendance submitted successfully',
      count: normalizedRecords.length,
      records: savedRecords,
    });
  } catch (err) {
    console.error('Error submitting attendance:', err);
    res.status(500).json({ error: 'Failed to submit attendance' });
  }
});

// GET /attendance - List attendance (faculty sees own courses, admin sees all)
router.get('/attendance', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push(
        `ar.course_id IN (SELECT course_id FROM course_faculty WHERE faculty_id = ?)`
      );
      params.push(userId);
    }

    if (req.query.examination_id !== undefined && req.query.examination_id !== '') {
      const examinationId = parsePositiveInt(req.query.examination_id);
      if (!examinationId) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('ar.examination_id = ?');
      params.push(examinationId);
    }

    if (req.query.course_id !== undefined && req.query.course_id !== '') {
      const courseId = parsePositiveInt(req.query.course_id);
      if (!courseId) {
        return res.status(400).json({ error: 'Invalid course_id filter' });
      }
      conditions.push('ar.course_id = ?');
      params.push(courseId);
    }

    if (req.query.status !== undefined && req.query.status !== '') {
      if (!VALID_ATTENDANCE_STATUSES.has(req.query.status)) {
        return res.status(400).json({ error: 'Invalid status filter' });
      }
      conditions.push('ar.status = ?');
      params.push(req.query.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const records = await db
      .prepare(
        `
        SELECT
          ar.*,
          u.first_name || ' ' || u.last_name AS student_name,
          u.user_id AS student_user_code,
          stp.student_id AS roll_number,
          c.name AS course_name,
          c.code AS course_code,
          e.name AS examination_name,
          f.first_name || ' ' || f.last_name AS faculty_name
        FROM attendance_records ar
        JOIN users u ON ar.student_id = u.id
        LEFT JOIN student_profiles stp ON stp.user_id = u.id
        JOIN courses c ON ar.course_id = c.id
        JOIN examinations e ON ar.examination_id = e.id
        JOIN users f ON ar.faculty_id = f.id
        ${whereClause}
        ORDER BY ar.recorded_date DESC, u.first_name ASC, u.last_name ASC
        `
      )
      .all(...params);

    res.json({ records });
  } catch (err) {
    console.error('Error fetching attendance records:', err);
    res.status(500).json({ error: 'Failed to fetch attendance records' });
  }
});

// GET /attendance/exam/:examId/course/:courseId - Get attendance for specific exam + course
router.get(
  '/attendance/exam/:examId/course/:courseId',
  authorizeRoles('admin', 'faculty'),
  async (req, res) => {
    try {
      const examId = parsePositiveInt(req.params.examId);
      const courseId = parsePositiveInt(req.params.courseId);

      if (!examId || !courseId) {
        return res.status(400).json({ error: 'Invalid examId or courseId' });
      }

      const exam = await db.prepare('SELECT id, name FROM examinations WHERE id = ?').get(examId);
      if (!exam) {
        return res.status(404).json({ error: 'Examination not found' });
      }

      const course = await db.prepare('SELECT id, name, code FROM courses WHERE id = ?').get(courseId);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }

      const userId = getAuthUserId(req);
      if (req.user.role === 'faculty' && !await isFacultyAssignedToCourse(userId, courseId)) {
        return res.status(403).json({
          error: 'You are not assigned to this course',
        });
      }

      const records = await db
        .prepare(
          `
          SELECT
            ar.*,
            u.first_name || ' ' || u.last_name AS student_name,
            u.first_name,
            u.last_name,
            u.user_id AS student_user_code,
            stp.student_id AS roll_number,
            c.name AS course_name,
            c.code AS course_code,
            e.name AS examination_name,
            f.first_name || ' ' || f.last_name AS faculty_name
          FROM attendance_records ar
          JOIN users u ON ar.student_id = u.id
          LEFT JOIN student_profiles stp ON stp.user_id = u.id
          JOIN courses c ON ar.course_id = c.id
          JOIN examinations e ON ar.examination_id = e.id
          JOIN users f ON ar.faculty_id = f.id
          WHERE ar.examination_id = ? AND ar.course_id = ?
          ORDER BY u.first_name ASC, u.last_name ASC
          `
        )
        .all(examId, courseId);

      const presentCount = records.filter((r) => r.status === 'present').length;
      const absentCount = records.filter((r) => r.status === 'absent').length;

      res.json({
        examination: exam,
        course,
        summary: {
          total: records.length,
          present: presentCount,
          absent: absentCount,
        },
        records,
      });
    } catch (err) {
      console.error('Error fetching exam course attendance:', err);
      res.status(500).json({ error: 'Failed to fetch attendance records' });
    }
  }
);

// =====================================================
// UFM RECORDS ROUTES
// =====================================================

// POST /ufm - Faculty reports UFM case with optional evidence_file
router.post(
  '/ufm',
  authorizeRoles('admin', 'faculty'),
  handleEvidenceUpload,
  async (req, res) => {
    try {
      const userId = getAuthUserId(req);
      const { examination_id, course_id, student_id, ufm_type, description } =
        req.body || {};

      const examId = parsePositiveInt(examination_id);
      const parsedCourseId = parsePositiveInt(course_id);
      const parsedStudentId = parsePositiveInt(student_id);

      if (!examId) {
        return res.status(400).json({ error: 'Valid examination_id is required' });
      }
      if (!parsedCourseId) {
        return res.status(400).json({ error: 'Valid course_id is required' });
      }
      if (!parsedStudentId) {
        return res.status(400).json({ error: 'Valid student_id is required' });
      }
      if (typeof ufm_type !== 'string' || !ufm_type.trim()) {
        return res.status(400).json({ error: 'ufm_type is required' });
      }
      if (typeof description !== 'string' || !description.trim()) {
        return res.status(400).json({ error: 'description is required' });
      }

      const exam = await db.prepare('SELECT id, name FROM examinations WHERE id = ?').get(examId);
      if (!exam) {
        return res.status(404).json({ error: 'Examination not found' });
      }

      const course = await db.prepare('SELECT id, name, code FROM courses WHERE id = ?').get(parsedCourseId);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }

      const student = await db
        .prepare("SELECT id, first_name, last_name FROM users WHERE id = ? AND role = 'student'")
        .get(parsedStudentId);
      if (!student) {
        return res.status(404).json({ error: 'Student not found' });
      }

      const evidenceKey = req.file ? fileKey('ufm') : null;
      const trimmedType = ufm_type.trim();
      const trimmedDesc = description.trim();
      const studentFullName = `${student.first_name} ${student.last_name}`;

      const insertUfmStmt = db.prepare(
        `
        INSERT INTO ufm_records
          (examination_id, course_id, student_id, reported_by, ufm_type, description, evidence_file, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'reported') RETURNING id
        `
      );
      const getAdminsStmt = db.prepare(
        "SELECT id FROM users WHERE role = 'admin' AND is_active = 1"
      );
      const insertNotificationStmt = db.prepare(
        `
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'warning', ?)
        `
      );

      const createUfmTx = db.transaction(async () => {
        if (req.file) await saveFile(evidenceKey, req.file.buffer, req.file.mimetype, req.file.originalname);
        const result = await insertUfmStmt.run(
          examId,
          parsedCourseId,
          parsedStudentId,
          userId,
          trimmedType,
          trimmedDesc,
          evidenceKey
        );
        const ufmId = result.insertedId;

        const admins = await getAdminsStmt.all();
        const notifTitle = 'New UFM Case Reported';
        const notifMessage = `UFM case (${trimmedType}) reported for ${studentFullName} in ${course.name} (${exam.name}).`;
        const notifLink = `/ufm/${ufmId}`;

        for (const admin of admins) {
          await insertNotificationStmt.run(admin.id, notifTitle, notifMessage, notifLink);
        }

        return ufmId;
      });

      const createdUfmId = await createUfmTx();

      const record = await db
        .prepare(
          `
          SELECT
            ur.*,
            s.first_name || ' ' || s.last_name AS student_name,
            stp.student_id AS student_roll_number,
            c.name AS course_name,
            c.code AS course_code,
            e.name AS examination_name,
            r.first_name || ' ' || r.last_name AS reporter_name
          FROM ufm_records ur
          JOIN users s ON ur.student_id = s.id
          LEFT JOIN student_profiles stp ON stp.user_id = s.id
          JOIN courses c ON ur.course_id = c.id
          JOIN examinations e ON ur.examination_id = e.id
          JOIN users r ON ur.reported_by = r.id
          WHERE ur.id = ?
          `
        )
        .get(createdUfmId);

      res.status(201).json({
        message: 'UFM case reported successfully',
        ufm: record,
      });
    } catch (err) {
      console.error('Error reporting UFM case:', err);
      res.status(500).json({ error: 'Failed to report UFM case' });
    }
  }
);

// GET /ufm - List UFM records (faculty sees own reports, admin sees all)
router.get('/ufm', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push('ur.reported_by = ?');
      params.push(userId);
    }

    if (req.query.examination_id !== undefined && req.query.examination_id !== '') {
      const examinationId = parsePositiveInt(req.query.examination_id);
      if (!examinationId) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('ur.examination_id = ?');
      params.push(examinationId);
    }

    if (req.query.course_id !== undefined && req.query.course_id !== '') {
      const courseId = parsePositiveInt(req.query.course_id);
      if (!courseId) {
        return res.status(400).json({ error: 'Invalid course_id filter' });
      }
      conditions.push('ur.course_id = ?');
      params.push(courseId);
    }

    if (req.query.status !== undefined && req.query.status !== '') {
      if (!VALID_UFM_STATUSES.has(req.query.status)) {
        return res.status(400).json({ error: 'Invalid status filter' });
      }
      conditions.push('ur.status = ?');
      params.push(req.query.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const records = await db
      .prepare(
        `
        SELECT
          ur.*,
          s.first_name || ' ' || s.last_name AS student_name,
          s.user_id AS student_user_code,
          stp.student_id AS student_roll_number,
          c.name AS course_name,
          c.code AS course_code,
          e.name AS examination_name,
          r.first_name || ' ' || r.last_name AS reporter_name,
          rev.first_name || ' ' || rev.last_name AS reviewer_name
        FROM ufm_records ur
        JOIN users s ON ur.student_id = s.id
        LEFT JOIN student_profiles stp ON stp.user_id = s.id
        JOIN courses c ON ur.course_id = c.id
        JOIN examinations e ON ur.examination_id = e.id
        JOIN users r ON ur.reported_by = r.id
        LEFT JOIN users rev ON ur.reviewed_by = rev.id
        ${whereClause}
        ORDER BY ur.created_at DESC
        `
      )
      .all(...params);

    res.json({ records });
  } catch (err) {
    console.error('Error fetching UFM records:', err);
    res.status(500).json({ error: 'Failed to fetch UFM records' });
  }
});

// PUT /ufm/:id - Admin updates UFM status and/or action_taken
router.put('/ufm/:id', authorizeRoles('admin'), async (req, res) => {
  try {
    const ufmId = parsePositiveInt(req.params.id);
    if (!ufmId) {
      return res.status(400).json({ error: 'Invalid UFM record ID' });
    }

    const existing = await db.prepare('SELECT * FROM ufm_records WHERE id = ?').get(ufmId);
    if (!existing) {
      return res.status(404).json({ error: 'UFM record not found' });
    }

    const body = req.body || {};
    const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status');
    const hasAction = Object.prototype.hasOwnProperty.call(body, 'action_taken');

    if (!hasStatus && !hasAction) {
      return res.status(400).json({
        error: 'At least one of status or action_taken must be provided',
      });
    }

    let nextStatus = existing.status;
    if (hasStatus) {
      if (!VALID_UFM_STATUSES.has(body.status)) {
        return res.status(400).json({
          error:
            "status must be one of 'reported', 'under_investigation', 'confirmed', 'dismissed'",
        });
      }
      nextStatus = body.status;
    }

    let nextActionTaken = existing.action_taken;
    if (hasAction) {
      nextActionTaken =
        body.action_taken !== undefined && body.action_taken !== null
          ? String(body.action_taken).trim()
          : null;
    }

    const adminId = getAuthUserId(req);

    await db.prepare(
      `
      UPDATE ufm_records
      SET status = ?,
          action_taken = ?,
          reviewed_by = ?,
          review_date = ecms_timestamp(),
          updated_at = ecms_timestamp()
      WHERE id = ?
      `
    ).run(nextStatus, nextActionTaken, adminId, ufmId);

    const updated = await db
      .prepare(
        `
        SELECT
          ur.*,
          s.first_name || ' ' || s.last_name AS student_name,
          stp.student_id AS student_roll_number,
          c.name AS course_name,
          c.code AS course_code,
          e.name AS examination_name,
          r.first_name || ' ' || r.last_name AS reporter_name,
          rev.first_name || ' ' || rev.last_name AS reviewer_name
        FROM ufm_records ur
        JOIN users s ON ur.student_id = s.id
        LEFT JOIN student_profiles stp ON stp.user_id = s.id
        JOIN courses c ON ur.course_id = c.id
        JOIN examinations e ON ur.examination_id = e.id
        JOIN users r ON ur.reported_by = r.id
        LEFT JOIN users rev ON ur.reviewed_by = rev.id
        WHERE ur.id = ?
        `
      )
      .get(ufmId);

    res.json({
      message: 'UFM record updated successfully',
      ufm: updated,
    });
  } catch (err) {
    console.error('Error updating UFM record:', err);
    res.status(500).json({ error: 'Failed to update UFM record' });
  }
});

// GET /ufm/:id - Get single UFM record details
router.get('/ufm/:id', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const ufmId = parsePositiveInt(req.params.id);
    if (!ufmId) {
      return res.status(400).json({ error: 'Invalid UFM record ID' });
    }

    const record = await db
      .prepare(
        `
        SELECT
          ur.*,
          s.first_name || ' ' || s.last_name AS student_name,
          s.email AS student_email,
          s.user_id AS student_user_code,
          stp.student_id AS student_roll_number,
          c.name AS course_name,
          c.code AS course_code,
          e.name AS examination_name,
          r.first_name || ' ' || r.last_name AS reporter_name,
          r.email AS reporter_email,
          rev.first_name || ' ' || rev.last_name AS reviewer_name
        FROM ufm_records ur
        JOIN users s ON ur.student_id = s.id
        LEFT JOIN student_profiles stp ON stp.user_id = s.id
        JOIN courses c ON ur.course_id = c.id
        JOIN examinations e ON ur.examination_id = e.id
        JOIN users r ON ur.reported_by = r.id
        LEFT JOIN users rev ON ur.reviewed_by = rev.id
        WHERE ur.id = ?
        `
      )
      .get(ufmId);

    if (!record) {
      return res.status(404).json({ error: 'UFM record not found' });
    }

    const userId = getAuthUserId(req);
    if (req.user.role === 'faculty' && record.reported_by !== userId) {
      return res.status(403).json({ error: 'Access denied to this UFM record' });
    }

    res.json({ ufm: record });
  } catch (err) {
    console.error('Error fetching UFM record:', err);
    res.status(500).json({ error: 'Failed to fetch UFM record' });
  }
});

router.get('/ufm/:id/evidence', authorizeRoles('admin', 'faculty'), async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid UFM record ID' });
    const record = await db.prepare('SELECT reported_by, evidence_file FROM ufm_records WHERE id = ?').get(id);
    if (!record) return res.status(404).json({ error: 'UFM record not found' });
    if (req.user.role === 'faculty' && record.reported_by !== req.user.id) {
      return res.status(403).json({ error: 'Access denied to this UFM record' });
    }
    const file = record.evidence_file && await loadFile(record.evidence_file);
    if (!file) return res.status(404).json({ error: 'Evidence file not found' });
    return sendFile(res, file);
  } catch (err) {
    console.error('Error downloading UFM evidence:', err);
    return res.status(500).json({ error: 'Failed to download evidence' });
  }
});

module.exports = router;

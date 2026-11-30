const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// All admin routes require authenticated admin user
router.use(authenticateToken);
router.use(authorizeRoles('admin'));

// =====================================================
// FILE UPLOAD CONFIGURATION (INSTITUTION LOGO)
// =====================================================

const uploadBaseDir = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', 'uploads');
const logoUploadDir = path.join(uploadBaseDir, 'logos');

if (!fs.existsSync(logoUploadDir)) {
  fs.mkdirSync(logoUploadDir, { recursive: true });
}

const allowedLogoMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
]);

const allowedLogoExtensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg']);

const logoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(logoUploadDir)) {
      fs.mkdirSync(logoUploadDir, { recursive: true });
    }
    cb(null, logoUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = allowedLogoExtensions.has(ext) ? ext : '.png';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `institution-logo-${uniqueSuffix}${safeExt}`);
  },
});

const maxFileSize = parseInt(process.env.MAX_FILE_SIZE, 10) || 10 * 1024 * 1024;

const logoUpload = multer({
  storage: logoStorage,
  limits: { fileSize: maxFileSize },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowedLogoMimeTypes.has(file.mimetype) || !allowedLogoExtensions.has(ext)) {
      return cb(new Error('Invalid file type. Only JPEG, PNG, GIF, WebP, and SVG images are allowed.'));
    }
    cb(null, true);
  },
});

function handleLogoUpload(req, res, next) {
  const uploadMiddleware = logoUpload.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  uploadMiddleware(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: `File too large. Maximum size is ${Math.round(maxFileSize / (1024 * 1024))}MB.` });
        }
        return res.status(400).json({ error: err.message });
      }
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    const uploadedFile = req.files?.logo?.[0] || req.files?.file?.[0] || req.file;
    if (!uploadedFile) {
      return res.status(400).json({ error: 'Logo file is required.' });
    }
    req.uploadedLogo = uploadedFile;
    next();
  });
}

// =====================================================
// SHARED HELPERS
// =====================================================

function parseId(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidDateString(value) {
  if (!isNonEmptyString(value)) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed);
}

function toBooleanInt(value, defaultValue = 0) {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === 1 || value === '1' || value === 'true') return 1;
  if (value === 0 || value === '0' || value === 'false') return 0;
  return defaultValue;
}

function logAudit(req, action, entityType, entityId = null, details = null) {
  try {
    const serializedDetails =
      details === null || details === undefined
        ? null
        : typeof details === 'string'
        ? details
        : JSON.stringify(details);

    db.prepare(`
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      req.user?.id || null,
      action,
      entityType,
      entityId,
      serializedDetails,
      req.ip || req.connection?.remoteAddress || null
    );
  } catch (auditErr) {
    console.error('Audit log insert failed:', auditErr.message);
  }
}

function handleRouteError(res, err, fallbackMessage = 'Internal server error') {
  console.error(fallbackMessage, err);
  if (err && typeof err.code === 'string') {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'A record with these unique details already exists.' });
    }
    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(400).json({ error: 'Referenced record does not exist.' });
    }
    if (err.code === 'SQLITE_CONSTRAINT_CHECK' || err.code === 'SQLITE_CONSTRAINT_NOTNULL') {
      return res.status(400).json({ error: 'Invalid or missing required field values.' });
    }
  }
  return res.status(500).json({ error: fallbackMessage });
}

// =====================================================
// 1. DASHBOARD
// =====================================================

router.get('/dashboard', (req, res) => {
  try {
    const totalStudents = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'student' AND is_active = 1")
      .get().count;

    const totalFaculty = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'faculty' AND is_active = 1")
      .get().count;

    const totalExams = db
      .prepare('SELECT COUNT(*) AS count FROM examinations WHERE is_active = 1')
      .get().count;

    const activeRegistrations = db
      .prepare("SELECT COUNT(*) AS count FROM exam_registrations WHERE registration_status IN ('pending', 'confirmed')")
      .get().count;

    const pendingPayments = db
      .prepare("SELECT COUNT(*) AS count FROM exam_registrations WHERE payment_status IN ('pending', 'processing') AND registration_status != 'cancelled'")
      .get().count;

    const upcomingExams = db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM examinations
        WHERE is_active = 1
          AND status NOT IN ('completed', 'results_published')
          AND (start_date IS NULL OR date(start_date) >= date('now'))
      `)
      .get().count;

    const pendingScrutiny = db
      .prepare("SELECT COUNT(*) AS count FROM question_papers WHERE status IN ('submitted', 'under_review')")
      .get().count;

    const pendingMarksConfirmation = db
      .prepare("SELECT COUNT(*) AS count FROM marks WHERE status IN ('submitted', 'verified')")
      .get().count;

    const publishedResults = db
      .prepare("SELECT COUNT(*) AS count FROM results WHERE status = 'published'")
      .get().count;

    res.json({
      total_students: totalStudents,
      total_faculty: totalFaculty,
      total_exams: totalExams,
      active_registrations: activeRegistrations,
      pending_payments: pendingPayments,
      upcoming_exams: upcomingExams,
      pending_scrutiny: pendingScrutiny,
      pending_marks_confirmation: pendingMarksConfirmation,
      published_results: publishedResults,
    });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch dashboard statistics');
  }
});

// =====================================================
// 2. DEPARTMENTS
// =====================================================

router.get('/departments', (req, res) => {
  try {
    const { is_active } = req.query;
    const conditions = [];
    const params = [];

    if (is_active !== undefined) {
      conditions.push('d.is_active = ?');
      params.push(toBooleanInt(is_active, 1));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const departments = db
      .prepare(`
        SELECT d.*,
               TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS head_faculty_name
        FROM departments d
        LEFT JOIN users u ON d.head_faculty_id = u.id
        ${whereClause}
        ORDER BY d.name ASC
      `)
      .all(...params);

    res.json({ departments });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch departments');
  }
});

router.post('/departments', (req, res) => {
  try {
    const { name, code, description, head_faculty_id } = req.body;

    if (!isNonEmptyString(name) || !isNonEmptyString(code)) {
      return res.status(400).json({ error: 'Department name and code are required.' });
    }

    let headFacultyId = null;
    if (head_faculty_id !== undefined && head_faculty_id !== null && head_faculty_id !== '') {
      headFacultyId = parseId(head_faculty_id);
      if (!headFacultyId) {
        return res.status(400).json({ error: 'Invalid head_faculty_id.' });
      }
      const faculty = db
        .prepare("SELECT id FROM users WHERE id = ? AND role = 'faculty' AND is_active = 1")
        .get(headFacultyId);
      if (!faculty) {
        return res.status(400).json({ error: 'Selected head faculty does not exist or is inactive.' });
      }
    }

    const result = db
      .prepare(`
        INSERT INTO departments (name, code, description, head_faculty_id)
        VALUES (?, ?, ?, ?)
      `)
      .run(
        name.trim(),
        code.trim().toUpperCase(),
        isNonEmptyString(description) ? description.trim() : null,
        headFacultyId
      );

    const department = db
      .prepare('SELECT * FROM departments WHERE id = ?')
      .get(result.lastInsertRowid);

    logAudit(req, 'CREATE_DEPARTMENT', 'department', department.id, {
      name: department.name,
      code: department.code,
    });

    res.status(201).json({ message: 'Department created successfully', department });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create department');
  }
});

router.put('/departments/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }

    const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const { name, code, description, head_faculty_id, is_active } = req.body;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Department name cannot be empty.' });
    }
    if (code !== undefined && !isNonEmptyString(code)) {
      return res.status(400).json({ error: 'Department code cannot be empty.' });
    }

    let headFacultyId = existing.head_faculty_id;
    if (head_faculty_id !== undefined) {
      if (head_faculty_id === null || head_faculty_id === '') {
        headFacultyId = null;
      } else {
        headFacultyId = parseId(head_faculty_id);
        if (!headFacultyId) {
          return res.status(400).json({ error: 'Invalid head_faculty_id.' });
        }
        const faculty = db
          .prepare("SELECT id FROM users WHERE id = ? AND role = 'faculty'")
          .get(headFacultyId);
        if (!faculty) {
          return res.status(400).json({ error: 'Selected head faculty does not exist.' });
        }
      }
    }

    db.prepare(`
      UPDATE departments
      SET name = ?, code = ?, description = ?, head_faculty_id = ?, is_active = ?
      WHERE id = ?
    `).run(
      name !== undefined ? name.trim() : existing.name,
      code !== undefined ? code.trim().toUpperCase() : existing.code,
      description !== undefined ? (isNonEmptyString(description) ? description.trim() : null) : existing.description,
      headFacultyId,
      is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active,
      id
    );

    const department = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);

    logAudit(req, 'UPDATE_DEPARTMENT', 'department', id, {
      name: department.name,
      code: department.code,
      is_active: department.is_active,
    });

    res.json({ message: 'Department updated successfully', department });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update department');
  }
});

router.delete('/departments/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }

    const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    db.prepare('UPDATE departments SET is_active = 0 WHERE id = ?').run(id);
    const department = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);

    logAudit(req, 'DELETE_DEPARTMENT', 'department', id, { name: existing.name });

    res.json({ message: 'Department deactivated successfully', department });
  } catch (err) {
    handleRouteError(res, err, 'Failed to deactivate department');
  }
});

// =====================================================
// 3. ACADEMIC SESSIONS
// =====================================================

router.get('/academic-sessions', (req, res) => {
  try {
    const sessions = db
      .prepare(`
        SELECT *
        FROM academic_sessions
        ORDER BY is_current DESC, start_date DESC, id DESC
      `)
      .all();

    res.json({ academic_sessions: sessions });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch academic sessions');
  }
});

router.post('/academic-sessions', (req, res) => {
  try {
    const { name, start_date, end_date, is_current } = req.body;

    if (!isNonEmptyString(name) || !isValidDateString(start_date) || !isValidDateString(end_date)) {
      return res.status(400).json({ error: 'Valid name, start_date, and end_date are required.' });
    }

    if (new Date(start_date) > new Date(end_date)) {
      return res.status(400).json({ error: 'start_date cannot be later than end_date.' });
    }

    const setCurrent = toBooleanInt(is_current, 0);

    const createTx = db.transaction(() => {
      if (setCurrent === 1) {
        db.prepare('UPDATE academic_sessions SET is_current = 0').run();
      }
      const result = db
        .prepare(`
          INSERT INTO academic_sessions (name, start_date, end_date, is_current)
          VALUES (?, ?, ?, ?)
        `)
        .run(name.trim(), start_date.trim(), end_date.trim(), setCurrent);

      return db.prepare('SELECT * FROM academic_sessions WHERE id = ?').get(result.lastInsertRowid);
    });

    const session = createTx();

    logAudit(req, 'CREATE_ACADEMIC_SESSION', 'academic_session', session.id, {
      name: session.name,
      is_current: session.is_current,
    });

    res.status(201).json({ message: 'Academic session created successfully', academic_session: session });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create academic session');
  }
});

router.put('/academic-sessions/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid academic session ID.' });
    }

    const existing = db.prepare('SELECT * FROM academic_sessions WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Academic session not found.' });
    }

    const { name, start_date, end_date, is_current, is_active } = req.body;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Academic session name cannot be empty.' });
    }
    if (start_date !== undefined && !isValidDateString(start_date)) {
      return res.status(400).json({ error: 'Invalid start_date.' });
    }
    if (end_date !== undefined && !isValidDateString(end_date)) {
      return res.status(400).json({ error: 'Invalid end_date.' });
    }

    const nextStartDate = start_date !== undefined ? start_date.trim() : existing.start_date;
    const nextEndDate = end_date !== undefined ? end_date.trim() : existing.end_date;

    if (new Date(nextStartDate) > new Date(nextEndDate)) {
      return res.status(400).json({ error: 'start_date cannot be later than end_date.' });
    }

    const nextIsActive = is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active;
    let nextIsCurrent = is_current !== undefined ? toBooleanInt(is_current, existing.is_current) : existing.is_current;
    if (nextIsActive === 0) {
      nextIsCurrent = 0;
    }

    const updateTx = db.transaction(() => {
      if (nextIsCurrent === 1) {
        db.prepare('UPDATE academic_sessions SET is_current = 0 WHERE id != ?').run(id);
      }
      db.prepare(`
        UPDATE academic_sessions
        SET name = ?, start_date = ?, end_date = ?, is_current = ?, is_active = ?
        WHERE id = ?
      `).run(
        name !== undefined ? name.trim() : existing.name,
        nextStartDate,
        nextEndDate,
        nextIsCurrent,
        nextIsActive,
        id
      );

      return db.prepare('SELECT * FROM academic_sessions WHERE id = ?').get(id);
    });

    const session = updateTx();

    logAudit(req, 'UPDATE_ACADEMIC_SESSION', 'academic_session', id, {
      name: session.name,
      is_current: session.is_current,
      is_active: session.is_active,
    });

    res.json({ message: 'Academic session updated successfully', academic_session: session });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update academic session');
  }
});

router.delete('/academic-sessions/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid academic session ID.' });
    }

    const existing = db.prepare('SELECT * FROM academic_sessions WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Academic session not found.' });
    }

    db.prepare('UPDATE academic_sessions SET is_active = 0, is_current = 0 WHERE id = ?').run(id);
    const session = db.prepare('SELECT * FROM academic_sessions WHERE id = ?').get(id);

    logAudit(req, 'DELETE_ACADEMIC_SESSION', 'academic_session', id, { name: existing.name });

    res.json({ message: 'Academic session deactivated successfully', academic_session: session });
  } catch (err) {
    handleRouteError(res, err, 'Failed to deactivate academic session');
  }
});

// =====================================================
// 4. SEMESTERS
// =====================================================

router.get('/semesters', (req, res) => {
  try {
    const { academic_session_id } = req.query;
    const conditions = [];
    const params = [];

    if (academic_session_id !== undefined && academic_session_id !== '') {
      const sessionId = parseId(academic_session_id);
      if (!sessionId) {
        return res.status(400).json({ error: 'Invalid academic_session_id filter.' });
      }
      conditions.push('sem.academic_session_id = ?');
      params.push(sessionId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const semesters = db
      .prepare(`
        SELECT sem.*,
               s.name AS academic_session_name,
               s.start_date AS academic_session_start_date,
               s.end_date AS academic_session_end_date,
               s.is_current AS academic_session_is_current
        FROM semesters sem
        INNER JOIN academic_sessions s ON sem.academic_session_id = s.id
        ${whereClause}
        ORDER BY s.start_date DESC, sem.number ASC, sem.id ASC
      `)
      .all(...params);

    res.json({ semesters });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch semesters');
  }
});

router.post('/semesters', (req, res) => {
  try {
    const { name, number, academic_session_id, start_date, end_date } = req.body;

    if (!isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Semester name is required.' });
    }

    const semNumber = parseId(number);
    if (!semNumber) {
      return res.status(400).json({ error: 'Semester number must be a positive integer.' });
    }

    const sessionId = parseId(academic_session_id);
    if (!sessionId) {
      return res.status(400).json({ error: 'Valid academic_session_id is required.' });
    }

    const sessionExists = db.prepare('SELECT id FROM academic_sessions WHERE id = ?').get(sessionId);
    if (!sessionExists) {
      return res.status(400).json({ error: 'Academic session does not exist.' });
    }

    if (start_date && !isValidDateString(start_date)) {
      return res.status(400).json({ error: 'Invalid start_date.' });
    }
    if (end_date && !isValidDateString(end_date)) {
      return res.status(400).json({ error: 'Invalid end_date.' });
    }
    if (start_date && end_date && new Date(start_date) > new Date(end_date)) {
      return res.status(400).json({ error: 'start_date cannot be later than end_date.' });
    }

    const result = db
      .prepare(`
        INSERT INTO semesters (name, number, academic_session_id, start_date, end_date)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(
        name.trim(),
        semNumber,
        sessionId,
        isNonEmptyString(start_date) ? start_date.trim() : null,
        isNonEmptyString(end_date) ? end_date.trim() : null
      );

    const semester = db
      .prepare(`
        SELECT sem.*, s.name AS academic_session_name
        FROM semesters sem
        INNER JOIN academic_sessions s ON sem.academic_session_id = s.id
        WHERE sem.id = ?
      `)
      .get(result.lastInsertRowid);

    logAudit(req, 'CREATE_SEMESTER', 'semester', semester.id, {
      name: semester.name,
      number: semester.number,
      academic_session_id: semester.academic_session_id,
    });

    res.status(201).json({ message: 'Semester created successfully', semester });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create semester');
  }
});

router.put('/semesters/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid semester ID.' });
    }

    const existing = db.prepare('SELECT * FROM semesters WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Semester not found.' });
    }

    const { name, number, academic_session_id, start_date, end_date, is_active } = req.body;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Semester name cannot be empty.' });
    }

    let semNumber = existing.number;
    if (number !== undefined) {
      semNumber = parseId(number);
      if (!semNumber) {
        return res.status(400).json({ error: 'Semester number must be a positive integer.' });
      }
    }

    let sessionId = existing.academic_session_id;
    if (academic_session_id !== undefined) {
      sessionId = parseId(academic_session_id);
      if (!sessionId) {
        return res.status(400).json({ error: 'Invalid academic_session_id.' });
      }
      const sessionExists = db.prepare('SELECT id FROM academic_sessions WHERE id = ?').get(sessionId);
      if (!sessionExists) {
        return res.status(400).json({ error: 'Academic session does not exist.' });
      }
    }

    if (start_date !== undefined && start_date !== null && start_date !== '' && !isValidDateString(start_date)) {
      return res.status(400).json({ error: 'Invalid start_date.' });
    }
    if (end_date !== undefined && end_date !== null && end_date !== '' && !isValidDateString(end_date)) {
      return res.status(400).json({ error: 'Invalid end_date.' });
    }

    const nextStartDate =
      start_date !== undefined ? (isNonEmptyString(start_date) ? start_date.trim() : null) : existing.start_date;
    const nextEndDate =
      end_date !== undefined ? (isNonEmptyString(end_date) ? end_date.trim() : null) : existing.end_date;

    if (nextStartDate && nextEndDate && new Date(nextStartDate) > new Date(nextEndDate)) {
      return res.status(400).json({ error: 'start_date cannot be later than end_date.' });
    }

    db.prepare(`
      UPDATE semesters
      SET name = ?, number = ?, academic_session_id = ?, start_date = ?, end_date = ?, is_active = ?
      WHERE id = ?
    `).run(
      name !== undefined ? name.trim() : existing.name,
      semNumber,
      sessionId,
      nextStartDate,
      nextEndDate,
      is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active,
      id
    );

    const semester = db
      .prepare(`
        SELECT sem.*, s.name AS academic_session_name
        FROM semesters sem
        INNER JOIN academic_sessions s ON sem.academic_session_id = s.id
        WHERE sem.id = ?
      `)
      .get(id);

    logAudit(req, 'UPDATE_SEMESTER', 'semester', id, {
      name: semester.name,
      number: semester.number,
      is_active: semester.is_active,
    });

    res.json({ message: 'Semester updated successfully', semester });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update semester');
  }
});

// =====================================================
// 5. COURSES
// =====================================================

router.get('/courses', (req, res) => {
  try {
    const { department_id, semester_number, is_active } = req.query;
    const conditions = [];
    const params = [];

    if (department_id !== undefined && department_id !== '') {
      const deptId = parseId(department_id);
      if (!deptId) {
        return res.status(400).json({ error: 'Invalid department_id filter.' });
      }
      conditions.push('c.department_id = ?');
      params.push(deptId);
    }

    if (semester_number !== undefined && semester_number !== '') {
      const semNum = parseId(semester_number);
      if (!semNum) {
        return res.status(400).json({ error: 'Invalid semester_number filter.' });
      }
      conditions.push('c.semester_number = ?');
      params.push(semNum);
    }

    if (is_active !== undefined && is_active !== '') {
      conditions.push('c.is_active = ?');
      params.push(toBooleanInt(is_active, 1));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const courses = db
      .prepare(`
        SELECT c.*,
               d.name AS department_name,
               d.code AS department_code
        FROM courses c
        LEFT JOIN departments d ON c.department_id = d.id
        ${whereClause}
        ORDER BY c.code ASC
      `)
      .all(...params);

    res.json({ courses });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch courses');
  }
});

router.post('/courses', (req, res) => {
  try {
    const { code, name, department_id, semester_number, credits, max_marks, passing_marks } = req.body;

    if (!isNonEmptyString(code) || !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Course code and name are required.' });
    }

    let departmentId = null;
    if (department_id !== undefined && department_id !== null && department_id !== '') {
      departmentId = parseId(department_id);
      if (!departmentId) {
        return res.status(400).json({ error: 'Invalid department_id.' });
      }
      const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(departmentId);
      if (!dept) {
        return res.status(400).json({ error: 'Department does not exist.' });
      }
    }

    let semNum = null;
    if (semester_number !== undefined && semester_number !== null && semester_number !== '') {
      semNum = parseId(semester_number);
      if (!semNum) {
        return res.status(400).json({ error: 'semester_number must be a positive integer.' });
      }
    }

    const parsedCredits = credits !== undefined && credits !== '' ? Number(credits) : 0;
    const parsedMaxMarks = max_marks !== undefined && max_marks !== '' ? Number(max_marks) : 100;
    const parsedPassingMarks = passing_marks !== undefined && passing_marks !== '' ? Number(passing_marks) : 40;

    if (!Number.isInteger(parsedCredits) || parsedCredits < 0) {
      return res.status(400).json({ error: 'credits must be a non-negative integer.' });
    }
    if (!Number.isInteger(parsedMaxMarks) || parsedMaxMarks <= 0) {
      return res.status(400).json({ error: 'max_marks must be a positive integer.' });
    }
    if (!Number.isInteger(parsedPassingMarks) || parsedPassingMarks < 0 || parsedPassingMarks > parsedMaxMarks) {
      return res.status(400).json({ error: 'passing_marks must be between 0 and max_marks.' });
    }

    const result = db
      .prepare(`
        INSERT INTO courses (code, name, department_id, semester_number, credits, max_marks, passing_marks)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        code.trim().toUpperCase(),
        name.trim(),
        departmentId,
        semNum,
        parsedCredits,
        parsedMaxMarks,
        parsedPassingMarks
      );

    const course = db
      .prepare(`
        SELECT c.*, d.name AS department_name, d.code AS department_code
        FROM courses c
        LEFT JOIN departments d ON c.department_id = d.id
        WHERE c.id = ?
      `)
      .get(result.lastInsertRowid);

    logAudit(req, 'CREATE_COURSE', 'course', course.id, {
      code: course.code,
      name: course.name,
    });

    res.status(201).json({ message: 'Course created successfully', course });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create course');
  }
});

router.put('/courses/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid course ID.' });
    }

    const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const { code, name, department_id, semester_number, credits, max_marks, passing_marks, is_active } = req.body;

    if (code !== undefined && !isNonEmptyString(code)) {
      return res.status(400).json({ error: 'Course code cannot be empty.' });
    }
    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Course name cannot be empty.' });
    }

    let departmentId = existing.department_id;
    if (department_id !== undefined) {
      if (department_id === null || department_id === '') {
        departmentId = null;
      } else {
        departmentId = parseId(department_id);
        if (!departmentId) {
          return res.status(400).json({ error: 'Invalid department_id.' });
        }
        const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(departmentId);
        if (!dept) {
          return res.status(400).json({ error: 'Department does not exist.' });
        }
      }
    }

    let semNum = existing.semester_number;
    if (semester_number !== undefined) {
      if (semester_number === null || semester_number === '') {
        semNum = null;
      } else {
        semNum = parseId(semester_number);
        if (!semNum) {
          return res.status(400).json({ error: 'semester_number must be a positive integer.' });
        }
      }
    }

    const nextCredits = credits !== undefined ? Number(credits) : existing.credits;
    const nextMaxMarks = max_marks !== undefined ? Number(max_marks) : existing.max_marks;
    const nextPassingMarks = passing_marks !== undefined ? Number(passing_marks) : existing.passing_marks;

    if (!Number.isInteger(nextCredits) || nextCredits < 0) {
      return res.status(400).json({ error: 'credits must be a non-negative integer.' });
    }
    if (!Number.isInteger(nextMaxMarks) || nextMaxMarks <= 0) {
      return res.status(400).json({ error: 'max_marks must be a positive integer.' });
    }
    if (!Number.isInteger(nextPassingMarks) || nextPassingMarks < 0 || nextPassingMarks > nextMaxMarks) {
      return res.status(400).json({ error: 'passing_marks must be between 0 and max_marks.' });
    }

    db.prepare(`
      UPDATE courses
      SET code = ?, name = ?, department_id = ?, semester_number = ?, credits = ?, max_marks = ?, passing_marks = ?, is_active = ?
      WHERE id = ?
    `).run(
      code !== undefined ? code.trim().toUpperCase() : existing.code,
      name !== undefined ? name.trim() : existing.name,
      departmentId,
      semNum,
      nextCredits,
      nextMaxMarks,
      nextPassingMarks,
      is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active,
      id
    );

    const course = db
      .prepare(`
        SELECT c.*, d.name AS department_name, d.code AS department_code
        FROM courses c
        LEFT JOIN departments d ON c.department_id = d.id
        WHERE c.id = ?
      `)
      .get(id);

    logAudit(req, 'UPDATE_COURSE', 'course', id, {
      code: course.code,
      name: course.name,
      is_active: course.is_active,
    });

    res.json({ message: 'Course updated successfully', course });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update course');
  }
});

router.delete('/courses/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid course ID.' });
    }

    const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    db.prepare('UPDATE courses SET is_active = 0 WHERE id = ?').run(id);
    const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);

    logAudit(req, 'DELETE_COURSE', 'course', id, { code: existing.code });

    res.json({ message: 'Course deactivated successfully', course });
  } catch (err) {
    handleRouteError(res, err, 'Failed to deactivate course');
  }
});

// =====================================================
// 6. COURSE-FACULTY ASSIGNMENT
// =====================================================

router.get('/course-faculty', (req, res) => {
  try {
    const { course_id, faculty_id, academic_session_id } = req.query;
    const conditions = [];
    const params = [];

    if (course_id) {
      const parsedCourseId = parseId(course_id);
      if (!parsedCourseId) return res.status(400).json({ error: 'Invalid course_id filter.' });
      conditions.push('cf.course_id = ?');
      params.push(parsedCourseId);
    }
    if (faculty_id) {
      const parsedFacultyId = parseId(faculty_id);
      if (!parsedFacultyId) return res.status(400).json({ error: 'Invalid faculty_id filter.' });
      conditions.push('cf.faculty_id = ?');
      params.push(parsedFacultyId);
    }
    if (academic_session_id) {
      const parsedSessionId = parseId(academic_session_id);
      if (!parsedSessionId) return res.status(400).json({ error: 'Invalid academic_session_id filter.' });
      conditions.push('cf.academic_session_id = ?');
      params.push(parsedSessionId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const assignments = db
      .prepare(`
        SELECT cf.*,
               c.code AS course_code,
               c.name AS course_name,
               c.semester_number,
               d.name AS department_name,
               u.user_id AS faculty_user_id,
               u.email AS faculty_email,
               TRIM(u.first_name || ' ' || u.last_name) AS faculty_name,
               fp.faculty_id AS faculty_code,
               fp.designation AS faculty_designation,
               s.name AS academic_session_name,
               s.is_current AS academic_session_is_current
        FROM course_faculty cf
        INNER JOIN courses c ON cf.course_id = c.id
        LEFT JOIN departments d ON c.department_id = d.id
        INNER JOIN users u ON cf.faculty_id = u.id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        INNER JOIN academic_sessions s ON cf.academic_session_id = s.id
        ${whereClause}
        ORDER BY s.start_date DESC, c.code ASC
      `)
      .all(...params);

    res.json({ assignments });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch course-faculty assignments');
  }
});

router.post('/course-faculty', (req, res) => {
  try {
    const courseId = parseId(req.body.course_id);
    const facultyId = parseId(req.body.faculty_id);
    const sessionId = parseId(req.body.academic_session_id);

    if (!courseId || !facultyId || !sessionId) {
      return res.status(400).json({
        error: 'Valid course_id, faculty_id, and academic_session_id are required.',
      });
    }

    const course = db.prepare('SELECT id, code, name FROM courses WHERE id = ? AND is_active = 1').get(courseId);
    if (!course) {
      return res.status(400).json({ error: 'Course does not exist or is inactive.' });
    }

    const faculty = db
      .prepare("SELECT id, email FROM users WHERE id = ? AND role = 'faculty' AND is_active = 1")
      .get(facultyId);
    if (!faculty) {
      return res.status(400).json({ error: 'Faculty user does not exist or is inactive.' });
    }

    const session = db
      .prepare('SELECT id, name FROM academic_sessions WHERE id = ? AND is_active = 1')
      .get(sessionId);
    if (!session) {
      return res.status(400).json({ error: 'Academic session does not exist or is inactive.' });
    }

    const result = db
      .prepare(`
        INSERT INTO course_faculty (course_id, faculty_id, academic_session_id)
        VALUES (?, ?, ?)
      `)
      .run(courseId, facultyId, sessionId);

    const assignment = db
      .prepare(`
        SELECT cf.*,
               c.code AS course_code,
               c.name AS course_name,
               u.email AS faculty_email,
               TRIM(u.first_name || ' ' || u.last_name) AS faculty_name,
               fp.faculty_id AS faculty_code,
               s.name AS academic_session_name
        FROM course_faculty cf
        INNER JOIN courses c ON cf.course_id = c.id
        INNER JOIN users u ON cf.faculty_id = u.id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        INNER JOIN academic_sessions s ON cf.academic_session_id = s.id
        WHERE cf.id = ?
      `)
      .get(result.lastInsertRowid);

    logAudit(req, 'ASSIGN_COURSE_FACULTY', 'course_faculty', assignment.id, {
      course_id: courseId,
      faculty_id: facultyId,
      academic_session_id: sessionId,
    });

    res.status(201).json({ message: 'Faculty assigned to course successfully', assignment });
  } catch (err) {
    handleRouteError(res, err, 'Failed to assign faculty to course');
  }
});

router.delete('/course-faculty/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid assignment ID.' });
    }

    const existing = db.prepare('SELECT * FROM course_faculty WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Course-faculty assignment not found.' });
    }

    db.prepare('DELETE FROM course_faculty WHERE id = ?').run(id);

    logAudit(req, 'REMOVE_COURSE_FACULTY', 'course_faculty', id, existing);

    res.json({ message: 'Course-faculty assignment removed successfully' });
  } catch (err) {
    handleRouteError(res, err, 'Failed to remove course-faculty assignment');
  }
});

// =====================================================
// 7. HALLS
// =====================================================

router.get('/halls', (req, res) => {
  try {
    const { is_active } = req.query;
    const conditions = [];
    const params = [];

    if (is_active !== undefined && is_active !== '') {
      conditions.push('is_active = ?');
      params.push(toBooleanInt(is_active, 1));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const halls = db.prepare(`SELECT * FROM halls ${whereClause} ORDER BY name ASC`).all(...params);

    res.json({ halls });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch halls');
  }
});

router.post('/halls', (req, res) => {
  try {
    const { name, code, building, floor, capacity } = req.body;

    if (!isNonEmptyString(name) || !isNonEmptyString(code)) {
      return res.status(400).json({ error: 'Hall name and code are required.' });
    }

    const parsedCapacity = capacity !== undefined && capacity !== '' ? Number(capacity) : 0;
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 0) {
      return res.status(400).json({ error: 'Hall capacity must be a non-negative integer.' });
    }

    const result = db
      .prepare(`
        INSERT INTO halls (name, code, building, floor, capacity)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(
        name.trim(),
        code.trim().toUpperCase(),
        isNonEmptyString(building) ? building.trim() : null,
        isNonEmptyString(floor) ? floor.trim() : floor !== undefined && floor !== null ? String(floor).trim() : null,
        parsedCapacity
      );

    const hall = db.prepare('SELECT * FROM halls WHERE id = ?').get(result.lastInsertRowid);

    logAudit(req, 'CREATE_HALL', 'hall', hall.id, { name: hall.name, code: hall.code });

    res.status(201).json({ message: 'Hall created successfully', hall });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create hall');
  }
});

router.put('/halls/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid hall ID.' });
    }

    const existing = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Hall not found.' });
    }

    const { name, code, building, floor, capacity, is_active } = req.body;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Hall name cannot be empty.' });
    }
    if (code !== undefined && !isNonEmptyString(code)) {
      return res.status(400).json({ error: 'Hall code cannot be empty.' });
    }

    const nextCapacity = capacity !== undefined ? Number(capacity) : existing.capacity;
    if (!Number.isInteger(nextCapacity) || nextCapacity < 0) {
      return res.status(400).json({ error: 'Hall capacity must be a non-negative integer.' });
    }

    const nextFloor =
      floor !== undefined
        ? floor === null || floor === ''
          ? null
          : String(floor).trim()
        : existing.floor;

    db.prepare(`
      UPDATE halls
      SET name = ?, code = ?, building = ?, floor = ?, capacity = ?, is_active = ?
      WHERE id = ?
    `).run(
      name !== undefined ? name.trim() : existing.name,
      code !== undefined ? code.trim().toUpperCase() : existing.code,
      building !== undefined ? (isNonEmptyString(building) ? building.trim() : null) : existing.building,
      nextFloor,
      nextCapacity,
      is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active,
      id
    );

    const hall = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);

    logAudit(req, 'UPDATE_HALL', 'hall', id, { name: hall.name, code: hall.code, is_active: hall.is_active });

    res.json({ message: 'Hall updated successfully', hall });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update hall');
  }
});

router.delete('/halls/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid hall ID.' });
    }

    const existing = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Hall not found.' });
    }

    db.prepare('UPDATE halls SET is_active = 0 WHERE id = ?').run(id);
    const hall = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);

    logAudit(req, 'DELETE_HALL', 'hall', id, { code: existing.code });

    res.json({ message: 'Hall deactivated successfully', hall });
  } catch (err) {
    handleRouteError(res, err, 'Failed to deactivate hall');
  }
});

// =====================================================
// 8. EXAMINATION TYPES
// =====================================================

router.get('/examination-types', (req, res) => {
  try {
    const examinationTypes = db
      .prepare('SELECT * FROM examination_types ORDER BY id ASC')
      .all();

    res.json({ examination_types: examinationTypes });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch examination types');
  }
});

// =====================================================
// 9. FEE STRUCTURES
// =====================================================

router.get('/fee-structures', (req, res) => {
  try {
    const { examination_type_id, department_id, is_active } = req.query;
    const conditions = [];
    const params = [];

    if (examination_type_id !== undefined && examination_type_id !== '') {
      const typeId = parseId(examination_type_id);
      if (!typeId) return res.status(400).json({ error: 'Invalid examination_type_id filter.' });
      conditions.push('fs.examination_type_id = ?');
      params.push(typeId);
    }

    if (department_id !== undefined && department_id !== '') {
      const deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id filter.' });
      conditions.push('fs.department_id = ?');
      params.push(deptId);
    }

    if (is_active !== undefined && is_active !== '') {
      conditions.push('fs.is_active = ?');
      params.push(toBooleanInt(is_active, 1));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const feeStructures = db
      .prepare(`
        SELECT fs.*,
               et.name AS examination_type_name,
               d.name AS department_name,
               d.code AS department_code
        FROM fee_structures fs
        LEFT JOIN examination_types et ON fs.examination_type_id = et.id
        LEFT JOIN departments d ON fs.department_id = d.id
        ${whereClause}
        ORDER BY fs.id DESC
      `)
      .all(...params);

    res.json({ fee_structures: feeStructures });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch fee structures');
  }
});

router.post('/fee-structures', (req, res) => {
  try {
    const { name, examination_type_id, department_id, fee_component, amount } = req.body;

    if (!isNonEmptyString(name) || !isNonEmptyString(fee_component)) {
      return res.status(400).json({ error: 'Fee structure name and fee_component are required.' });
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({ error: 'amount must be a valid non-negative number.' });
    }

    let examTypeId = null;
    if (examination_type_id !== undefined && examination_type_id !== null && examination_type_id !== '') {
      examTypeId = parseId(examination_type_id);
      if (!examTypeId) return res.status(400).json({ error: 'Invalid examination_type_id.' });
      const examType = db.prepare('SELECT id FROM examination_types WHERE id = ?').get(examTypeId);
      if (!examType) return res.status(400).json({ error: 'Examination type does not exist.' });
    }

    let deptId = null;
    if (department_id !== undefined && department_id !== null && department_id !== '') {
      deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id.' });
      const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(deptId);
      if (!dept) return res.status(400).json({ error: 'Department does not exist.' });
    }

    const result = db
      .prepare(`
        INSERT INTO fee_structures (name, examination_type_id, department_id, fee_component, amount)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(name.trim(), examTypeId, deptId, fee_component.trim(), parsedAmount);

    const feeStructure = db
      .prepare(`
        SELECT fs.*,
               et.name AS examination_type_name,
               d.name AS department_name,
               d.code AS department_code
        FROM fee_structures fs
        LEFT JOIN examination_types et ON fs.examination_type_id = et.id
        LEFT JOIN departments d ON fs.department_id = d.id
        WHERE fs.id = ?
      `)
      .get(result.lastInsertRowid);

    logAudit(req, 'CREATE_FEE_STRUCTURE', 'fee_structure', feeStructure.id, {
      name: feeStructure.name,
      fee_component: feeStructure.fee_component,
      amount: feeStructure.amount,
    });

    res.status(201).json({ message: 'Fee structure created successfully', fee_structure: feeStructure });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create fee structure');
  }
});

router.put('/fee-structures/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid fee structure ID.' });
    }

    const existing = db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fee structure not found.' });
    }

    const { name, examination_type_id, department_id, fee_component, amount, is_active } = req.body;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Fee structure name cannot be empty.' });
    }
    if (fee_component !== undefined && !isNonEmptyString(fee_component)) {
      return res.status(400).json({ error: 'fee_component cannot be empty.' });
    }

    const nextAmount = amount !== undefined ? Number(amount) : existing.amount;
    if (!Number.isFinite(nextAmount) || nextAmount < 0) {
      return res.status(400).json({ error: 'amount must be a valid non-negative number.' });
    }

    let examTypeId = existing.examination_type_id;
    if (examination_type_id !== undefined) {
      if (examination_type_id === null || examination_type_id === '') {
        examTypeId = null;
      } else {
        examTypeId = parseId(examination_type_id);
        if (!examTypeId) return res.status(400).json({ error: 'Invalid examination_type_id.' });
        const examType = db.prepare('SELECT id FROM examination_types WHERE id = ?').get(examTypeId);
        if (!examType) return res.status(400).json({ error: 'Examination type does not exist.' });
      }
    }

    let deptId = existing.department_id;
    if (department_id !== undefined) {
      if (department_id === null || department_id === '') {
        deptId = null;
      } else {
        deptId = parseId(department_id);
        if (!deptId) return res.status(400).json({ error: 'Invalid department_id.' });
        const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(deptId);
        if (!dept) return res.status(400).json({ error: 'Department does not exist.' });
      }
    }

    db.prepare(`
      UPDATE fee_structures
      SET name = ?, examination_type_id = ?, department_id = ?, fee_component = ?, amount = ?, is_active = ?
      WHERE id = ?
    `).run(
      name !== undefined ? name.trim() : existing.name,
      examTypeId,
      deptId,
      fee_component !== undefined ? fee_component.trim() : existing.fee_component,
      nextAmount,
      is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active,
      id
    );

    const feeStructure = db
      .prepare(`
        SELECT fs.*,
               et.name AS examination_type_name,
               d.name AS department_name,
               d.code AS department_code
        FROM fee_structures fs
        LEFT JOIN examination_types et ON fs.examination_type_id = et.id
        LEFT JOIN departments d ON fs.department_id = d.id
        WHERE fs.id = ?
      `)
      .get(id);

    logAudit(req, 'UPDATE_FEE_STRUCTURE', 'fee_structure', id, {
      name: feeStructure.name,
      amount: feeStructure.amount,
      is_active: feeStructure.is_active,
    });

    res.json({ message: 'Fee structure updated successfully', fee_structure: feeStructure });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update fee structure');
  }
});

router.delete('/fee-structures/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid fee structure ID.' });
    }

    const existing = db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fee structure not found.' });
    }

    db.prepare('UPDATE fee_structures SET is_active = 0 WHERE id = ?').run(id);
    const feeStructure = db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(id);

    logAudit(req, 'DELETE_FEE_STRUCTURE', 'fee_structure', id, { name: existing.name });

    res.json({ message: 'Fee structure deactivated successfully', fee_structure: feeStructure });
  } catch (err) {
    handleRouteError(res, err, 'Failed to deactivate fee structure');
  }
});

// =====================================================
// 10. USERS MANAGEMENT
// =====================================================

router.get('/users', (req, res) => {
  try {
    const { role, is_active, search } = req.query;
    const conditions = [];
    const params = [];

    if (role !== undefined && role !== '') {
      if (!['student', 'faculty', 'admin'].includes(role)) {
        return res.status(400).json({ error: "Invalid role filter. Must be 'student', 'faculty', or 'admin'." });
      }
      conditions.push('u.role = ?');
      params.push(role);
    }

    if (is_active !== undefined && is_active !== '') {
      conditions.push('u.is_active = ?');
      params.push(toBooleanInt(is_active, 1));
    }

    if (isNonEmptyString(search)) {
      const pattern = `%${search.trim()}%`;
      conditions.push(`(
        u.user_id LIKE ? OR
        u.email LIKE ? OR
        u.first_name LIKE ? OR
        u.last_name LIKE ? OR
        sp.student_id LIKE ? OR
        fp.faculty_id LIKE ?
      )`);
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const users = db
      .prepare(`
        SELECT u.id,
               u.user_id,
               u.email,
               u.role,
               u.first_name,
               u.last_name,
               u.phone,
               u.is_active,
               u.created_at,
               u.updated_at,
               sp.student_id,
               sp.current_semester,
               sp.enrollment_year,
               sp.enrollment_status,
               sp.date_of_birth,
               sp.address,
               sp.guardian_name,
               sp.guardian_phone,
               fp.faculty_id,
               fp.designation,
               fp.specialization,
               fp.date_of_joining,
               COALESCE(sp.department_id, fp.department_id) AS department_id,
               COALESCE(sd.name, fd.name) AS department_name,
               COALESCE(sd.code, fd.code) AS department_code
        FROM users u
        LEFT JOIN student_profiles sp ON u.id = sp.user_id
        LEFT JOIN faculty_profiles fp ON u.id = fp.user_id
        LEFT JOIN departments sd ON sp.department_id = sd.id
        LEFT JOIN departments fd ON fp.department_id = fd.id
        ${whereClause}
        ORDER BY u.created_at DESC, u.id DESC
      `)
      .all(...params);

    res.json({ users });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch users');
  }
});

router.post('/users/faculty', async (req, res) => {
  try {
    const {
      faculty_id,
      email,
      password,
      first_name,
      last_name,
      department_id,
      designation,
      phone,
      specialization,
      date_of_joining,
    } = req.body;

    if (!isNonEmptyString(faculty_id)) {
      return res.status(400).json({ error: 'faculty_id is required.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email is required.' });
    }
    if (!isNonEmptyString(password) || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (!isNonEmptyString(first_name) || !isNonEmptyString(last_name)) {
      return res.status(400).json({ error: 'first_name and last_name are required.' });
    }

    let deptId = null;
    if (department_id !== undefined && department_id !== null && department_id !== '') {
      deptId = parseId(department_id);
      if (!deptId) {
        return res.status(400).json({ error: 'Invalid department_id.' });
      }
      const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(deptId);
      if (!dept) {
        return res.status(400).json({ error: 'Department does not exist.' });
      }
    }

    const cleanFacultyId = faculty_id.trim();
    const cleanEmail = email.trim().toLowerCase();

    const duplicateUser = db
      .prepare('SELECT id FROM users WHERE email = ? OR user_id = ?')
      .get(cleanEmail, cleanFacultyId);
    if (duplicateUser) {
      return res.status(409).json({ error: 'A user with this email or faculty_id already exists.' });
    }

    const duplicateFaculty = db
      .prepare('SELECT id FROM faculty_profiles WHERE faculty_id = ?')
      .get(cleanFacultyId);
    if (duplicateFaculty) {
      return res.status(409).json({ error: 'A faculty profile with this faculty_id already exists.' });
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    const createFacultyTx = db.transaction(() => {
      const userResult = db
        .prepare(`
          INSERT INTO users (user_id, email, password_hash, role, first_name, last_name, phone)
          VALUES (?, ?, ?, 'faculty', ?, ?, ?)
        `)
        .run(
          cleanFacultyId,
          cleanEmail,
          passwordHash,
          first_name.trim(),
          last_name.trim(),
          isNonEmptyString(phone) ? phone.trim() : null
        );

      const newUserId = userResult.lastInsertRowid;

      db.prepare(`
        INSERT INTO faculty_profiles (user_id, faculty_id, department_id, designation, specialization, date_of_joining)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        newUserId,
        cleanFacultyId,
        deptId,
        isNonEmptyString(designation) ? designation.trim() : null,
        isNonEmptyString(specialization) ? specialization.trim() : null,
        isNonEmptyString(date_of_joining) ? date_of_joining.trim() : null
      );

      return db
        .prepare(`
          SELECT u.id,
                 u.user_id,
                 u.email,
                 u.role,
                 u.first_name,
                 u.last_name,
                 u.phone,
                 u.is_active,
                 u.created_at,
                 u.updated_at,
                 fp.faculty_id,
                 fp.department_id,
                 d.name AS department_name,
                 fp.designation,
                 fp.specialization,
                 fp.date_of_joining
          FROM users u
          INNER JOIN faculty_profiles fp ON fp.user_id = u.id
          LEFT JOIN departments d ON fp.department_id = d.id
          WHERE u.id = ?
        `)
        .get(newUserId);
    });

    const user = createFacultyTx();

    logAudit(req, 'CREATE_FACULTY_USER', 'user', user.id, {
      faculty_id: user.faculty_id,
      email: user.email,
      department_id: user.department_id,
    });

    res.status(201).json({ message: 'Faculty user created successfully', user });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create faculty user');
  }
});

router.put('/users/:id/status', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (req.user && req.user.id === id) {
      return res.status(400).json({ error: 'You cannot change your own active status.' });
    }

    const existing = db.prepare('SELECT id, user_id, email, role, is_active FROM users WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const nextStatus =
      req.body && req.body.is_active !== undefined
        ? toBooleanInt(req.body.is_active, existing.is_active)
        : existing.is_active === 1
        ? 0
        : 1;

    db.prepare(`
      UPDATE users
      SET is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, id);

    const user = db
      .prepare(`
        SELECT id, user_id, email, role, first_name, last_name, phone, is_active, created_at, updated_at
        FROM users
        WHERE id = ?
      `)
      .get(id);

    logAudit(req, 'TOGGLE_USER_STATUS', 'user', id, {
      previous_status: existing.is_active,
      new_status: nextStatus,
    });

    res.json({ message: 'User status updated successfully', user });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update user status');
  }
});

// =====================================================
// 11. INSTITUTION CONFIG
// =====================================================

router.get('/config', (req, res) => {
  try {
    const configs = db.prepare('SELECT * FROM institution_config ORDER BY id ASC').all();
    res.json({ configs });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch institution config');
  }
});

router.put('/config', (req, res) => {
  try {
    const items = Array.isArray(req.body) ? req.body : req.body?.configs;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Request body must be a non-empty array of { config_key, config_value }.' });
    }

    for (const item of items) {
      if (!item || !isNonEmptyString(item.config_key)) {
        return res.status(400).json({ error: 'Each config entry must include a non-empty config_key.' });
      }
      if (item.config_value === undefined) {
        return res.status(400).json({ error: `config_value is required for key '${item.config_key}'.` });
      }
    }

    const upsertStmt = db.prepare(`
      INSERT INTO institution_config (config_key, config_value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(config_key) DO UPDATE SET
        config_value = excluded.config_value,
        updated_at = datetime('now')
    `);

    const updateConfigTx = db.transaction(() => {
      for (const item of items) {
        const value = item.config_value === null ? '' : String(item.config_value);
        upsertStmt.run(item.config_key.trim(), value);
      }
      return db.prepare('SELECT * FROM institution_config ORDER BY id ASC').all();
    });

    const configs = updateConfigTx();

    logAudit(req, 'UPDATE_INSTITUTION_CONFIG', 'institution_config', null, {
      keys: items.map((i) => i.config_key.trim()),
    });

    res.json({ message: 'Institution configuration updated successfully', configs });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update institution configuration');
  }
});

router.post('/config/logo', handleLogoUpload, (req, res) => {
  try {
    const file = req.uploadedLogo;
    const relativeLogoPath = `/uploads/logos/${file.filename}`;

    const previous = db
      .prepare("SELECT config_value FROM institution_config WHERE config_key = 'institution_logo'")
      .get();

    db.prepare(`
      INSERT INTO institution_config (config_key, config_value, config_type, description, updated_at)
      VALUES ('institution_logo', ?, 'file', 'Path to institution logo file', datetime('now'))
      ON CONFLICT(config_key) DO UPDATE SET
        config_value = excluded.config_value,
        updated_at = datetime('now')
    `).run(relativeLogoPath);

    // Clean up previous uploaded logo file if it lived in logoUploadDir
    if (previous?.config_value && previous.config_value.startsWith('/uploads/logos/')) {
      const oldFilename = path.basename(previous.config_value);
      const oldFilePath = path.join(logoUploadDir, oldFilename);
      if (oldFilename !== file.filename && fs.existsSync(oldFilePath)) {
        try {
          fs.unlinkSync(oldFilePath);
        } catch (_) {
          // Ignore non-fatal cleanup errors
        }
      }
    }

    const config = db
      .prepare("SELECT * FROM institution_config WHERE config_key = 'institution_logo'")
      .get();

    logAudit(req, 'UPLOAD_INSTITUTION_LOGO', 'institution_config', config?.id || null, {
      logo_path: relativeLogoPath,
    });

    res.json({
      message: 'Institution logo uploaded successfully',
      logo_path: relativeLogoPath,
      config,
    });
  } catch (err) {
    handleRouteError(res, err, 'Failed to upload institution logo');
  }
});

// =====================================================
// 12. GRADING SYSTEMS
// =====================================================

function validateAndNormalizeGradeRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return { error: 'At least one grade rule is required.' };
  }

  const normalized = [];
  for (const rule of rules) {
    if (!rule || !isNonEmptyString(rule.grade)) {
      return { error: 'Each grade rule must include a non-empty grade.' };
    }
    const minPct = Number(rule.min_percentage);
    const maxPct = Number(rule.max_percentage);
    const gradePoint =
      rule.grade_point !== undefined && rule.grade_point !== null && rule.grade_point !== ''
        ? Number(rule.grade_point)
        : null;

    if (!Number.isFinite(minPct) || !Number.isFinite(maxPct) || minPct < 0 || maxPct > 100 || minPct > maxPct) {
      return { error: `Invalid percentage range for grade '${rule.grade}'. Must satisfy 0 <= min_percentage <= max_percentage <= 100.` };
    }
    if (gradePoint !== null && (!Number.isFinite(gradePoint) || gradePoint < 0)) {
      return { error: `Invalid grade_point for grade '${rule.grade}'.` };
    }

    normalized.push({
      grade: rule.grade.trim(),
      min_percentage: minPct,
      max_percentage: maxPct,
      grade_point: gradePoint,
      description: isNonEmptyString(rule.description) ? rule.description.trim() : null,
    });
  }

  return { rules: normalized };
}

function getGradingSystemWithRules(id) {
  const system = db.prepare('SELECT * FROM grading_systems WHERE id = ?').get(id);
  if (!system) return null;
  const gradeRules = db
    .prepare('SELECT * FROM grade_rules WHERE grading_system_id = ? ORDER BY min_percentage DESC, id ASC')
    .all(id);
  return { ...system, grade_rules: gradeRules };
}

router.get('/grading-systems', (req, res) => {
  try {
    const systems = db
      .prepare('SELECT * FROM grading_systems ORDER BY is_default DESC, id ASC')
      .all();

    const allRules = db
      .prepare('SELECT * FROM grade_rules ORDER BY min_percentage DESC, id ASC')
      .all();

    const rulesBySystem = new Map();
    for (const rule of allRules) {
      if (!rulesBySystem.has(rule.grading_system_id)) {
        rulesBySystem.set(rule.grading_system_id, []);
      }
      rulesBySystem.get(rule.grading_system_id).push(rule);
    }

    const gradingSystems = systems.map((sys) => ({
      ...sys,
      grade_rules: rulesBySystem.get(sys.id) || [],
    }));

    res.json({ grading_systems: gradingSystems });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch grading systems');
  }
});

router.post('/grading-systems', (req, res) => {
  try {
    const { name, is_default } = req.body;
    const rawRules = req.body.grade_rules || req.body.rules;

    if (!isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Grading system name is required.' });
    }

    const { error, rules } = validateAndNormalizeGradeRules(rawRules);
    if (error) {
      return res.status(400).json({ error });
    }

    const setDefault = toBooleanInt(is_default, 0);

    const createTx = db.transaction(() => {
      if (setDefault === 1) {
        db.prepare('UPDATE grading_systems SET is_default = 0').run();
      }

      const result = db
        .prepare('INSERT INTO grading_systems (name, is_default, is_active) VALUES (?, ?, 1)')
        .run(name.trim(), setDefault);

      const systemId = result.lastInsertRowid;
      const insertRule = db.prepare(`
        INSERT INTO grade_rules (grading_system_id, grade, min_percentage, max_percentage, grade_point, description)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const r of rules) {
        insertRule.run(systemId, r.grade, r.min_percentage, r.max_percentage, r.grade_point, r.description);
      }

      return getGradingSystemWithRules(systemId);
    });

    const gradingSystem = createTx();

    logAudit(req, 'CREATE_GRADING_SYSTEM', 'grading_system', gradingSystem.id, {
      name: gradingSystem.name,
      rules_count: gradingSystem.grade_rules.length,
    });

    res.status(201).json({ message: 'Grading system created successfully', grading_system: gradingSystem });
  } catch (err) {
    handleRouteError(res, err, 'Failed to create grading system');
  }
});

router.put('/grading-systems/:id', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid grading system ID.' });
    }

    const existing = db.prepare('SELECT * FROM grading_systems WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Grading system not found.' });
    }

    const { name, is_default, is_active } = req.body;
    const rawRules = req.body.grade_rules !== undefined ? req.body.grade_rules : req.body.rules;

    if (name !== undefined && !isNonEmptyString(name)) {
      return res.status(400).json({ error: 'Grading system name cannot be empty.' });
    }

    let validatedRules = null;
    if (rawRules !== undefined) {
      const { error, rules } = validateAndNormalizeGradeRules(rawRules);
      if (error) {
        return res.status(400).json({ error });
      }
      validatedRules = rules;
    }

    const nextActive = is_active !== undefined ? toBooleanInt(is_active, existing.is_active) : existing.is_active;
    let nextDefault = is_default !== undefined ? toBooleanInt(is_default, existing.is_default) : existing.is_default;
    if (nextActive === 0) {
      nextDefault = 0;
    }

    const updateTx = db.transaction(() => {
      if (nextDefault === 1) {
        db.prepare('UPDATE grading_systems SET is_default = 0 WHERE id != ?').run(id);
      }

      db.prepare(`
        UPDATE grading_systems
        SET name = ?, is_default = ?, is_active = ?
        WHERE id = ?
      `).run(
        name !== undefined ? name.trim() : existing.name,
        nextDefault,
        nextActive,
        id
      );

      if (validatedRules !== null) {
        db.prepare('DELETE FROM grade_rules WHERE grading_system_id = ?').run(id);
        const insertRule = db.prepare(`
          INSERT INTO grade_rules (grading_system_id, grade, min_percentage, max_percentage, grade_point, description)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const r of validatedRules) {
          insertRule.run(id, r.grade, r.min_percentage, r.max_percentage, r.grade_point, r.description);
        }
      }

      return getGradingSystemWithRules(id);
    });

    const gradingSystem = updateTx();

    logAudit(req, 'UPDATE_GRADING_SYSTEM', 'grading_system', id, {
      name: gradingSystem.name,
      is_default: gradingSystem.is_default,
      is_active: gradingSystem.is_active,
    });

    res.json({ message: 'Grading system updated successfully', grading_system: gradingSystem });
  } catch (err) {
    handleRouteError(res, err, 'Failed to update grading system');
  }
});

router.post('/grading-systems/:id/set-default', (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid grading system ID.' });
    }

    const existing = db.prepare('SELECT * FROM grading_systems WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Grading system not found.' });
    }
    if (existing.is_active === 0) {
      return res.status(400).json({ error: 'Cannot set an inactive grading system as default.' });
    }

    const setDefaultTx = db.transaction(() => {
      db.prepare('UPDATE grading_systems SET is_default = 0').run();
      db.prepare('UPDATE grading_systems SET is_default = 1 WHERE id = ?').run(id);
      return getGradingSystemWithRules(id);
    });

    const gradingSystem = setDefaultTx();

    logAudit(req, 'SET_DEFAULT_GRADING_SYSTEM', 'grading_system', id, { name: existing.name });

    res.json({ message: 'Default grading system updated successfully', grading_system: gradingSystem });
  } catch (err) {
    handleRouteError(res, err, 'Failed to set default grading system');
  }
});

// =====================================================
// 13. REPORTS
// =====================================================

router.get('/reports/registrations', (req, res) => {
  try {
    const { examination_id, department_id, registration_status, payment_status, start_date, end_date } = req.query;
    const conditions = [];
    const params = [];

    if (examination_id) {
      const examId = parseId(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('er.examination_id = ?');
      params.push(examId);
    }

    if (department_id) {
      const deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id filter.' });
      conditions.push('sp.department_id = ?');
      params.push(deptId);
    }

    if (registration_status) {
      conditions.push('er.registration_status = ?');
      params.push(registration_status);
    }

    if (payment_status) {
      conditions.push('er.payment_status = ?');
      params.push(payment_status);
    }

    if (start_date) {
      if (!isValidDateString(start_date)) return res.status(400).json({ error: 'Invalid start_date filter.' });
      conditions.push('date(er.registration_date) >= date(?)');
      params.push(start_date.trim());
    }

    if (end_date) {
      if (!isValidDateString(end_date)) return res.status(400).json({ error: 'Invalid end_date filter.' });
      conditions.push('date(er.registration_date) <= date(?)');
      params.push(end_date.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db
      .prepare(`
        SELECT er.id,
               er.registration_number,
               er.student_id AS student_user_id,
               er.examination_id,
               er.registration_date,
               er.total_fee,
               er.payment_status,
               er.registration_status,
               sp.student_id AS student_roll_number,
               TRIM(u.first_name || ' ' || u.last_name) AS student_name,
               u.email AS student_email,
               d.name AS department_name,
               d.code AS department_code,
               e.name AS examination_name,
               (SELECT COUNT(*) FROM exam_registration_courses erc WHERE erc.registration_id = er.id) AS courses_count
        FROM exam_registrations er
        INNER JOIN users u ON er.student_id = u.id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        LEFT JOIN departments d ON sp.department_id = d.id
        INNER JOIN examinations e ON er.examination_id = e.id
        ${whereClause}
        ORDER BY er.registration_date DESC, er.id DESC
      `)
      .all(...params);

    const summary = records.reduce(
      (acc, row) => {
        acc.total_registrations += 1;
        acc[row.registration_status] = (acc[row.registration_status] || 0) + 1;
        acc.total_fee_amount += Number(row.total_fee || 0);
        if (row.payment_status === 'completed') {
          acc.paid_fee_amount += Number(row.total_fee || 0);
        }
        return acc;
      },
      {
        total_registrations: 0,
        pending: 0,
        confirmed: 0,
        cancelled: 0,
        rejected: 0,
        total_fee_amount: 0,
        paid_fee_amount: 0,
      }
    );

    res.json({ summary, records });
  } catch (err) {
    handleRouteError(res, err, 'Failed to generate registration report');
  }
});

router.get('/reports/payments', (req, res) => {
  try {
    const { examination_id, department_id, payment_status, payment_method, start_date, end_date } = req.query;
    const conditions = [];
    const params = [];

    if (examination_id) {
      const examId = parseId(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('er.examination_id = ?');
      params.push(examId);
    }

    if (department_id) {
      const deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id filter.' });
      conditions.push('sp.department_id = ?');
      params.push(deptId);
    }

    if (payment_status) {
      conditions.push('pt.payment_status = ?');
      params.push(payment_status);
    }

    if (payment_method) {
      conditions.push('pt.payment_method = ?');
      params.push(payment_method);
    }

    if (start_date) {
      if (!isValidDateString(start_date)) return res.status(400).json({ error: 'Invalid start_date filter.' });
      conditions.push('date(COALESCE(pt.payment_date, pt.created_at)) >= date(?)');
      params.push(start_date.trim());
    }

    if (end_date) {
      if (!isValidDateString(end_date)) return res.status(400).json({ error: 'Invalid end_date filter.' });
      conditions.push('date(COALESCE(pt.payment_date, pt.created_at)) <= date(?)');
      params.push(end_date.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db
      .prepare(`
        SELECT pt.*,
               er.registration_number,
               er.examination_id,
               e.name AS examination_name,
               sp.student_id AS student_roll_number,
               TRIM(u.first_name || ' ' || u.last_name) AS student_name,
               u.email AS student_email,
               d.name AS department_name
        FROM payment_transactions pt
        INNER JOIN exam_registrations er ON pt.registration_id = er.id
        INNER JOIN examinations e ON er.examination_id = e.id
        INNER JOIN users u ON pt.student_id = u.id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        LEFT JOIN departments d ON sp.department_id = d.id
        ${whereClause}
        ORDER BY COALESCE(pt.payment_date, pt.created_at) DESC, pt.id DESC
      `)
      .all(...params);

    const summary = records.reduce(
      (acc, row) => {
        acc.total_transactions += 1;
        const amt = Number(row.amount || 0);
        if (row.payment_status === 'completed') {
          acc.completed_count += 1;
          acc.total_collected += amt;
        } else if (row.payment_status === 'refunded') {
          acc.refunded_count += 1;
          acc.total_refunded += amt;
        } else if (row.payment_status === 'failed' || row.payment_status === 'cancelled') {
          acc.failed_count += 1;
        } else {
          acc.pending_count += 1;
        }
        return acc;
      },
      {
        total_transactions: 0,
        completed_count: 0,
        pending_count: 0,
        failed_count: 0,
        refunded_count: 0,
        total_collected: 0,
        total_refunded: 0,
      }
    );

    res.json({ summary, records });
  } catch (err) {
    handleRouteError(res, err, 'Failed to generate payment report');
  }
});

router.get('/reports/attendance', (req, res) => {
  try {
    const { examination_id, course_id, department_id, status } = req.query;
    const conditions = [];
    const params = [];

    if (examination_id) {
      const examId = parseId(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('ar.examination_id = ?');
      params.push(examId);
    }

    if (course_id) {
      const courseId = parseId(course_id);
      if (!courseId) return res.status(400).json({ error: 'Invalid course_id filter.' });
      conditions.push('ar.course_id = ?');
      params.push(courseId);
    }

    if (department_id) {
      const deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id filter.' });
      conditions.push('c.department_id = ?');
      params.push(deptId);
    }

    if (status) {
      if (!['present', 'absent'].includes(status)) {
        return res.status(400).json({ error: "Invalid status filter. Must be 'present' or 'absent'." });
      }
      conditions.push('ar.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db
      .prepare(`
        SELECT ar.*,
               e.name AS examination_name,
               c.code AS course_code,
               c.name AS course_name,
               d.name AS department_name,
               sp.student_id AS student_roll_number,
               TRIM(su.first_name || ' ' || su.last_name) AS student_name,
               TRIM(fu.first_name || ' ' || fu.last_name) AS faculty_name
        FROM attendance_records ar
        INNER JOIN examinations e ON ar.examination_id = e.id
        INNER JOIN courses c ON ar.course_id = c.id
        LEFT JOIN departments d ON c.department_id = d.id
        INNER JOIN users su ON ar.student_id = su.id
        LEFT JOIN student_profiles sp ON sp.user_id = su.id
        INNER JOIN users fu ON ar.faculty_id = fu.id
        ${whereClause}
        ORDER BY ar.recorded_date DESC, c.code ASC, sp.student_id ASC
      `)
      .all(...params);

    const totalRecords = records.length;
    const presentCount = records.filter((r) => r.status === 'present').length;
    const absentCount = totalRecords - presentCount;

    const summary = {
      total_records: totalRecords,
      present_count: presentCount,
      absent_count: absentCount,
      attendance_percentage: totalRecords > 0 ? Number(((presentCount / totalRecords) * 100).toFixed(2)) : 0,
    };

    res.json({ summary, records });
  } catch (err) {
    handleRouteError(res, err, 'Failed to generate attendance report');
  }
});

router.get('/reports/results', (req, res) => {
  try {
    const { examination_id, course_id, department_id, status, grade } = req.query;
    const conditions = [];
    const params = [];

    if (examination_id) {
      const examId = parseId(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('r.examination_id = ?');
      params.push(examId);
    }

    if (course_id) {
      const courseId = parseId(course_id);
      if (!courseId) return res.status(400).json({ error: 'Invalid course_id filter.' });
      conditions.push('r.course_id = ?');
      params.push(courseId);
    }

    if (department_id) {
      const deptId = parseId(department_id);
      if (!deptId) return res.status(400).json({ error: 'Invalid department_id filter.' });
      conditions.push('c.department_id = ?');
      params.push(deptId);
    }

    if (status) {
      if (!['generated', 'published', 'withheld'].includes(status)) {
        return res.status(400).json({ error: "Invalid status filter. Must be 'generated', 'published', or 'withheld'." });
      }
      conditions.push('r.status = ?');
      params.push(status);
    }

    if (grade) {
      conditions.push('r.grade = ?');
      params.push(grade);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db
      .prepare(`
        SELECT r.*,
               e.name AS examination_name,
               c.code AS course_code,
               c.name AS course_name,
               c.passing_marks AS course_passing_marks,
               d.name AS department_name,
               sp.student_id AS student_roll_number,
               TRIM(u.first_name || ' ' || u.last_name) AS student_name
        FROM results r
        INNER JOIN examinations e ON r.examination_id = e.id
        INNER JOIN courses c ON r.course_id = c.id
        LEFT JOIN departments d ON c.department_id = d.id
        INNER JOIN users u ON r.student_id = u.id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        ${whereClause}
        ORDER BY e.id DESC, c.code ASC, r.percentage DESC
      `)
      .all(...params);

    const totalResults = records.length;
    let publishedCount = 0;
    let withheldCount = 0;
    let passCount = 0;
    let failCount = 0;
    let percentageSum = 0;
    let highestPercentage = null;
    let lowestPercentage = null;

    for (const row of records) {
      if (row.status === 'published') publishedCount += 1;
      if (row.status === 'withheld') withheldCount += 1;

      const passingMarks = row.course_passing_marks ?? (row.max_marks * 0.4);
      const passed = row.grade !== 'F' && Number(row.marks_obtained) >= Number(passingMarks);
      if (passed) passCount += 1;
      else failCount += 1;

      const pct = Number(row.percentage || 0);
      percentageSum += pct;
      if (highestPercentage === null || pct > highestPercentage) highestPercentage = pct;
      if (lowestPercentage === null || pct < lowestPercentage) lowestPercentage = pct;
    }

    const summary = {
      total_results: totalResults,
      published_count: publishedCount,
      withheld_count: withheldCount,
      pass_count: passCount,
      fail_count: failCount,
      pass_percentage: totalResults > 0 ? Number(((passCount / totalResults) * 100).toFixed(2)) : 0,
      average_percentage: totalResults > 0 ? Number((percentageSum / totalResults).toFixed(2)) : 0,
      highest_percentage: highestPercentage ?? 0,
      lowest_percentage: lowestPercentage ?? 0,
    };

    res.json({ summary, records });
  } catch (err) {
    handleRouteError(res, err, 'Failed to generate results report');
  }
});

// =====================================================
// 14. AUDIT LOGS
// =====================================================

router.get('/audit-logs', (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const rawLimit = parseInt(req.query.limit, 10) || 20;
    const limit = Math.min(100, Math.max(1, rawLimit));
    const offset = (page - 1) * limit;

    const { user_id, action, entity_type } = req.query;
    const conditions = [];
    const params = [];

    if (user_id !== undefined && user_id !== '') {
      const parsedUserId = parseId(user_id);
      if (!parsedUserId) {
        return res.status(400).json({ error: 'Invalid user_id filter.' });
      }
      conditions.push('al.user_id = ?');
      params.push(parsedUserId);
    }

    if (isNonEmptyString(action)) {
      conditions.push('al.action = ?');
      params.push(action.trim());
    }

    if (isNonEmptyString(entity_type)) {
      conditions.push('al.entity_type = ?');
      params.push(entity_type.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = db
      .prepare(`SELECT COUNT(*) AS count FROM audit_logs al ${whereClause}`)
      .get(...params).count;

    const logs = db
      .prepare(`
        SELECT al.*,
               u.user_id AS user_code,
               u.email AS user_email,
               u.role AS user_role,
               TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS user_name
        FROM audit_logs al
        LEFT JOIN users u ON al.user_id = u.id
        ${whereClause}
        ORDER BY al.created_at DESC, al.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset);

    res.json({
      logs,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    handleRouteError(res, err, 'Failed to fetch audit logs');
  }
});

module.exports = router;

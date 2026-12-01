const express = require('express');
const multer = require('multer');
const path = require('path');
const db = require('../db');
const { MAX_FILE_SIZE, fileKey, saveFile, loadFile, sendFile } = require('../files');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx']);
const ALLOWED_MIMETYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const VALID_STATUSES = new Set(['submitted', 'under_review', 'approved', 'rejected']);

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMETYPES.has(file.mimetype)) {
    return cb(new Error('Only .pdf, .doc, and .docx files are allowed.'));
  }
  cb(null, true);
};

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE },
});

const BASE_QUESTION_PAPER_SELECT = `
  SELECT
    qp.*,
    c.code AS course_code,
    c.name AS course_name,
    e.name AS examination_name,
    u.first_name || ' ' || u.last_name AS faculty_name,
    u.user_id AS faculty_user_id,
    u.email AS faculty_email,
    r.first_name || ' ' || r.last_name AS reviewer_name,
    r.user_id AS reviewer_user_id,
    r.email AS reviewer_email
  FROM question_papers qp
  JOIN courses c ON qp.course_id = c.id
  JOIN examinations e ON qp.examination_id = e.id
  JOIN users u ON qp.faculty_id = u.id
  LEFT JOIN users r ON qp.reviewed_by = r.id
`;

async function getQuestionPaperById(id) {
  return await db.prepare(`${BASE_QUESTION_PAPER_SELECT} WHERE qp.id = ?`).get(id);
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

function handleMulterUpload(req, res, next) {
  upload.single('question_paper')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: `File exceeds the ${MAX_FILE_SIZE / 1024 ** 2} MB limit.` });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
}

// All routes require authentication
router.use(authenticateToken);

/**
 * POST /upload
 * Faculty uploads a question paper for an assigned course and examination.
 */
router.post('/upload', handleMulterUpload, async (req, res) => {
  try {
    if (req.user.role !== 'faculty') {
      return res.status(403).json({ error: 'Only faculty members can upload question papers.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Question paper file is required.' });
    }

    const body = req.body || {};
    const courseId = parsePositiveInt(body.course_id);
    const examinationId = parsePositiveInt(body.examination_id);

    if (!courseId || !examinationId) {
      return res.status(400).json({ error: 'Valid course_id and examination_id are required.' });
    }

    // 1. Verify faculty is assigned to this course (check course_faculty table)
    const courseAssignment = await db
      .prepare('SELECT id FROM course_faculty WHERE course_id = ? AND faculty_id = ?')
      .get(courseId, req.user.id);

    if (!courseAssignment) {
      return res.status(403).json({ error: 'You are not assigned to this course.' });
    }

    // 2. Verify examination exists
    const examination = await db
      .prepare('SELECT id, name FROM examinations WHERE id = ? AND is_active = 1')
      .get(examinationId);

    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    // 3. Check no paper already submitted for this course+exam by this faculty
    const existingPaper = await db
      .prepare(
        'SELECT id FROM question_papers WHERE course_id = ? AND examination_id = ? AND faculty_id = ?'
      )
      .get(courseId, examinationId, req.user.id);

    if (existingPaper) {
      return res.status(409).json({
        error: 'A question paper has already been submitted for this course and examination.',
      });
    }

    const course = await db.prepare('SELECT id, code, name FROM courses WHERE id = ?').get(courseId);
    const faculty = await db
      .prepare('SELECT first_name, last_name FROM users WHERE id = ?')
      .get(req.user.id);
    const facultyName = faculty
      ? `${faculty.first_name} ${faculty.last_name}`
      : 'Faculty member';

    // 5. Create question_papers record with status='submitted' & 6. Notify admins
    const storageKey = fileKey('questionpapers');
    const createPaperAndNotify = db.transaction(async () => {
      await saveFile(storageKey, req.file.buffer, req.file.mimetype, req.file.originalname);
      const insertResult = await db
        .prepare(
          `INSERT INTO question_papers (
            course_id, examination_id, faculty_id, file_path, file_name, file_size, file_type, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted') RETURNING id`
        )
        .run(
          courseId,
          examinationId,
          req.user.id,
          storageKey,
          req.file.originalname,
          req.file.size,
          req.file.mimetype
        );

      const paperId = insertResult.insertedId;

      const admins = await db
        .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
        .all();

      const insertNotification = db.prepare(
        `INSERT INTO notifications (user_id, title, message, type, link)
         VALUES (?, ?, ?, 'info', ?)`
      );

      const courseLabel = course ? `${course.code} - ${course.name}` : `Course #${courseId}`;
      const message = `${facultyName} submitted a question paper for ${courseLabel} (${examination.name}).`;

      for (const admin of admins) {
        await insertNotification.run(
          admin.id,
          'New Question Paper Submitted',
          message,
          `/question-papers/${paperId}`
        );
      }

      return paperId;
    });

    const paperId = await createPaperAndNotify();
    const questionPaper = await getQuestionPaperById(paperId);

    return res.status(201).json({
      message: 'Question paper uploaded successfully.',
      question_paper: questionPaper,
    });
  } catch (err) {
    console.error('Error uploading question paper:', err);
    return res.status(500).json({ error: 'Failed to upload question paper.' });
  }
});

/**
 * GET /
 * List question papers.
 * Faculty sees own submissions + papers assigned for scrutiny.
 * Admin sees all.
 * Supports filters: ?examination_id, ?course_id, ?status
 */
router.get('/', async (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user.role !== 'faculty') {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push('(qp.faculty_id = ? OR qp.reviewed_by = ?)');
      params.push(req.user.id, req.user.id);
    }

    if (req.query.examination_id !== undefined) {
      const examinationId = parsePositiveInt(req.query.examination_id);
      if (!examinationId) {
        return res.status(400).json({ error: 'Invalid examination_id filter.' });
      }
      conditions.push('qp.examination_id = ?');
      params.push(examinationId);
    }

    if (req.query.course_id !== undefined) {
      const courseId = parsePositiveInt(req.query.course_id);
      if (!courseId) {
        return res.status(400).json({ error: 'Invalid course_id filter.' });
      }
      conditions.push('qp.course_id = ?');
      params.push(courseId);
    }

    if (req.query.status !== undefined) {
      const status = String(req.query.status).trim();
      if (!VALID_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid status filter.' });
      }
      conditions.push('qp.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `${BASE_QUESTION_PAPER_SELECT} ${whereClause} ORDER BY qp.submission_date DESC, qp.id DESC`;

    const questionPapers = await db.prepare(query).all(...params);

    return res.json({
      question_papers: questionPapers,
      total: questionPapers.length,
    });
  } catch (err) {
    console.error('Error listing question papers:', err);
    return res.status(500).json({ error: 'Failed to retrieve question papers.' });
  }
});

/**
 * GET /scrutiny/pending
 * Admin: list papers pending review.
 * Faculty: list papers assigned to them for review.
 */
router.get('/scrutiny/pending', async (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user.role !== 'faculty') {
      return res.status(403).json({ error: 'Access denied.' });
    }

    let query;
    let params = [];

    if (req.user.role === 'admin') {
      query = `${BASE_QUESTION_PAPER_SELECT}
        WHERE qp.status IN ('submitted', 'under_review')
        ORDER BY qp.submission_date ASC, qp.id ASC`;
    } else {
      query = `${BASE_QUESTION_PAPER_SELECT}
        WHERE qp.reviewed_by = ? AND qp.status = 'under_review'
        ORDER BY qp.submission_date ASC, qp.id ASC`;
      params = [req.user.id];
    }

    const questionPapers = await db.prepare(query).all(...params);

    return res.json({
      question_papers: questionPapers,
      total: questionPapers.length,
    });
  } catch (err) {
    console.error('Error fetching pending scrutiny papers:', err);
    return res.status(500).json({ error: 'Failed to retrieve pending scrutiny papers.' });
  }
});

/**
 * GET /:id
 * Get question paper details.
 * Accessible by uploader faculty, assigned scrutiny faculty, or admin.
 */
router.get('/:id', async (req, res) => {
  try {
    const paperId = parsePositiveInt(req.params.id);
    if (!paperId) {
      return res.status(400).json({ error: 'Invalid question paper ID.' });
    }

    const questionPaper = await getQuestionPaperById(paperId);
    if (!questionPaper) {
      return res.status(404).json({ error: 'Question paper not found.' });
    }

    const isAdmin = req.user.role === 'admin';
    const isUploader = req.user.role === 'faculty' && questionPaper.faculty_id === req.user.id;
    const isReviewer = req.user.role === 'faculty' && questionPaper.reviewed_by === req.user.id;

    if (!isAdmin && !isUploader && !isReviewer) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    return res.json({ question_paper: questionPaper });
  } catch (err) {
    console.error('Error fetching question paper details:', err);
    return res.status(500).json({ error: 'Failed to retrieve question paper details.' });
  }
});

/**
 * GET /:id/download
 * Download question paper file.
 * Only accessible by: uploader faculty, assigned scrutiny faculty, admin.
 */
router.get('/:id/download', async (req, res) => {
  try {
    const paperId = parsePositiveInt(req.params.id);
    if (!paperId) {
      return res.status(400).json({ error: 'Invalid question paper ID.' });
    }

    const questionPaper = await db
      .prepare('SELECT id, faculty_id, reviewed_by, file_path, file_name FROM question_papers WHERE id = ?')
      .get(paperId);

    if (!questionPaper) {
      return res.status(404).json({ error: 'Question paper not found.' });
    }

    const isAdmin = req.user.role === 'admin';
    const isUploader = req.user.role === 'faculty' && questionPaper.faculty_id === req.user.id;
    const isReviewer = req.user.role === 'faculty' && questionPaper.reviewed_by === req.user.id;

    if (!isAdmin && !isUploader && !isReviewer) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const file = await loadFile(questionPaper.file_path);
    if (!file) return res.status(404).json({ error: 'Question paper file not found.' });
    return sendFile(res, file);
  } catch (err) {
    console.error('Error downloading question paper:', err);
    return res.status(500).json({ error: 'Failed to download question paper.' });
  }
});

/**
 * PUT /:id/assign-scrutiny
 * Admin assigns a question paper to a faculty reviewer for scrutiny.
 * Body: reviewer_faculty_id. Updates status to 'under_review'.
 */
router.put('/:id/assign-scrutiny', async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only admins can assign question papers for scrutiny.' });
    }

    const paperId = parsePositiveInt(req.params.id);
    if (!paperId) {
      return res.status(400).json({ error: 'Invalid question paper ID.' });
    }

    const body = req.body || {};
    const reviewerFacultyId = parsePositiveInt(body.reviewer_faculty_id);
    if (!reviewerFacultyId) {
      return res.status(400).json({ error: 'Valid reviewer_faculty_id is required.' });
    }

    const questionPaper = await getQuestionPaperById(paperId);
    if (!questionPaper) {
      return res.status(404).json({ error: 'Question paper not found.' });
    }

    if (questionPaper.status === 'approved') {
      return res.status(400).json({ error: 'Cannot assign scrutiny for an already approved question paper.' });
    }

    const reviewer = await db
      .prepare('SELECT id, first_name, last_name, role, is_active FROM users WHERE id = ?')
      .get(reviewerFacultyId);

    if (!reviewer || reviewer.role !== 'faculty' || !reviewer.is_active) {
      return res.status(400).json({ error: 'Reviewer must be an active faculty member.' });
    }

    if (reviewer.id === questionPaper.faculty_id) {
      return res.status(400).json({ error: 'Cannot assign the uploading faculty as the scrutiny reviewer.' });
    }

    const assignAndNotify = db.transaction(async () => {
      await db.prepare(
        `UPDATE question_papers
         SET reviewed_by = ?,
             status = 'under_review',
             updated_at = ecms_timestamp()
         WHERE id = ?`
      ).run(reviewerFacultyId, paperId);

      await db.prepare(
        `INSERT INTO notifications (user_id, title, message, type, link)
         VALUES (?, ?, ?, 'info', ?)`
      ).run(
        reviewerFacultyId,
        'Question Paper Assigned for Scrutiny',
        `You have been assigned to review the question paper for ${questionPaper.course_code} - ${questionPaper.course_name} (${questionPaper.examination_name}).`,
        `/question-papers/${paperId}`
      );
    });

    await assignAndNotify();
    const updatedPaper = await getQuestionPaperById(paperId);

    return res.json({
      message: 'Question paper assigned for scrutiny.',
      question_paper: updatedPaper,
    });
  } catch (err) {
    console.error('Error assigning scrutiny reviewer:', err);
    return res.status(500).json({ error: 'Failed to assign scrutiny reviewer.' });
  }
});

/**
 * PUT /:id/review
 * Assigned faculty reviewer submits scrutiny review.
 * Body: status ('approved' or 'rejected'), review_comments.
 */
router.put('/:id/review', async (req, res) => {
  try {
    if (req.user.role !== 'faculty') {
      return res.status(403).json({ error: 'Only faculty members can submit scrutiny reviews.' });
    }

    const paperId = parsePositiveInt(req.params.id);
    if (!paperId) {
      return res.status(400).json({ error: 'Invalid question paper ID.' });
    }

    const body = req.body || {};
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    if (status !== 'approved' && status !== 'rejected') {
      return res.status(400).json({ error: "Status must be 'approved' or 'rejected'." });
    }

    const reviewComments =
      body.review_comments !== undefined && body.review_comments !== null
        ? String(body.review_comments).trim()
        : null;

    const questionPaper = await getQuestionPaperById(paperId);
    if (!questionPaper) {
      return res.status(404).json({ error: 'Question paper not found.' });
    }

    // 1. Verify this faculty is the assigned reviewer
    if (questionPaper.reviewed_by !== req.user.id) {
      return res.status(403).json({
        error: 'You are not the assigned reviewer for this question paper.',
      });
    }

    if (questionPaper.status !== 'under_review') {
      return res.status(400).json({
        error: 'This question paper is not currently under review.',
      });
    }

    // 2. Update question_papers status and review fields & 3. Notify original uploader
    const submitReviewAndNotify = db.transaction(async () => {
      await db.prepare(
        `UPDATE question_papers
         SET status = ?,
             review_comments = ?,
             reviewed_date = ecms_timestamp(),
             updated_at = ecms_timestamp()
         WHERE id = ?`
      ).run(status, reviewComments, paperId);

      const notificationType = status === 'approved' ? 'success' : 'warning';
      const title =
        status === 'approved' ? 'Question Paper Approved' : 'Question Paper Rejected';
      const commentsNote = reviewComments ? ` Comments: ${reviewComments}` : '';
      const message = `Your question paper for ${questionPaper.course_code} - ${questionPaper.course_name} (${questionPaper.examination_name}) has been ${status}.${commentsNote}`;

      await db.prepare(
        `INSERT INTO notifications (user_id, title, message, type, link)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        questionPaper.faculty_id,
        title,
        message,
        notificationType,
        `/question-papers/${paperId}`
      );
    });

    await submitReviewAndNotify();
    const updatedPaper = await getQuestionPaperById(paperId);

    return res.json({
      message: `Question paper ${status} successfully.`,
      question_paper: updatedPaper,
    });
  } catch (err) {
    console.error('Error submitting scrutiny review:', err);
    return res.status(500).json({ error: 'Failed to submit scrutiny review.' });
  }
});

module.exports = router;

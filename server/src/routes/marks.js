const express = require('express');
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Ensure upload directories exist
const UPLOAD_BASE_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', 'uploads');
const GRADECARDS_DIR = path.join(UPLOAD_BASE_DIR, 'gradecards');

function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

ensureDirectoryExists(UPLOAD_BASE_DIR);
ensureDirectoryExists(GRADECARDS_DIR);

// All marks, results, and grade card routes require authentication
router.use(authenticateToken);

// =====================================================
// HELPERS
// =====================================================

function getCurrentUserId(req) {
  return req.user?.id;
}

const requireRole = authorizeRoles;

function parsePositiveInt(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function getInstitutionConfig() {
  const rows = db.prepare('SELECT config_key, config_value FROM institution_config').all();
  const config = {};
  for (const row of rows) {
    config[row.config_key] = row.config_value;
  }
  return config;
}

function resolveLogoPath(logoValue) {
  if (!logoValue || typeof logoValue !== 'string') return null;
  const trimmed = logoValue.trim();
  if (!trimmed) return null;

  const noLeadingSlash = trimmed.replace(/^\/+/, '');
  const withoutUploadsPrefix = noLeadingSlash.replace(/^uploads\/+/, '');

  const candidates = [
    path.isAbsolute(trimmed) ? trimmed : path.resolve(trimmed),
    path.resolve(UPLOAD_BASE_DIR, withoutUploadsPrefix),
    path.resolve(UPLOAD_BASE_DIR, noLeadingSlash),
    path.resolve(__dirname, '..', noLeadingSlash),
    path.resolve(__dirname, '..', '..', noLeadingSlash)
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      if (['.png', '.jpg', '.jpeg'].includes(ext)) {
        return candidate;
      }
    }
  }
  return null;
}

function resolveGradeCardFilePath(storedPath) {
  if (!storedPath || typeof storedPath !== 'string') return null;
  const basename = path.basename(storedPath);
  const candidates = [
    path.isAbsolute(storedPath) ? storedPath : path.resolve(storedPath),
    path.resolve(__dirname, '..', '..', storedPath),
    path.resolve(__dirname, '..', storedPath),
    path.join(GRADECARDS_DIR, basename),
    path.join(__dirname, '..', 'uploads', 'gradecards', basename),
    path.join(__dirname, '..', '..', 'uploads', 'gradecards', basename)
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function determineGrade(percentage, gradeRules) {
  if (!Array.isArray(gradeRules) || gradeRules.length === 0) {
    return { grade: null, grade_point: null };
  }

  const roundedPct = Number(percentage.toFixed(2));

  // Primary exact range match
  const exactMatch = gradeRules.find(
    (rule) => roundedPct >= rule.min_percentage && roundedPct <= rule.max_percentage
  );
  if (exactMatch) {
    return { grade: exactMatch.grade, grade_point: exactMatch.grade_point };
  }

  // Fallback for floating-point gaps between rule boundaries (gradeRules sorted DESC by min_percentage)
  const thresholdMatch = gradeRules.find((rule) => roundedPct >= rule.min_percentage);
  if (thresholdMatch) {
    return { grade: thresholdMatch.grade, grade_point: thresholdMatch.grade_point };
  }

  const lowestRule = gradeRules[gradeRules.length - 1];
  return { grade: lowestRule.grade, grade_point: lowestRule.grade_point };
}

function logAudit(userId, action, entityType, entityId, details, ipAddress) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      userId || null,
      action,
      entityType,
      entityId || null,
      typeof details === 'string' ? details : JSON.stringify(details),
      ipAddress || null
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

function generateGradeCardPdf({
  filePath,
  gradeCardNumber,
  institutionConfig,
  student,
  examination,
  results,
  summary,
  issueDate
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = fs.createWriteStream(filePath);

    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    const pageWidth = doc.page.width;
    const leftMargin = 50;
    const rightMargin = 50;
    const contentWidth = pageWidth - leftMargin - rightMargin;

    // --- HEADER WITH LOGO & INSTITUTION NAME ---
    const logoPath = resolveLogoPath(institutionConfig.institution_logo);
    let headerTextX = leftMargin;
    let headerTextWidth = contentWidth;

    if (logoPath) {
      try {
        doc.image(logoPath, leftMargin, 42, { fit: [58, 58] });
        headerTextX = leftMargin + 68;
        headerTextWidth = contentWidth - 68;
      } catch (imgErr) {
        console.error('Failed to embed institution logo in PDF:', imgErr.message);
      }
    }

    const institutionName = institutionConfig.institution_name || 'Examination Cell Management System';
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#1a202c')
      .text(institutionName.toUpperCase(), headerTextX, 46, {
        width: headerTextWidth,
        align: logoPath ? 'left' : 'center'
      });

    const contactParts = [
      institutionConfig.institution_address,
      institutionConfig.institution_phone ? `Tel: ${institutionConfig.institution_phone}` : '',
      institutionConfig.institution_email ? `Email: ${institutionConfig.institution_email}` : ''
    ].filter(Boolean);

    if (contactParts.length > 0) {
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#4a5568')
        .text(contactParts.join('  |  '), headerTextX, doc.y + 3, {
          width: headerTextWidth,
          align: logoPath ? 'left' : 'center'
        });
    }

    let y = Math.max(doc.y + 12, logoPath ? 108 : 90);
    doc
      .moveTo(leftMargin, y)
      .lineTo(pageWidth - rightMargin, y)
      .lineWidth(1.5)
      .strokeColor('#1e3a5f')
      .stroke();

    y += 12;
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor('#1e3a5f')
      .text('GRADE CARD', leftMargin, y, { width: contentWidth, align: 'center' });

    y = doc.y + 14;

    // --- STUDENT & EXAMINATION DETAILS BOX ---
    const infoBoxTop = y;
    const infoBoxHeight = 84;
    doc
      .rect(leftMargin, infoBoxTop, contentWidth, infoBoxHeight)
      .fillAndStroke('#f8fafc', '#cbd5e1');

    const col1X = leftMargin + 12;
    const col2X = leftMargin + contentWidth / 2 + 10;
    const colWidth = contentWidth / 2 - 22;

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#2d3748');
    doc.text('Student Name:', col1X, infoBoxTop + 10, { width: 85 });
    doc.font('Helvetica').text(`${student.first_name} ${student.last_name}`, col1X + 85, infoBoxTop + 10, { width: colWidth - 85 });

    doc.font('Helvetica-Bold').text('Student ID:', col1X, infoBoxTop + 28, { width: 85 });
    doc.font('Helvetica').text(student.roll_number || student.user_id || String(student.id), col1X + 85, infoBoxTop + 28, { width: colWidth - 85 });

    doc.font('Helvetica-Bold').text('Department:', col1X, infoBoxTop + 46, { width: 85 });
    doc.font('Helvetica').text(student.department_name || examination.department_name || 'N/A', col1X + 85, infoBoxTop + 46, { width: colWidth - 85 });

    doc.font('Helvetica-Bold').text('Semester:', col1X, infoBoxTop + 64, { width: 85 });
    const semesterLabel = examination.semester_name || (student.current_semester ? `Semester ${student.current_semester}` : 'N/A');
    doc.font('Helvetica').text(semesterLabel, col1X + 85, infoBoxTop + 64, { width: colWidth - 85 });

    doc.font('Helvetica-Bold').text('Grade Card No:', col2X, infoBoxTop + 10, { width: 90 });
    doc.font('Helvetica').text(gradeCardNumber, col2X + 90, infoBoxTop + 10, { width: colWidth - 90 });

    doc.font('Helvetica-Bold').text('Examination:', col2X, infoBoxTop + 28, { width: 90 });
    doc.font('Helvetica').text(examination.name, col2X + 90, infoBoxTop + 28, { width: colWidth - 90 });

    doc.font('Helvetica-Bold').text('Exam Type:', col2X, infoBoxTop + 46, { width: 90 });
    doc.font('Helvetica').text(examination.exam_type_name || 'Regular', col2X + 90, infoBoxTop + 46, { width: colWidth - 90 });

    doc.font('Helvetica-Bold').text('Session:', col2X, infoBoxTop + 64, { width: 90 });
    doc.font('Helvetica').text(examination.session_name || 'N/A', col2X + 90, infoBoxTop + 64, { width: colWidth - 90 });

    y = infoBoxTop + infoBoxHeight + 18;

    // --- MARKS & GRADES TABLE ---
    // Total width = 75 + 175 + 65 + 75 + 45 + 60 = 495.28 (~495)
    const columns = [
      { key: 'course_code', label: 'Course Code', x: leftMargin, width: 75, align: 'left' },
      { key: 'course_name', label: 'Course Name', x: leftMargin + 75, width: 175, align: 'left' },
      { key: 'max_marks', label: 'Max Marks', x: leftMargin + 250, width: 65, align: 'right' },
      { key: 'marks_obtained', label: 'Marks Obt.', x: leftMargin + 315, width: 75, align: 'right' },
      { key: 'grade', label: 'Grade', x: leftMargin + 390, width: 45, align: 'center' },
      { key: 'grade_point', label: 'Grade Pt.', x: leftMargin + 435, width: contentWidth - 435, align: 'right' }
    ];

    function drawTableHeader(startY) {
      const headerHeight = 26;
      doc
        .rect(leftMargin, startY, contentWidth, headerHeight)
        .fill('#1e3a5f');

      doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff');
      for (const col of columns) {
        doc.text(col.label, col.x + 5, startY + 8, {
          width: col.width - 10,
          align: col.align
        });
      }
      return startY + headerHeight;
    }

    y = drawTableHeader(y);

    results.forEach((item, index) => {
      doc.font('Helvetica').fontSize(9);
      const nameHeight = doc.heightOfString(item.course_name || '', {
        width: columns[1].width - 10
      });
      const rowHeight = Math.max(24, nameHeight + 12);

      if (y + rowHeight > doc.page.height - 150) {
        doc.addPage();
        y = drawTableHeader(50);
      }

      const bgColor = index % 2 === 0 ? '#ffffff' : '#f8fafc';
      doc
        .rect(leftMargin, y, contentWidth, rowHeight)
        .fillAndStroke(bgColor, '#cbd5e1');

      doc.fillColor('#1a202c').font('Helvetica').fontSize(9);
      doc.text(item.course_code || '', columns[0].x + 5, y + 7, {
        width: columns[0].width - 10,
        align: columns[0].align
      });
      doc.text(item.course_name || '', columns[1].x + 5, y + 7, {
        width: columns[1].width - 10,
        align: columns[1].align
      });
      doc.text(String(item.max_marks), columns[2].x + 5, y + 7, {
        width: columns[2].width - 10,
        align: columns[2].align
      });
      doc.text(String(item.marks_obtained), columns[3].x + 5, y + 7, {
        width: columns[3].width - 10,
        align: columns[3].align
      });
      doc.font('Helvetica-Bold').text(item.grade || '-', columns[4].x + 5, y + 7, {
        width: columns[4].width - 10,
        align: columns[4].align
      });
      doc.font('Helvetica').text(
        item.grade_point !== null && item.grade_point !== undefined ? String(item.grade_point) : '-',
        columns[5].x + 5,
        y + 7,
        {
          width: columns[5].width - 10,
          align: columns[5].align
        }
      );

      y += rowHeight;
    });

    // --- TOTALS & SUMMARY ROW ---
    if (y + 95 > doc.page.height - 80) {
      doc.addPage();
      y = 50;
    }

    const totalRowHeight = 26;
    doc
      .rect(leftMargin, y, contentWidth, totalRowHeight)
      .fillAndStroke('#edf2f7', '#cbd5e1');

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1a202c');
    doc.text('TOTAL', columns[0].x + 5, y + 8, { width: 120, align: 'left' });
    doc.text(String(summary.totalMaxMarks), columns[2].x + 5, y + 8, {
      width: columns[2].width - 10,
      align: 'right'
    });
    doc.text(String(summary.totalMarksObtained), columns[3].x + 5, y + 8, {
      width: columns[3].width - 10,
      align: 'right'
    });
    doc.text(`${summary.percentage}%`, columns[4].x + 5, y + 8, {
      width: columns[4].width + columns[5].width - 10,
      align: 'right'
    });

    y += totalRowHeight + 14;

    // SGPA & Result Summary Box
    const summaryBoxHeight = 36;
    doc
      .rect(leftMargin, y, contentWidth, summaryBoxHeight)
      .fillAndStroke('#f8fafc', '#cbd5e1');

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1a202c');
    doc.text(`Overall Percentage: ${summary.percentage}%`, leftMargin + 12, y + 12, { width: 170 });

    if (summary.sgpa !== null && summary.sgpa !== undefined) {
      doc.text(`SGPA: ${summary.sgpa}`, leftMargin + 190, y + 12, { width: 120 });
    }

    doc.text(`Result: ${summary.resultStatus}`, leftMargin + 330, y + 12, {
      width: contentWidth - 342,
      align: 'right'
    });

    y += summaryBoxHeight + 28;

    // --- ISSUE DATE & SIGNATURE LINES ---
    if (y + 80 > doc.page.height - 40) {
      doc.addPage();
      y = 50;
    }

    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#2d3748')
      .text(`Date of Issue: ${issueDate}`, leftMargin, y);

    const sigY = y + 52;
    doc
      .moveTo(leftMargin, sigY)
      .lineTo(leftMargin + 150, sigY)
      .lineWidth(1)
      .strokeColor('#4a5568')
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#2d3748')
      .text('Prepared / Verified By', leftMargin, sigY + 6, { width: 150, align: 'center' });

    const rightSigX = pageWidth - rightMargin - 170;
    doc
      .moveTo(rightSigX, sigY)
      .lineTo(rightSigX + 170, sigY)
      .lineWidth(1)
      .strokeColor('#4a5568')
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#2d3748')
      .text('Controller of Examinations', rightSigX, sigY + 6, { width: 170, align: 'center' });

    doc.end();
  });
}

// =====================================================
// MARKS ENTRY ROUTES
// =====================================================

/**
 * POST /
 * Faculty submits marks for an examination and course.
 * Body: { examination_id, course_id, marks_entries: [{ student_id, marks_obtained }] }
 */
router.post('/', requireRole('faculty', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examinationId = parsePositiveInt(req.body.examination_id);
    const courseId = parsePositiveInt(req.body.course_id);
    const { marks_entries } = req.body;

    if (!examinationId || !courseId) {
      return res.status(400).json({ error: 'Valid examination_id and course_id are required.' });
    }

    if (!Array.isArray(marks_entries) || marks_entries.length === 0) {
      return res.status(400).json({ error: 'marks_entries must be a non-empty array.' });
    }

    // 1. Verify examination exists
    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examinationId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    // Verify course exists
    const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    // 2. Verify faculty is assigned to this course
    if (req.user.role === 'faculty') {
      const assignment = db.prepare(`
        SELECT id FROM course_faculty
        WHERE course_id = ? AND faculty_id = ? AND academic_session_id = ?
      `).get(courseId, currentUserId, examination.academic_session_id);

      if (!assignment) {
        return res.status(403).json({
          error: 'You are not assigned to this course for the examination academic session.'
        });
      }
    }

    // Determine max_marks from examination_courses or courses table
    const examCourse = db.prepare(`
      SELECT max_marks, passing_marks FROM examination_courses
      WHERE examination_id = ? AND course_id = ?
    `).get(examinationId, courseId);

    const maxMarks = (examCourse && examCourse.max_marks !== null && examCourse.max_marks !== undefined)
      ? Number(examCourse.max_marks)
      : Number(course.max_marks ?? 100);

    if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
      return res.status(400).json({ error: 'Invalid max_marks configured for this course.' });
    }

    const getStudentStmt = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'");
    const getAttendanceStmt = db.prepare(`
      SELECT status FROM attendance_records
      WHERE examination_id = ? AND course_id = ? AND student_id = ?
    `);
    const getUfmStmt = db.prepare(`
      SELECT id, status, ufm_type FROM ufm_records
      WHERE examination_id = ? AND course_id = ? AND student_id = ?
        AND status IN ('reported', 'under_investigation', 'confirmed')
    `);
    const getExistingMarksStmt = db.prepare(`
      SELECT id, status FROM marks
      WHERE examination_id = ? AND course_id = ? AND student_id = ?
    `);
    const upsertMarksStmt = db.prepare(`
      INSERT INTO marks (
        examination_id, course_id, student_id, faculty_id,
        marks_obtained, max_marks, status, submitted_date,
        verified_by, verified_date, remarks, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'submitted', datetime('now'), NULL, NULL, ?, datetime('now'))
      ON CONFLICT(examination_id, course_id, student_id) DO UPDATE SET
        faculty_id = excluded.faculty_id,
        marks_obtained = excluded.marks_obtained,
        max_marks = excluded.max_marks,
        status = 'submitted',
        submitted_date = datetime('now'),
        verified_by = NULL,
        verified_date = NULL,
        remarks = COALESCE(excluded.remarks, marks.remarks),
        updated_at = datetime('now')
    `);

    const errors = [];
    const warnings = [];
    let successCount = 0;

    const submitTransaction = db.transaction((entries) => {
      for (const entry of entries) {
        const studentId = parsePositiveInt(entry?.student_id);
        const rawMarks = entry?.marks_obtained;
        const marksObtained = Number(rawMarks);

        if (!studentId) {
          errors.push({ student_id: entry?.student_id ?? null, error: 'Invalid student_id.' });
          continue;
        }

        const student = getStudentStmt.get(studentId);
        if (!student) {
          errors.push({ student_id: studentId, error: 'Student not found.' });
          continue;
        }

        if (rawMarks === undefined || rawMarks === null || rawMarks === '' || !Number.isFinite(marksObtained) || marksObtained < 0) {
          errors.push({ student_id: studentId, error: 'marks_obtained must be a non-negative number.' });
          continue;
        }

        // 3a. Validate marks <= max_marks
        if (marksObtained > maxMarks) {
          errors.push({
            student_id: studentId,
            error: `marks_obtained (${marksObtained}) exceeds max_marks (${maxMarks}).`
          });
          continue;
        }

        // Check if marks are already confirmed
        const existingMarks = getExistingMarksStmt.get(examinationId, courseId, studentId);
        if (existingMarks && existingMarks.status === 'confirmed') {
          errors.push({
            student_id: studentId,
            error: 'Marks are already confirmed and cannot be modified.'
          });
          continue;
        }

        // 3b. Check attendance (must be 'present' in attendance_records)
        const attendance = getAttendanceStmt.get(examinationId, courseId, studentId);
        if (!attendance || attendance.status !== 'present') {
          errors.push({
            student_id: studentId,
            error: attendance
              ? `Student attendance is '${attendance.status}'; must be 'present' to submit marks.`
              : 'No attendance record found; student must be marked present to submit marks.'
          });
          continue;
        }

        // 3c. Check UFM status (if confirmed UFM exists, prevent marks; if pending UFM, flag)
        const ufmRecords = getUfmStmt.all(examinationId, courseId, studentId);
        const confirmedUfm = ufmRecords.find((u) => u.status === 'confirmed');
        if (confirmedUfm) {
          errors.push({
            student_id: studentId,
            error: `Confirmed UFM record exists (${confirmedUfm.ufm_type}); marks submission prevented.`
          });
          continue;
        }

        let entryRemarks = entry.remarks || null;
        if (ufmRecords.length > 0) {
          const pendingStatuses = ufmRecords.map((u) => `${u.ufm_type}:${u.status}`).join(', ');
          warnings.push({
            student_id: studentId,
            warning: `Pending UFM record flagged (${pendingStatuses}).`
          });
          if (!entryRemarks) {
            entryRemarks = `[UFM Flagged: ${pendingStatuses}]`;
          }
        }

        // 3d. UPSERT marks record with status='submitted'
        upsertMarksStmt.run(
          examinationId,
          courseId,
          studentId,
          currentUserId,
          marksObtained,
          maxMarks,
          entryRemarks
        );
        successCount += 1;
      }
    });

    submitTransaction(marks_entries);

    if (successCount === 0 && errors.length > 0) {
      return res.status(400).json({
        error: errors[0].error,
        count: 0,
        success_count: 0,
        errors
      });
    }

    logAudit(
      currentUserId,
      'MARKS_SUBMITTED',
      'marks',
      null,
      { examination_id: examinationId, course_id: courseId, success_count: successCount, error_count: errors.length },
      req.ip
    );

    return res.status(200).json({
      message: `Successfully submitted marks for ${successCount} student(s).`,
      count: successCount,
      success_count: successCount,
      max_marks: maxMarks,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined
    });
  } catch (err) {
    console.error('Error submitting marks:', err);
    return res.status(500).json({ error: 'Failed to submit marks.' });
  }
});

/**
 * GET /
 * List marks. Faculty sees own courses, admin sees all.
 * Query params: ?examination_id, ?course_id, ?status
 */
router.get('/', requireRole('faculty', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const { examination_id, course_id, status } = req.query;

    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push(`(
        m.faculty_id = ?
        OR EXISTS (
          SELECT 1 FROM course_faculty cf
          WHERE cf.course_id = m.course_id
            AND cf.faculty_id = ?
            AND cf.academic_session_id = e.academic_session_id
        )
      )`);
      params.push(currentUserId, currentUserId);
    }

    if (examination_id !== undefined && examination_id !== '') {
      const examId = parsePositiveInt(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('m.examination_id = ?');
      params.push(examId);
    }

    if (course_id !== undefined && course_id !== '') {
      const cId = parsePositiveInt(course_id);
      if (!cId) return res.status(400).json({ error: 'Invalid course_id filter.' });
      conditions.push('m.course_id = ?');
      params.push(cId);
    }

    if (status !== undefined && status !== '') {
      const allowedStatuses = ['draft', 'submitted', 'verified', 'confirmed', 'rejected'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid status filter.' });
      }
      conditions.push('m.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const marks = db.prepare(`
      SELECT
        m.*,
        (u.first_name || ' ' || u.last_name) AS student_name,
        u.user_id AS student_user_id,
        sp.student_id AS student_code,
        c.code AS course_code,
        c.name AS course_name,
        e.name AS examination_name,
        (fu.first_name || ' ' || fu.last_name) AS faculty_name,
        (vu.first_name || ' ' || vu.last_name) AS verified_by_name
      FROM marks m
      JOIN users u ON m.student_id = u.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      JOIN courses c ON m.course_id = c.id
      JOIN examinations e ON m.examination_id = e.id
      JOIN users fu ON m.faculty_id = fu.id
      LEFT JOIN users vu ON m.verified_by = vu.id
      ${whereClause}
      ORDER BY m.updated_at DESC, m.id DESC
    `).all(...params);

    return res.json({ marks, count: marks.length });
  } catch (err) {
    console.error('Error fetching marks:', err);
    return res.status(500).json({ error: 'Failed to retrieve marks.' });
  }
});

/**
 * GET /confirmation-status
 * Faculty (or admin) checks marks confirmation status.
 * Returns list of exam+course combos with counts: total, submitted, verified, confirmed, rejected.
 */
router.get('/confirmation-status', requireRole('faculty', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const { examination_id, course_id } = req.query;

    const conditions = [];
    const params = [];

    if (req.user.role === 'faculty') {
      conditions.push(`(
        m.faculty_id = ?
        OR EXISTS (
          SELECT 1 FROM course_faculty cf
          WHERE cf.course_id = m.course_id
            AND cf.faculty_id = ?
            AND cf.academic_session_id = e.academic_session_id
        )
      )`);
      params.push(currentUserId, currentUserId);
    }

    if (examination_id !== undefined && examination_id !== '') {
      const examId = parsePositiveInt(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('m.examination_id = ?');
      params.push(examId);
    }

    if (course_id !== undefined && course_id !== '') {
      const cId = parsePositiveInt(course_id);
      if (!cId) return res.status(400).json({ error: 'Invalid course_id filter.' });
      conditions.push('m.course_id = ?');
      params.push(cId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const summary = db.prepare(`
      SELECT
        m.examination_id,
        e.name AS examination_name,
        e.status AS examination_status,
        m.course_id,
        c.code AS course_code,
        c.name AS course_name,
        COUNT(*) AS total,
        SUM(CASE WHEN m.status = 'draft' THEN 1 ELSE 0 END) AS draft,
        SUM(CASE WHEN m.status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
        SUM(CASE WHEN m.status = 'verified' THEN 1 ELSE 0 END) AS verified,
        SUM(CASE WHEN m.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN m.status = 'rejected' THEN 1 ELSE 0 END) AS rejected
      FROM marks m
      JOIN examinations e ON m.examination_id = e.id
      JOIN courses c ON m.course_id = c.id
      ${whereClause}
      GROUP BY m.examination_id, m.course_id
      ORDER BY e.id DESC, c.code ASC
    `).all(...params);

    return res.json({ status_summary: summary, count: summary.length });
  } catch (err) {
    console.error('Error fetching marks confirmation status:', err);
    return res.status(500).json({ error: 'Failed to retrieve confirmation status.' });
  }
});

/**
 * GET /course/:examId/:courseId
 * Get all marks for a specific exam+course.
 */
router.get('/course/:examId/:courseId', requireRole('faculty', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examId = parsePositiveInt(req.params.examId);
    const courseId = parsePositiveInt(req.params.courseId);

    if (!examId || !courseId) {
      return res.status(400).json({ error: 'Valid examId and courseId are required.' });
    }

    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    if (req.user.role === 'faculty') {
      const assignment = db.prepare(`
        SELECT id FROM course_faculty
        WHERE course_id = ? AND faculty_id = ? AND academic_session_id = ?
      `).get(courseId, currentUserId, examination.academic_session_id);

      const hasSubmitted = db.prepare(`
        SELECT id FROM marks
        WHERE examination_id = ? AND course_id = ? AND faculty_id = ?
        LIMIT 1
      `).get(examId, courseId, currentUserId);

      if (!assignment && !hasSubmitted) {
        return res.status(403).json({
          error: 'You are not assigned to this course.'
        });
      }
    }

    const marks = db.prepare(`
      SELECT
        m.*,
        (u.first_name || ' ' || u.last_name) AS student_name,
        u.user_id AS student_user_id,
        sp.student_id AS student_code,
        c.code AS course_code,
        c.name AS course_name,
        e.name AS examination_name,
        ar.status AS attendance_status,
        (SELECT status FROM ufm_records ufm
         WHERE ufm.examination_id = m.examination_id
           AND ufm.course_id = m.course_id
           AND ufm.student_id = m.student_id
         ORDER BY ufm.id DESC LIMIT 1) AS ufm_status
      FROM marks m
      JOIN users u ON m.student_id = u.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      JOIN courses c ON m.course_id = c.id
      JOIN examinations e ON m.examination_id = e.id
      LEFT JOIN attendance_records ar
        ON ar.examination_id = m.examination_id
       AND ar.course_id = m.course_id
       AND ar.student_id = m.student_id
      WHERE m.examination_id = ? AND m.course_id = ?
      ORDER BY sp.student_id ASC, u.first_name ASC, u.last_name ASC
    `).all(examId, courseId);

    return res.json({
      examination: { id: examination.id, name: examination.name, status: examination.status },
      course: { id: course.id, code: course.code, name: course.name, max_marks: course.max_marks },
      marks,
      count: marks.length
    });
  } catch (err) {
    console.error('Error fetching course marks:', err);
    return res.status(500).json({ error: 'Failed to retrieve course marks.' });
  }
});

// =====================================================
// MARKS VERIFICATION & CONFIRMATION ROUTES
// =====================================================

/**
 * PUT /:id/verify
 * Admin verifies or rejects a marks entry.
 * Body: { status: 'verified' | 'rejected', remarks }
 */
router.put('/:id/verify', requireRole('admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const marksId = parsePositiveInt(req.params.id);
    const { status, remarks } = req.body;

    if (!marksId) {
      return res.status(400).json({ error: 'Invalid marks id.' });
    }

    if (!['verified', 'rejected'].includes(status)) {
      return res.status(400).json({ error: "status must be either 'verified' or 'rejected'." });
    }

    const existing = db.prepare('SELECT * FROM marks WHERE id = ?').get(marksId);
    if (!existing) {
      return res.status(404).json({ error: 'Marks record not found.' });
    }

    if (existing.status === 'confirmed') {
      return res.status(400).json({ error: 'Confirmed marks cannot be modified.' });
    }

    if (existing.status === 'draft') {
      return res.status(400).json({ error: 'Draft marks must be submitted before verification.' });
    }

    const nextRemarks = remarks !== undefined ? remarks : existing.remarks;

    db.prepare(`
      UPDATE marks
      SET status = ?,
          verified_by = ?,
          verified_date = datetime('now'),
          remarks = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(status, currentUserId, nextRemarks, marksId);

    if (status === 'rejected') {
      const course = db.prepare('SELECT code, name FROM courses WHERE id = ?').get(existing.course_id);
      const exam = db.prepare('SELECT name FROM examinations WHERE id = ?').get(existing.examination_id);
      db.prepare(`
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'warning', ?)
      `).run(
        existing.faculty_id,
        'Marks Entry Rejected',
        `A marks entry for ${course?.code || ''} ${course?.name || ''} (${exam?.name || ''}) was rejected.${remarks ? ` Remarks: ${remarks}` : ''}`,
        '/marks'
      );
    }

    const updated = db.prepare(`
      SELECT
        m.*,
        (u.first_name || ' ' || u.last_name) AS student_name,
        c.code AS course_code,
        c.name AS course_name
      FROM marks m
      JOIN users u ON m.student_id = u.id
      JOIN courses c ON m.course_id = c.id
      WHERE m.id = ?
    `).get(marksId);

    logAudit(
      currentUserId,
      `MARKS_${status.toUpperCase()}`,
      'marks',
      marksId,
      { status, remarks: nextRemarks },
      req.ip
    );

    return res.json({
      message: `Marks entry ${status} successfully.`,
      marks: updated
    });
  } catch (err) {
    console.error('Error verifying marks:', err);
    return res.status(500).json({ error: 'Failed to verify marks.' });
  }
});

/**
 * POST /confirm-bulk
 * Admin confirms all verified marks for an exam+course.
 * Body: { examination_id, course_id }
 */
router.post('/confirm-bulk', requireRole('admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examinationId = parsePositiveInt(req.body.examination_id);
    const courseId = parsePositiveInt(req.body.course_id);

    if (!examinationId || !courseId) {
      return res.status(400).json({ error: 'Valid examination_id and course_id are required.' });
    }

    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examinationId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const verifiedMarks = db.prepare(`
      SELECT id, faculty_id FROM marks
      WHERE examination_id = ? AND course_id = ? AND status = 'verified'
    `).all(examinationId, courseId);

    if (verifiedMarks.length === 0) {
      return res.status(400).json({
        error: 'No verified marks found for this examination and course.'
      });
    }

    const facultyIds = [...new Set(verifiedMarks.map((m) => m.faculty_id))];

    const confirmTransaction = db.transaction(() => {
      const updateResult = db.prepare(`
        UPDATE marks
        SET status = 'confirmed',
            updated_at = datetime('now')
        WHERE examination_id = ? AND course_id = ? AND status = 'verified'
      `).run(examinationId, courseId);

      const insertNotification = db.prepare(`
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'success', ?)
      `);

      for (const facultyId of facultyIds) {
        insertNotification.run(
          facultyId,
          'Marks Confirmed',
          `Marks for ${course.code} - ${course.name} (${examination.name}) have been confirmed (${updateResult.changes} entries).`,
          '/marks'
        );
      }

      return updateResult.changes;
    });

    const confirmedCount = confirmTransaction();

    logAudit(
      currentUserId,
      'MARKS_CONFIRMED_BULK',
      'marks',
      null,
      { examination_id: examinationId, course_id: courseId, confirmed_count: confirmedCount },
      req.ip
    );

    return res.json({
      message: `Confirmed ${confirmedCount} verified marks entries.`,
      confirmed_count: confirmedCount,
      examination_id: examinationId,
      course_id: courseId
    });
  } catch (err) {
    console.error('Error confirming marks in bulk:', err);
    return res.status(500).json({ error: 'Failed to confirm marks.' });
  }
});

// =====================================================
// RESULTS ROUTES
// =====================================================

/**
 * POST /generate-results
 * Admin generates results from confirmed marks for an examination.
 * Body: { examination_id }
 */
router.post('/generate-results', requireRole('admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examinationId = parsePositiveInt(req.body.examination_id);

    if (!examinationId) {
      return res.status(400).json({ error: 'Valid examination_id is required.' });
    }

    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examinationId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    // 1. Get all confirmed marks for this exam
    const confirmedMarks = db.prepare(`
      SELECT * FROM marks
      WHERE examination_id = ? AND status = 'confirmed'
    `).all(examinationId);

    if (confirmedMarks.length === 0) {
      return res.status(400).json({
        error: 'No confirmed marks found for this examination.'
      });
    }

    // 2. Get default grading system and grade rules
    let gradingSystem = db.prepare(`
      SELECT * FROM grading_systems
      WHERE is_default = 1 AND is_active = 1
      ORDER BY id ASC LIMIT 1
    `).get();

    if (!gradingSystem) {
      gradingSystem = db.prepare(`
        SELECT * FROM grading_systems
        WHERE is_active = 1
        ORDER BY id ASC LIMIT 1
      `).get();
    }

    if (!gradingSystem) {
      return res.status(400).json({ error: 'No active grading system configured.' });
    }

    const gradeRules = db.prepare(`
      SELECT * FROM grade_rules
      WHERE grading_system_id = ?
      ORDER BY min_percentage DESC
    `).all(gradingSystem.id);

    if (gradeRules.length === 0) {
      return res.status(400).json({ error: 'No grade rules configured for the grading system.' });
    }

    const upsertResultStmt = db.prepare(`
      INSERT INTO results (
        examination_id, student_id, course_id,
        marks_obtained, max_marks, percentage, grade, grade_point,
        status, published_date, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'generated', NULL, datetime('now'))
      ON CONFLICT(examination_id, student_id, course_id) DO UPDATE SET
        marks_obtained = excluded.marks_obtained,
        max_marks = excluded.max_marks,
        percentage = excluded.percentage,
        grade = excluded.grade,
        grade_point = excluded.grade_point,
        status = 'generated',
        published_date = NULL,
        updated_at = datetime('now')
    `);

    const generateTransaction = db.transaction((marksList) => {
      let generatedCount = 0;

      for (const entry of marksList) {
        if (!entry.max_marks || entry.max_marks <= 0 || entry.marks_obtained === null || entry.marks_obtained === undefined) {
          continue;
        }

        // 3a. Calculate percentage
        const percentage = Number(((entry.marks_obtained / entry.max_marks) * 100).toFixed(2));

        // 3b & 3c. Determine grade and grade_point
        const { grade, grade_point } = determineGrade(percentage, gradeRules);

        // 3d. Create/update results record with status='generated'
        upsertResultStmt.run(
          examinationId,
          entry.student_id,
          entry.course_id,
          entry.marks_obtained,
          entry.max_marks,
          percentage,
          grade,
          grade_point
        );
        generatedCount += 1;
      }

      return generatedCount;
    });

    const count = generateTransaction(confirmedMarks);

    logAudit(
      currentUserId,
      'RESULTS_GENERATED',
      'results',
      examinationId,
      { examination_id: examinationId, results_generated: count, grading_system_id: gradingSystem.id },
      req.ip
    );

    return res.json({
      message: `Successfully generated ${count} result(s).`,
      count,
      results_generated: count,
      examination_id: examinationId
    });
  } catch (err) {
    console.error('Error generating results:', err);
    return res.status(500).json({ error: 'Failed to generate results.' });
  }
});

/**
 * POST /publish-results
 * Admin publishes generated results for an examination.
 * Body: { examination_id }
 */
router.post('/publish-results', requireRole('admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examinationId = parsePositiveInt(req.body.examination_id);

    if (!examinationId) {
      return res.status(400).json({ error: 'Valid examination_id is required.' });
    }

    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examinationId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    const generatedStudents = db.prepare(`
      SELECT DISTINCT student_id FROM results
      WHERE examination_id = ? AND status = 'generated'
    `).all(examinationId);

    if (generatedStudents.length === 0) {
      return res.status(400).json({
        error: 'No generated results found to publish for this examination.'
      });
    }

    const publishTransaction = db.transaction(() => {
      const updateResults = db.prepare(`
        UPDATE results
        SET status = 'published',
            published_date = datetime('now'),
            updated_at = datetime('now')
        WHERE examination_id = ? AND status = 'generated'
      `).run(examinationId);

      db.prepare(`
        UPDATE examinations
        SET status = 'results_published',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(examinationId);

      const insertNotification = db.prepare(`
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'success', ?)
      `);

      for (const row of generatedStudents) {
        insertNotification.run(
          row.student_id,
          'Results Published',
          `Results for ${examination.name} have been published. You can now view your results and download your grade card.`,
          '/results'
        );
      }

      return updateResults.changes;
    });

    const publishedCount = publishTransaction();

    logAudit(
      currentUserId,
      'RESULTS_PUBLISHED',
      'examinations',
      examinationId,
      { examination_id: examinationId, published_count: publishedCount, students_notified: generatedStudents.length },
      req.ip
    );

    return res.json({
      message: `Published ${publishedCount} result(s) and notified ${generatedStudents.length} student(s).`,
      published_count: publishedCount,
      students_notified: generatedStudents.length,
      examination_id: examinationId
    });
  } catch (err) {
    console.error('Error publishing results:', err);
    return res.status(500).json({ error: 'Failed to publish results.' });
  }
});

/**
 * GET /results
 * Students see their own published results; admin sees all.
 * Query params: ?examination_id, ?student_id
 */
router.get('/results', requireRole('student', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const { examination_id, student_id } = req.query;

    const conditions = [];
    const params = [];

    if (req.user.role === 'student') {
      if (student_id !== undefined && student_id !== '' && parsePositiveInt(student_id) !== currentUserId) {
        return res.status(403).json({ error: 'Students can only view their own results.' });
      }
      conditions.push('r.student_id = ?');
      params.push(currentUserId);
      conditions.push("r.status = 'published'");
    } else if (student_id !== undefined && student_id !== '') {
      const sId = parsePositiveInt(student_id);
      if (!sId) return res.status(400).json({ error: 'Invalid student_id filter.' });
      conditions.push('r.student_id = ?');
      params.push(sId);
    }

    if (examination_id !== undefined && examination_id !== '') {
      const examId = parsePositiveInt(examination_id);
      if (!examId) return res.status(400).json({ error: 'Invalid examination_id filter.' });
      conditions.push('r.examination_id = ?');
      params.push(examId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const results = db.prepare(`
      SELECT
        r.*,
        c.code AS course_code,
        c.name AS course_name,
        c.credits,
        e.name AS examination_name,
        (u.first_name || ' ' || u.last_name) AS student_name,
        u.user_id AS student_user_id,
        sp.student_id AS student_code
      FROM results r
      JOIN courses c ON r.course_id = c.id
      JOIN examinations e ON r.examination_id = e.id
      JOIN users u ON r.student_id = u.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      ${whereClause}
      ORDER BY e.id DESC, c.code ASC
    `).all(...params);

    return res.json({ results, count: results.length });
  } catch (err) {
    console.error('Error fetching results:', err);
    return res.status(500).json({ error: 'Failed to retrieve results.' });
  }
});

/**
 * GET /results/exam/:examId
 * Get all results for an examination (admin only).
 */
router.get('/results/exam/:examId', requireRole('admin'), (req, res) => {
  try {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      return res.status(400).json({ error: 'Valid examId is required.' });
    }

    const examination = db.prepare('SELECT * FROM examinations WHERE id = ?').get(examId);
    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    const results = db.prepare(`
      SELECT
        r.*,
        c.code AS course_code,
        c.name AS course_name,
        c.credits,
        e.name AS examination_name,
        (u.first_name || ' ' || u.last_name) AS student_name,
        u.user_id AS student_user_id,
        sp.student_id AS student_code
      FROM results r
      JOIN courses c ON r.course_id = c.id
      JOIN examinations e ON r.examination_id = e.id
      JOIN users u ON r.student_id = u.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE r.examination_id = ?
      ORDER BY sp.student_id ASC, u.first_name ASC, c.code ASC
    `).all(examId);

    return res.json({
      examination: { id: examination.id, name: examination.name, status: examination.status },
      results,
      count: results.length
    });
  } catch (err) {
    console.error('Error fetching exam results:', err);
    return res.status(500).json({ error: 'Failed to retrieve exam results.' });
  }
});

// =====================================================
// GRADE CARD ROUTES
// =====================================================

/**
 * POST /grade-card/generate
 * Generate grade card PDF.
 * Body: { examination_id, student_id } (admin) or { examination_id } (student uses own).
 */
router.post('/grade-card/generate', requireRole('student', 'admin'), async (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const examinationId = parsePositiveInt(req.body.examination_id);

    if (!examinationId) {
      return res.status(400).json({ error: 'Valid examination_id is required.' });
    }

    let targetStudentId;
    if (req.user.role === 'student') {
      if (req.body.student_id !== undefined && req.body.student_id !== null && parsePositiveInt(req.body.student_id) !== currentUserId) {
        return res.status(403).json({ error: 'Students can only generate their own grade card.' });
      }
      targetStudentId = currentUserId;
    } else {
      targetStudentId = parsePositiveInt(req.body.student_id);
      if (!targetStudentId) {
        return res.status(400).json({ error: 'Valid student_id is required for admin.' });
      }
    }

    const examination = db.prepare(`
      SELECT
        e.*,
        et.name AS exam_type_name,
        ac.name AS session_name,
        s.name AS semester_name,
        s.number AS semester_number,
        d.name AS department_name
      FROM examinations e
      LEFT JOIN examination_types et ON e.examination_type_id = et.id
      LEFT JOIN academic_sessions ac ON e.academic_session_id = ac.id
      LEFT JOIN semesters s ON e.semester_id = s.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE e.id = ?
    `).get(examinationId);

    if (!examination) {
      return res.status(404).json({ error: 'Examination not found.' });
    }

    const student = db.prepare(`
      SELECT
        u.id,
        u.user_id,
        u.first_name,
        u.last_name,
        u.email,
        sp.student_id AS roll_number,
        sp.current_semester,
        sp.enrollment_year,
        d.name AS department_name,
        d.code AS department_code
      FROM users u
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      LEFT JOIN departments d ON sp.department_id = d.id
      WHERE u.id = ? AND u.role = 'student'
    `).get(targetStudentId);

    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    // 1. Get published results for this student+exam
    const publishedResults = db.prepare(`
      SELECT
        r.*,
        c.code AS course_code,
        c.name AS course_name,
        c.credits,
        COALESCE(ec.passing_marks, c.passing_marks) AS passing_marks
      FROM results r
      JOIN courses c ON r.course_id = c.id
      LEFT JOIN examination_courses ec
        ON ec.examination_id = r.examination_id
       AND ec.course_id = r.course_id
      WHERE r.examination_id = ?
        AND r.student_id = ?
        AND r.status = 'published'
      ORDER BY c.code ASC
    `).all(examinationId, targetStudentId);

    // 2. If no published results, return error
    if (publishedResults.length === 0) {
      return res.status(400).json({
        error: 'No published results found for this student and examination.'
      });
    }

    // Calculate totals and SGPA
    let totalMarksObtained = 0;
    let totalMaxMarks = 0;
    let totalCredits = 0;
    let weightedGradePoints = 0;
    let simpleGradePointSum = 0;
    let gradePointCount = 0;
    let hasFailed = false;

    for (const row of publishedResults) {
      totalMarksObtained += Number(row.marks_obtained || 0);
      totalMaxMarks += Number(row.max_marks || 0);

      const credits = Number(row.credits || 0);
      if (credits > 0 && row.grade_point !== null && row.grade_point !== undefined) {
        totalCredits += credits;
        weightedGradePoints += Number(row.grade_point) * credits;
      }
      if (row.grade_point !== null && row.grade_point !== undefined) {
        simpleGradePointSum += Number(row.grade_point);
        gradePointCount += 1;
      }

      if (row.grade === 'F' || (row.passing_marks !== null && row.marks_obtained < row.passing_marks)) {
        hasFailed = true;
      }
    }

    const overallPercentage = totalMaxMarks > 0
      ? ((totalMarksObtained / totalMaxMarks) * 100).toFixed(2)
      : '0.00';

    let sgpa = null;
    if (totalCredits > 0) {
      sgpa = (weightedGradePoints / totalCredits).toFixed(2);
    } else if (gradePointCount > 0) {
      sgpa = (simpleGradePointSum / gradePointCount).toFixed(2);
    }

    const summary = {
      totalMarksObtained: Number(totalMarksObtained.toFixed(2)),
      totalMaxMarks: Number(totalMaxMarks.toFixed(2)),
      percentage: overallPercentage,
      sgpa,
      resultStatus: hasFailed ? 'FAIL' : 'PASS'
    };

    // Preserve existing grade_card_number if regenerating
    const existingCard = db.prepare(`
      SELECT * FROM grade_cards
      WHERE student_id = ? AND examination_id = ?
    `).get(targetStudentId, examinationId);

    const gradeCardNumber = existingCard
      ? existingCard.grade_card_number
      : `GC-${examinationId}-${targetStudentId}-${Date.now()}`;

    ensureDirectoryExists(GRADECARDS_DIR);
    const fileName = `grade_card_${examinationId}_${targetStudentId}_${Date.now()}.pdf`;
    const filePath = path.join(GRADECARDS_DIR, fileName);
    const storedPath = path.join('uploads', 'gradecards', fileName);

    const institutionConfig = getInstitutionConfig();
    const issueDate = new Date().toISOString().split('T')[0];

    // 3 & 4. Generate PDF and save to uploads/gradecards/
    await generateGradeCardPdf({
      filePath,
      gradeCardNumber,
      institutionConfig,
      student,
      examination,
      results: publishedResults,
      summary,
      issueDate
    });

    // Clean up previous PDF file if regenerating
    if (existingCard && existingCard.pdf_path) {
      const oldFile = resolveGradeCardFilePath(existingCard.pdf_path);
      if (oldFile && oldFile !== filePath && fs.existsSync(oldFile)) {
        try {
          fs.unlinkSync(oldFile);
        } catch (unlinkErr) {
          console.error('Failed to remove old grade card PDF:', unlinkErr.message);
        }
      }
    }

    // 5 & 6. Create/update grade_cards record and create notification
    const cardRecord = db.transaction(() => {
      db.prepare(`
        INSERT INTO grade_cards (grade_card_number, student_id, examination_id, pdf_path, generated_date)
        VALUES (?, ?, ?, ?, datetime('now'))
        ON CONFLICT(student_id, examination_id) DO UPDATE SET
          pdf_path = excluded.pdf_path,
          generated_date = datetime('now')
      `).run(gradeCardNumber, targetStudentId, examinationId, storedPath);

      const savedCard = db.prepare(`
        SELECT * FROM grade_cards
        WHERE student_id = ? AND examination_id = ?
      `).get(targetStudentId, examinationId);

      db.prepare(`
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'success', ?)
      `).run(
        targetStudentId,
        'Grade Card Generated',
        `Your grade card (${savedCard.grade_card_number}) for ${examination.name} has been generated and is ready for download.`,
        `/api/marks/grade-card/${savedCard.id}/download`
      );

      return savedCard;
    })();

    logAudit(
      currentUserId,
      'GRADE_CARD_GENERATED',
      'grade_cards',
      cardRecord.id,
      { examination_id: examinationId, student_id: targetStudentId, grade_card_number: cardRecord.grade_card_number },
      req.ip
    );

    return res.status(existingCard ? 200 : 201).json({
      message: 'Grade card generated successfully.',
      grade_card: cardRecord
    });
  } catch (err) {
    console.error('Error generating grade card:', err);
    return res.status(500).json({ error: 'Failed to generate grade card.' });
  }
});

/**
 * GET /grade-card/:id/download
 * Download grade card PDF. Student can only download own.
 */
router.get('/grade-card/:id/download', requireRole('student', 'admin'), (req, res) => {
  try {
    const currentUserId = getCurrentUserId(req);
    const gradeCardId = parsePositiveInt(req.params.id);

    if (!gradeCardId) {
      return res.status(400).json({ error: 'Valid grade card id is required.' });
    }

    const gradeCard = db.prepare('SELECT * FROM grade_cards WHERE id = ?').get(gradeCardId);
    if (!gradeCard) {
      return res.status(404).json({ error: 'Grade card not found.' });
    }

    if (req.user.role === 'student' && gradeCard.student_id !== currentUserId) {
      return res.status(403).json({ error: 'Access denied. You can only download your own grade card.' });
    }

    const resolvedPath = resolveGradeCardFilePath(gradeCard.pdf_path);
    if (!resolvedPath) {
      return res.status(404).json({ error: 'Grade card PDF file not found on server.' });
    }

    const downloadFilename = `${gradeCard.grade_card_number}.pdf`;
    return res.download(resolvedPath, downloadFilename, (err) => {
      if (err && !res.headersSent) {
        console.error('Error streaming grade card PDF:', err);
        res.status(500).json({ error: 'Failed to download grade card.' });
      }
    });
  } catch (err) {
    console.error('Error downloading grade card:', err);
    return res.status(500).json({ error: 'Failed to download grade card.' });
  }
});

module.exports = router;

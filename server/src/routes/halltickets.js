const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const HALLTICKETS_DIR = path.join(__dirname, '..', 'uploads', 'halltickets');
fs.mkdirSync(HALLTICKETS_DIR, { recursive: true });

// All hall ticket routes require authentication
router.use(authenticateToken);

/**
 * Ensure the hall tickets upload directory exists.
 */
function ensureHallTicketsDir() {
  if (!fs.existsSync(HALLTICKETS_DIR)) {
    fs.mkdirSync(HALLTICKETS_DIR, { recursive: true });
  }
}

/**
 * Generate a unique hall ticket number in the format HT-YYYYMMDD-XXXXX.
 */
function generateHallTicketNumber() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const datePart = `${yyyy}${mm}${dd}`;

  const checkStmt = db.prepare('SELECT id FROM hall_tickets WHERE hall_ticket_number = ?');

  for (let attempt = 0; attempt < 20; attempt++) {
    const randomPart = String(crypto.randomInt(10000, 100000));
    const candidate = `HT-${datePart}-${randomPart}`;
    if (!checkStmt.get(candidate)) {
      return candidate;
    }
  }

  // Fallback with hex suffix if random digits collide repeatedly
  const fallback = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `HT-${datePart}-${fallback}`;
}

/**
 * Fetch scheduled courses for a registration from examination_courses.
 * Uses exam_registration_courses when populated, otherwise falls back to
 * all courses scheduled under the examination.
 */
function getScheduledCourses(registrationId, examinationId) {
  const registeredCourses = db.prepare(`
    SELECT
      c.id AS course_id,
      c.code AS course_code,
      c.name AS course_name,
      c.credits,
      ec.exam_date,
      ec.exam_time,
      ec.duration_minutes,
      h.name AS hall_name,
      h.code AS hall_code,
      h.building AS hall_building,
      h.floor AS hall_floor
    FROM exam_registration_courses erc
    JOIN courses c ON erc.course_id = c.id
    LEFT JOIN examination_courses ec
      ON ec.examination_id = ? AND ec.course_id = erc.course_id
    LEFT JOIN halls h ON ec.hall_id = h.id
    WHERE erc.registration_id = ?
    ORDER BY ec.exam_date ASC, ec.exam_time ASC, c.code ASC
  `).all(examinationId, registrationId);

  if (registeredCourses.length > 0) {
    return registeredCourses;
  }

  return db.prepare(`
    SELECT
      c.id AS course_id,
      c.code AS course_code,
      c.name AS course_name,
      c.credits,
      ec.exam_date,
      ec.exam_time,
      ec.duration_minutes,
      h.name AS hall_name,
      h.code AS hall_code,
      h.building AS hall_building,
      h.floor AS hall_floor
    FROM examination_courses ec
    JOIN courses c ON ec.course_id = c.id
    LEFT JOIN halls h ON ec.hall_id = h.id
    WHERE ec.examination_id = ?
    ORDER BY ec.exam_date ASC, ec.exam_time ASC, c.code ASC
  `).all(examinationId);
}

/**
 * Retrieve the configured institution name from institution_config.
 */
function getInstitutionName() {
  const row = db
    .prepare("SELECT config_value FROM institution_config WHERE config_key = 'institution_name'")
    .get();
  return row && row.config_value ? row.config_value : 'Examination Cell Management System';
}

/**
 * Format a date string cleanly for PDF display.
 */
function formatDate(dateStr) {
  if (!dateStr) return 'TBA';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Resolve and validate the PDF file path on disk.
 */
function resolvePdfPath(storedPath) {
  if (!storedPath) return null;
  if (path.isAbsolute(storedPath)) {
    return storedPath;
  }
  return path.resolve(HALLTICKETS_DIR, path.basename(storedPath));
}

/**
 * Generate a Hall Ticket PDF document using pdfkit and write it to filePath.
 */
function generateHallTicketPDF(filePath, data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const stream = fs.createWriteStream(filePath);

    stream.on('finish', () => resolve(filePath));
    stream.on('error', (err) => reject(err));
    doc.on('error', (err) => reject(err));

    doc.pipe(stream);

    const leftMargin = 50;
    const rightMargin = 545;
    const contentWidth = rightMargin - leftMargin;

    // 1. Institution Name Header
    doc
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(data.institutionName, leftMargin, 50, {
        width: contentWidth,
        align: 'center',
      });

    doc.moveDown(0.4);

    // 2. Title
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .text('HALL TICKET / ADMIT CARD', {
        width: contentWidth,
        align: 'center',
      });

    doc.moveDown(0.5);
    const headerRuleY = doc.y;
    doc
      .moveTo(leftMargin, headerRuleY)
      .lineTo(rightMargin, headerRuleY)
      .lineWidth(1.5)
      .stroke();

    doc.moveDown(0.8);

    // 3. Hall Ticket & Examination Metadata
    const metaStartY = doc.y;
    doc.font('Helvetica-Bold').fontSize(10).text('Hall Ticket No:', leftMargin, metaStartY);
    doc.font('Helvetica').text(data.hallTicketNumber, leftMargin + 95, metaStartY);

    doc.font('Helvetica-Bold').text('Issue Date:', 350, metaStartY);
    doc.font('Helvetica').text(formatDate(data.issuedDate), 420, metaStartY);

    const regRowY = metaStartY + 18;
    doc.font('Helvetica-Bold').text('Registration No:', leftMargin, regRowY);
    doc.font('Helvetica').text(data.registrationNumber || 'N/A', leftMargin + 95, regRowY);

    if (data.academicSession) {
      doc.font('Helvetica-Bold').text('Session:', 350, regRowY);
      doc.font('Helvetica').text(data.academicSession, 420, regRowY);
    }

    doc.y = regRowY + 24;

    // 4. Student Details Section
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('STUDENT DETAILS', leftMargin, doc.y);
    doc.moveDown(0.2);
    const studentLineY = doc.y;
    doc.moveTo(leftMargin, studentLineY).lineTo(rightMargin, studentLineY).lineWidth(0.5).stroke();
    doc.moveDown(0.5);

    const sY1 = doc.y;
    doc.font('Helvetica-Bold').fontSize(10).text('Student Name:', leftMargin, sY1);
    doc.font('Helvetica').text(data.studentName, leftMargin + 95, sY1);

    doc.font('Helvetica-Bold').text('Student ID:', 350, sY1);
    doc.font('Helvetica').text(data.studentCode || 'N/A', 420, sY1);

    const sY2 = sY1 + 18;
    doc.font('Helvetica-Bold').text('Department:', leftMargin, sY2);
    doc.font('Helvetica').text(data.departmentName || 'N/A', leftMargin + 95, sY2);

    if (data.semester) {
      doc.font('Helvetica-Bold').text('Semester:', 350, sY2);
      doc.font('Helvetica').text(String(data.semester), 420, sY2);
    }

    doc.y = sY2 + 24;

    // 5. Examination Details Section
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('EXAMINATION DETAILS', leftMargin, doc.y);
    doc.moveDown(0.2);
    const examLineY = doc.y;
    doc.moveTo(leftMargin, examLineY).lineTo(rightMargin, examLineY).lineWidth(0.5).stroke();
    doc.moveDown(0.5);

    const eY1 = doc.y;
    doc.font('Helvetica-Bold').fontSize(10).text('Examination:', leftMargin, eY1);
    doc.font('Helvetica').text(data.examinationName, leftMargin + 95, eY1, { width: 390 });

    const eY2 = doc.y + 6;
    const examDateRange =
      data.examStartDate || data.examEndDate
        ? `${formatDate(data.examStartDate)} to ${formatDate(data.examEndDate)}`
        : 'As per schedule below';
    doc.font('Helvetica-Bold').text('Exam Dates:', leftMargin, eY2);
    doc.font('Helvetica').text(examDateRange, leftMargin + 95, eY2);

    doc.y = eY2 + 24;

    // 6. Courses Table
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('EXAMINATION SCHEDULE', leftMargin, doc.y);
    doc.moveDown(0.4);

    const colX = {
      code: 50,
      name: 120,
      date: 295,
      time: 370,
      hall: 445,
    };
    const colW = {
      code: 65,
      name: 170,
      date: 70,
      time: 70,
      hall: 100,
    };

    const drawTableHeader = (yPos) => {
      doc.moveTo(leftMargin, yPos).lineTo(rightMargin, yPos).lineWidth(1).stroke();
      const textY = yPos + 6;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text('Code', colX.code, textY, { width: colW.code });
      doc.text('Course Name', colX.name, textY, { width: colW.name });
      doc.text('Date', colX.date, textY, { width: colW.date });
      doc.text('Time', colX.time, textY, { width: colW.time });
      doc.text('Hall', colX.hall, textY, { width: colW.hall });
      const bottomY = textY + 16;
      doc.moveTo(leftMargin, bottomY).lineTo(rightMargin, bottomY).lineWidth(1).stroke();
      return bottomY;
    };

    let tableY = drawTableHeader(doc.y);

    if (!data.courses || data.courses.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .text('No courses scheduled for this examination yet.', leftMargin, tableY + 8);
      tableY += 28;
      doc.moveTo(leftMargin, tableY).lineTo(rightMargin, tableY).lineWidth(0.5).stroke();
    } else {
      for (const course of data.courses) {
        if (tableY > 690) {
          doc.addPage();
          tableY = drawTableHeader(50);
        }

        const hallDisplay = course.hall_name
          ? course.hall_code
            ? `${course.hall_name} (${course.hall_code})`
            : course.hall_name
          : 'TBA';

        const rowTextY = tableY + 6;
        doc.font('Helvetica').fontSize(9);

        const courseNameText = course.course_name || 'N/A';
        const nameHeight = doc.heightOfString(courseNameText, { width: colW.name });
        const hallHeight = doc.heightOfString(hallDisplay, { width: colW.hall });
        const rowHeight = Math.max(16, nameHeight, hallHeight) + 8;

        doc.text(course.course_code || '-', colX.code, rowTextY, { width: colW.code });
        doc.text(courseNameText, colX.name, rowTextY, { width: colW.name });
        doc.text(formatDate(course.exam_date), colX.date, rowTextY, { width: colW.date });
        doc.text(course.exam_time || 'TBA', colX.time, rowTextY, { width: colW.time });
        doc.text(hallDisplay, colX.hall, rowTextY, { width: colW.hall });

        tableY += rowHeight;
        doc.moveTo(leftMargin, tableY).lineTo(rightMargin, tableY).lineWidth(0.5).stroke();
      }
    }

    doc.y = tableY + 20;

    // 7. Important Instructions
    if (doc.y > 650) {
      doc.addPage();
      doc.y = 50;
    }

    doc.font('Helvetica-Bold').fontSize(10.5).text('IMPORTANT INSTRUCTIONS', leftMargin, doc.y);
    doc.moveDown(0.4);

    const instructions = [
      '1. Candidates must carry this Hall Ticket along with a valid Institution Photo ID Card to the examination hall.',
      '2. Report to the allotted examination hall at least 30 minutes before the scheduled start time.',
      '3. Electronic gadgets including mobile phones, smartwatches, and programmable calculators are strictly prohibited unless permitted.',
      '4. Candidates must sign the attendance sheet in the presence of the invigilator.',
      '5. Any form of malpractice or Unfair Means (UFM) will result in strict disciplinary action.',
    ];

    doc.font('Helvetica').fontSize(9);
    for (const line of instructions) {
      doc.text(line, leftMargin, doc.y, { width: contentWidth });
      doc.moveDown(0.25);
    }

    // 8. Signature Lines
    doc.moveDown(2.5);
    if (doc.y > 750) {
      doc.addPage();
      doc.y = 100;
    }

    const sigLineY = Math.max(doc.y + 20, 720);
    doc.moveTo(leftMargin, sigLineY).lineTo(220, sigLineY).lineWidth(0.8).stroke();
    doc.moveTo(365, sigLineY).lineTo(rightMargin, sigLineY).lineWidth(0.8).stroke();

    doc.font('Helvetica-Bold').fontSize(9.5);
    doc.text("Student's Signature", leftMargin, sigLineY + 6, { width: 170, align: 'center' });
    doc.text('Controller of Examinations', 365, sigLineY + 6, { width: 180, align: 'center' });

    doc.end();
  });
}

/**
 * Fetch full hall ticket record by ID with student and examination details.
 */
function fetchHallTicketDetails(id) {
  return db.prepare(`
    SELECT
      ht.*,
      (u.first_name || ' ' || u.last_name) AS student_name,
      u.first_name,
      u.last_name,
      u.email AS student_email,
      u.user_id AS student_user_id,
      sp.student_id AS student_roll_number,
      sp.current_semester,
      d.name AS department_name,
      d.code AS department_code,
      e.name AS examination_name,
      e.start_date AS exam_start_date,
      e.end_date AS exam_end_date,
      et.name AS examination_type_name,
      acs.name AS academic_session_name,
      sem.name AS semester_name,
      er.registration_number
    FROM hall_tickets ht
    JOIN users u ON ht.student_id = u.id
    JOIN examinations e ON ht.examination_id = e.id
    JOIN exam_registrations er ON ht.registration_id = er.id
    LEFT JOIN student_profiles sp ON sp.user_id = u.id
    LEFT JOIN departments d ON d.id = COALESCE(sp.department_id, e.department_id)
    LEFT JOIN examination_types et ON e.examination_type_id = et.id
    LEFT JOIN academic_sessions acs ON e.academic_session_id = acs.id
    LEFT JOIN semesters sem ON e.semester_id = sem.id
    WHERE ht.id = ?
  `).get(id);
}

/**
 * POST /generate
 * Generate a hall ticket for a confirmed and paid exam registration.
 */
router.post('/generate', async (req, res) => {
  const { registration_id } = req.body;
  const registrationId = Number(registration_id);

  if (!registration_id || !Number.isInteger(registrationId) || registrationId <= 0) {
    return res.status(400).json({ error: 'Valid registration_id is required' });
  }

  let generatedFilePath = null;

  try {
    // 1. Verify registration exists
    const registration = db.prepare(`
      SELECT
        er.*,
        u.user_id AS user_code,
        u.first_name,
        u.last_name,
        u.email,
        sp.student_id AS roll_number,
        sp.current_semester,
        d.name AS department_name,
        d.code AS department_code,
        e.name AS examination_name,
        e.start_date AS exam_start_date,
        e.end_date AS exam_end_date,
        et.name AS examination_type_name,
        acs.name AS academic_session_name,
        sem.name AS semester_name
      FROM exam_registrations er
      JOIN users u ON er.student_id = u.id
      JOIN examinations e ON er.examination_id = e.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      LEFT JOIN departments d ON d.id = COALESCE(sp.department_id, e.department_id)
      LEFT JOIN examination_types et ON e.examination_type_id = et.id
      LEFT JOIN academic_sessions acs ON e.academic_session_id = acs.id
      LEFT JOIN semesters sem ON e.semester_id = sem.id
      WHERE er.id = ?
    `).get(registrationId);

    if (!registration) {
      return res.status(404).json({ error: 'Exam registration not found' });
    }

    // Ensure only the owning student or an admin can generate the hall ticket
    if (req.user.role !== 'admin' && registration.student_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // 2. Verify payment is completed
    if (registration.payment_status !== 'completed') {
      return res.status(400).json({
        error: 'Payment must be completed before generating a hall ticket',
      });
    }

    // 3. Verify registration is confirmed
    if (registration.registration_status !== 'confirmed') {
      return res.status(400).json({
        error: 'Registration must be confirmed before generating a hall ticket',
      });
    }

    // 4. Check hall ticket doesn't already exist for this student+exam
    const existingTicket = db
      .prepare('SELECT * FROM hall_tickets WHERE student_id = ? AND examination_id = ?')
      .get(registration.student_id, registration.examination_id);

    if (existingTicket) {
      return res.status(409).json({
        error: 'Hall ticket already exists for this student and examination',
        hall_ticket: existingTicket,
      });
    }

    // 5. Get exam schedule data from examination_courses
    const courses = getScheduledCourses(registration.id, registration.examination_id);

    // 6. Generate hall_ticket_number (HT-YYYYMMDD-XXXXX)
    const hallTicketNumber = generateHallTicketNumber();

    // 7 & 8. Generate PDF and save to uploads/halltickets/ directory
    ensureHallTicketsDir();
    const fileName = `${hallTicketNumber}.pdf`;
    generatedFilePath = path.join(HALLTICKETS_DIR, fileName);

    const institutionName = getInstitutionName();
    const studentName = `${registration.first_name} ${registration.last_name}`.trim();
    const studentCode = registration.roll_number || registration.user_code;
    const issuedDate = new Date().toISOString();

    await generateHallTicketPDF(generatedFilePath, {
      institutionName,
      hallTicketNumber,
      issuedDate,
      registrationNumber: registration.registration_number,
      academicSession: registration.academic_session_name,
      studentName,
      studentCode,
      departmentName: registration.department_name,
      semester: registration.semester_name || registration.current_semester,
      examinationName: registration.examination_name,
      examStartDate: registration.exam_start_date,
      examEndDate: registration.exam_end_date,
      courses,
    });

    // 9 & 10. Store hall_ticket record in DB and create notification atomically
    const createHallTicketTx = db.transaction(() => {
      const insertTicket = db.prepare(`
        INSERT INTO hall_tickets (
          hall_ticket_number,
          registration_id,
          student_id,
          examination_id,
          issued_date,
          is_valid,
          pdf_path
        ) VALUES (?, ?, ?, ?, ?, 1, ?)
      `);

      const ticketResult = insertTicket.run(
        hallTicketNumber,
        registration.id,
        registration.student_id,
        registration.examination_id,
        issuedDate,
        generatedFilePath
      );

      const ticketId = ticketResult.lastInsertRowid;

      db.prepare(`
        INSERT INTO notifications (user_id, title, message, type, link)
        VALUES (?, ?, ?, 'success', ?)
      `).run(
        registration.student_id,
        'Hall Ticket Generated',
        `Your hall ticket (${hallTicketNumber}) for ${registration.examination_name} has been generated.`,
        `/hall-tickets/${ticketId}`
      );

      return ticketId;
    });

    const newTicketId = createHallTicketTx();
    const createdTicket = fetchHallTicketDetails(newTicketId);

    return res.status(201).json({
      message: 'Hall ticket generated successfully',
      hall_ticket: {
        ...createdTicket,
        courses,
      },
    });
  } catch (error) {
    if (generatedFilePath && fs.existsSync(generatedFilePath)) {
      try {
        fs.unlinkSync(generatedFilePath);
      } catch (cleanupErr) {
        console.error('Failed to clean up orphaned hall ticket PDF:', cleanupErr);
      }
    }

    if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({
        error: 'Hall ticket already exists for this student and examination',
      });
    }

    console.error('Error generating hall ticket:', error);
    return res.status(500).json({ error: 'Failed to generate hall ticket' });
  }
});

/**
 * GET /
 * List hall tickets. Students see own, admin sees all.
 * Includes student name and exam name.
 */
router.get('/', (req, res) => {
  try {
    const conditions = [];
    const params = [];

    if (req.user.role !== 'admin') {
      conditions.push('ht.student_id = ?');
      params.push(req.user.id);
    } else if (req.query.student_id) {
      const studentId = Number(req.query.student_id);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        return res.status(400).json({ error: 'Invalid student_id filter' });
      }
      conditions.push('ht.student_id = ?');
      params.push(studentId);
    }

    if (req.query.examination_id) {
      const examinationId = Number(req.query.examination_id);
      if (!Number.isInteger(examinationId) || examinationId <= 0) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('ht.examination_id = ?');
      params.push(examinationId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const hallTickets = db.prepare(`
      SELECT
        ht.*,
        (u.first_name || ' ' || u.last_name) AS student_name,
        u.first_name,
        u.last_name,
        u.user_id AS student_user_id,
        sp.student_id AS student_roll_number,
        d.name AS department_name,
        e.name AS examination_name,
        e.start_date AS exam_start_date,
        e.end_date AS exam_end_date,
        er.registration_number
      FROM hall_tickets ht
      JOIN users u ON ht.student_id = u.id
      JOIN examinations e ON ht.examination_id = e.id
      JOIN exam_registrations er ON ht.registration_id = er.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      LEFT JOIN departments d ON d.id = COALESCE(sp.department_id, e.department_id)
      ${whereClause}
      ORDER BY ht.created_at DESC, ht.id DESC
    `).all(...params);

    return res.json({ hall_tickets: hallTickets });
  } catch (error) {
    console.error('Error listing hall tickets:', error);
    return res.status(500).json({ error: 'Failed to fetch hall tickets' });
  }
});

/**
 * GET /:id
 * Get hall ticket details.
 */
router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid hall ticket ID' });
  }

  try {
    const hallTicket = fetchHallTicketDetails(id);
    if (!hallTicket) {
      return res.status(404).json({ error: 'Hall ticket not found' });
    }

    if (req.user.role !== 'admin' && hallTicket.student_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const courses = getScheduledCourses(hallTicket.registration_id, hallTicket.examination_id);

    return res.json({
      hall_ticket: {
        ...hallTicket,
        courses,
      },
    });
  } catch (error) {
    console.error('Error fetching hall ticket details:', error);
    return res.status(500).json({ error: 'Failed to fetch hall ticket details' });
  }
});

/**
 * GET /:id/download
 * Download hall ticket PDF.
 */
router.get('/:id/download', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid hall ticket ID' });
  }

  try {
    const hallTicket = db.prepare('SELECT * FROM hall_tickets WHERE id = ?').get(id);
    if (!hallTicket) {
      return res.status(404).json({ error: 'Hall ticket not found' });
    }

    if (req.user.role !== 'admin' && hallTicket.student_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const filePath = resolvePdfPath(hallTicket.pdf_path);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Hall ticket PDF file not found' });
    }

    const downloadFilename = `${hallTicket.hall_ticket_number}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);

    const fileStream = fs.createReadStream(filePath);
    fileStream.on('error', (err) => {
      console.error('Error streaming hall ticket PDF:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to stream hall ticket PDF' });
      } else {
        res.end();
      }
    });

    fileStream.pipe(res);
  } catch (error) {
    console.error('Error downloading hall ticket:', error);
    return res.status(500).json({ error: 'Failed to download hall ticket' });
  }
});

module.exports = router;

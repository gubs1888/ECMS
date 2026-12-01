const express = require('express');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const VALID_PAYMENT_STATUSES = ['pending', 'processing', 'completed', 'failed', 'cancelled', 'refunded'];
const VALID_REGISTRATION_STATUSES = ['pending', 'confirmed', 'cancelled', 'rejected'];

/**
 * Extract the authenticated user's numeric database ID from req.user.
 */
function getAuthUserId(req) {
  if (!req.user) return null;
  const rawId = req.user.id !== undefined ? req.user.id : req.user.userId;
  const parsed = Number(rawId);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Parse a positive integer from a route param, query, or body field.
 */
function parsePositiveInt(value) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    return null;
  }
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * Format a Date object as YYYYMMDD in UTC.
 */
function formatDateYYYYMMDD(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * Generate a unique formatted identifier (e.g. REG-YYYYMMDD-XXXXX or TXN-YYYYMMDD-XXXXX)
 * using uuid v4 and verifying uniqueness against the target table.
 */
async function generateUniqueIdentifier(prefix, table, column) {
  const datePart = formatDateYYYYMMDD();
  const existsStmt = db.prepare(`SELECT 1 FROM ${table} WHERE ${column} = ?`);

  for (let attempt = 0; attempt < 15; attempt++) {
    const suffix = uuidv4().replace(/-/g, '').slice(0, 5).toUpperCase();
    const candidate = `${prefix}-${datePart}-${suffix}`;
    if (!await existsStmt.get(candidate)) {
      return candidate;
    }
  }

  throw new Error(`Unable to generate unique ${column}`);
}

/**
 * Check whether the current time falls within an examination's registration dates (if configured).
 */
function isWithinRegistrationWindow(exam) {
  const now = new Date();

  if (exam.registration_start_date) {
    const startStr = String(exam.registration_start_date).trim();
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(startStr)
      ? new Date(`${startStr}T00:00:00.000Z`)
      : new Date(startStr);
    if (!Number.isNaN(startDate.getTime()) && now < startDate) {
      return { open: false, reason: 'Examination registration has not started yet' };
    }
  }

  if (exam.registration_end_date) {
    const endStr = String(exam.registration_end_date).trim();
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(endStr)
      ? new Date(`${endStr}T23:59:59.999Z`)
      : new Date(endStr);
    if (!Number.isNaN(endDate.getTime()) && now > endDate) {
      return { open: false, reason: 'Examination registration deadline has passed' };
    }
  }

  return { open: true };
}

/**
 * Calculate total fee and line-item breakdown from fee_structures.
 */
async function calculateExamFee(examinationTypeId, departmentId, courseCount) {
  const feeRows = await db.prepare(`
    SELECT id, name, examination_type_id, department_id, fee_component, amount
    FROM fee_structures
    WHERE is_active = 1
      AND (examination_type_id IS NULL OR examination_type_id = ?)
      AND (department_id IS NULL OR department_id = ?)
    ORDER BY id ASC
  `).all(examinationTypeId ?? null, departmentId ?? null);

  const currencyRow = await db.prepare(
    "SELECT config_value FROM institution_config WHERE config_key = 'currency'"
  ).get();
  const currency = (currencyRow && currencyRow.config_value) || 'INR';

  let totalFee = 0;
  const breakdown = feeRows.map((fee) => {
    const isPerCourse =
      /per[_\s-]*(course|subject|paper)/i.test(fee.fee_component || '') ||
      /per[_\s-]*(course|subject|paper)/i.test(fee.name || '');
    const quantity = isPerCourse ? courseCount : 1;
    const unitAmount = Number(fee.amount) || 0;
    const subtotal = Number((unitAmount * quantity).toFixed(2));
    totalFee += subtotal;

    return {
      id: fee.id,
      name: fee.name,
      fee_component: fee.fee_component,
      unit_amount: unitAmount,
      quantity,
      subtotal,
    };
  });

  return {
    total_fee: Number(totalFee.toFixed(2)),
    currency,
    breakdown,
  };
}

/**
 * Check if payment gateway environment variables are configured.
 */
function getGatewayConfig() {
  const provider = process.env.PAYMENT_GATEWAY_PROVIDER || '';
  const keyId = process.env.PAYMENT_GATEWAY_KEY_ID || '';
  const keySecret = process.env.PAYMENT_GATEWAY_KEY_SECRET || '';
  const webhookSecret = process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET || '';
  const configured = Boolean(provider && keyId && keySecret);

  return {
    configured,
    provider: configured ? provider : 'pending_configuration',
    webhookSecret,
  };
}

/**
 * Insert a notification record for a user.
 */
async function createNotification(userId, title, message, type = 'info', link = null) {
  await db.prepare(`
    INSERT INTO notifications (user_id, title, message, type, link)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, title, message, type, link);
}

/**
 * Fetch full registration details with student and examination metadata.
 */
async function getRegistrationWithDetails(registrationId) {
  return await db.prepare(`
    SELECT
      er.*,
      u.user_id AS student_user_id,
      u.first_name || ' ' || u.last_name AS student_name,
      u.first_name AS student_first_name,
      u.last_name AS student_last_name,
      u.email AS student_email,
      u.phone AS student_phone,
      sp.student_id AS roll_number,
      sp.department_id AS student_department_id,
      sp.current_semester AS student_semester,
      d.name AS department_name,
      d.code AS department_code,
      e.name AS examination_name,
      e.status AS examination_status,
      e.start_date AS examination_start_date,
      e.end_date AS examination_end_date,
      e.registration_start_date,
      e.registration_end_date,
      et.name AS examination_type_name,
      acs.name AS academic_session_name,
      sem.name AS semester_name
    FROM exam_registrations er
    JOIN users u ON u.id = er.student_id
    LEFT JOIN student_profiles sp ON sp.user_id = u.id
    LEFT JOIN departments d ON d.id = sp.department_id
    JOIN examinations e ON e.id = er.examination_id
    LEFT JOIN examination_types et ON et.id = e.examination_type_id
    LEFT JOIN academic_sessions acs ON acs.id = e.academic_session_id
    LEFT JOIN semesters sem ON sem.id = e.semester_id
    WHERE er.id = ?
  `).get(registrationId);
}

/**
 * Timing-safe verification of an HMAC-SHA256 webhook signature.
 */
function verifyWebhookSignature(payloadBufferOrString, signature, secret) {
  if (!signature || !secret) return false;
  const normalizedSig = String(signature).replace(/^sha256=/i, '').trim();
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(payloadBufferOrString)
    .digest('hex');

  const sigBuf = Buffer.from(normalizedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

// =====================================================
// PAYMENT GATEWAY CALLBACK (for future integration)
// =====================================================

/**
 * POST /payment/webhook
 * Webhook endpoint for payment gateway callbacks.
 * Authenticates via HMAC-SHA256 signature using PAYMENT_GATEWAY_WEBHOOK_SECRET.
 */
router.post('/payment/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({
        error: 'Payment gateway webhook is not configured',
        note: 'Set PAYMENT_GATEWAY_WEBHOOK_SECRET to enable webhook verification',
      });
    }

    const signature =
      req.headers['x-webhook-signature'] ||
      req.headers['x-razorpay-signature'] ||
      req.headers['x-signature'] ||
      (req.body && req.body.signature);

    if (!signature) {
      return res.status(401).json({ error: 'Missing webhook signature' });
    }

    const rawPayload = req.rawBody ? req.rawBody : JSON.stringify(req.body || {});
    if (!verifyWebhookSignature(rawPayload, signature, webhookSecret)) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const {
      transaction_id,
      gateway_transaction_id,
      gateway_order_id,
      status,
      event,
      payment_method,
      failure_reason,
    } = req.body || {};

    if (!transaction_id && !gateway_transaction_id && !gateway_order_id) {
      return res.status(400).json({
        error: 'Missing transaction identifier (transaction_id, gateway_transaction_id, or gateway_order_id)',
      });
    }

    const rawStatus = String(status || event || '').toLowerCase();
    let mappedStatus = null;
    if (['completed', 'captured', 'paid', 'success', 'succeeded', 'payment.captured'].includes(rawStatus)) {
      mappedStatus = 'completed';
    } else if (['failed', 'failure', 'payment.failed'].includes(rawStatus)) {
      mappedStatus = 'failed';
    } else if (['cancelled', 'canceled'].includes(rawStatus)) {
      mappedStatus = 'cancelled';
    } else if (['refunded', 'refund', 'payment.refunded'].includes(rawStatus)) {
      mappedStatus = 'refunded';
    } else if (['processing', 'pending', 'authorized'].includes(rawStatus)) {
      mappedStatus = 'processing';
    }

    if (!mappedStatus) {
      return res.status(400).json({ error: `Unsupported webhook payment status: ${status || event || 'empty'}` });
    }

    let txn = null;
    if (transaction_id) {
      txn = await db.prepare('SELECT * FROM payment_transactions WHERE transaction_id = ?').get(String(transaction_id));
    } else if (gateway_order_id) {
      txn = await db.prepare('SELECT * FROM payment_transactions WHERE gateway_order_id = ?').get(String(gateway_order_id));
    } else if (gateway_transaction_id) {
      txn = await db.prepare('SELECT * FROM payment_transactions WHERE gateway_transaction_id = ?').get(String(gateway_transaction_id));
    }

    if (!txn) {
      return res.status(404).json({ error: 'Payment transaction not found' });
    }

    if (txn.payment_status === mappedStatus) {
      return res.status(200).json({
        received: true,
        message: 'Webhook already processed',
        transaction_id: txn.transaction_id,
        payment_status: txn.payment_status,
      });
    }

    const registration = await db.prepare(`
      SELECT er.*, e.name AS examination_name
      FROM exam_registrations er
      JOIN examinations e ON e.id = er.examination_id
      WHERE er.id = ?
    `).get(txn.registration_id);

    if (!registration) {
      return res.status(404).json({ error: 'Associated registration not found' });
    }

    const processWebhook = db.transaction(async () => {
      const metadataStr = JSON.stringify(req.body || {});
      await db.prepare(`
        UPDATE payment_transactions
        SET payment_status = ?,
            gateway_transaction_id = COALESCE(?, gateway_transaction_id),
            gateway_order_id = COALESCE(?, gateway_order_id),
            payment_method = COALESCE(?, payment_method),
            payment_date = CASE WHEN ? = 'completed' THEN ecms_timestamp() ELSE payment_date END,
            failure_reason = CASE WHEN ? = 'failed' THEN ? ELSE failure_reason END,
            metadata = ?,
            updated_at = ecms_timestamp()
        WHERE id = ?
      `).run(
        mappedStatus,
        gateway_transaction_id || null,
        gateway_order_id || null,
        payment_method || null,
        mappedStatus,
        mappedStatus,
        failure_reason || null,
        metadataStr,
        txn.id
      );

      if (mappedStatus === 'completed') {
        await db.prepare(`
          UPDATE exam_registrations
          SET payment_status = 'completed',
              registration_status = 'confirmed',
              updated_at = ecms_timestamp()
          WHERE id = ?
        `).run(registration.id);

        await createNotification(
          registration.student_id,
          'Payment Confirmed',
          `Your payment (${txn.transaction_id}) for ${registration.examination_name} (${registration.registration_number}) has been completed and your registration is confirmed.`,
          'success',
          `/registrations/${registration.id}`
        );
      } else if (mappedStatus === 'failed') {
        await db.prepare(`
          UPDATE exam_registrations
          SET payment_status = 'failed',
              updated_at = ecms_timestamp()
          WHERE id = ? AND payment_status != 'completed'
        `).run(registration.id);

        await createNotification(
          registration.student_id,
          'Payment Failed',
          `Your payment (${txn.transaction_id}) for ${registration.examination_name} failed.${failure_reason ? ` Reason: ${failure_reason}` : ''}`,
          'error',
          `/registrations/${registration.id}`
        );
      } else if (mappedStatus === 'refunded') {
        await db.prepare(`
          UPDATE exam_registrations
          SET payment_status = 'refunded',
              registration_status = 'cancelled',
              updated_at = ecms_timestamp()
          WHERE id = ?
        `).run(registration.id);

        await createNotification(
          registration.student_id,
          'Payment Refunded',
          `Your payment (${txn.transaction_id}) for ${registration.examination_name} has been refunded.`,
          'info',
          `/registrations/${registration.id}`
        );
      } else {
        await db.prepare(`
          UPDATE exam_registrations
          SET payment_status = ?,
              updated_at = ecms_timestamp()
          WHERE id = ? AND payment_status != 'completed'
        `).run(mappedStatus, registration.id);
      }
    });

    await processWebhook();

    return res.status(200).json({
      received: true,
      transaction_id: txn.transaction_id,
      registration_id: registration.id,
      payment_status: mappedStatus,
    });
  } catch (err) {
    console.error('Error processing payment webhook:', err);
    return res.status(500).json({ error: 'Failed to process payment webhook' });
  }
});

// =====================================================
// EXAM REGISTRATION ROUTES
// =====================================================

/**
 * POST /
 * Student registers for an examination with selected courses.
 */
router.post('/', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    if (req.user.role !== 'student' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only students or administrators can create exam registrations' });
    }

    const { examination_id, course_ids, student_id: bodyStudentId } = req.body || {};

    const examId = parsePositiveInt(examination_id);
    if (!examId) {
      return res.status(400).json({ error: 'Valid examination_id is required' });
    }

    if (!Array.isArray(course_ids) || course_ids.length === 0) {
      return res.status(400).json({ error: 'course_ids must be a non-empty array of course IDs' });
    }

    const parsedCourseIds = course_ids.map(parsePositiveInt);
    if (parsedCourseIds.some((id) => id === null)) {
      return res.status(400).json({ error: 'All entries in course_ids must be valid positive integers' });
    }
    const uniqueCourseIds = [...new Set(parsedCourseIds)];

    const targetStudentId =
      req.user.role === 'admin' && bodyStudentId !== undefined
        ? parsePositiveInt(bodyStudentId)
        : authUserId;

    if (!targetStudentId) {
      return res.status(400).json({ error: 'Valid student_id is required' });
    }

    // 1. Verify student exists and is active
    const student = await db.prepare(`
      SELECT u.id, u.user_id, u.first_name, u.last_name, u.email, u.role, u.is_active,
             sp.student_id AS roll_number, sp.department_id, sp.enrollment_status
      FROM users u
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE u.id = ? AND u.role = 'student'
    `).get(targetStudentId);

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    if (student.is_active !== 1) {
      return res.status(403).json({ error: 'Student account is inactive' });
    }

    if (student.enrollment_status && student.enrollment_status !== 'active') {
      return res.status(403).json({
        error: `Student enrollment status is '${student.enrollment_status}' and cannot register for exams`,
      });
    }

    // 2. Verify examination exists and registration is open
    const exam = await db.prepare(`
      SELECT e.*, et.name AS examination_type_name
      FROM examinations e
      LEFT JOIN examination_types et ON et.id = e.examination_type_id
      WHERE e.id = ? AND e.is_active = 1
    `).get(examId);

    if (!exam) {
      return res.status(404).json({ error: 'Examination not found or inactive' });
    }

    if (exam.status !== 'registration_open') {
      return res.status(400).json({
        error: `Registration is not open for this examination (current status: ${exam.status})`,
      });
    }

    const windowCheck = isWithinRegistrationWindow(exam);
    if (!windowCheck.open) {
      return res.status(400).json({ error: windowCheck.reason });
    }

    // 3. Verify courses are part of the examination
    const placeholders = uniqueCourseIds.map(() => '?').join(', ');
    const examCourses = await db.prepare(`
      SELECT ec.course_id, c.code, c.name, c.credits, c.is_active,
             ec.exam_date, ec.exam_time, ec.duration_minutes
      FROM examination_courses ec
      JOIN courses c ON c.id = ec.course_id
      WHERE ec.examination_id = ? AND ec.course_id IN (${placeholders})
    `).all(examId, ...uniqueCourseIds);

    const foundCourseIds = new Set(examCourses.map((c) => c.course_id));
    const missingCourseIds = uniqueCourseIds.filter((id) => !foundCourseIds.has(id));
    if (missingCourseIds.length > 0) {
      return res.status(400).json({
        error: 'One or more courses are not part of this examination',
        invalid_course_ids: missingCourseIds,
      });
    }

    const inactiveCourses = examCourses.filter((c) => c.is_active !== 1);
    if (inactiveCourses.length > 0) {
      return res.status(400).json({
        error: 'One or more selected courses are inactive',
        inactive_course_ids: inactiveCourses.map((c) => c.course_id),
      });
    }

    // 4. Check student not already registered for this exam
    const existingReg = await db.prepare(`
      SELECT id, registration_number, registration_status, payment_status
      FROM exam_registrations
      WHERE student_id = ? AND examination_id = ?
    `).get(targetStudentId, examId);

    if (existingReg && existingReg.registration_status !== 'cancelled') {
      return res.status(409).json({
        error: 'Student is already registered for this examination',
        existing_registration_id: existingReg.id,
        registration_number: existingReg.registration_number,
      });
    }

    // 5. Calculate total fee from fee_structures table
    const departmentId = student.department_id || exam.department_id || null;
    const feeInfo = await calculateExamFee(exam.examination_type_id, departmentId, uniqueCourseIds.length);

    // 6-8. Create registration, course mappings, and notification atomically
    const createRegistrationTx = db.transaction(async () => {
      // Re-check inside transaction to prevent concurrent duplicate registrations
      const currentExisting = await db.prepare(`
        SELECT id, registration_status
        FROM exam_registrations
        WHERE student_id = ? AND examination_id = ?
        FOR UPDATE
      `).get(targetStudentId, examId);

      if (currentExisting && currentExisting.registration_status !== 'cancelled') {
        const conflictErr = new Error('Student is already registered for this examination');
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      const registrationNumber = await generateUniqueIdentifier('REG', 'exam_registrations', 'registration_number');
      let registrationId;

      if (currentExisting && currentExisting.registration_status === 'cancelled') {
        registrationId = currentExisting.id;
        await db.prepare('DELETE FROM exam_registration_courses WHERE registration_id = ?').run(registrationId);
        await db.prepare(`
          UPDATE exam_registrations
          SET registration_number = ?,
              registration_date = ecms_timestamp(),
              total_fee = ?,
              payment_status = 'pending',
              registration_status = 'pending',
              updated_at = ecms_timestamp()
          WHERE id = ?
        `).run(registrationNumber, feeInfo.total_fee, registrationId);
      } else {
        const insertReg = await db.prepare(`
          INSERT INTO exam_registrations (
            registration_number, student_id, examination_id, total_fee, payment_status, registration_status
          )
          VALUES (?, ?, ?, ?, 'pending', 'pending')
          ON CONFLICT (student_id, examination_id) DO NOTHING
          RETURNING id
        `).run(registrationNumber, targetStudentId, examId, feeInfo.total_fee);
        if (!insertReg.insertedId) {
          const conflict = new Error('Student is already registered for this examination');
          conflict.statusCode = 409;
          throw conflict;
        }
        registrationId = insertReg.insertedId;
      }

      const insertCourseStmt = db.prepare(`
        INSERT INTO exam_registration_courses (registration_id, course_id)
        VALUES (?, ?)
      `);
      for (const courseId of uniqueCourseIds) {
        await insertCourseStmt.run(registrationId, courseId);
      }

      await createNotification(
        targetStudentId,
        'Exam Registration Submitted',
        `You have registered for ${exam.name} (${uniqueCourseIds.length} course(s)). Registration No: ${registrationNumber}. Total fee: ${feeInfo.currency} ${feeInfo.total_fee.toFixed(2)}.`,
        'info',
        `/registrations/${registrationId}`
      );

      return registrationId;
    });

    const newRegistrationId = await createRegistrationTx();
    const registration = await getRegistrationWithDetails(newRegistrationId);

    return res.status(201).json({
      message: 'Exam registration created successfully',
      registration,
      courses: examCourses,
      fee_info: feeInfo,
    });
  } catch (err) {
    if (err.statusCode === 409) {
      return res.status(409).json({ error: err.message });
    }
    console.error('Error creating exam registration:', err);
    return res.status(500).json({ error: 'Failed to create exam registration' });
  }
});

/**
 * GET /
 * List registrations. Students see their own only; admins see all with optional filters.
 */
router.get('/', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    if (req.user.role !== 'student' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const conditions = [];
    const params = [];

    if (req.user.role === 'student') {
      conditions.push('er.student_id = ?');
      params.push(authUserId);
    } else if (req.query.student_id) {
      const studentIdInt = parsePositiveInt(req.query.student_id);
      if (studentIdInt) {
        conditions.push('er.student_id = ?');
        params.push(studentIdInt);
      } else {
        conditions.push('(sp.student_id = ? OR u.user_id = ?)');
        params.push(String(req.query.student_id), String(req.query.student_id));
      }
    }

    if (req.query.examination_id) {
      const examId = parsePositiveInt(req.query.examination_id);
      if (!examId) {
        return res.status(400).json({ error: 'Invalid examination_id filter' });
      }
      conditions.push('er.examination_id = ?');
      params.push(examId);
    }

    if (req.query.payment_status) {
      if (!VALID_PAYMENT_STATUSES.includes(req.query.payment_status)) {
        return res.status(400).json({ error: 'Invalid payment_status filter' });
      }
      conditions.push('er.payment_status = ?');
      params.push(req.query.payment_status);
    }

    if (req.query.registration_status) {
      if (!VALID_REGISTRATION_STATUSES.includes(req.query.registration_status)) {
        return res.status(400).json({ error: 'Invalid registration_status filter' });
      }
      conditions.push('er.registration_status = ?');
      params.push(req.query.registration_status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const registrations = await db.prepare(`
      SELECT
        er.*,
        u.user_id AS student_user_id,
        u.first_name || ' ' || u.last_name AS student_name,
        u.email AS student_email,
        sp.student_id AS roll_number,
        e.name AS examination_name,
        e.status AS examination_status,
        et.name AS examination_type_name,
        acs.name AS academic_session_name,
        (SELECT COUNT(*) FROM exam_registration_courses erc WHERE erc.registration_id = er.id) AS course_count
      FROM exam_registrations er
      JOIN users u ON u.id = er.student_id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      JOIN examinations e ON e.id = er.examination_id
      LEFT JOIN examination_types et ON et.id = e.examination_type_id
      LEFT JOIN academic_sessions acs ON acs.id = e.academic_session_id
      ${whereClause}
      ORDER BY er.created_at DESC, er.id DESC
    `).all(...params);

    return res.json({
      registrations,
      total: registrations.length,
    });
  } catch (err) {
    console.error('Error listing registrations:', err);
    return res.status(500).json({ error: 'Failed to retrieve registrations' });
  }
});

/**
 * GET /:id
 * Get detailed registration info including registered courses and payment transactions.
 */
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const registrationId = parsePositiveInt(req.params.id);
    if (!registrationId) {
      return res.status(400).json({ error: 'Invalid registration ID' });
    }

    const registration = await getRegistrationWithDetails(registrationId);
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (req.user.role === 'student') {
      if (registration.student_id !== authUserId) {
        return res.status(403).json({ error: 'You are not authorized to view this registration' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const courses = await db.prepare(`
      SELECT
        c.id,
        c.code,
        c.name,
        c.credits,
        c.department_id,
        c.semester_number,
        ec.exam_date,
        ec.exam_time,
        ec.duration_minutes,
        COALESCE(ec.max_marks, c.max_marks) AS max_marks,
        COALESCE(ec.passing_marks, c.passing_marks) AS passing_marks
      FROM exam_registration_courses erc
      JOIN courses c ON c.id = erc.course_id
      LEFT JOIN examination_courses ec ON ec.examination_id = ? AND ec.course_id = c.id
      WHERE erc.registration_id = ?
      ORDER BY ec.exam_date ASC, c.code ASC
    `).all(registration.examination_id, registrationId);

    const payments = await db.prepare(`
      SELECT *
      FROM payment_transactions
      WHERE registration_id = ?
      ORDER BY created_at DESC, id DESC
    `).all(registrationId);

    return res.json({
      registration: {
        ...registration,
        courses,
        payments,
        latest_payment: payments[0] || null,
      },
    });
  } catch (err) {
    console.error('Error fetching registration details:', err);
    return res.status(500).json({ error: 'Failed to retrieve registration details' });
  }
});

/**
 * PUT /:id/cancel
 * Student or admin can cancel a registration as long as payment is not completed.
 */
router.put('/:id/cancel', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const registrationId = parsePositiveInt(req.params.id);
    if (!registrationId) {
      return res.status(400).json({ error: 'Invalid registration ID' });
    }

    const registration = await db.prepare(`
      SELECT er.*, e.name AS examination_name
      FROM exam_registrations er
      JOIN examinations e ON e.id = er.examination_id
      WHERE er.id = ?
    `).get(registrationId);

    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (req.user.role === 'student') {
      if (registration.student_id !== authUserId) {
        return res.status(403).json({ error: 'You are not authorized to cancel this registration' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (registration.registration_status === 'cancelled') {
      return res.status(400).json({ error: 'Registration is already cancelled' });
    }

    const completedTxn = await db.prepare(`
      SELECT id FROM payment_transactions
      WHERE registration_id = ? AND payment_status = 'completed'
      LIMIT 1
    `).get(registrationId);

    if (registration.payment_status === 'completed' || completedTxn) {
      return res.status(400).json({
        error: 'Cannot cancel registration after payment has been completed',
      });
    }

    const cancelTx = db.transaction(async () => {
      await db.prepare(`
        UPDATE exam_registrations
        SET registration_status = 'cancelled',
            payment_status = 'cancelled',
            updated_at = ecms_timestamp()
        WHERE id = ?
      `).run(registrationId);

      await db.prepare(`
        UPDATE payment_transactions
        SET payment_status = 'cancelled',
            updated_at = ecms_timestamp()
        WHERE registration_id = ? AND payment_status IN ('initiated', 'processing')
      `).run(registrationId);

      await createNotification(
        registration.student_id,
        'Exam Registration Cancelled',
        `Your registration (${registration.registration_number}) for ${registration.examination_name} has been cancelled.`,
        'warning',
        `/registrations/${registrationId}`
      );
    });

    await cancelTx();
    const updated = await getRegistrationWithDetails(registrationId);

    return res.json({
      message: 'Registration cancelled successfully',
      registration: updated,
    });
  } catch (err) {
    console.error('Error cancelling registration:', err);
    return res.status(500).json({ error: 'Failed to cancel registration' });
  }
});

// =====================================================
// PAYMENT ROUTES
// =====================================================

/**
 * POST /:id/initiate-payment
 * Initiate payment for an exam registration.
 */
router.post('/:id/initiate-payment', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const registrationId = parsePositiveInt(req.params.id);
    if (!registrationId) {
      return res.status(400).json({ error: 'Invalid registration ID' });
    }

    // 1. Verify registration exists and belongs to student (or admin)
    const registration = await db.prepare(`
      SELECT er.*, e.name AS examination_name
      FROM exam_registrations er
      JOIN examinations e ON e.id = er.examination_id
      WHERE er.id = ?
    `).get(registrationId);

    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (req.user.role === 'student') {
      if (registration.student_id !== authUserId) {
        return res.status(403).json({ error: 'You are not authorized to pay for this registration' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (registration.registration_status === 'cancelled' || registration.registration_status === 'rejected') {
      return res.status(400).json({
        error: `Cannot initiate payment for a ${registration.registration_status} registration`,
      });
    }

    // 2. Verify payment not already completed
    const existingCompleted = await db.prepare(`
      SELECT id, transaction_id FROM payment_transactions
      WHERE registration_id = ? AND payment_status = 'completed'
      LIMIT 1
    `).get(registrationId);

    if (registration.payment_status === 'completed' || existingCompleted) {
      return res.status(400).json({ error: 'Payment has already been completed for this registration' });
    }

    const { payment_method, currency } = req.body || {};
    const currencyRow = await db.prepare(
      "SELECT config_value FROM institution_config WHERE config_key = 'currency'"
    ).get();
    const resolvedCurrency = currency || (currencyRow && currencyRow.config_value) || 'INR';

    const gateway = getGatewayConfig();

    // 3 & 4. Create payment_transaction with unique transaction_id and status 'initiated'
    const initiateTx = db.transaction(async () => {
      const transactionId = await generateUniqueIdentifier('TXN', 'payment_transactions', 'transaction_id');
      const metadata = JSON.stringify({
        initiated_by_user_id: authUserId,
        initiated_by_role: req.user.role,
        gateway_configured: gateway.configured,
      });

      const insertResult = await db.prepare(`
        INSERT INTO payment_transactions (
          transaction_id, registration_id, student_id, amount, currency,
          payment_method, payment_gateway, payment_status, metadata
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'initiated', ?) RETURNING id
      `).run(
        transactionId,
        registrationId,
        registration.student_id,
        registration.total_fee,
        resolvedCurrency,
        payment_method || null,
        gateway.provider,
        metadata
      );

      await db.prepare(`
        UPDATE exam_registrations
        SET payment_status = 'processing',
            updated_at = ecms_timestamp()
        WHERE id = ? AND payment_status IN ('pending', 'failed')
      `).run(registrationId);

      return await db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(insertResult.insertedId);
    });

    const payment = await initiateTx();

    // 5. Return payment details with configuration notice when gateway is unconfigured
    const responsePayload = {
      message: 'Payment initiated successfully',
      payment,
      gateway_configured: gateway.configured,
    };

    if (!gateway.configured) {
      responsePayload.note =
        'No payment gateway is currently configured. Configure PAYMENT_GATEWAY_PROVIDER, PAYMENT_GATEWAY_KEY_ID, and PAYMENT_GATEWAY_KEY_SECRET in server environment, successful payment status remains unavailable until a verified provider callback is integrated.';
    }

    return res.status(201).json(responsePayload);
  } catch (err) {
    console.error('Error initiating payment:', err);
    return res.status(500).json({ error: 'Failed to initiate payment' });
  }
});

/**
 * POST /:id/confirm-payment
 * Admin-only route to manually confirm payment for a registration.
 */
router.post('/:id/confirm-payment', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }

  return res.status(503).json({
    error: 'Manual payment confirmation is disabled.',
    message: 'Configure a payment provider and verify its signed webhook before recording successful payments.',
  });
});

/**
 * GET /:id/payment-status
 * Check payment status and transaction history for a registration.
 */
router.get('/:id/payment-status', authenticateToken, async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const registrationId = parsePositiveInt(req.params.id);
    if (!registrationId) {
      return res.status(400).json({ error: 'Invalid registration ID' });
    }

    const registration = await db.prepare(`
      SELECT er.*, e.name AS examination_name
      FROM exam_registrations er
      JOIN examinations e ON e.id = er.examination_id
      WHERE er.id = ?
    `).get(registrationId);

    if (!registration) {
      return res.status(404).json({ error: 'Registration not found' });
    }

    if (req.user.role === 'student') {
      if (registration.student_id !== authUserId) {
        return res.status(403).json({ error: 'You are not authorized to view payment status for this registration' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const transactions = await db.prepare(`
      SELECT *
      FROM payment_transactions
      WHERE registration_id = ?
      ORDER BY created_at DESC, id DESC
    `).all(registrationId);

    const gateway = getGatewayConfig();

    return res.json({
      registration_id: registration.id,
      registration_number: registration.registration_number,
      examination_id: registration.examination_id,
      examination_name: registration.examination_name,
      total_fee: registration.total_fee,
      payment_status: registration.payment_status,
      registration_status: registration.registration_status,
      gateway_configured: gateway.configured,
      latest_transaction: transactions[0] || null,
      transactions,
    });
  } catch (err) {
    console.error('Error checking payment status:', err);
    return res.status(500).json({ error: 'Failed to check payment status' });
  }
});

module.exports = router;

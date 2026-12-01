const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

const BCRYPT_ROUNDS = 12;

const authenticate = authenticateToken;

// Public registration form catalog: expose only active department labels.
router.get('/departments', async (req, res) => {
  try {
    const departments = await db.prepare(`
      SELECT id, name, code, is_active
      FROM departments
      WHERE is_active = 1
      ORDER BY name ASC
    `).all();
    return res.json({ departments });
  } catch (err) {
    console.error('Department catalog error:', err);
    return res.status(500).json({ error: 'Unable to load departments.' });
  }
});

function getJwtSecret() {
  return process.env.JWT_SECRET;
}

function generateToken(user) {
  return jwt.sign(
    {
      id: user.id,
      userId: user.user_id,
      email: user.email,
      role: user.role,
      firstName: user.first_name,
      lastName: user.last_name,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
}

async function getUserWithProfile(userId) {
  const user = await db
    .prepare(
      `SELECT id, user_id, email, role, first_name, last_name, phone, is_active, created_at, updated_at
       FROM users
       WHERE id = ?`
    )
    .get(userId);

  if (!user) {
    return null;
  }

  let profile = null;
  if (user.role === 'student') {
    profile =
      await db
        .prepare(
          `SELECT sp.*, d.name AS department_name, d.code AS department_code
           FROM student_profiles sp
           LEFT JOIN departments d ON sp.department_id = d.id
           WHERE sp.user_id = ?`
        )
        .get(user.id) || null;
  } else if (user.role === 'faculty') {
    profile =
      await db
        .prepare(
          `SELECT fp.*, d.name AS department_name, d.code AS department_code
           FROM faculty_profiles fp
           LEFT JOIN departments d ON fp.department_id = d.id
           WHERE fp.user_id = ?`
        )
        .get(user.id) || null;
  }

  return {
    id: user.id,
    user_id: user.user_id,
    userId: user.user_id,
    email: user.email,
    role: user.role,
    first_name: user.first_name,
    last_name: user.last_name,
    firstName: user.first_name,
    lastName: user.last_name,
    phone: user.phone,
    is_active: Boolean(user.is_active),
    created_at: user.created_at,
    updated_at: user.updated_at,
    profile,
  };
}

function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((err) => ({
      field: err.path || err.param,
      message: err.msg,
    }));
    return res.status(400).json({
      error: 'Validation failed',
      message: formatted[0].message,
      errors: formatted,
    });
  }
  return next();
}

async function validateDepartmentExists(departmentId) {
  const dept = await db
    .prepare('SELECT id, is_active FROM departments WHERE id = ?')
    .get(Number(departmentId));
  if (!dept || !dept.is_active) {
    return false;
  }
  return true;
}

const registerValidation = [
  body('student_id')
    .trim()
    .notEmpty()
    .withMessage('Student ID is required')
    .isLength({ max: 50 })
    .withMessage('Student ID must be at most 50 characters'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .customSanitizer((val) => val.toLowerCase()),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
  body('first_name')
    .trim()
    .notEmpty()
    .withMessage('First name is required')
    .isLength({ max: 100 })
    .withMessage('First name must be at most 100 characters'),
  body('last_name')
    .trim()
    .notEmpty()
    .withMessage('Last name is required')
    .isLength({ max: 100 })
    .withMessage('Last name must be at most 100 characters'),
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ min: 7, max: 20 })
    .withMessage('Phone number must be between 7 and 20 characters'),
  body('department_id')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1 })
    .withMessage('Department ID must be a valid positive integer'),
  body('date_of_birth')
    .optional({ values: 'falsy' })
    .isISO8601()
    .withMessage('Date of birth must be a valid date (YYYY-MM-DD)'),
  body('current_semester')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1, max: 12 })
    .withMessage('Current semester must be between 1 and 12'),
  body('enrollment_year')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1950, max: 2100 })
    .withMessage('Enrollment year must be a valid year'),
  body('address')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Address must be at most 500 characters'),
  body('guardian_name')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Guardian name must be at most 100 characters'),
  body('guardian_phone')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ min: 7, max: 20 })
    .withMessage('Guardian phone must be between 7 and 20 characters'),
];

/**
 * POST /api/auth/register
 * Student self-registration
 */
router.post(
  '/register',
  registerValidation,
  handleValidationErrors,
  async (req, res) => {
    try {
      const {
        student_id,
        email,
        password,
        first_name,
        last_name,
        phone,
        department_id,
        date_of_birth,
        current_semester,
        enrollment_year,
        address,
        guardian_name,
        guardian_phone,
      } = req.body;

      const existingEmail = await db
        .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
        .get(email);
      if (existingEmail) {
        return res.status(409).json({
          error: 'Duplicate email',
          message: 'An account with this email already exists',
        });
      }

      const existingStudentId = await db
        .prepare(
          `SELECT id FROM student_profiles WHERE student_id = ?
           UNION
           SELECT id FROM users WHERE user_id = ?`
        )
        .get(student_id, student_id);
      if (existingStudentId) {
        return res.status(409).json({
          error: 'Duplicate student ID',
          message: 'An account with this student ID already exists',
        });
      }

      const normalizedDeptId =
        department_id !== undefined && department_id !== null && department_id !== ''
          ? Number(department_id)
          : null;

      if (normalizedDeptId !== null && !await validateDepartmentExists(normalizedDeptId)) {
        return res.status(400).json({
          error: 'Invalid department',
          message: 'Selected department does not exist or is inactive',
        });
      }

      const salt = await bcrypt.genSalt(BCRYPT_ROUNDS);
      const passwordHash = await bcrypt.hash(password, salt);

      const createStudentTransaction = db.transaction(async () => {
        const userResult = await db
          .prepare(
            `INSERT INTO users (user_id, email, password_hash, role, first_name, last_name, phone)
             VALUES (?, ?, ?, 'student', ?, ?, ?) RETURNING id`
          )
          .run(student_id, email, passwordHash, first_name, last_name, phone || null);

        const newUserId = Number(userResult.insertedId);

        await db.prepare(
          `INSERT INTO student_profiles (
             user_id, student_id, department_id, date_of_birth,
             current_semester, enrollment_year, address, guardian_name, guardian_phone
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newUserId,
          student_id,
          normalizedDeptId,
          date_of_birth || null,
          current_semester !== undefined && current_semester !== null && current_semester !== ''
            ? Number(current_semester)
            : null,
          enrollment_year !== undefined && enrollment_year !== null && enrollment_year !== ''
            ? Number(enrollment_year)
            : null,
          address || null,
          guardian_name || null,
          guardian_phone || null
        );

        return newUserId;
      });

      const createdUserId = await createStudentTransaction();
      const user = await getUserWithProfile(createdUserId);
      const token = generateToken(user);

      return res.status(201).json({
        message: 'Student registered successfully',
        token,
        user,
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: 'Conflict',
          message: 'Email or student ID already exists',
        });
      }
      console.error('Registration error:', err);
      return res.status(500).json({
        error: 'Internal server error',
        message: 'Failed to register student account',
      });
    }
  }
);

const loginValidation = [
  body('email')
    .if((_value, { req }) => req.body.faculty_id === undefined)
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .customSanitizer((val) => val.toLowerCase()),
  body('faculty_id')
    .optional()
    .isString()
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Faculty ID is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

/**
 * POST /api/auth/login
 * Login for all roles (student, faculty, admin)
 */
router.post(
  '/login',
  loginValidation,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { email, faculty_id, password } = req.body;

      const userRecord = faculty_id === undefined
        ? await db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email)
        : await db.prepare(`
            SELECT u.* FROM users u
            JOIN faculty_profiles fp ON fp.user_id = u.id
            WHERE fp.faculty_id = ? AND u.role = 'faculty'
          `).get(faculty_id);

      if (!userRecord) {
        return res.status(401).json({
          error: 'Authentication failed',
          message: 'Invalid sign-in details',
        });
      }

      if (!userRecord.is_active) {
        return res.status(403).json({
          error: 'Account inactive',
          message: 'Your account has been deactivated. Please contact the administrator.',
        });
      }

      const isPasswordValid = await bcrypt.compare(password, userRecord.password_hash);
      if (!isPasswordValid) {
        return res.status(401).json({
          error: 'Authentication failed',
          message: 'Invalid sign-in details',
        });
      }

      const user = await getUserWithProfile(userRecord.id);
      const token = generateToken(user);

      return res.status(200).json({
        message: 'Login successful',
        token,
        user,
      });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({
        error: 'Internal server error',
        message: 'Failed to process login request',
      });
    }
  }
);

/**
 * GET /api/auth/me
 * Get current authenticated user profile
 */
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await getUserWithProfile(req.user.id);
    if (!user) {
      return res.status(404).json({
        error: 'Not found',
        message: 'User account not found',
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        error: 'Account inactive',
        message: 'Your account has been deactivated',
      });
    }

    return res.status(200).json({ user });
  } catch (err) {
    console.error('Get profile error:', err);
    return res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to retrieve user profile',
    });
  }
});

const updateProfileValidation = [
  body('first_name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('First name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('First name must be at most 100 characters'),
  body('last_name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Last name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Last name must be at most 100 characters'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .if((value) => value !== '')
    .isLength({ min: 7, max: 20 })
    .withMessage('Phone number must be between 7 and 20 characters'),
  body('date_of_birth')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isISO8601()
    .withMessage('Date of birth must be a valid date (YYYY-MM-DD)'),
  body('address')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Address must be at most 500 characters'),
  body('guardian_name')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 100 })
    .withMessage('Guardian name must be at most 100 characters'),
  body('guardian_phone')
    .optional({ values: 'null' })
    .trim()
    .if((value) => value !== '')
    .isLength({ min: 7, max: 20 })
    .withMessage('Guardian phone must be between 7 and 20 characters'),
  body('department_id')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1 })
    .withMessage('Department ID must be a valid positive integer'),
  body('current_semester')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1, max: 12 })
    .withMessage('Current semester must be between 1 and 12'),
  body('enrollment_year')
    .optional({ values: 'null' })
    .if((value) => value !== '')
    .isInt({ min: 1950, max: 2100 })
    .withMessage('Enrollment year must be a valid year'),
  body('specialization')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 200 })
    .withMessage('Specialization must be at most 200 characters'),
];

function buildUpdateClause(bodyData, allowedFields, integerFields = new Set()) {
  const assignments = [];
  const values = [];

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(bodyData, field) && bodyData[field] !== undefined) {
      assignments.push(`${field} = ?`);
      const rawValue = bodyData[field];
      if (rawValue === null || rawValue === '') {
        values.push(null);
      } else if (integerFields.has(field)) {
        values.push(Number(rawValue));
      } else {
        values.push(rawValue);
      }
    }
  }

  return { assignments, values };
}

/**
 * PUT /api/auth/me
 * Update current user profile (and student/faculty profile fields if applicable)
 */
router.put(
  '/me',
  authenticate,
  updateProfileValidation,
  handleValidationErrors,
  async (req, res) => {
    try {
      const existingUser = await db
        .prepare('SELECT id, role, is_active FROM users WHERE id = ?')
        .get(req.user.id);

      if (!existingUser) {
        return res.status(404).json({
          error: 'Not found',
          message: 'User account not found',
        });
      }

      if (!existingUser.is_active) {
        return res.status(403).json({
          error: 'Account inactive',
          message: 'Your account has been deactivated',
        });
      }

      if (
        Object.prototype.hasOwnProperty.call(req.body, 'department_id') &&
        req.body.department_id !== null &&
        req.body.department_id !== '' &&
        !await validateDepartmentExists(req.body.department_id)
      ) {
        return res.status(400).json({
          error: 'Invalid department',
          message: 'Selected department does not exist or is inactive',
        });
      }

      const userUpdate = buildUpdateClause(req.body, ['first_name', 'last_name', 'phone']);

      const studentAllowedFields = [
        'department_id',
        'current_semester',
        'enrollment_year',
        'date_of_birth',
        'address',
        'guardian_name',
        'guardian_phone',
      ];
      const studentIntFields = new Set(['department_id', 'current_semester', 'enrollment_year']);
      const studentUpdate =
        existingUser.role === 'student'
          ? buildUpdateClause(req.body, studentAllowedFields, studentIntFields)
          : { assignments: [], values: [] };

      const facultyUpdate =
        existingUser.role === 'faculty'
          ? buildUpdateClause(req.body, ['specialization'])
          : { assignments: [], values: [] };

      const updateProfileTransaction = db.transaction(async () => {
        if (userUpdate.assignments.length > 0) {
          userUpdate.assignments.push("updated_at = ecms_timestamp()");
          await db.prepare(
            `UPDATE users SET ${userUpdate.assignments.join(', ')} WHERE id = ?`
          ).run(...userUpdate.values, existingUser.id);
        }

        if (studentUpdate.assignments.length > 0) {
          studentUpdate.assignments.push("updated_at = ecms_timestamp()");
          await db.prepare(
            `UPDATE student_profiles SET ${studentUpdate.assignments.join(', ')} WHERE user_id = ?`
          ).run(...studentUpdate.values, existingUser.id);
        }

        if (facultyUpdate.assignments.length > 0) {
          facultyUpdate.assignments.push("updated_at = ecms_timestamp()");
          await db.prepare(
            `UPDATE faculty_profiles SET ${facultyUpdate.assignments.join(', ')} WHERE user_id = ?`
          ).run(...facultyUpdate.values, existingUser.id);
        }
      });

      await updateProfileTransaction();

      const updatedUser = await getUserWithProfile(existingUser.id);

      return res.status(200).json({
        message: 'Profile updated successfully',
        user: updatedUser,
      });
    } catch (err) {
      console.error('Update profile error:', err);
      return res.status(500).json({
        error: 'Internal server error',
        message: 'Failed to update user profile',
      });
    }
  }
);

const changePasswordValidation = [
  body('current_password')
    .notEmpty()
    .withMessage('Current password is required'),
  body('new_password')
    .notEmpty()
    .withMessage('New password is required')
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters long'),
];

/**
 * PUT /api/auth/change-password
 * Change password for authenticated user
 */
router.put(
  '/change-password',
  authenticate,
  changePasswordValidation,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { current_password, new_password } = req.body;

      if (current_password === new_password) {
        return res.status(400).json({
          error: 'Invalid password',
          message: 'New password must be different from current password',
        });
      }

      const userRecord = await db
        .prepare('SELECT id, password_hash, is_active FROM users WHERE id = ?')
        .get(req.user.id);

      if (!userRecord) {
        return res.status(404).json({
          error: 'Not found',
          message: 'User account not found',
        });
      }

      if (!userRecord.is_active) {
        return res.status(403).json({
          error: 'Account inactive',
          message: 'Your account has been deactivated',
        });
      }

      const isCurrentValid = await bcrypt.compare(current_password, userRecord.password_hash);
      if (!isCurrentValid) {
        return res.status(400).json({
          error: 'Invalid password',
          message: 'Current password is incorrect',
        });
      }

      const salt = await bcrypt.genSalt(BCRYPT_ROUNDS);
      const newPasswordHash = await bcrypt.hash(new_password, salt);

      await db.prepare(
        "UPDATE users SET password_hash = ?, updated_at = ecms_timestamp() WHERE id = ?"
      ).run(newPasswordHash, userRecord.id);

      return res.status(200).json({
        message: 'Password changed successfully',
      });
    } catch (err) {
      console.error('Change password error:', err);
      return res.status(500).json({
        error: 'Internal server error',
        message: 'Failed to change password',
      });
    }
  }
);

module.exports = router;

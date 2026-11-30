const db = require('../db');

function runMigrations() {
  console.log('Running database migrations...');

  db.exec(`
    -- =====================================================
    -- 1. USER CREDENTIALS DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('student', 'faculty', 'admin')),
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- INSTITUTION CONFIGURATION
    -- =====================================================

    CREATE TABLE IF NOT EXISTS institution_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      config_key TEXT UNIQUE NOT NULL,
      config_value TEXT,
      config_type TEXT DEFAULT 'text',
      description TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      head_faculty_id INTEGER REFERENCES users(id),
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS semesters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      number INTEGER NOT NULL,
      academic_session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      start_date TEXT,
      end_date TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- STUDENT & FACULTY PROFILES
    -- =====================================================

    CREATE TABLE IF NOT EXISTS student_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id TEXT UNIQUE NOT NULL,
      department_id INTEGER REFERENCES departments(id),
      current_semester INTEGER,
      enrollment_year INTEGER,
      enrollment_status TEXT DEFAULT 'active' CHECK(enrollment_status IN ('active', 'inactive', 'graduated', 'suspended')),
      date_of_birth TEXT,
      address TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS faculty_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      faculty_id TEXT UNIQUE NOT NULL,
      department_id INTEGER REFERENCES departments(id),
      designation TEXT,
      specialization TEXT,
      date_of_joining TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- 6. REGISTRATION, COURSE & FEE DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      department_id INTEGER REFERENCES departments(id),
      semester_number INTEGER,
      credits INTEGER DEFAULT 0,
      max_marks INTEGER DEFAULT 100,
      passing_marks INTEGER DEFAULT 40,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS course_faculty (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id),
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      academic_session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(course_id, faculty_id, academic_session_id)
    );

    CREATE TABLE IF NOT EXISTS examination_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS examinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      examination_type_id INTEGER REFERENCES examination_types(id),
      academic_session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      semester_id INTEGER REFERENCES semesters(id),
      department_id INTEGER REFERENCES departments(id),
      start_date TEXT,
      end_date TEXT,
      registration_start_date TEXT,
      registration_end_date TEXT,
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft', 'registration_open', 'registration_closed', 'ongoing', 'completed', 'results_published')),
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS examination_courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      exam_date TEXT,
      exam_time TEXT,
      duration_minutes INTEGER DEFAULT 180,
      hall_id INTEGER REFERENCES halls(id),
      max_marks INTEGER,
      passing_marks INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(examination_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      examination_type_id INTEGER REFERENCES examination_types(id),
      department_id INTEGER REFERENCES departments(id),
      fee_component TEXT NOT NULL,
      amount REAL NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- 2. REGISTRATION & PAYMENT DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS exam_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_number TEXT UNIQUE NOT NULL,
      student_id INTEGER NOT NULL REFERENCES users(id),
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      registration_date TEXT DEFAULT (datetime('now')),
      total_fee REAL DEFAULT 0,
      payment_status TEXT DEFAULT 'pending' CHECK(payment_status IN ('pending', 'processing', 'completed', 'failed', 'cancelled', 'refunded')),
      registration_status TEXT DEFAULT 'pending' CHECK(registration_status IN ('pending', 'confirmed', 'cancelled', 'rejected')),
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(student_id, examination_id)
    );

    CREATE TABLE IF NOT EXISTS exam_registration_courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES exam_registrations(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(registration_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT UNIQUE NOT NULL,
      registration_id INTEGER NOT NULL REFERENCES exam_registrations(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      amount REAL NOT NULL,
      currency TEXT DEFAULT 'INR',
      payment_method TEXT,
      payment_gateway TEXT DEFAULT 'pending_configuration',
      gateway_transaction_id TEXT,
      gateway_order_id TEXT,
      payment_status TEXT DEFAULT 'initiated' CHECK(payment_status IN ('initiated', 'processing', 'completed', 'failed', 'cancelled', 'refunded')),
      payment_date TEXT,
      failure_reason TEXT,
      metadata TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- HALL TICKET DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS halls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      building TEXT,
      floor TEXT,
      capacity INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hall_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hall_ticket_number TEXT UNIQUE NOT NULL,
      registration_id INTEGER NOT NULL REFERENCES exam_registrations(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      issued_date TEXT DEFAULT (datetime('now')),
      is_valid INTEGER DEFAULT 1,
      pdf_path TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(student_id, examination_id)
    );

    -- =====================================================
    -- 3. QUESTION PAPER & SCHEDULE DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS question_papers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id),
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_size INTEGER,
      file_type TEXT,
      submission_date TEXT DEFAULT (datetime('now')),
      status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted', 'under_review', 'approved', 'rejected')),
      review_comments TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_date TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(course_id, examination_id, faculty_id)
    );

    -- =====================================================
    -- 4. SEATING, ATTENDANCE & UFM DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS seating_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      course_id INTEGER REFERENCES courses(id),
      hall_id INTEGER NOT NULL REFERENCES halls(id),
      exam_date TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id),
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seating_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seating_plan_id INTEGER NOT NULL REFERENCES seating_plans(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id),
      seat_number TEXT,
      row_number TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(seating_plan_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('present', 'absent')),
      remarks TEXT,
      recorded_date TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(examination_id, course_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS ufm_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      reported_by INTEGER NOT NULL REFERENCES users(id),
      ufm_type TEXT NOT NULL,
      description TEXT NOT NULL,
      evidence_file TEXT,
      status TEXT DEFAULT 'reported' CHECK(status IN ('reported', 'under_investigation', 'confirmed', 'dismissed')),
      action_taken TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      review_date TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- 5. MARKS & RESULTS DATABASE
    -- =====================================================

    CREATE TABLE IF NOT EXISTS marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      marks_obtained REAL,
      max_marks REAL NOT NULL,
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'verified', 'confirmed', 'rejected')),
      submitted_date TEXT,
      verified_by INTEGER REFERENCES users(id),
      verified_date TEXT,
      remarks TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(examination_id, course_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS grading_systems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS grade_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grading_system_id INTEGER NOT NULL REFERENCES grading_systems(id) ON DELETE CASCADE,
      grade TEXT NOT NULL,
      min_percentage REAL NOT NULL,
      max_percentage REAL NOT NULL,
      grade_point REAL,
      description TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      student_id INTEGER NOT NULL REFERENCES users(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      marks_obtained REAL NOT NULL,
      max_marks REAL NOT NULL,
      percentage REAL NOT NULL,
      grade TEXT,
      grade_point REAL,
      status TEXT DEFAULT 'generated' CHECK(status IN ('generated', 'published', 'withheld')),
      published_date TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(examination_id, student_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS grade_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade_card_number TEXT UNIQUE NOT NULL,
      student_id INTEGER NOT NULL REFERENCES users(id),
      examination_id INTEGER NOT NULL REFERENCES examinations(id),
      pdf_path TEXT,
      generated_date TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(student_id, examination_id)
    );

    -- =====================================================
    -- NOTIFICATIONS & AUDIT LOGS
    -- =====================================================

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info' CHECK(type IN ('info', 'success', 'warning', 'error')),
      is_read INTEGER DEFAULT 0,
      link TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      details TEXT,
      ip_address TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- =====================================================
    -- INDEXES
    -- =====================================================

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_user_id ON users(user_id);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_student_profiles_student_id ON student_profiles(student_id);
    CREATE INDEX IF NOT EXISTS idx_faculty_profiles_faculty_id ON faculty_profiles(faculty_id);
    CREATE INDEX IF NOT EXISTS idx_exam_registrations_student ON exam_registrations(student_id);
    CREATE INDEX IF NOT EXISTS idx_exam_registrations_exam ON exam_registrations(examination_id);
    CREATE INDEX IF NOT EXISTS idx_payment_transactions_registration ON payment_transactions(registration_id);
    CREATE INDEX IF NOT EXISTS idx_hall_tickets_student ON hall_tickets(student_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_records_exam ON attendance_records(examination_id);
    CREATE INDEX IF NOT EXISTS idx_marks_exam ON marks(examination_id);
    CREATE INDEX IF NOT EXISTS idx_marks_student ON marks(student_id);
    CREATE INDEX IF NOT EXISTS idx_results_exam ON results(examination_id);
    CREATE INDEX IF NOT EXISTS idx_results_student ON results(student_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
  `);

  // Insert default grading system if none exists
  const gradingCount = db.prepare('SELECT COUNT(*) as count FROM grading_systems').get();
  if (gradingCount.count === 0) {
    const insertGrading = db.prepare('INSERT INTO grading_systems (name, is_default, is_active) VALUES (?, 1, 1)');
    const result = insertGrading.run('Default Grading System');
    const gradingSystemId = result.lastInsertRowid;

    const insertRule = db.prepare('INSERT INTO grade_rules (grading_system_id, grade, min_percentage, max_percentage, grade_point, description) VALUES (?, ?, ?, ?, ?, ?)');
    const grades = [
      ['O', 90, 100, 10, 'Outstanding'],
      ['A+', 80, 89.99, 9, 'Excellent'],
      ['A', 70, 79.99, 8, 'Very Good'],
      ['B+', 60, 69.99, 7, 'Good'],
      ['B', 50, 59.99, 6, 'Above Average'],
      ['C', 40, 49.99, 5, 'Average'],
      ['F', 0, 39.99, 0, 'Fail'],
    ];
    for (const g of grades) {
      insertRule.run(gradingSystemId, ...g);
    }
    console.log('Default grading system created.');
  }

  // Insert default institution config if none exists
  const configCount = db.prepare('SELECT COUNT(*) as count FROM institution_config').get();
  if (configCount.count === 0) {
    const insertConfig = db.prepare('INSERT INTO institution_config (config_key, config_value, config_type, description) VALUES (?, ?, ?, ?)');
    const defaults = [
      ['institution_name', 'Institution Name', 'text', 'Name of the educational institution'],
      ['institution_address', '', 'text', 'Full address of the institution'],
      ['institution_phone', '', 'text', 'Contact phone number'],
      ['institution_email', '', 'text', 'Contact email address'],
      ['institution_website', '', 'text', 'Institution website URL'],
      ['institution_logo', '', 'file', 'Path to institution logo file'],
      ['academic_year_format', 'YYYY-YYYY', 'text', 'Format for academic year display'],
      ['currency', 'INR', 'text', 'Default currency for fees'],
      ['currency_symbol', '₹', 'text', 'Currency symbol'],
      ['timezone', 'Asia/Kolkata', 'text', 'Default timezone'],
    ];
    for (const c of defaults) {
      insertConfig.run(...c);
    }
    console.log('Default institution configuration created.');
  }

  // Insert default examination types if none exist
  const examTypeCount = db.prepare('SELECT COUNT(*) as count FROM examination_types').get();
  if (examTypeCount.count === 0) {
    const insertType = db.prepare('INSERT INTO examination_types (name, description) VALUES (?, ?)');
    insertType.run('Regular', 'Regular semester examination');
    insertType.run('Supplementary', 'Supplementary examination for failed students');
    insertType.run('Mid-term', 'Mid-term examination');
    insertType.run('Practical', 'Practical examination');
    console.log('Default examination types created.');
  }

  console.log('Database migrations completed successfully.');
}

if (require.main === module) {
  runMigrations();
  process.exit(0);
}

module.exports = { runMigrations };

require('dotenv').config();

if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  /change-this|example|placeholder/i.test(process.env.JWT_SECRET)
) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters before starting ECMS.');
}

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { runMigrations } = require('./migrations/run');
const { loadFile } = require('./files');

// Route modules
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const examinationRoutes = require('./routes/examinations');
const registrationRoutes = require('./routes/registrations');
const hallTicketRoutes = require('./routes/halltickets');
const questionPaperRoutes = require('./routes/questionpapers');
const seatingRoutes = require('./routes/seating');
const marksRoutes = require('./routes/marks');
const notificationRoutes = require('./routes/notifications');

const app = express();
let readiness;

function ensureDatabase() {
  readiness ??= runMigrations().catch((err) => {
    readiness = undefined;
    throw err;
  });
  return readiness;
}

// Trust proxy headers when deployed behind a reverse proxy
app.set('trust proxy', 1);

// CORS configuration
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
const allowedOrigins = corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  })
);

// Rate limiting for API routes
const apiLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

app.use('/api', apiLimiter);
app.use('/api', (_req, _res, next) => {
  ensureDatabase().then(() => next(), next);
});

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// The institution logo is the only public file.
app.get('/api/logo', async (_req, res, next) => {
  try {
    const logo = await loadFile('logos/institution');
    if (!logo) return res.sendStatus(404);
    return res.type(logo.content_type)
      .set('Cache-Control', 'no-cache')
      .set('Content-Security-Policy', "default-src 'none'; sandbox")
      .set('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(logo.content));
  } catch (err) {
    return next(err);
  }
});

// Health check endpoint
app.get('/api', (req, res) => {
  res.json({
    name: 'ECMS API',
    status: 'ok',
    health: '/api/health',
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/examinations', examinationRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/halltickets', hallTicketRoutes);
app.use('/api/questionpapers', questionPaperRoutes);
app.use('/api/seating', seatingRoutes);
app.use('/api/marks', marksRoutes);
app.use('/api/notifications', notificationRoutes);

// Return API errors before the SPA fallback so unknown API paths never serve HTML.
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// In production, serve the built React app from the same origin as the API.
const clientBuildDir = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (!process.env.VERCEL && process.env.NODE_ENV === 'production' && fs.existsSync(path.join(clientBuildDir, 'index.html'))) {
  app.use(express.static(clientBuildDir, { index: false }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildDir, 'index.html'));
  });
}

// 404 handler for other unmatched routes
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handling middleware
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Handle malformed JSON request bodies
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  // Handle Multer upload errors
  if (err.name === 'MulterError') {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed size'
        : err.message;
    return res.status(400).json({ error: message });
  }

  const statusCode = err.status || err.statusCode || 500;
  if (statusCode >= 500) {
    console.error('Unhandled server error:', err);
  }

  return res.status(statusCode).json({
    error: statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error',
  });
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 5000;
  ensureDatabase().then(() => {
    app.listen(port, process.env.HOST || '0.0.0.0', () => {
      console.log(`ECMS server listening on port ${port}`);
    });
  }).catch((err) => {
    console.error('ECMS startup failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = app;

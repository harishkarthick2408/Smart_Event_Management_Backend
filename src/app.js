const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const errorMiddleware = require('./middlewares/errorMiddleware');

connectDB();

const app = express();

/**
 * ✅ CORS CONFIGURATION (IMPORTANT)
 */
const corsOptions = {
  origin: ['http://localhost:5173', 'http://localhost:5174', 'https://smart-event-management-frontend.vercel.app'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true,
};

// Apply CORS middleware
app.use(cors(corsOptions));

// ✅ Required for Google OAuth popup (fixes COOP postMessage warnings)
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

/**
 * ✅ MIDDLEWARES
 */
app.use(express.json());

/**
 * ✅ ROUTES
 */
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/tickets', require('./routes/ticketRoutes'));
app.use('/api/checkin', require('./routes/checkinRoutes'));
app.use('/api/feedback', require('./routes/feedbackRoutes'));
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/seats', require('./routes/seatRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));

/**
 * ✅ BACKGROUND JOB (Seat Hold Release)
 */
const { releaseExpiredHolds } = require('./services/seatAllocationService');

setInterval(async () => {
  try {
    const released = await releaseExpiredHolds();
    if (released > 0) {
      console.log(`Released ${released} expired seat hold(s)`);
    }
  } catch (err) {
    console.error('Auto-release error:', err);
  }
}, 2 * 60 * 1000);

/**
 * ✅ HEALTH CHECK
 */
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

/**
 * ✅ ERROR HANDLER (MUST BE LAST)
 */
app.use(errorMiddleware);

module.exports = app;
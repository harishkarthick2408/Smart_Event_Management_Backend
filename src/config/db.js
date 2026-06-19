const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    // Do not exit the process during development when MongoDB is unreachable.
    // Allow the server to continue running so the frontend can be developed without DB access.
  }
};

module.exports = connectDB;

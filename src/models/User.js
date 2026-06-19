const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: {
      type: String,
      required: function () {
        return this.authProvider === 'local';
      },
    },
    // Roles: admin (full access), organizer (manages events), attendee (regular user)
    role: {
      type: String,
      enum: ['admin', 'organizer', 'attendee'],
      default: 'attendee',
    },
    googleId: { type: String, sparse: true },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    avatar:    { type: String, default: '' },
    phone:     { type: String, default: '' },
    bio:       { type: String, default: '' },
    location:  { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);


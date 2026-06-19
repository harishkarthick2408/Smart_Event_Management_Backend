const User = require('../models/User');
const bcrypt = require('bcryptjs');
const { generateToken } = require('../config/jwt');
const { OAuth2Client } = require('google-auth-library');
const cloudinary = require('../config/cloudinary');
const { Readable } = require('stream');
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

exports.register = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword, role });

    const token = generateToken({ id: user._id, role: user.role });
    const safeUser = {
      id:           user._id,
      name:         user.name,
      email:        user.email,
      role:         user.role,
      avatar:       user.avatar       || '',
      phone:        user.phone        || '',
      bio:          user.bio          || '',
      location:     user.location     || '',
      authProvider: user.authProvider || 'local',
    };

    res.status(201).json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    // Google OAuth users don't have a password — prevent bcrypt crash
    if (user.authProvider === 'google') {
      return res.status(401).json({ message: 'This account uses Google Sign-In. Please sign in with Google.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });

    const token = generateToken({ id: user._id, role: user.role });
    const safeUser = {
      id:           user._id,
      name:         user.name,
      email:        user.email,
      role:         user.role,
      avatar:       user.avatar       || '',
      phone:        user.phone        || '',
      bio:          user.bio          || '',
      location:     user.location     || '',
      authProvider: user.authProvider || 'local',
    };

    res.json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
};

exports.googleRegister = async (req, res, next) => {
  try {
    const { credential, role } = req.body;

    if (!['attendee', 'organizer'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role specified' });
    }

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture: avatar } = payload;

    let user = await User.findOne({ $or: [{ email }, { googleId }] });

    if (user) {
      return res.status(400).json({ message: 'Account already exists. Please sign in instead.' });
    }

    user = await User.create({
      name,
      email,
      googleId,
      avatar,
      role,
      authProvider: 'google',
    });

    const token = generateToken({ id: user._id, role: user.role });
    const safeUser = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
    };

    res.status(201).json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
};

exports.googleLogin = async (req, res, next) => {
  try {
    const { credential } = req.body;

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { sub: googleId, email, picture: avatar } = payload;

    // Find existing user by googleId or email
    const user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (!user) {
      return res.status(404).json({
        message: 'No account found. Please sign up first.',
      });
    }

    if (user.authProvider === 'local') {
      return res.status(400).json({
        message: 'This email is registered with a password. Please sign in with your email and password.',
      });
    }

    // Update avatar if changed
    if (avatar && user.avatar !== avatar) {
      user.avatar = avatar;
      await user.save();
    }

    const token = generateToken({ id: user._id, role: user.role });
    const safeUser = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
    };

    res.json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
};

// ─── PUT /api/auth/profile ──────────────────────────────────────────────────
exports.updateProfile = async (req, res, next) => {
  try {
    const { name, phone, bio, location, avatar } = req.body;

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Only update fields that are actually provided
    if (name     !== undefined) user.name     = name.trim();
    if (phone    !== undefined) user.phone    = phone.trim();
    if (bio      !== undefined) user.bio      = bio.trim().slice(0, 200);
    if (location !== undefined) user.location = location.trim();
    if (avatar   !== undefined) user.avatar   = avatar;

    await user.save();

    const safeUser = {
      id:           user._id,
      name:         user.name,
      email:        user.email,
      role:         user.role,
      avatar:       user.avatar,
      phone:        user.phone,
      bio:          user.bio,
      location:     user.location,
      authProvider: user.authProvider,
    };

    res.json({ user: safeUser });
  } catch (err) {
    next(err);
  }
};

// ─── PUT /api/auth/change-password ──────────────────────────────────────────
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.authProvider !== 'local') {
      return res.status(400).json({ message: 'Password change is only available for email/password accounts.' });
    }

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Current password is incorrect.' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
};

// ─── POST /api/auth/upload-avatar ────────────────────────────────────────────
exports.uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No image file provided' });
    }

    if (!process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_SECRET) {
      return res.status(500).json({ 
        message: 'Cloudinary is not configured on the server. Please check your backend .env file.' 
      });
    }

    // Stream the multer Buffer directly to Cloudinary (no disk writes)
    const uploadResult = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder:         'eventpro/avatars',
          public_id:      `user_${req.user.id}`,
          overwrite:      true,
          transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
          resource_type:  'image',
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );

      // Pipe the Buffer as a readable stream into the Cloudinary upload stream
      Readable.from(req.file.buffer).pipe(uploadStream);
    });

    // Persist the Cloudinary URL to the user document
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { avatar: uploadResult.secure_url },
      { new: true }
    );

    res.json({
      url:     uploadResult.secure_url,
      user: {
        id:           user._id,
        name:         user.name,
        email:        user.email,
        role:         user.role,
        avatar:       user.avatar,
        phone:        user.phone,
        bio:          user.bio,
        location:     user.location,
        authProvider: user.authProvider,
      },
    });
  } catch (err) {
    next(err);
  }
};

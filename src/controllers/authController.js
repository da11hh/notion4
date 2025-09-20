const User = require('../models/User');
const { generateToken } = require('../middleware/auth');

class AuthController {
  // Register new user
  async register(req, res) {
    try {
      const { email, password, name } = req.body;

      // Validate required fields
      if (!email || !password || !name) {
        return res.status(400).json({
          error: 'Email, password, and name are required'
        });
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({
          error: 'Invalid email format'
        });
      }

      // Validate password strength
      if (password.length < 6) {
        return res.status(400).json({
          error: 'Password must be at least 6 characters long'
        });
      }

      // Check if user already exists
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        return res.status(409).json({
          error: 'User already exists with this email'
        });
      }

      // Create new user
      const user = await User.create({
        email: email.toLowerCase(),
        password,
        name,
        email_verified: true // Auto-verify for demo
      });

      if (!user) {
        return res.status(500).json({
          error: 'Failed to create user'
        });
      }

      // Generate JWT token
      const token = generateToken(user.id);

      // Remove password from response
      delete user.password;

      res.status(201).json({
        message: 'User created successfully',
        user,
        token
      });

    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({
        error: 'Registration failed',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Login user
  async login(req, res) {
    try {
      const { email, password } = req.body;

      // Validate required fields
      if (!email || !password) {
        return res.status(400).json({
          error: 'Email and password are required'
        });
      }

      // Validate user credentials
      const user = await User.validatePassword(email.toLowerCase(), password);
      if (!user) {
        return res.status(401).json({
          error: 'Invalid email or password'
        });
      }

      // Generate JWT token
      const token = generateToken(user.id);

      // Get user workspaces
      const workspaces = await User.getWorkspaces(user.id);

      res.json({
        message: 'Login successful',
        user,
        token,
        workspaces
      });

    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({
        error: 'Login failed',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Get current user profile
  async profile(req, res) {
    try {
      const user = req.user;
      const workspaces = await User.getWorkspaces(user.id);
      const notifications = await User.getNotifications(user.id, true); // unread only

      res.json({
        user,
        workspaces,
        notifications
      });

    } catch (error) {
      console.error('Profile error:', error);
      res.status(500).json({
        error: 'Failed to get profile',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Update user profile
  async updateProfile(req, res) {
    try {
      const userId = req.user.id;
      const { name, avatar_url } = req.body;

      const updateData = {};
      if (name) updateData.name = name;
      if (avatar_url) updateData.avatar_url = avatar_url;

      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({
          error: 'No valid fields to update'
        });
      }

      const updatedUser = await User.update(userId, updateData);
      delete updatedUser.password;

      res.json({
        message: 'Profile updated successfully',
        user: updatedUser
      });

    } catch (error) {
      console.error('Update profile error:', error);
      res.status(500).json({
        error: 'Failed to update profile',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Change password
  async changePassword(req, res) {
    try {
      const userId = req.user.id;
      const { currentPassword, newPassword } = req.body;

      // Validate required fields
      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          error: 'Current password and new password are required'
        });
      }

      // Validate new password strength
      if (newPassword.length < 6) {
        return res.status(400).json({
          error: 'New password must be at least 6 characters long'
        });
      }

      // Verify current password
      const user = await User.findById(userId);
      const isCurrentPasswordValid = await User.validatePassword(user.email, currentPassword);
      
      if (!isCurrentPasswordValid) {
        return res.status(401).json({
          error: 'Current password is incorrect'
        });
      }

      // Update password
      await User.update(userId, { password: newPassword });

      res.json({
        message: 'Password changed successfully'
      });

    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({
        error: 'Failed to change password',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Get notifications
  async getNotifications(req, res) {
    try {
      const userId = req.user.id;
      const unreadOnly = req.query.unread === 'true';
      
      const notifications = await User.getNotifications(userId, unreadOnly);

      res.json({
        notifications
      });

    } catch (error) {
      console.error('Get notifications error:', error);
      res.status(500).json({
        error: 'Failed to get notifications',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }

  // Mark notification as read
  async markNotificationRead(req, res) {
    try {
      const userId = req.user.id;
      const notificationId = req.params.id;

      await User.markNotificationRead(userId, notificationId);

      res.json({
        message: 'Notification marked as read'
      });

    } catch (error) {
      console.error('Mark notification read error:', error);
      res.status(500).json({
        error: 'Failed to mark notification as read',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
}

module.exports = new AuthController();
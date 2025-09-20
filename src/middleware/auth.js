const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'your-default-secret-key-change-this';

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign({ userId }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
};

// Verify JWT token middleware
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({ error: 'Invalid token - user not found' });
    }

    // Remove password from user object
    delete user.password;
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    console.error('Auth middleware error:', error);
    return res.status(500).json({ error: 'Authentication error' });
  }
};

// Optional authentication middleware (doesn't fail if no token)
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await User.findById(decoded.userId);
      if (user) {
        delete user.password;
        req.user = user;
      }
    }
    next();
  } catch (error) {
    // Continue without authentication
    next();
  }
};

// Check workspace membership
const checkWorkspaceAccess = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const workspaceId = req.params.workspaceId || req.body.workspace_id;
    if (!workspaceId) {
      return res.status(400).json({ error: 'Workspace ID required' });
    }

    const Workspace = require('../models/Workspace');
    const role = await Workspace.getUserRole(workspaceId, req.user.id);

    if (!role) {
      return res.status(403).json({ error: 'Access denied - not a workspace member' });
    }

    req.userRole = role;
    req.workspaceId = workspaceId;
    next();
  } catch (error) {
    console.error('Workspace access error:', error);
    return res.status(500).json({ error: 'Access check failed' });
  }
};

// Check admin permissions
const requireAdmin = (req, res, next) => {
  if (req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Admin permissions required' });
  }
  next();
};

// Check board access
const checkBoardAccess = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const boardId = req.params.boardId || req.params.id || req.body.board_id;
    if (!boardId) {
      return res.status(400).json({ error: 'Board ID required' });
    }

    const Board = require('../models/Board');
    const board = await Board.findById(boardId);

    if (!board) {
      return res.status(404).json({ error: 'Board not found' });
    }

    // Check if user has access to the board
    const userRole = await Board.getUserRole(boardId, req.user.id);
    
    // Also check workspace access if not direct board member
    if (!userRole) {
      const Workspace = require('../models/Workspace');
      const workspaceRole = await Workspace.getUserRole(board.workspace_id, req.user.id);
      
      if (!workspaceRole) {
        return res.status(403).json({ error: 'Access denied - no board or workspace access' });
      }
    }

    req.board = board;
    req.boardRole = userRole || 'member';
    next();
  } catch (error) {
    console.error('Board access error:', error);
    return res.status(500).json({ error: 'Board access check failed' });
  }
};

module.exports = {
  generateToken,
  authenticateToken,
  optionalAuth,
  checkWorkspaceAccess,
  requireAdmin,
  checkBoardAccess
};
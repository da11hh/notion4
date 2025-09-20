const express = require('express');
const { authenticateToken, checkWorkspaceAccess, requireAdmin } = require('../middleware/auth');
const Workspace = require('../models/Workspace');
const User = require('../models/User');

const router = express.Router();

// Get all user workspaces
router.get('/', authenticateToken, async (req, res) => {
  try {
    const workspaces = await User.getWorkspaces(req.user.id);
    res.json({ workspaces });
  } catch (error) {
    console.error('Get workspaces error:', error);
    res.status(500).json({ error: 'Failed to get workspaces' });
  }
});

// Create new workspace
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { name, description, slug } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Workspace name is required' });
    }

    const workspace = await Workspace.create({
      name,
      description,
      slug,
      created_by: req.user.id
    });

    res.status(201).json({ 
      message: 'Workspace created successfully',
      workspace 
    });
  } catch (error) {
    console.error('Create workspace error:', error);
    res.status(500).json({ error: 'Failed to create workspace' });
  }
});

// Get workspace details
router.get('/:workspaceId', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const workspace = await Workspace.findById(req.params.workspaceId);
    const members = await Workspace.getMembers(req.params.workspaceId);
    const boards = await Workspace.getBoards(req.params.workspaceId, req.user.id);
    const pages = await Workspace.getPages(req.params.workspaceId, req.user.id, 0); // Root pages only
    const databases = await Workspace.getDatabases(req.params.workspaceId, req.user.id);

    res.json({
      workspace,
      members,
      boards,
      pages,
      databases,
      userRole: req.userRole
    });
  } catch (error) {
    console.error('Get workspace error:', error);
    res.status(500).json({ error: 'Failed to get workspace details' });
  }
});

// Update workspace
router.put('/:workspaceId', authenticateToken, checkWorkspaceAccess, requireAdmin, async (req, res) => {
  try {
    const { name, description, settings } = req.body;
    
    const updateData = {};
    if (name) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (settings) updateData.settings = JSON.stringify(settings);

    const workspace = await Workspace.update(req.params.workspaceId, updateData);
    
    res.json({
      message: 'Workspace updated successfully',
      workspace
    });
  } catch (error) {
    console.error('Update workspace error:', error);
    res.status(500).json({ error: 'Failed to update workspace' });
  }
});

// Get workspace members
router.get('/:workspaceId/members', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const members = await Workspace.getMembers(req.params.workspaceId);
    res.json({ members });
  } catch (error) {
    console.error('Get members error:', error);
    res.status(500).json({ error: 'Failed to get workspace members' });
  }
});

// Add workspace member
router.post('/:workspaceId/members', authenticateToken, checkWorkspaceAccess, requireAdmin, async (req, res) => {
  try {
    const { email, role = 'member' } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    // Find user by email
    const user = await User.findByEmail(email);
    if (!user) {
      return res.status(404).json({ error: 'User not found with this email' });
    }

    // Check if user is already a member
    const existingRole = await Workspace.getUserRole(req.params.workspaceId, user.id);
    if (existingRole) {
      return res.status(409).json({ error: 'User is already a workspace member' });
    }

    await Workspace.addMember(req.params.workspaceId, user.id, role, req.user.id);

    // Create notification
    await User.createNotification(user.id, {
      type: 'workspace_invitation',
      title: 'Workspace Invitation',
      message: `You've been added to the workspace`,
      resource_type: 'workspace',
      resource_id: req.params.workspaceId
    });

    res.status(201).json({
      message: 'Member added successfully'
    });
  } catch (error) {
    console.error('Add member error:', error);
    res.status(500).json({ error: 'Failed to add workspace member' });
  }
});

// Update member role
router.put('/:workspaceId/members/:userId', authenticateToken, checkWorkspaceAccess, requireAdmin, async (req, res) => {
  try {
    const { role } = req.body;

    if (!['admin', 'member', 'guest'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    await Workspace.updateMemberRole(req.params.workspaceId, req.params.userId, role);

    res.json({
      message: 'Member role updated successfully'
    });
  } catch (error) {
    console.error('Update member role error:', error);
    res.status(500).json({ error: 'Failed to update member role' });
  }
});

// Remove workspace member
router.delete('/:workspaceId/members/:userId', authenticateToken, checkWorkspaceAccess, requireAdmin, async (req, res) => {
  try {
    await Workspace.removeMember(req.params.workspaceId, req.params.userId);

    res.json({
      message: 'Member removed successfully'
    });
  } catch (error) {
    console.error('Remove member error:', error);
    res.status(500).json({ error: 'Failed to remove workspace member' });
  }
});

// Get workspace activity
router.get('/:workspaceId/activity', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const activity = await Workspace.getActivity(req.params.workspaceId, limit);
    res.json({ activity });
  } catch (error) {
    console.error('Get activity error:', error);
    res.status(500).json({ error: 'Failed to get workspace activity' });
  }
});

module.exports = router;
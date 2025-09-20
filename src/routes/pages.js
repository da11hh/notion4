const express = require('express');
const { authenticateToken, checkWorkspaceAccess } = require('../middleware/auth');
const Page = require('../models/Page');

const router = express.Router();

// Get all pages for user's workspaces
router.get('/', authenticateToken, async (req, res) => {
  try {
    const workspaceId = req.query.workspace_id;
    
    if (!workspaceId) {
      return res.status(400).json({ error: 'workspace_id parameter is required' });
    }

    // Verify user has access to this workspace
    const Workspace = require('../models/Workspace');
    const userRole = await Workspace.getUserRole(workspaceId, req.user.id);
    if (!userRole) {
      return res.status(403).json({ error: 'Access denied to this workspace' });
    }

    const pages = await Page.findAll({
      where: { workspace_id: workspaceId, parent_id: null },
      orderBy: 'created_at DESC'
    });

    res.json({ pages });
  } catch (error) {
    console.error('Get pages error:', error);
    res.status(500).json({ error: 'Failed to get pages' });
  }
});

// Create new page
router.post('/', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const { title, parent_id, icon, cover_url, cover_type, page_type = 'page' } = req.body;

    const page = await Page.create({
      title: title || 'Untitled',
      workspace_id: req.workspaceId,
      parent_id,
      icon,
      cover_url,
      cover_type,
      page_type,
      created_by: req.user.id,
      last_edited_by: req.user.id
    });

    res.status(201).json({
      message: 'Page created successfully',
      page
    });
  } catch (error) {
    console.error('Create page error:', error);
    res.status(500).json({ error: 'Failed to create page' });
  }
});

// Get page details with blocks
router.get('/:pageId', authenticateToken, async (req, res) => {
  try {
    const page = await Page.findById(req.params.pageId);
    
    if (!page) {
      return res.status(404).json({ error: 'Page not found' });
    }

    const blocks = await Page.getBlocks(req.params.pageId);

    res.json({
      page,
      blocks
    });
  } catch (error) {
    console.error('Get page error:', error);
    res.status(500).json({ error: 'Failed to get page details' });
  }
});

// Update page
router.put('/:pageId', authenticateToken, async (req, res) => {
  try {
    const { title, icon, cover_url, cover_type, properties } = req.body;
    
    const updateData = {
      last_edited_by: req.user.id
    };
    
    if (title) updateData.title = title;
    if (icon !== undefined) updateData.icon = icon;
    if (cover_url !== undefined) updateData.cover_url = cover_url;
    if (cover_type) updateData.cover_type = cover_type;
    if (properties) updateData.properties = JSON.stringify(properties);

    const page = await Page.update(req.params.pageId, updateData);

    // Emit real-time update
    const io = req.app.get('io');
    io.to(`page-${req.params.pageId}`).emit('page-updated', page);

    res.json({
      message: 'Page updated successfully',
      page
    });
  } catch (error) {
    console.error('Update page error:', error);
    res.status(500).json({ error: 'Failed to update page' });
  }
});

// Create block
router.post('/:pageId/blocks', authenticateToken, async (req, res) => {
  try {
    const { type, content, position, parent_id } = req.body;

    if (!type || !content) {
      return res.status(400).json({ error: 'Block type and content are required' });
    }

    const block = await Page.createBlock({
      page_id: req.params.pageId,
      parent_id,
      type,
      content,
      position
    });

    // Emit real-time update
    const io = req.app.get('io');
    io.to(`page-${req.params.pageId}`).emit('block-created', block);

    res.status(201).json({
      message: 'Block created successfully',
      block
    });
  } catch (error) {
    console.error('Create block error:', error);
    res.status(500).json({ error: 'Failed to create block' });
  }
});

// Update block
router.put('/blocks/:blockId', authenticateToken, async (req, res) => {
  try {
    const updates = req.body;
    const block = await Page.updateBlock(req.params.blockId, updates);

    // Get page ID for real-time update
    const pageId = block.page_id;
    
    // Emit real-time update
    const io = req.app.get('io');
    io.to(`page-${pageId}`).emit('block-updated', block);

    res.json({
      message: 'Block updated successfully',
      block
    });
  } catch (error) {
    console.error('Update block error:', error);
    res.status(500).json({ error: 'Failed to update block' });
  }
});

// Delete block
router.delete('/blocks/:blockId', authenticateToken, async (req, res) => {
  try {
    const result = await Page.deleteBlock(req.params.blockId);

    res.json({
      message: 'Block deleted successfully',
      result
    });
  } catch (error) {
    console.error('Delete block error:', error);
    res.status(500).json({ error: 'Failed to delete block' });
  }
});

// Move page
router.post('/:pageId/move', authenticateToken, async (req, res) => {
  try {
    const { parent_id, position } = req.body;

    const page = await Page.movePage(req.params.pageId, parent_id, position, req.user.id);

    res.json({
      message: 'Page moved successfully',
      page
    });
  } catch (error) {
    console.error('Move page error:', error);
    res.status(500).json({ error: 'Failed to move page' });
  }
});

// Duplicate page
router.post('/:pageId/duplicate', authenticateToken, async (req, res) => {
  try {
    const { parent_id, include_blocks = true } = req.body;

    const newPage = await Page.duplicatePage(req.params.pageId, req.user.id, parent_id, include_blocks);

    res.status(201).json({
      message: 'Page duplicated successfully',
      page: newPage
    });
  } catch (error) {
    console.error('Duplicate page error:', error);
    res.status(500).json({ error: 'Failed to duplicate page' });
  }
});

// Archive page
router.post('/:pageId/archive', authenticateToken, async (req, res) => {
  try {
    const page = await Page.archive(req.params.pageId, req.user.id);

    res.json({
      message: 'Page archived successfully',
      page
    });
  } catch (error) {
    console.error('Archive page error:', error);
    res.status(500).json({ error: 'Failed to archive page' });
  }
});

module.exports = router;
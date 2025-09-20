const express = require('express');
const { authenticateToken, checkWorkspaceAccess } = require('../middleware/auth');
const Database = require('../models/Database');

const router = express.Router();

// Get all databases for user's workspaces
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

    const databases = await Database.findAll({
      where: { workspace_id: workspaceId },
      orderBy: 'created_at DESC'
    });

    res.json({ databases });
  } catch (error) {
    console.error('Get databases error:', error);
    res.status(500).json({ error: 'Failed to get databases' });
  }
});

// Create new database
router.post('/', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const { title, description, properties, icon, cover_url } = req.body;

    const database = await Database.create({
      title: title || 'Untitled Database',
      description,
      workspace_id: req.workspaceId,
      properties,
      icon,
      cover_url,
      created_by: req.user.id
    });

    res.status(201).json({
      message: 'Database created successfully',
      database
    });
  } catch (error) {
    console.error('Create database error:', error);
    res.status(500).json({ error: 'Failed to create database' });
  }
});

// Get database details
router.get('/:databaseId', authenticateToken, async (req, res) => {
  try {
    const database = await Database.findById(req.params.databaseId);
    
    if (!database) {
      return res.status(404).json({ error: 'Database not found' });
    }

    const views = await Database.getViews(req.params.databaseId);
    const properties = await Database.getProperties(req.params.databaseId);

    res.json({
      database,
      views,
      properties
    });
  } catch (error) {
    console.error('Get database error:', error);
    res.status(500).json({ error: 'Failed to get database details' });
  }
});

// Get database pages (entries)
router.get('/:databaseId/pages', authenticateToken, async (req, res) => {
  try {
    const { view_id, limit, offset } = req.query;
    
    const options = {
      limit: limit ? parseInt(limit) : 50,
      offset: offset ? parseInt(offset) : 0
    };

    const pages = await Database.getPages(req.params.databaseId, view_id, options);

    res.json({
      pages,
      total: pages.length
    });
  } catch (error) {
    console.error('Get database pages error:', error);
    res.status(500).json({ error: 'Failed to get database pages' });
  }
});

// Create database page (entry)
router.post('/:databaseId/pages', authenticateToken, async (req, res) => {
  try {
    const { title, properties, workspace_id } = req.body;

    const page = await Database.createPage(req.params.databaseId, {
      title,
      properties,
      workspace_id: workspace_id || req.workspaceId
    }, req.user.id);

    res.status(201).json({
      message: 'Database entry created successfully',
      page
    });
  } catch (error) {
    console.error('Create database page error:', error);
    res.status(500).json({ error: 'Failed to create database entry' });
  }
});

// Update database page
router.put('/:databaseId/pages/:pageId', authenticateToken, async (req, res) => {
  try {
    const { title, properties } = req.body;

    const page = await Database.updatePage(req.params.databaseId, req.params.pageId, {
      title,
      properties
    }, req.user.id);

    res.json({
      message: 'Database entry updated successfully',
      page
    });
  } catch (error) {
    console.error('Update database page error:', error);
    res.status(500).json({ error: 'Failed to update database entry' });
  }
});

// Delete database page
router.delete('/:databaseId/pages/:pageId', authenticateToken, async (req, res) => {
  try {
    await Database.deletePage(req.params.databaseId, req.params.pageId);

    res.json({
      message: 'Database entry deleted successfully'
    });
  } catch (error) {
    console.error('Delete database page error:', error);
    res.status(500).json({ error: 'Failed to delete database entry' });
  }
});

// Create database view
router.post('/:databaseId/views', authenticateToken, async (req, res) => {
  try {
    const { name, type, query, format } = req.body;

    if (!name || !type) {
      return res.status(400).json({ error: 'View name and type are required' });
    }

    const validTypes = ['table', 'board', 'calendar', 'list', 'gallery', 'timeline'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid view type' });
    }

    const view = await Database.createView({
      database_id: req.params.databaseId,
      name,
      type,
      query,
      format,
      created_by: req.user.id
    });

    res.status(201).json({
      message: 'Database view created successfully',
      view
    });
  } catch (error) {
    console.error('Create database view error:', error);
    res.status(500).json({ error: 'Failed to create database view' });
  }
});

// Update database view
router.put('/views/:viewId', authenticateToken, async (req, res) => {
  try {
    const updates = req.body;
    const view = await Database.updateView(req.params.viewId, updates);

    res.json({
      message: 'Database view updated successfully',
      view
    });
  } catch (error) {
    console.error('Update database view error:', error);
    res.status(500).json({ error: 'Failed to update database view' });
  }
});

// Update database properties (schema)
router.put('/:databaseId/properties', authenticateToken, async (req, res) => {
  try {
    const { properties } = req.body;

    if (!properties) {
      return res.status(400).json({ error: 'Properties schema is required' });
    }

    const updatedProperties = await Database.updateProperties(req.params.databaseId, properties, req.user.id);

    res.json({
      message: 'Database schema updated successfully',
      properties: updatedProperties
    });
  } catch (error) {
    console.error('Update database properties error:', error);
    res.status(500).json({ error: 'Failed to update database schema' });
  }
});

// Duplicate database
router.post('/:databaseId/duplicate', authenticateToken, async (req, res) => {
  try {
    const { title } = req.body;

    if (!title) {
      return res.status(400).json({ error: 'New database title is required' });
    }

    const newDatabase = await Database.duplicate(req.params.databaseId, title, req.user.id);

    res.status(201).json({
      message: 'Database duplicated successfully',
      database: newDatabase
    });
  } catch (error) {
    console.error('Duplicate database error:', error);
    res.status(500).json({ error: 'Failed to duplicate database' });
  }
});

module.exports = router;
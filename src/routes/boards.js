const express = require('express');
const { authenticateToken, checkWorkspaceAccess, checkBoardAccess } = require('../middleware/auth');
const Board = require('../models/Board');
const Card = require('../models/Card');

const router = express.Router();

// Get all boards for user's workspaces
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

    const boards = await Board.findAll({
      where: { workspace_id: workspaceId },
      orderBy: 'created_at DESC'
    });

    res.json({ boards });
  } catch (error) {
    console.error('Get boards error:', error);
    res.status(500).json({ error: 'Failed to get boards' });
  }
});

// Create new board
router.post('/', authenticateToken, checkWorkspaceAccess, async (req, res) => {
  try {
    const { 
      name, 
      description, 
      visibility = 'private', 
      background_type = 'color', 
      background_value = '#0079bf'
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Board name is required' });
    }

    const board = await Board.create({
      name,
      description,
      workspace_id: req.workspaceId,
      visibility,
      background_type,
      background_value,
      created_by: req.user.id
    });

    res.status(201).json({
      message: 'Board created successfully',
      board
    });
  } catch (error) {
    console.error('Create board error:', error);
    res.status(500).json({ error: 'Failed to create board' });
  }
});

// Get board details
router.get('/:boardId', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const board = req.board;
    const members = await Board.getMembers(req.params.boardId);
    const lists = await Board.getLists(req.params.boardId);
    const labels = await Board.getLabels(req.params.boardId);
    
    // Get cards for each list
    for (let list of lists) {
      const cards = await Card.findAll({
        where: { list_id: list.id, archived: false },
        orderBy: 'position'
      });
      
      // Get additional card details
      for (let card of cards) {
        card.members = await Card.getMembers(card.id);
        card.labels = await Card.getLabels(card.id);
      }
      
      list.cards = cards;
    }

    res.json({
      board,
      members,
      lists,
      labels,
      userRole: req.boardRole
    });
  } catch (error) {
    console.error('Get board error:', error);
    res.status(500).json({ error: 'Failed to get board details' });
  }
});

// Update board
router.put('/:boardId', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const { name, description, visibility, background_type, background_value, settings } = req.body;
    
    const updateData = {};
    if (name) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (visibility) updateData.visibility = visibility;
    if (background_type) updateData.background_type = background_type;
    if (background_value) updateData.background_value = background_value;
    if (settings) updateData.settings = JSON.stringify(settings);

    const board = await Board.update(req.params.boardId, updateData);
    
    // Emit real-time update
    const io = req.app.get('io');
    io.to(`board-${req.params.boardId}`).emit('board-updated', board);

    res.json({
      message: 'Board updated successfully',
      board
    });
  } catch (error) {
    console.error('Update board error:', error);
    res.status(500).json({ error: 'Failed to update board' });
  }
});

// Archive board
router.post('/:boardId/archive', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const board = await Board.archive(req.params.boardId, req.user.id);
    
    res.json({
      message: 'Board archived successfully',
      board
    });
  } catch (error) {
    console.error('Archive board error:', error);
    res.status(500).json({ error: 'Failed to archive board' });
  }
});

// Duplicate board
router.post('/:boardId/duplicate', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const { name, copy_cards = false, copy_members = true, copy_labels = true } = req.body;
    
    if (!name) {
      return res.status(400).json({ error: 'New board name is required' });
    }

    const newBoard = await Board.duplicate(req.params.boardId, name, req.user.id, {
      copy_cards,
      copy_members,
      copy_labels
    });

    res.status(201).json({
      message: 'Board duplicated successfully',
      board: newBoard
    });
  } catch (error) {
    console.error('Duplicate board error:', error);
    res.status(500).json({ error: 'Failed to duplicate board' });
  }
});

// Create list
router.post('/:boardId/lists', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const { name, position } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'List name is required' });
    }

    const list = await Board.createList({
      name,
      board_id: req.params.boardId,
      position
    });

    // Emit real-time update
    const io = req.app.get('io');
    io.to(`board-${req.params.boardId}`).emit('list-created', list);

    res.status(201).json({
      message: 'List created successfully',
      list
    });
  } catch (error) {
    console.error('Create list error:', error);
    res.status(500).json({ error: 'Failed to create list' });
  }
});

// Create label
router.post('/:boardId/labels', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const { name, color } = req.body;

    if (!color) {
      return res.status(400).json({ error: 'Label color is required' });
    }

    const validColors = ['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'black'];
    if (!validColors.includes(color)) {
      return res.status(400).json({ error: 'Invalid label color' });
    }

    const label = await Board.createLabel({
      name: name || '',
      color,
      board_id: req.params.boardId
    });

    res.status(201).json({
      message: 'Label created successfully',
      label
    });
  } catch (error) {
    console.error('Create label error:', error);
    res.status(500).json({ error: 'Failed to create label' });
  }
});

// Add board member
router.post('/:boardId/members', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    const { user_id, role = 'member' } = req.body;

    if (!user_id) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    await Board.addMember(req.params.boardId, user_id, role, req.user.id);

    res.status(201).json({
      message: 'Member added to board successfully'
    });
  } catch (error) {
    console.error('Add board member error:', error);
    res.status(500).json({ error: 'Failed to add board member' });
  }
});

// Remove board member
router.delete('/:boardId/members/:userId', authenticateToken, checkBoardAccess, async (req, res) => {
  try {
    await Board.removeMember(req.params.boardId, req.params.userId);

    res.json({
      message: 'Member removed from board successfully'
    });
  } catch (error) {
    console.error('Remove board member error:', error);
    res.status(500).json({ error: 'Failed to remove board member' });
  }
});

module.exports = router;
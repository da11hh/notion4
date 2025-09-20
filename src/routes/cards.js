const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const Card = require('../models/Card');

const router = express.Router();

// Create new card
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { name, description, list_id, position, due_date, start_date } = req.body;

    if (!name || !list_id) {
      return res.status(400).json({ error: 'Card name and list ID are required' });
    }

    const card = await Card.create({
      name,
      description,
      list_id,
      position,
      due_date,
      start_date,
      created_by: req.user.id
    });

    // Get full card details
    const fullCard = await Card.getDetails(card.id);

    // Emit real-time update
    const io = req.app.get('io');
    if (fullCard && fullCard.board_id) {
      io.to(`board-${fullCard.board_id}`).emit('card-created', fullCard);
    }

    res.status(201).json({
      message: 'Card created successfully',
      card: fullCard
    });
  } catch (error) {
    console.error('Create card error:', error);
    res.status(500).json({ error: 'Failed to create card' });
  }
});

// Get card details
router.get('/:cardId', authenticateToken, async (req, res) => {
  try {
    const card = await Card.getDetails(req.params.cardId);
    
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const members = await Card.getMembers(req.params.cardId);
    const labels = await Card.getLabels(req.params.cardId);
    const checklists = await Card.getChecklists(req.params.cardId);
    const attachments = await Card.getAttachments(req.params.cardId);
    const comments = await Card.getComments(req.params.cardId);

    // Get checklist items for each checklist
    for (let checklist of checklists) {
      checklist.items = await Card.getChecklistItems(checklist.id);
    }

    res.json({
      card,
      members,
      labels,
      checklists,
      attachments,
      comments
    });
  } catch (error) {
    console.error('Get card error:', error);
    res.status(500).json({ error: 'Failed to get card details' });
  }
});

// Update card
router.put('/:cardId', authenticateToken, async (req, res) => {
  try {
    const { name, description, due_date, start_date, completed, cover_color } = req.body;
    
    const updateData = {};
    if (name) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (due_date !== undefined) updateData.due_date = due_date;
    if (start_date !== undefined) updateData.start_date = start_date;
    if (completed !== undefined) updateData.completed = completed;
    if (cover_color !== undefined) updateData.cover_color = cover_color;

    const card = await Card.update(req.params.cardId, updateData);
    const fullCard = await Card.getDetails(req.params.cardId);

    // Emit real-time update
    const io = req.app.get('io');
    if (fullCard && fullCard.board_id) {
      io.to(`board-${fullCard.board_id}`).emit('card-updated', fullCard);
    }

    res.json({
      message: 'Card updated successfully',
      card: fullCard
    });
  } catch (error) {
    console.error('Update card error:', error);
    res.status(500).json({ error: 'Failed to update card' });
  }
});

// Move card
router.post('/:cardId/move', authenticateToken, async (req, res) => {
  try {
    const { list_id, position } = req.body;

    if (!list_id || position === undefined) {
      return res.status(400).json({ error: 'List ID and position are required' });
    }

    const card = await Card.moveCard(req.params.cardId, list_id, position, req.user.id);

    // Emit real-time update
    const io = req.app.get('io');
    if (card && card.board_id) {
      io.to(`board-${card.board_id}`).emit('card-moved', card);
    }

    res.json({
      message: 'Card moved successfully',
      card
    });
  } catch (error) {
    console.error('Move card error:', error);
    res.status(500).json({ error: 'Failed to move card' });
  }
});

// Archive card
router.post('/:cardId/archive', authenticateToken, async (req, res) => {
  try {
    const card = await Card.archive(req.params.cardId, req.user.id);

    res.json({
      message: 'Card archived successfully',
      card
    });
  } catch (error) {
    console.error('Archive card error:', error);
    res.status(500).json({ error: 'Failed to archive card' });
  }
});

// Add member to card
router.post('/:cardId/members', authenticateToken, async (req, res) => {
  try {
    const { user_id } = req.body;

    if (!user_id) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    await Card.addMember(req.params.cardId, user_id, req.user.id);

    res.status(201).json({
      message: 'Member added to card successfully'
    });
  } catch (error) {
    console.error('Add card member error:', error);
    res.status(500).json({ error: 'Failed to add card member' });
  }
});

// Remove member from card
router.delete('/:cardId/members/:userId', authenticateToken, async (req, res) => {
  try {
    await Card.removeMember(req.params.cardId, req.params.userId);

    res.json({
      message: 'Member removed from card successfully'
    });
  } catch (error) {
    console.error('Remove card member error:', error);
    res.status(500).json({ error: 'Failed to remove card member' });
  }
});

// Add label to card
router.post('/:cardId/labels', authenticateToken, async (req, res) => {
  try {
    const { label_id } = req.body;

    if (!label_id) {
      return res.status(400).json({ error: 'Label ID is required' });
    }

    await Card.addLabel(req.params.cardId, label_id);

    res.status(201).json({
      message: 'Label added to card successfully'
    });
  } catch (error) {
    console.error('Add card label error:', error);
    res.status(500).json({ error: 'Failed to add card label' });
  }
});

// Remove label from card
router.delete('/:cardId/labels/:labelId', authenticateToken, async (req, res) => {
  try {
    await Card.removeLabel(req.params.cardId, req.params.labelId);

    res.json({
      message: 'Label removed from card successfully'
    });
  } catch (error) {
    console.error('Remove card label error:', error);
    res.status(500).json({ error: 'Failed to remove card label' });
  }
});

// Create checklist
router.post('/:cardId/checklists', authenticateToken, async (req, res) => {
  try {
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Checklist name is required' });
    }

    const checklist = await Card.createChecklist({
      name,
      card_id: req.params.cardId
    });

    res.status(201).json({
      message: 'Checklist created successfully',
      checklist
    });
  } catch (error) {
    console.error('Create checklist error:', error);
    res.status(500).json({ error: 'Failed to create checklist' });
  }
});

// Add checklist item
router.post('/checklists/:checklistId/items', authenticateToken, async (req, res) => {
  try {
    const { text, assigned_to, due_date } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'Item text is required' });
    }

    const item = await Card.addChecklistItem({
      text,
      checklist_id: req.params.checklistId,
      assigned_to,
      due_date
    });

    res.status(201).json({
      message: 'Checklist item added successfully',
      item
    });
  } catch (error) {
    console.error('Add checklist item error:', error);
    res.status(500).json({ error: 'Failed to add checklist item' });
  }
});

// Update checklist item
router.put('/checklist-items/:itemId', authenticateToken, async (req, res) => {
  try {
    const updates = req.body;
    
    if (updates.completed && !updates.completed_by) {
      updates.completed_by = req.user.id;
    }

    const item = await Card.updateChecklistItem(req.params.itemId, updates);

    res.json({
      message: 'Checklist item updated successfully',
      item
    });
  } catch (error) {
    console.error('Update checklist item error:', error);
    res.status(500).json({ error: 'Failed to update checklist item' });
  }
});

// Add comment
router.post('/:cardId/comments', authenticateToken, async (req, res) => {
  try {
    const { content, parent_id } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    const comment = await Card.addComment({
      content,
      card_id: req.params.cardId,
      author_id: req.user.id,
      parent_id
    });

    res.status(201).json({
      message: 'Comment added successfully',
      comment
    });
  } catch (error) {
    console.error('Add comment error:', error);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

module.exports = router;
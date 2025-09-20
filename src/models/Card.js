const BaseModel = require('./BaseModel');
const Workspace = require('./Workspace');

class Card extends BaseModel {
  constructor() {
    super('cards');
  }

  async create(cardData) {
    // Set position if not provided
    if (!cardData.position) {
      const maxPositionResult = await this.db.get(
        'SELECT MAX(position) as max_pos FROM cards WHERE list_id = ?',
        [cardData.list_id]
      );
      cardData.position = (maxPositionResult.max_pos || 0) + 1;
    }

    const card = await super.create(cardData);

    // Log activity
    if (card) {
      const list = await this.db.get('SELECT * FROM lists WHERE id = ?', [card.list_id]);
      if (list) {
        const board = await this.db.get('SELECT * FROM boards WHERE id = ?', [list.board_id]);
        if (board && cardData.created_by) {
          await Workspace.logActivity(
            board.workspace_id,
            cardData.created_by,
            'created',
            'card',
            card.id,
            { card_name: card.name, list_name: list.name, board_name: board.name }
          );
        }
      }
    }

    return card;
  }

  async getDetails(cardId) {
    const sql = `
      SELECT c.*, l.name as list_name, l.board_id,
             b.name as board_name, b.workspace_id,
             u.name as created_by_name
      FROM cards c
      INNER JOIN lists l ON c.list_id = l.id
      INNER JOIN boards b ON l.board_id = b.id
      LEFT JOIN users u ON c.created_by = u.id
      WHERE c.id = ?
    `;
    return this.db.get(sql, [cardId]);
  }

  async getMembers(cardId) {
    const sql = `
      SELECT u.*, cm.assigned_at
      FROM users u
      INNER JOIN card_members cm ON u.id = cm.user_id
      WHERE cm.card_id = ?
      ORDER BY cm.assigned_at
    `;
    return this.db.query(sql, [cardId]);
  }

  async addMember(cardId, userId, assignedBy = null) {
    const sql = `
      INSERT OR IGNORE INTO card_members (card_id, user_id, assigned_by)
      VALUES (?, ?, ?)
    `;
    const result = await this.db.run(sql, [cardId, userId, assignedBy]);
    
    // Create notification
    if (result.changes > 0) {
      const card = await this.getDetails(cardId);
      if (card) {
        const User = require('./User');
        await User.createNotification(userId, {
          type: 'assignment',
          title: 'Você foi atribuído a um cartão',
          message: `Você foi atribuído ao cartão "${card.name}" no quadro "${card.board_name}"`,
          resource_type: 'card',
          resource_id: cardId,
          action_url: `/boards/${card.board_id}?card=${cardId}`
        });
      }
    }

    return result;
  }

  async removeMember(cardId, userId) {
    const sql = `DELETE FROM card_members WHERE card_id = ? AND user_id = ?`;
    return this.db.run(sql, [cardId, userId]);
  }

  async getLabels(cardId) {
    const sql = `
      SELECT l.*, cl.added_at
      FROM labels l
      INNER JOIN card_labels cl ON l.id = cl.label_id
      WHERE cl.card_id = ?
      ORDER BY l.name
    `;
    return this.db.query(sql, [cardId]);
  }

  async addLabel(cardId, labelId) {
    const sql = `
      INSERT OR IGNORE INTO card_labels (card_id, label_id)
      VALUES (?, ?)
    `;
    return this.db.run(sql, [cardId, labelId]);
  }

  async removeLabel(cardId, labelId) {
    const sql = `DELETE FROM card_labels WHERE card_id = ? AND label_id = ?`;
    return this.db.run(sql, [cardId, labelId]);
  }

  async getChecklists(cardId) {
    const sql = `
      SELECT cl.*, 
             COUNT(cli.id) as total_items,
             COUNT(CASE WHEN cli.completed THEN 1 END) as completed_items
      FROM checklists cl
      LEFT JOIN checklist_items cli ON cl.id = cli.checklist_id
      WHERE cl.card_id = ?
      GROUP BY cl.id
      ORDER BY cl.position
    `;
    return this.db.query(sql, [cardId]);
  }

  async createChecklist(checklistData) {
    const sql = `
      INSERT INTO checklists (name, card_id, position)
      VALUES (?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      checklistData.name,
      checklistData.card_id,
      checklistData.position || 0
    ]);
    return this.db.get('SELECT * FROM checklists WHERE id = ?', [result.id]);
  }

  async getChecklistItems(checklistId) {
    const sql = `
      SELECT cli.*, u.name as assigned_to_name
      FROM checklist_items cli
      LEFT JOIN users u ON cli.assigned_to = u.id
      WHERE cli.checklist_id = ?
      ORDER BY cli.position
    `;
    return this.db.query(sql, [checklistId]);
  }

  async addChecklistItem(itemData) {
    const sql = `
      INSERT INTO checklist_items (text, checklist_id, position, assigned_to, due_date)
      VALUES (?, ?, ?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      itemData.text,
      itemData.checklist_id,
      itemData.position || 0,
      itemData.assigned_to || null,
      itemData.due_date || null
    ]);
    return this.db.get('SELECT * FROM checklist_items WHERE id = ?', [result.id]);
  }

  async updateChecklistItem(itemId, updates) {
    const fields = [];
    const values = [];

    Object.keys(updates).forEach(key => {
      if (key === 'completed' && updates[key]) {
        fields.push('completed = ?', 'completed_at = datetime("now")', 'completed_by = ?');
        values.push(updates[key], updates.completed_by || null);
      } else {
        fields.push(`${key} = ?`);
        values.push(updates[key]);
      }
    });

    if (fields.length === 0) return null;

    const sql = `UPDATE checklist_items SET ${fields.join(', ')} WHERE id = ?`;
    values.push(itemId);
    
    await this.db.run(sql, values);
    return this.db.get('SELECT * FROM checklist_items WHERE id = ?', [itemId]);
  }

  async getAttachments(cardId) {
    const sql = `
      SELECT a.*, u.name as uploaded_by_name
      FROM attachments a
      LEFT JOIN users u ON a.uploaded_by = u.id
      WHERE a.card_id = ?
      ORDER BY a.uploaded_at DESC
    `;
    return this.db.query(sql, [cardId]);
  }

  async addAttachment(attachmentData) {
    const sql = `
      INSERT INTO attachments (card_id, filename, original_name, mime_type, file_size, url, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      attachmentData.card_id,
      attachmentData.filename,
      attachmentData.original_name,
      attachmentData.mime_type,
      attachmentData.file_size,
      attachmentData.url,
      attachmentData.uploaded_by
    ]);
    return this.db.get('SELECT * FROM attachments WHERE id = ?', [result.id]);
  }

  async getComments(cardId) {
    const sql = `
      SELECT c.*, u.name as author_name, u.avatar_url as author_avatar,
             COUNT(DISTINCT cr.id) as reaction_count
      FROM comments c
      INNER JOIN users u ON c.author_id = u.id
      LEFT JOIN comment_reactions cr ON c.id = cr.comment_id
      WHERE c.card_id = ?
      GROUP BY c.id
      ORDER BY c.created_at ASC
    `;
    return this.db.query(sql, [cardId]);
  }

  async addComment(commentData) {
    const sql = `
      INSERT INTO comments (content, card_id, author_id, parent_id)
      VALUES (?, ?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      commentData.content,
      commentData.card_id,
      commentData.author_id,
      commentData.parent_id || null
    ]);

    // Notify card members
    const card = await this.getDetails(commentData.card_id);
    const members = await this.getMembers(commentData.card_id);
    
    if (card && members.length > 0) {
      const User = require('./User');
      for (const member of members) {
        if (member.id !== commentData.author_id) {
          await User.createNotification(member.id, {
            type: 'comment',
            title: 'Novo comentário no cartão',
            message: `Novo comentário no cartão "${card.name}"`,
            resource_type: 'card',
            resource_id: commentData.card_id,
            action_url: `/boards/${card.board_id}?card=${commentData.card_id}`
          });
        }
      }
    }

    return this.db.get('SELECT * FROM comments WHERE id = ?', [result.id]);
  }

  async moveCard(cardId, targetListId, targetPosition, userId) {
    const card = await this.getDetails(cardId);
    if (!card) return null;

    // Update position of other cards in target list
    await this.db.run(
      'UPDATE cards SET position = position + 1 WHERE list_id = ? AND position >= ?',
      [targetListId, targetPosition]
    );

    // Move the card
    await this.update(cardId, {
      list_id: targetListId,
      position: targetPosition
    });

    // Clean up positions in source list
    if (card.list_id !== targetListId) {
      await this.db.run(
        'UPDATE cards SET position = position - 1 WHERE list_id = ? AND position > ?',
        [card.list_id, card.position]
      );
    }

    // Log activity
    const newList = await this.db.get('SELECT * FROM lists WHERE id = ?', [targetListId]);
    if (newList && card.list_name !== newList.name) {
      const board = await this.db.get('SELECT * FROM boards WHERE id = ?', [newList.board_id]);
      if (board) {
        await Workspace.logActivity(
          board.workspace_id,
          userId,
          'moved',
          'card',
          cardId,
          { 
            card_name: card.name,
            from_list: card.list_name,
            to_list: newList.name,
            board_name: board.name
          }
        );
      }
    }

    return this.getDetails(cardId);
  }

  async archive(cardId, userId) {
    const card = await this.getDetails(cardId);
    if (!card) return null;

    await this.update(cardId, { archived: true });

    // Log activity
    if (card.workspace_id) {
      await Workspace.logActivity(
        card.workspace_id,
        userId,
        'archived',
        'card',
        cardId,
        { card_name: card.name, list_name: card.list_name, board_name: card.board_name }
      );
    }

    return this.getDetails(cardId);
  }
}

module.exports = new Card();
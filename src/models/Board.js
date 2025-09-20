const BaseModel = require('./BaseModel');
const Workspace = require('./Workspace');

class Board extends BaseModel {
  constructor() {
    super('boards');
  }

  async create(boardData) {
    const board = await super.create(boardData);

    // Add creator as admin member
    if (board && boardData.created_by) {
      await this.addMember(board.id, boardData.created_by, 'admin');
    }

    // Log activity
    if (board && boardData.workspace_id && boardData.created_by) {
      await Workspace.logActivity(
        boardData.workspace_id,
        boardData.created_by,
        'created',
        'board',
        board.id,
        { board_name: board.name }
      );
    }

    return board;
  }

  async getMembers(boardId) {
    const sql = `
      SELECT u.*, bm.role, bm.added_at
      FROM users u
      INNER JOIN board_members bm ON u.id = bm.user_id
      WHERE bm.board_id = ?
      ORDER BY bm.added_at DESC
    `;
    return this.db.query(sql, [boardId]);
  }

  async addMember(boardId, userId, role = 'member', addedBy = null) {
    const sql = `
      INSERT OR REPLACE INTO board_members (board_id, user_id, role, added_by)
      VALUES (?, ?, ?, ?)
    `;
    return this.db.run(sql, [boardId, userId, role, addedBy]);
  }

  async removeMember(boardId, userId) {
    const sql = `DELETE FROM board_members WHERE board_id = ? AND user_id = ?`;
    return this.db.run(sql, [boardId, userId]);
  }

  async getUserRole(boardId, userId) {
    const sql = `SELECT role FROM board_members WHERE board_id = ? AND user_id = ?`;
    const result = await this.db.get(sql, [boardId, userId]);
    return result ? result.role : null;
  }

  async getLists(boardId) {
    const sql = `
      SELECT l.*, COUNT(DISTINCT c.id) as card_count
      FROM lists l
      LEFT JOIN cards c ON l.id = c.list_id AND c.archived = FALSE
      WHERE l.board_id = ? AND l.archived = FALSE
      GROUP BY l.id
      ORDER BY l.position
    `;
    return this.db.query(sql, [boardId]);
  }

  async createList(listData) {
    // Set position if not provided
    if (!listData.position) {
      const maxPositionResult = await this.db.get(
        'SELECT MAX(position) as max_pos FROM lists WHERE board_id = ?',
        [listData.board_id]
      );
      listData.position = (maxPositionResult.max_pos || 0) + 1;
    }

    const sql = `
      INSERT INTO lists (name, board_id, position)
      VALUES (?, ?, ?)
    `;
    const result = await this.db.run(sql, [listData.name, listData.board_id, listData.position]);
    return this.db.get('SELECT * FROM lists WHERE id = ?', [result.id]);
  }

  async getLabels(boardId) {
    const sql = `SELECT * FROM labels WHERE board_id = ? ORDER BY name`;
    return this.db.query(sql, [boardId]);
  }

  async createLabel(labelData) {
    const sql = `
      INSERT INTO labels (name, color, board_id)
      VALUES (?, ?, ?)
    `;
    const result = await this.db.run(sql, [labelData.name, labelData.color, labelData.board_id]);
    return this.db.get('SELECT * FROM labels WHERE id = ?', [result.id]);
  }

  async getCards(boardId, options = {}) {
    let sql = `
      SELECT c.*, l.name as list_name, u.name as created_by_name,
             COUNT(DISTINCT cl.id) as checklist_count,
             COUNT(DISTINCT a.id) as attachment_count,
             COUNT(DISTINCT cm.id) as comment_count,
             COUNT(DISTINCT card_m.id) as member_count
      FROM cards c
      INNER JOIN lists l ON c.list_id = l.id
      LEFT JOIN users u ON c.created_by = u.id
      LEFT JOIN checklists cl ON c.id = cl.card_id
      LEFT JOIN attachments a ON c.id = a.card_id
      LEFT JOIN comments cm ON c.id = cm.card_id
      LEFT JOIN card_members card_m ON c.id = card_m.card_id
      WHERE l.board_id = ? AND c.archived = FALSE AND l.archived = FALSE
    `;
    
    const params = [boardId];

    if (options.list_id) {
      sql += ' AND c.list_id = ?';
      params.push(options.list_id);
    }

    if (options.assigned_to) {
      sql += ' AND EXISTS (SELECT 1 FROM card_members WHERE card_id = c.id AND user_id = ?)';
      params.push(options.assigned_to);
    }

    if (options.has_due_date) {
      sql += ' AND c.due_date IS NOT NULL';
    }

    if (options.due_soon) {
      sql += ' AND c.due_date <= datetime("now", "+7 days")';
    }

    sql += `
      GROUP BY c.id
      ORDER BY l.position, c.position
    `;

    return this.db.query(sql, params);
  }

  async archive(boardId, userId) {
    const board = await this.findById(boardId);
    if (!board) return null;

    await this.update(boardId, { archived: true });

    // Log activity
    if (board.workspace_id) {
      await Workspace.logActivity(
        board.workspace_id,
        userId,
        'archived',
        'board',
        boardId,
        { board_name: board.name }
      );
    }

    return this.findById(boardId);
  }

  async duplicate(boardId, newName, userId, options = {}) {
    const originalBoard = await this.findById(boardId);
    if (!originalBoard) return null;

    // Create new board
    const newBoard = await this.create({
      name: newName,
      description: originalBoard.description,
      workspace_id: originalBoard.workspace_id,
      visibility: originalBoard.visibility,
      background_type: originalBoard.background_type,
      background_value: originalBoard.background_value,
      settings: originalBoard.settings,
      created_by: userId
    });

    // Copy labels if requested
    if (options.copy_labels !== false) {
      const labels = await this.getLabels(boardId);
      for (const label of labels) {
        await this.createLabel({
          name: label.name,
          color: label.color,
          board_id: newBoard.id
        });
      }
    }

    // Copy lists and cards if requested
    if (options.copy_cards) {
      const lists = await this.getLists(boardId);
      for (const list of lists) {
        const newList = await this.createList({
          name: list.name,
          board_id: newBoard.id,
          position: list.position
        });

        if (options.copy_cards) {
          const cards = await this.getCards(boardId, { list_id: list.id });
          for (const card of cards) {
            // Create basic card structure
            await this.db.run(`
              INSERT INTO cards (name, description, list_id, position, due_date, created_by)
              VALUES (?, ?, ?, ?, ?, ?)
            `, [card.name, card.description, newList.id, card.position, card.due_date, userId]);
          }
        }
      }
    } else {
      // Just copy list structure
      const lists = await this.getLists(boardId);
      for (const list of lists) {
        await this.createList({
          name: list.name,
          board_id: newBoard.id,
          position: list.position
        });
      }
    }

    // Copy members if requested
    if (options.copy_members !== false) {
      const members = await this.getMembers(boardId);
      for (const member of members) {
        if (member.id !== userId) { // Don't re-add creator
          await this.addMember(newBoard.id, member.id, member.role, userId);
        }
      }
    }

    return newBoard;
  }
}

module.exports = new Board();
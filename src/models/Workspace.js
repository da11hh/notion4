const BaseModel = require('./BaseModel');

class Workspace extends BaseModel {
  constructor() {
    super('workspaces');
  }

  async create(workspaceData) {
    // Generate unique slug
    if (!workspaceData.slug) {
      workspaceData.slug = this.generateSlug(workspaceData.name);
    }

    const workspace = await super.create(workspaceData);

    // Add creator as admin member
    if (workspace && workspaceData.created_by) {
      await this.addMember(workspace.id, workspaceData.created_by, 'admin');
    }

    return workspace;
  }

  generateSlug(name) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim('-');
  }

  async getMembers(workspaceId) {
    const sql = `
      SELECT u.*, wm.role, wm.joined_at, wm.invited_at
      FROM users u
      INNER JOIN workspace_members wm ON u.id = wm.user_id
      WHERE wm.workspace_id = ?
      ORDER BY wm.joined_at DESC
    `;
    return this.db.query(sql, [workspaceId]);
  }

  async addMember(workspaceId, userId, role = 'member', invitedBy = null) {
    const sql = `
      INSERT OR REPLACE INTO workspace_members (workspace_id, user_id, role, invited_by, joined_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `;
    return this.db.run(sql, [workspaceId, userId, role, invitedBy]);
  }

  async removeMember(workspaceId, userId) {
    const sql = `DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?`;
    return this.db.run(sql, [workspaceId, userId]);
  }

  async updateMemberRole(workspaceId, userId, role) {
    const sql = `UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?`;
    return this.db.run(sql, [role, workspaceId, userId]);
  }

  async getUserRole(workspaceId, userId) {
    const sql = `SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?`;
    const result = await this.db.get(sql, [workspaceId, userId]);
    return result ? result.role : null;
  }

  async getBoards(workspaceId, userId = null) {
    let sql = `
      SELECT b.*, u.name as created_by_name,
             COUNT(DISTINCT l.id) as list_count,
             COUNT(DISTINCT c.id) as card_count
      FROM boards b
      LEFT JOIN users u ON b.created_by = u.id
      LEFT JOIN lists l ON b.id = l.board_id AND l.archived = FALSE
      LEFT JOIN cards c ON l.id = c.list_id AND c.archived = FALSE
      WHERE b.workspace_id = ? AND b.archived = FALSE
    `;
    
    const params = [workspaceId];

    if (userId) {
      sql += `
        AND (b.visibility = 'public' 
             OR EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?))
      `;
      params.push(userId);
    }

    sql += `
      GROUP BY b.id
      ORDER BY b.position, b.created_at DESC
    `;

    return this.db.query(sql, params);
  }

  async getPages(workspaceId, userId = null, parentId = null) {
    let sql = `
      SELECT p.*, u.name as created_by_name, u2.name as last_edited_by_name,
             COUNT(DISTINCT sp.id) as child_pages
      FROM pages p
      LEFT JOIN users u ON p.created_by = u.id
      LEFT JOIN users u2 ON p.last_edited_by = u2.id
      LEFT JOIN pages sp ON sp.parent_id = p.id AND sp.archived = FALSE
      WHERE p.workspace_id = ? AND p.archived = FALSE
    `;
    
    const params = [workspaceId];

    if (parentId !== null) {
      if (parentId === 0) {
        sql += ' AND p.parent_id IS NULL';
      } else {
        sql += ' AND p.parent_id = ?';
        params.push(parentId);
      }
    }

    sql += `
      GROUP BY p.id
      ORDER BY p.position, p.created_at DESC
    `;

    return this.db.query(sql, params);
  }

  async getDatabases(workspaceId, userId = null) {
    const sql = `
      SELECT d.*, u.name as created_by_name,
             COUNT(DISTINCT dp.id) as entry_count
      FROM databases d
      LEFT JOIN users u ON d.created_by = u.id
      LEFT JOIN database_pages dp ON d.id = dp.database_id AND dp.archived = FALSE
      WHERE d.workspace_id = ? AND d.archived = FALSE
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `;
    
    return this.db.query(sql, [workspaceId]);
  }

  async getActivity(workspaceId, limit = 50) {
    const sql = `
      SELECT a.*, u.name as actor_name
      FROM activity_logs a
      LEFT JOIN users u ON a.actor_id = u.id
      WHERE a.workspace_id = ?
      ORDER BY a.created_at DESC
      LIMIT ?
    `;
    
    return this.db.query(sql, [workspaceId, limit]);
  }

  async logActivity(workspaceId, actorId, action, resourceType, resourceId, details = {}, req = null) {
    const sql = `
      INSERT INTO activity_logs (workspace_id, actor_id, action, resource_type, resource_id, details, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    return this.db.run(sql, [
      workspaceId,
      actorId,
      action,
      resourceType,
      resourceId,
      JSON.stringify(details),
      req ? (req.ip || req.connection.remoteAddress) : null,
      req ? req.get('User-Agent') : null
    ]);
  }
}

module.exports = new Workspace();
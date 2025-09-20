const BaseModel = require('./BaseModel');
const Workspace = require('./Workspace');

class Page extends BaseModel {
  constructor() {
    super('pages');
  }

  async create(pageData) {
    // Set position if not provided
    if (!pageData.position) {
      const maxPositionResult = await this.db.get(
        'SELECT MAX(position) as max_pos FROM pages WHERE workspace_id = ? AND parent_id = ?',
        [pageData.workspace_id, pageData.parent_id || null]
      );
      pageData.position = (maxPositionResult.max_pos || 0) + 1;
    }

    // Set last_edited_by same as created_by initially
    if (!pageData.last_edited_by && pageData.created_by) {
      pageData.last_edited_by = pageData.created_by;
    }

    const page = await super.create(pageData);

    // Log activity
    if (page && pageData.workspace_id && pageData.created_by) {
      await Workspace.logActivity(
        pageData.workspace_id,
        pageData.created_by,
        'created',
        'page',
        page.id,
        { page_title: page.title }
      );
    }

    return page;
  }

  async update(id, pageData) {
    // Always update last_edited_by and updated_at
    pageData.updated_at = new Date().toISOString();

    const page = await super.update(id, pageData);

    // Log activity if title changed
    if (page && pageData.title) {
      const workspace = await this.db.get(
        'SELECT workspace_id FROM pages WHERE id = ?',
        [id]
      );
      if (workspace && pageData.last_edited_by) {
        await Workspace.logActivity(
          workspace.workspace_id,
          pageData.last_edited_by,
          'updated',
          'page',
          id,
          { page_title: page.title }
        );
      }
    }

    return page;
  }

  async getHierarchy(workspaceId, userId = null, maxDepth = 10) {
    const buildTree = async (parentId = null, depth = 0) => {
      if (depth >= maxDepth) return [];

      const pages = await this.db.query(`
        SELECT p.*, u.name as created_by_name, u2.name as last_edited_by_name,
               COUNT(DISTINCT sp.id) as child_count,
               COUNT(DISTINCT b.id) as block_count
        FROM pages p
        LEFT JOIN users u ON p.created_by = u.id
        LEFT JOIN users u2 ON p.last_edited_by = u2.id
        LEFT JOIN pages sp ON sp.parent_id = p.id AND sp.archived = FALSE
        LEFT JOIN blocks b ON b.page_id = p.id AND b.archived = FALSE
        WHERE p.workspace_id = ? AND p.parent_id ${parentId ? '= ?' : 'IS NULL'} AND p.archived = FALSE
        GROUP BY p.id
        ORDER BY p.position, p.created_at DESC
      `, parentId ? [workspaceId, parentId] : [workspaceId]);

      for (const page of pages) {
        page.children = await buildTree(page.id, depth + 1);
      }

      return pages;
    };

    return buildTree();
  }

  async getBlocks(pageId) {
    const sql = `
      SELECT * FROM blocks 
      WHERE page_id = ? AND archived = FALSE 
      ORDER BY position
    `;
    return this.db.query(sql, [pageId]);
  }

  async createBlock(blockData) {
    // Set position if not provided
    if (!blockData.position) {
      const maxPositionResult = await this.db.get(
        'SELECT MAX(position) as max_pos FROM blocks WHERE page_id = ? AND parent_id = ?',
        [blockData.page_id, blockData.parent_id || null]
      );
      blockData.position = (maxPositionResult.max_pos || 0) + 1;
    }

    // Ensure content is JSON string
    if (typeof blockData.content === 'object') {
      blockData.content = JSON.stringify(blockData.content);
    }

    const sql = `
      INSERT INTO blocks (page_id, parent_id, type, content, position)
      VALUES (?, ?, ?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      blockData.page_id,
      blockData.parent_id || null,
      blockData.type,
      blockData.content,
      blockData.position
    ]);

    return this.db.get('SELECT * FROM blocks WHERE id = ?', [result.id]);
  }

  async updateBlock(blockId, updates) {
    if (typeof updates.content === 'object') {
      updates.content = JSON.stringify(updates.content);
    }

    const fields = Object.keys(updates).map(key => `${key} = ?`).join(', ');
    const values = Object.values(updates);
    
    const sql = `UPDATE blocks SET ${fields}, updated_at = datetime('now') WHERE id = ?`;
    await this.db.run(sql, [...values, blockId]);
    
    return this.db.get('SELECT * FROM blocks WHERE id = ?', [blockId]);
  }

  async deleteBlock(blockId) {
    // Archive instead of delete to maintain data integrity
    await this.db.run('UPDATE blocks SET archived = TRUE WHERE id = ?', [blockId]);
    return { deleted: true };
  }

  async moveBlock(blockId, targetPageId, targetPosition, targetParentId = null) {
    // Update position of other blocks in target location
    await this.db.run(
      'UPDATE blocks SET position = position + 1 WHERE page_id = ? AND parent_id = ? AND position >= ?',
      [targetPageId, targetParentId || null, targetPosition]
    );

    // Move the block
    await this.db.run(
      'UPDATE blocks SET page_id = ?, parent_id = ?, position = ? WHERE id = ?',
      [targetPageId, targetParentId || null, targetPosition, blockId]
    );

    return this.db.get('SELECT * FROM blocks WHERE id = ?', [blockId]);
  }

  async duplicatePage(pageId, userId, newParentId = null, includeBlocks = true) {
    const originalPage = await this.findById(pageId);
    if (!originalPage) return null;

    // Create new page
    const newPage = await this.create({
      title: `${originalPage.title} (Copy)`,
      workspace_id: originalPage.workspace_id,
      parent_id: newParentId || originalPage.parent_id,
      icon: originalPage.icon,
      cover_url: originalPage.cover_url,
      cover_type: originalPage.cover_type,
      page_type: originalPage.page_type,
      properties: originalPage.properties,
      settings: originalPage.settings,
      created_by: userId,
      last_edited_by: userId
    });

    if (includeBlocks) {
      const blocks = await this.getBlocks(pageId);
      
      for (const block of blocks) {
        await this.createBlock({
          page_id: newPage.id,
          parent_id: block.parent_id, // This might need mapping if duplicating nested blocks
          type: block.type,
          content: block.content,
          position: block.position
        });
      }
    }

    return newPage;
  }

  async movePage(pageId, newParentId, newPosition, userId) {
    const page = await this.findById(pageId);
    if (!page) return null;

    // Prevent moving page under itself or its children
    if (newParentId) {
      const isDescendant = await this.isDescendant(pageId, newParentId);
      if (isDescendant || pageId === newParentId) {
        throw new Error('Cannot move page under itself or its descendants');
      }
    }

    // Update positions
    if (newPosition !== undefined) {
      await this.db.run(
        'UPDATE pages SET position = position + 1 WHERE workspace_id = ? AND parent_id = ? AND position >= ?',
        [page.workspace_id, newParentId || null, newPosition]
      );
    }

    // Move the page
    await this.update(pageId, {
      parent_id: newParentId || null,
      position: newPosition || 0,
      last_edited_by: userId
    });

    return this.findById(pageId);
  }

  async isDescendant(ancestorId, pageId) {
    if (!pageId || ancestorId === pageId) return false;

    const page = await this.findById(pageId);
    if (!page || !page.parent_id) return false;

    if (page.parent_id === ancestorId) return true;
    
    return this.isDescendant(ancestorId, page.parent_id);
  }

  async archive(pageId, userId) {
    const page = await this.findById(pageId);
    if (!page) return null;

    await this.update(pageId, { 
      archived: true,
      last_edited_by: userId
    });

    // Archive all child pages recursively
    const children = await this.db.query(
      'SELECT id FROM pages WHERE parent_id = ? AND archived = FALSE',
      [pageId]
    );

    for (const child of children) {
      await this.archive(child.id, userId);
    }

    // Log activity
    if (page.workspace_id) {
      await Workspace.logActivity(
        page.workspace_id,
        userId,
        'archived',
        'page',
        pageId,
        { page_title: page.title }
      );
    }

    return this.findById(pageId);
  }

  async getTemplates(workspaceId = null) {
    let sql = `
      SELECT p.*, u.name as created_by_name
      FROM pages p
      LEFT JOIN users u ON p.created_by = u.id
      WHERE p.page_type = 'template' AND p.archived = FALSE
    `;
    const params = [];

    if (workspaceId) {
      sql += ' AND p.workspace_id = ?';
      params.push(workspaceId);
    }

    sql += ' ORDER BY p.title';
    return this.db.query(sql, params);
  }

  async createFromTemplate(templateId, pageData, userId) {
    const template = await this.findById(templateId);
    if (!template || template.page_type !== 'template') {
      throw new Error('Template not found');
    }

    // Create page from template
    const newPage = await this.create({
      ...pageData,
      icon: template.icon,
      cover_url: template.cover_url,
      cover_type: template.cover_type,
      properties: template.properties,
      settings: template.settings,
      created_by: userId,
      last_edited_by: userId
    });

    // Copy template blocks
    const templateBlocks = await this.getBlocks(templateId);
    for (const block of templateBlocks) {
      await this.createBlock({
        page_id: newPage.id,
        parent_id: block.parent_id,
        type: block.type,
        content: block.content,
        position: block.position
      });
    }

    return newPage;
  }
}

module.exports = new Page();
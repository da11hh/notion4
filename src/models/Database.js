const BaseModel = require('./BaseModel');
const Workspace = require('./Workspace');

class Database extends BaseModel {
  constructor() {
    super('databases');
  }

  async create(databaseData) {
    // Set default properties schema if not provided
    if (!databaseData.properties) {
      databaseData.properties = JSON.stringify({
        title: {
          id: 'title',
          name: 'Name',
          type: 'title',
          title: {}
        }
      });
    }

    // Ensure properties is JSON string
    if (typeof databaseData.properties === 'object') {
      databaseData.properties = JSON.stringify(databaseData.properties);
    }

    const database = await super.create(databaseData);

    // Create default table view
    if (database) {
      await this.createView({
        database_id: database.id,
        name: 'All Items',
        type: 'table',
        query: JSON.stringify({ filters: [], sorts: [] }),
        format: JSON.stringify({ table_wrap: true }),
        created_by: databaseData.created_by
      });
    }

    // Log activity
    if (database && databaseData.workspace_id && databaseData.created_by) {
      await Workspace.logActivity(
        databaseData.workspace_id,
        databaseData.created_by,
        'created',
        'database',
        database.id,
        { database_title: database.title }
      );
    }

    return database;
  }

  async getProperties(databaseId) {
    const database = await this.findById(databaseId);
    if (!database) return {};
    
    try {
      return JSON.parse(database.properties);
    } catch (e) {
      return {};
    }
  }

  async updateProperties(databaseId, properties, userId) {
    const propertiesJson = typeof properties === 'object' 
      ? JSON.stringify(properties) 
      : properties;

    await this.update(databaseId, { properties: propertiesJson });

    // Log activity
    const database = await this.findById(databaseId);
    if (database) {
      await Workspace.logActivity(
        database.workspace_id,
        userId,
        'updated',
        'database_schema',
        databaseId,
        { database_title: database.title }
      );
    }

    return this.getProperties(databaseId);
  }

  async getViews(databaseId) {
    const sql = `
      SELECT dv.*, u.name as created_by_name
      FROM database_views dv
      LEFT JOIN users u ON dv.created_by = u.id
      WHERE dv.database_id = ?
      ORDER BY dv.position, dv.created_at
    `;
    return this.db.query(sql, [databaseId]);
  }

  async createView(viewData) {
    // Set position if not provided
    if (!viewData.position) {
      const maxPositionResult = await this.db.get(
        'SELECT MAX(position) as max_pos FROM database_views WHERE database_id = ?',
        [viewData.database_id]
      );
      viewData.position = (maxPositionResult.max_pos || 0) + 1;
    }

    // Ensure JSON fields are strings
    if (typeof viewData.query === 'object') {
      viewData.query = JSON.stringify(viewData.query);
    }
    if (typeof viewData.format === 'object') {
      viewData.format = JSON.stringify(viewData.format);
    }

    const sql = `
      INSERT INTO database_views (database_id, name, type, query, format, position, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const result = await this.db.run(sql, [
      viewData.database_id,
      viewData.name,
      viewData.type,
      viewData.query || '{}',
      viewData.format || '{}',
      viewData.position,
      viewData.created_by
    ]);

    return this.db.get('SELECT * FROM database_views WHERE id = ?', [result.id]);
  }

  async updateView(viewId, updates) {
    // Ensure JSON fields are strings
    if (updates.query && typeof updates.query === 'object') {
      updates.query = JSON.stringify(updates.query);
    }
    if (updates.format && typeof updates.format === 'object') {
      updates.format = JSON.stringify(updates.format);
    }

    const fields = Object.keys(updates).map(key => `${key} = ?`).join(', ');
    const values = Object.values(updates);
    
    const sql = `UPDATE database_views SET ${fields}, updated_at = datetime('now') WHERE id = ?`;
    await this.db.run(sql, [...values, viewId]);
    
    return this.db.get('SELECT * FROM database_views WHERE id = ?', [viewId]);
  }

  async getPages(databaseId, viewId = null, options = {}) {
    let query = { filters: [], sorts: [] };
    let format = {};

    // Get view configuration if specified
    if (viewId) {
      const view = await this.db.get('SELECT * FROM database_views WHERE id = ?', [viewId]);
      if (view) {
        try {
          query = JSON.parse(view.query);
          format = JSON.parse(view.format);
        } catch (e) {
          // Use defaults
        }
      }
    }

    // Build SQL query
    let sql = `
      SELECT dp.*, p.title, p.created_at as page_created_at, p.updated_at as page_updated_at,
             u.name as created_by_name
      FROM database_pages dp
      INNER JOIN pages p ON dp.page_id = p.id
      LEFT JOIN users u ON p.created_by = u.id
      WHERE dp.database_id = ? AND dp.archived = FALSE AND p.archived = FALSE
    `;
    const params = [databaseId];

    // Apply filters from view
    if (query.filters && query.filters.length > 0) {
      for (const filter of query.filters) {
        sql += this.buildFilterClause(filter, params);
      }
    }

    // Apply additional runtime filters
    if (options.filters) {
      for (const filter of options.filters) {
        sql += this.buildFilterClause(filter, params);
      }
    }

    // Apply sorts
    const sorts = [...(query.sorts || []), ...(options.sorts || [])];
    if (sorts.length > 0) {
      sql += ' ORDER BY ';
      sql += sorts.map(sort => {
        const direction = sort.direction === 'descending' ? 'DESC' : 'ASC';
        if (sort.property === 'created_time') {
          return `p.created_at ${direction}`;
        } else if (sort.property === 'last_edited_time') {
          return `p.updated_at ${direction}`;
        } else {
          return `JSON_EXTRACT(dp.properties, '$.${sort.property}') ${direction}`;
        }
      }).join(', ');
    } else {
      sql += ' ORDER BY p.created_at DESC';
    }

    // Apply pagination
    if (options.limit) {
      sql += ` LIMIT ${options.limit}`;
    }
    if (options.offset) {
      sql += ` OFFSET ${options.offset}`;
    }

    const results = await this.db.query(sql, params);

    // Parse properties JSON for each result
    return results.map(result => {
      try {
        result.properties = JSON.parse(result.properties);
      } catch (e) {
        result.properties = {};
      }
      return result;
    });
  }

  buildFilterClause(filter, params) {
    const { property, condition, value } = filter;
    
    switch (condition) {
      case 'equals':
        params.push(value);
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') = ?`;
      case 'does_not_equal':
        params.push(value);
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') != ?`;
      case 'contains':
        params.push(`%${value}%`);
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') LIKE ?`;
      case 'does_not_contain':
        params.push(`%${value}%`);
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') NOT LIKE ?`;
      case 'is_empty':
        return ` AND (JSON_EXTRACT(dp.properties, '$.${property}') IS NULL OR JSON_EXTRACT(dp.properties, '$.${property}') = '')`;
      case 'is_not_empty':
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') IS NOT NULL AND JSON_EXTRACT(dp.properties, '$.${property}') != ''`;
      case 'checkbox':
        params.push(value === 'true' || value === true);
        return ` AND JSON_EXTRACT(dp.properties, '$.${property}') = ?`;
      default:
        return '';
    }
  }

  async createPage(databaseId, pageData, userId) {
    // Create the page first
    const Page = require('./Page');
    const page = await Page.create({
      title: pageData.title || 'Untitled',
      workspace_id: pageData.workspace_id,
      created_by: userId,
      last_edited_by: userId
    });

    if (!page) return null;

    // Create database page entry
    const sql = `
      INSERT INTO database_pages (database_id, page_id, properties)
      VALUES (?, ?, ?)
    `;
    const propertiesJson = typeof pageData.properties === 'object' 
      ? JSON.stringify(pageData.properties) 
      : (pageData.properties || '{}');

    await this.db.run(sql, [databaseId, page.id, propertiesJson]);

    return this.db.get(`
      SELECT dp.*, p.title, p.created_at, p.updated_at
      FROM database_pages dp
      INNER JOIN pages p ON dp.page_id = p.id
      WHERE dp.database_id = ? AND dp.page_id = ?
    `, [databaseId, page.id]);
  }

  async updatePage(databaseId, pageId, updates, userId) {
    // Update page properties
    if (updates.properties) {
      const propertiesJson = typeof updates.properties === 'object'
        ? JSON.stringify(updates.properties)
        : updates.properties;

      await this.db.run(
        'UPDATE database_pages SET properties = ? WHERE database_id = ? AND page_id = ?',
        [propertiesJson, databaseId, pageId]
      );
    }

    // Update page title if provided
    if (updates.title) {
      const Page = require('./Page');
      await Page.update(pageId, {
        title: updates.title,
        last_edited_by: userId
      });
    }

    return this.db.get(`
      SELECT dp.*, p.title, p.created_at, p.updated_at
      FROM database_pages dp
      INNER JOIN pages p ON dp.page_id = p.id
      WHERE dp.database_id = ? AND dp.page_id = ?
    `, [databaseId, pageId]);
  }

  async deletePage(databaseId, pageId) {
    // Archive the database page entry
    await this.db.run(
      'UPDATE database_pages SET archived = TRUE WHERE database_id = ? AND page_id = ?',
      [databaseId, pageId]
    );

    // Archive the actual page
    const Page = require('./Page');
    await Page.update(pageId, { archived: true });

    return { deleted: true };
  }

  async duplicate(databaseId, newTitle, userId) {
    const originalDb = await this.findById(databaseId);
    if (!originalDb) return null;

    // Create new database
    const newDatabase = await this.create({
      title: newTitle,
      description: originalDb.description,
      workspace_id: originalDb.workspace_id,
      icon: originalDb.icon,
      cover_url: originalDb.cover_url,
      parent_type: originalDb.parent_type,
      parent_id: originalDb.parent_id,
      properties: originalDb.properties,
      created_by: userId
    });

    // Copy views
    const views = await this.getViews(databaseId);
    for (const view of views) {
      await this.createView({
        database_id: newDatabase.id,
        name: view.name,
        type: view.type,
        query: view.query,
        format: view.format,
        position: view.position,
        created_by: userId
      });
    }

    return newDatabase;
  }

  async calculateFormula(formula, properties, databaseId) {
    // This is a simplified formula parser
    // In a real implementation, you'd want a proper expression parser
    try {
      // Handle basic formulas
      const context = { ...properties };
      
      // Replace property references
      const processedFormula = formula.replace(/prop\("([^"]+)"\)/g, (match, propName) => {
        const value = context[propName];
        return typeof value === 'string' ? `"${value}"` : (value || 0);
      });

      // For demo purposes, just return the processed formula
      // In reality, you'd evaluate it safely
      return processedFormula;
    } catch (e) {
      return null;
    }
  }
}

module.exports = new Database();
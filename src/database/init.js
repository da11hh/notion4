const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

class Database {
  constructor() {
    this.db = null;
    this.init();
  }

  init() {
    const dbPath = path.join(__dirname, '../../notion_trello.db');
    
    this.db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
      }
      console.log('Connected to SQLite database');
    });

    // Enable foreign keys
    this.db.run('PRAGMA foreign_keys = ON');
    
    // Create tables from schema
    this.createTables();
  }

  createTables() {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    
    // Split schema by semicolons and execute each statement
    const statements = schema
      .split(';')
      .map(stmt => stmt.trim())
      .filter(stmt => stmt.length > 0);

    return new Promise((resolve, reject) => {
      let completed = 0;
      const total = statements.length;

      if (total === 0) {
        resolve();
        return;
      }

      statements.forEach((statement, index) => {
        this.db.run(statement, (err) => {
          if (err && !err.message.includes('already exists')) {
            console.error(`Error executing statement ${index + 1}:`, err.message);
          }
          
          completed++;
          if (completed === total) {
            console.log('✅ Database schema initialized successfully');
            this.seedData();
            resolve();
          }
        });
      });
    });
  }

  async seedData() {
    console.log('Seeding default data...');

    // Insert data step by step to avoid foreign key issues
    try {
      // Step 1: Create admin user
      await this.run(`
        INSERT OR IGNORE INTO users (id, email, password, name, email_verified) 
        VALUES (1, 'admin@notion-trello.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Administrator', 1)
      `);

      // Step 2: Create default workspace
      await this.run(`
        INSERT OR IGNORE INTO workspaces (id, name, slug, description, created_by) 
        VALUES (1, 'My Workspace', 'my-workspace', 'Default workspace for getting started', 1)
      `);

      // Step 3: Add admin as workspace member
      await this.run(`
        INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) 
        VALUES (1, 1, 'admin', datetime('now'))
      `);

      // Step 4: Create welcome board
      await this.run(`
        INSERT OR IGNORE INTO boards (id, name, description, workspace_id, created_by) 
        VALUES (1, '📋 Welcome Board', 'Get started with your project management', 1, 1)
      `);

      // Step 5: Add admin to board
      await this.run(`
        INSERT OR IGNORE INTO board_members (board_id, user_id, role) 
        VALUES (1, 1, 'admin')
      `);

      // Step 6: Create default lists
      await this.run(`
        INSERT OR IGNORE INTO lists (id, name, board_id, position) VALUES 
        (1, 'To Do', 1, 0)
      `);
      await this.run(`
        INSERT OR IGNORE INTO lists (id, name, board_id, position) VALUES 
        (2, 'In Progress', 1, 1)
      `);
      await this.run(`
        INSERT OR IGNORE INTO lists (id, name, board_id, position) VALUES 
        (3, 'Done', 1, 2)
      `);

      // Step 7: Create default labels
      await this.run(`
        INSERT OR IGNORE INTO labels (id, name, color, board_id) VALUES 
        (1, 'Priority', 'red', 1)
      `);

      // Step 8: Create welcome cards
      await this.run(`
        INSERT OR IGNORE INTO cards (id, name, description, list_id, position, created_by) VALUES 
        (1, '🎉 Welcome to Notion-Trello!', 'This is your first card. Click to edit and explore all the features.', 1, 0, 1)
      `);

      console.log('✅ Default data seeded successfully');
    } catch (error) {
      console.error('❌ Error seeding data:', error.message);
    }
  }

  query(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function(err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  close() {
    return new Promise((resolve) => {
      this.db.close((err) => {
        if (err) {
          console.error('Error closing database:', err.message);
        } else {
          console.log('Database connection closed');
        }
        resolve();
      });
    });
  }
}

module.exports = new Database();
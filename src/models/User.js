const BaseModel = require('./BaseModel');
const bcrypt = require('bcryptjs');

class User extends BaseModel {
  constructor() {
    super('users');
  }

  async create(userData) {
    // Hash password before storing
    if (userData.password) {
      userData.password = await bcrypt.hash(userData.password, 10);
    }

    // Set default values
    userData.created_at = new Date().toISOString();
    userData.updated_at = new Date().toISOString();

    return super.create(userData);
  }

  async update(id, userData) {
    // Hash password if being updated
    if (userData.password) {
      userData.password = await bcrypt.hash(userData.password, 10);
    }

    return super.update(id, userData);
  }

  async validatePassword(email, password) {
    const user = await this.findOne({ email });
    if (!user) {
      return null;
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return null;
    }

    // Update last login
    await this.update(user.id, { last_login: new Date().toISOString() });

    // Remove password from returned user object
    delete user.password;
    return user;
  }

  async findByEmail(email) {
    return this.findOne({ email });
  }

  async getWorkspaces(userId) {
    const sql = `
      SELECT w.*, wm.role, wm.joined_at
      FROM workspaces w
      INNER JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = ?
      ORDER BY w.name
    `;
    return this.db.query(sql, [userId]);
  }

  async getNotifications(userId, unreadOnly = false) {
    let sql = `
      SELECT * FROM notifications 
      WHERE user_id = ?
    `;
    const params = [userId];

    if (unreadOnly) {
      sql += ' AND read = FALSE';
    }

    sql += ' ORDER BY created_at DESC LIMIT 50';
    return this.db.query(sql, params);
  }

  async markNotificationRead(userId, notificationId) {
    const sql = `UPDATE notifications SET read = TRUE WHERE id = ? AND user_id = ?`;
    return this.db.run(sql, [notificationId, userId]);
  }

  async createNotification(userId, notification) {
    const sql = `
      INSERT INTO notifications (user_id, type, title, message, resource_type, resource_id, action_url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    return this.db.run(sql, [
      userId,
      notification.type,
      notification.title,
      notification.message,
      notification.resource_type || null,
      notification.resource_id || null,
      notification.action_url || null
    ]);
  }
}

module.exports = new User();
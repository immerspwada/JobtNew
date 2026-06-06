/**
 * NotificationManager - Manages notifications and toast messages
 * Requirements: 10.1, 10.2, 10.3, 10.4
 */

const MAX_NOTIFICATIONS = 50;
const TOAST_DURATION_MS = 2400;

export class NotificationManager {
  static #instance = null;
  #notifications = [];
  #toastEl = null;
  #toastTimer = null;
  #unreadCount = 0;

  constructor() {
    if (typeof document !== 'undefined') {
      this.#toastEl = document.getElementById('toast');
    }
  }

  static getInstance() {
    if (!NotificationManager.#instance) {
      NotificationManager.#instance = new NotificationManager();
    }
    return NotificationManager.#instance;
  }

  static resetInstance() { NotificationManager.#instance = null; }

  /**
   * Show a transient toast message.
   * @param {string} message
   * @param {'info'|'success'|'error'|'warning'} type
   */
  showToast(message, type = 'info') {
    if (!this.#toastEl) return;
    this.#toastEl.textContent = message;
    this.#toastEl.className = `toast toast--${type} show`;
    clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => {
      if (this.#toastEl) {
        this.#toastEl.classList.remove('show');
      }
    }, TOAST_DURATION_MS);

    // Also record as a notification
    this.addNotification({ message, type });
  }

  /**
   * Add a notification to the list.
   * @param {{ message: string, type?: string, title?: string }} notification
   */
  addNotification(notification) {
    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2),
      message: notification.message,
      type: notification.type || 'info',
      title: notification.title || '',
      timestamp: Date.now(),
      read: false,
    };
    this.#notifications.unshift(entry);
    if (this.#notifications.length > MAX_NOTIFICATIONS) {
      this.#notifications = this.#notifications.slice(0, MAX_NOTIFICATIONS);
    }
    this.#unreadCount++;
    this.#updateBadge();
    return entry;
  }

  /** @returns {Object[]} all notifications (newest first) */
  getNotifications() { return [...this.#notifications]; }

  /** @returns {number} unread count */
  getUnreadCount() { return this.#unreadCount; }

  /** Mark all notifications as read */
  markAllRead() {
    this.#notifications.forEach((n) => { n.read = true; });
    this.#unreadCount = 0;
    this.#updateBadge();
  }

  /** Mark one notification as read by id */
  markRead(id) {
    const n = this.#notifications.find((item) => item.id === id);
    if (n && !n.read) {
      n.read = true;
      this.#unreadCount = Math.max(0, this.#unreadCount - 1);
      this.#updateBadge();
    }
  }

  #updateBadge() {
    if (typeof document === 'undefined') return;
    const badge = document.querySelector('.alert-button i');
    if (!badge) return;
    badge.style.display = this.#unreadCount > 0 ? '' : 'none';
  }
}

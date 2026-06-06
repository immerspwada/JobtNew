/**
 * ProfileManager - Manages user profile data and persistence
 * Requirements: 9.1, 9.2, 9.3, 9.4
 */
import { StorageManager } from './StorageManager.js';
import { validateEmail, validatePhone } from '../utils/validation.js';

const STORAGE_KEY = 'jobthai-profile';

const DEFAULT_PROFILE = {
  name: '',
  email: '',
  phone: '',
  resume: '',
  title: '',
  location: 'กรุงเทพฯ',
};

export class ProfileManager {
  static #instance = null;

  constructor() {
    this.storage = StorageManager.getInstance();
    this.profile = this.storage.loadData(STORAGE_KEY) || { ...DEFAULT_PROFILE };
  }

  static getInstance() {
    if (!ProfileManager.#instance) {
      ProfileManager.#instance = new ProfileManager();
    }
    return ProfileManager.#instance;
  }

  static resetInstance() { ProfileManager.#instance = null; }

  /** @returns {Object} current profile copy */
  getProfile() { return { ...this.profile }; }

  /**
   * Update profile fields and persist.
   * @param {Object} updates - partial profile fields
   * @returns {{ success: boolean, errors: string[] }}
   */
  updateProfile(updates) {
    const errors = [];
    if (updates.email !== undefined && updates.email && !validateEmail(updates.email)) {
      errors.push('รูปแบบอีเมลไม่ถูกต้อง');
    }
    if (updates.phone !== undefined && updates.phone && !validatePhone(updates.phone)) {
      errors.push('รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง');
    }
    if (errors.length > 0) return { success: false, errors };

    this.profile = { ...this.profile, ...updates };
    this.storage.saveData(STORAGE_KEY, this.profile);
    return { success: true, errors: [] };
  }

  /**
   * Calculate profile completion percentage (0–100).
   * Counts: name, email, phone, resume, title (5 fields).
   */
  getCompletionPct() {
    const fields = [
      this.profile.name,
      this.profile.email,
      this.profile.phone,
      this.profile.resume,
      this.profile.title,
    ];
    const filled = fields.filter(Boolean).length;
    return Math.round((filled / fields.length) * 100);
  }

  /**
   * Pre-fill an application data object with stored profile.
   * @returns {{ name, email, phone, resume }}
   */
  getApplicationPrefill() {
    return {
      name: this.profile.name,
      email: this.profile.email,
      phone: this.profile.phone,
      resume: this.profile.resume,
    };
  }
}

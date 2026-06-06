/**
 * StorageManager - จัดการ Local Storage พร้อม fallback ไปยัง Session Storage
 * 
 * Features:
 * - Error handling และ graceful degradation
 * - Data serialization/deserialization
 * - Validation และ type safety
 * - Singleton pattern สำหรับ global access
 */
export class StorageManager {
  static #instance = null;
  
  #storage = null;
  #isLocalStorageAvailable = false;

  constructor() {
    if (StorageManager.#instance) {
      return StorageManager.#instance;
    }

    this.#initializeStorage();
    StorageManager.#instance = this;
  }

  /**
   * Get singleton instance
   */
  static getInstance() {
    if (!StorageManager.#instance) {
      StorageManager.#instance = new StorageManager();
    }
    return StorageManager.#instance;
  }

  /**
   * Reset singleton instance (for testing)
   */
  static resetInstance() {
    StorageManager.#instance = null;
  }

  /**
   * Initialize storage with fallback mechanism
   */
  #initializeStorage() {
    this.#isLocalStorageAvailable = this.#testLocalStorage();
    
    if (this.#isLocalStorageAvailable) {
      this.#storage = typeof localStorage !== 'undefined' ? localStorage : null;
      console.log('StorageManager: Using localStorage');
    } else {
      this.#storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
      console.warn('StorageManager: localStorage unavailable, falling back to sessionStorage');
    }

    // If neither storage is available, create a fallback
    if (!this.#storage) {
      this.#storage = this.#createFallbackStorage();
      console.warn('StorageManager: No web storage available, using in-memory fallback');
    }
  }

  /**
   * Create fallback in-memory storage
   */
  #createFallbackStorage() {
    const store = new Map();
    return {
      setItem: (key, value) => store.set(key, value),
      getItem: (key) => store.get(key) || null,
      removeItem: (key) => store.delete(key),
      clear: () => store.clear(),
      key: (index) => {
        const keys = Array.from(store.keys());
        return keys[index] || null;
      },
      get length() {
        return store.size;
      }
    };
  }

  /**
   * Test if localStorage is available and functional
   */
  #testLocalStorage() {
    try {
      if (typeof localStorage === 'undefined') {
        return false;
      }
      const testKey = '__storage_test__';
      localStorage.setItem(testKey, 'test');
      localStorage.removeItem(testKey);
      return true;
    } catch (error) {
      console.warn('localStorage test failed:', error.message);
      return false;
    }
  }

  /**
   * Save data to storage with error handling
   * @param {string} key - Storage key
   * @param {any} data - Data to save
   * @returns {boolean} Success status
   */
  saveData(key, data) {
    if (!key || typeof key !== 'string') {
      console.error('StorageManager.saveData: Invalid key provided');
      return false;
    }

    try {
      const serializedData = JSON.stringify(data);
      this.#storage.setItem(key, serializedData);
      return true;
    } catch (error) {
      console.error(`StorageManager.saveData: Failed to save data for key "${key}":`, error.message);
      
      // If localStorage fails, try sessionStorage as fallback
      if (this.#isLocalStorageAvailable && this.#storage === localStorage) {
        console.warn('StorageManager: Attempting fallback to sessionStorage');
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(key, JSON.stringify(data));
            this.#storage = sessionStorage;
            this.#isLocalStorageAvailable = false;
            return true;
          }
        } catch (fallbackError) {
          console.error('StorageManager: Fallback to sessionStorage also failed:', fallbackError.message);
        }
      }
      
      return false;
    }
  }

  /**
   * Load data from storage with validation
   * @param {string} key - Storage key
   * @param {any} defaultValue - Default value if key not found or invalid
   * @returns {any} Loaded data or default value
   */
  loadData(key, defaultValue = null) {
    if (!key || typeof key !== 'string') {
      console.error('StorageManager.loadData: Invalid key provided');
      return defaultValue;
    }

    try {
      const rawData = this.#storage.getItem(key);
      
      if (rawData === null) {
        return defaultValue;
      }

      return JSON.parse(rawData);
    } catch (error) {
      console.error(`StorageManager.loadData: Failed to load data for key "${key}":`, error.message);
      return defaultValue;
    }
  }

  /**
   * Load data with type validation
   * @param {string} key - Storage key
   * @param {string} expectedType - Expected type ('array', 'object', 'string', 'number', 'boolean')
   * @param {any} defaultValue - Default value if validation fails
   * @returns {any} Validated data or default value
   */
  loadValidatedData(key, expectedType, defaultValue) {
    const data = this.loadData(key, defaultValue);
    
    if (!this.#validateDataType(data, expectedType)) {
      console.warn(`StorageManager.loadValidatedData: Data type validation failed for key "${key}". Expected: ${expectedType}, Got: ${typeof data}`);
      return defaultValue;
    }

    return data;
  }

  /**
   * Validate data type
   * @param {any} data - Data to validate
   * @param {string} expectedType - Expected type
   * @returns {boolean} Validation result
   */
  #validateDataType(data, expectedType) {
    switch (expectedType) {
      case 'array':
        return Array.isArray(data);
      case 'object':
        return data !== null && typeof data === 'object' && !Array.isArray(data);
      case 'string':
        return typeof data === 'string';
      case 'number':
        return typeof data === 'number' && !isNaN(data);
      case 'boolean':
        return typeof data === 'boolean';
      default:
        return true; // No validation for unknown types
    }
  }

  /**
   * Remove data from storage
   * @param {string} key - Storage key
   * @returns {boolean} Success status
   */
  removeData(key) {
    if (!key || typeof key !== 'string') {
      console.error('StorageManager.removeData: Invalid key provided');
      return false;
    }

    try {
      this.#storage.removeItem(key);
      return true;
    } catch (error) {
      console.error(`StorageManager.removeData: Failed to remove data for key "${key}":`, error.message);
      return false;
    }
  }

  /**
   * Clear all data from storage
   * @returns {boolean} Success status
   */
  clearAll() {
    try {
      this.#storage.clear();
      return true;
    } catch (error) {
      console.error('StorageManager.clearAll: Failed to clear storage:', error.message);
      return false;
    }
  }

  /**
   * Check if a key exists in storage
   * @param {string} key - Storage key
   * @returns {boolean} Existence status
   */
  hasKey(key) {
    if (!key || typeof key !== 'string') {
      return false;
    }

    try {
      return this.#storage.getItem(key) !== null;
    } catch (error) {
      console.error(`StorageManager.hasKey: Failed to check key "${key}":`, error.message);
      return false;
    }
  }

  /**
   * Get all keys from storage
   * @returns {string[]} Array of keys
   */
  getAllKeys() {
    try {
      const keys = [];
      for (let i = 0; i < this.#storage.length; i++) {
        const key = this.#storage.key(i);
        if (key) {
          keys.push(key);
        }
      }
      return keys;
    } catch (error) {
      console.error('StorageManager.getAllKeys: Failed to get keys:', error.message);
      return [];
    }
  }

  /**
   * Get storage information
   * @returns {object} Storage info
   */
  getStorageInfo() {
    return {
      type: this.#isLocalStorageAvailable ? 'localStorage' : 'sessionStorage',
      isLocalStorageAvailable: this.#isLocalStorageAvailable,
      keyCount: this.getAllKeys().length
    };
  }

  /**
   * Estimate storage usage (approximate)
   * @returns {number} Estimated bytes used
   */
  getStorageUsage() {
    try {
      let totalSize = 0;
      const keys = this.getAllKeys();
      
      for (const key of keys) {
        const value = this.#storage.getItem(key);
        if (value) {
          // Rough estimation: key + value length in bytes (UTF-16)
          totalSize += (key.length + value.length) * 2;
        }
      }
      
      return totalSize;
    } catch (error) {
      console.error('StorageManager.getStorageUsage: Failed to calculate usage:', error.message);
      return 0;
    }
  }

  /**
   * Migrate data from localStorage to sessionStorage (for testing/fallback)
   * @returns {boolean} Migration success status
   */
  migrateToSessionStorage() {
    if (!this.#isLocalStorageAvailable) {
      console.warn('StorageManager.migrateToSessionStorage: localStorage not available');
      return false;
    }

    try {
      const keys = [];
      const values = [];
      
      // Collect all data from localStorage
      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) {
            keys.push(key);
            values.push(localStorage.getItem(key));
          }
        }
      }

      // Save to sessionStorage
      if (typeof sessionStorage !== 'undefined') {
        for (let i = 0; i < keys.length; i++) {
          sessionStorage.setItem(keys[i], values[i]);
        }

        // Switch to sessionStorage
        this.#storage = sessionStorage;
        this.#isLocalStorageAvailable = false;
        
        console.log(`StorageManager: Migrated ${keys.length} items to sessionStorage`);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('StorageManager.migrateToSessionStorage: Migration failed:', error.message);
      return false;
    }
  }
}

// Export singleton instance for convenience
export const storageManager = StorageManager.getInstance();
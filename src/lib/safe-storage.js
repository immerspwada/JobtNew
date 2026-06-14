import { StorageManager } from '../managers/StorageManager.js';
import { logWarn } from '../utils/logger.js';

export function parseArray(value, fallback) {
  try {
    const parsed = JSON.parse(value ?? "null");
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function loadLocalState() {
  const storage = StorageManager.getInstance();
  return {
    saved: storage.loadValidatedData("jobthai-saved", "array", []),
    applications: storage.loadValidatedData("jobthai-applications", "array", [])
  };
}

export function persistLocalState(saved, applications) {
  const storage = StorageManager.getInstance();
  
  const savedSuccess = storage.saveData("jobthai-saved", saved);
  const appsSuccess = storage.saveData("jobthai-applications", applications);
  
  if (!savedSuccess || !appsSuccess) {
    logWarn('Failed to persist some local state data');
  }
  
  return savedSuccess && appsSuccess;
}

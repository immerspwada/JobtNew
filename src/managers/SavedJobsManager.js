/**
 * SavedJobsManager - Manages saved/bookmarked jobs
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5
 */
import { StorageManager } from './StorageManager.js';

const STORAGE_KEY = 'jobthai-saved';

export class SavedJobsManager {
  static #instance = null;

  constructor() {
    this.storage = StorageManager.getInstance();
    this.savedIds = this.storage.loadValidatedData(STORAGE_KEY, 'array', []);
  }

  static getInstance() {
    if (!SavedJobsManager.#instance) {
      SavedJobsManager.#instance = new SavedJobsManager();
    }
    return SavedJobsManager.#instance;
  }

  static resetInstance() { SavedJobsManager.#instance = null; }

  /** @returns {string[]} array of saved job IDs */
  getSavedIds() { return [...this.savedIds]; }

  /** @param {string} jobId @returns {boolean} */
  isSaved(jobId) { return this.savedIds.includes(jobId); }

  /**
   * Toggle save state for a job.
   * @param {string} jobId
   * @returns {{ saved: string[], changedToSaved: boolean }}
   */
  toggle(jobId) {
    const wasSaved = this.isSaved(jobId);
    if (wasSaved) {
      this.savedIds = this.savedIds.filter((id) => id !== jobId);
    } else {
      this.savedIds = [...this.savedIds, jobId];
    }
    this.storage.saveData(STORAGE_KEY, this.savedIds);
    return { saved: [...this.savedIds], changedToSaved: !wasSaved };
  }

  /** @param {string} jobId @returns {boolean} true if added */
  save(jobId) {
    if (this.isSaved(jobId)) return false;
    this.savedIds = [...this.savedIds, jobId];
    this.storage.saveData(STORAGE_KEY, this.savedIds);
    return true;
  }

  /** @param {string} jobId @returns {boolean} true if removed */
  unsave(jobId) {
    if (!this.isSaved(jobId)) return false;
    this.savedIds = this.savedIds.filter((id) => id !== jobId);
    this.storage.saveData(STORAGE_KEY, this.savedIds);
    return true;
  }

  /** Filter a jobs array to only saved ones */
  filterSaved(jobs) {
    return jobs.filter((j) => this.isSaved(j.id));
  }
}

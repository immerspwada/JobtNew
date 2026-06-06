/**
 * SearchManager - Handles job search and filtering logic
 * Implements search algorithms and filter management
 */

import { StorageManager } from './StorageManager.js';

export class SearchManager {
  constructor() {
    this.storageManager = StorageManager.getInstance();
    this.filters = this.loadFilters();
    this.searchTerm = '';
  }
  
  /**
   * Load saved filters from storage
   * @returns {Object} - Filter state
   */
  loadFilters() {
    const saved = this.storageManager.loadData('jobthai-filters');
    return saved || {
      category: 'ทั้งหมด',
      mode: 'ทั้งหมด',
      salary: 'ทั้งหมด',
      location: 'กรุงเทพฯ และปริมณฑล'
    };
  }
  
  /**
   * Save filters to storage
   */
  saveFilters() {
    this.storageManager.saveData('jobthai-filters', this.filters);
  }
  
  /**
   * Set search term
   * @param {string} term - Search term
   */
  setSearchTerm(term) {
    this.searchTerm = term.trim();
  }
  
  /**
   * Get current search term
   * @returns {string} - Current search term
   */
  getSearchTerm() {
    return this.searchTerm;
  }
  
  /**
   * Set category filter
   * @param {string} category - Category to filter by
   */
  setCategoryFilter(category) {
    this.filters.category = category;
    this.saveFilters();
  }
  
  /**
   * Set work mode filter
   * @param {string} mode - Work mode to filter by
   */
  setModeFilter(mode) {
    this.filters.mode = mode;
    this.saveFilters();
  }
  
  /**
   * Set salary filter
   * @param {string} salary - Salary range to filter by
   */
  setSalaryFilter(salary) {
    this.filters.salary = salary;
    this.saveFilters();
  }
  
  /**
   * Set location filter
   * @param {string} location - Location to filter by
   */
  setLocationFilter(location) {
    this.filters.location = location;
    this.saveFilters();
  }
  
  /**
   * Get current filters
   * @returns {Object} - Current filter state
   */
  getFilters() {
    return { ...this.filters };
  }
  
  /**
   * Clear all filters
   */
  clearFilters() {
    this.filters = {
      category: 'ทั้งหมด',
      mode: 'ทั้งหมด',
      salary: 'ทั้งหมด',
      location: 'กรุงเทพฯ และปริมณฑล'
    };
    this.saveFilters();
  }
  
  /**
   * Search and filter jobs
   * @param {Array} jobs - Array of job listings
   * @returns {Array} - Filtered job listings
   */
  searchJobs(jobs) {
    if (!Array.isArray(jobs)) {
      return [];
    }
    
    return jobs.filter(job => {
      // Text search in title, company name, and location
      const matchesSearch = this.matchesSearchTerm(job);
      
      // Category filter
      const matchesCategory = this.matchesCategory(job);
      
      // Work mode filter
      const matchesMode = this.matchesWorkMode(job);
      
      // Salary filter
      const matchesSalary = this.matchesSalary(job);
      
      // Location filter
      const matchesLocation = this.matchesLocation(job);
      
      return matchesSearch && matchesCategory && matchesMode && 
             matchesSalary && matchesLocation;
    });
  }
  
  /**
   * Check if job matches search term
   * @param {Object} job - Job listing
   * @returns {boolean} - True if matches
   */
  matchesSearchTerm(job) {
    if (!this.searchTerm) return true;
    
    const searchLower = this.searchTerm.toLowerCase();
    const searchableText = `${job.title} ${job.company} ${job.location}`.toLowerCase();
    
    return searchableText.includes(searchLower);
  }
  
  /**
   * Check if job matches category filter
   * @param {Object} job - Job listing
   * @returns {boolean} - True if matches
   */
  matchesCategory(job) {
    return this.filters.category === 'ทั้งหมด' || 
           job.category === this.filters.category;
  }
  
  /**
   * Check if job matches work mode filter
   * @param {Object} job - Job listing
   * @returns {boolean} - True if matches
   */
  matchesWorkMode(job) {
    return this.filters.mode === 'ทั้งหมด' || 
           job.mode === this.filters.mode;
  }
  
  /**
   * Check if job matches salary filter
   * @param {Object} job - Job listing
   * @returns {boolean} - True if matches
   */
  matchesSalary(job) {
    if (this.filters.salary === 'ทั้งหมด') return true;
    
    const minSalary = job.salary_min || 0;
    
    switch (this.filters.salary) {
      case '25,000+':
        return minSalary >= 25000;
      case '30,000+':
        return minSalary >= 30000;
      case '50,000+':
        return minSalary >= 50000;
      default:
        return true;
    }
  }
  
  /**
   * Check if job matches location filter
   * Uses partial match so e.g. "กรุงเทพฯ" matches "พระโขนง, กรุงเทพฯ"
   * @param {Object} job - Job listing
   * @returns {boolean} - True if matches
   */
  matchesLocation(job) {
    if (this.filters.location === 'ทั้งหมด') return true;
    return job.location.includes(this.filters.location);
  }
  
  /**
   * Get available categories from jobs
   * @param {Array} jobs - Array of job listings
   * @returns {Array} - Unique categories
   */
  getAvailableCategories(jobs) {
    const categories = new Set(['ทั้งหมด']);
    jobs.forEach(job => {
      if (job.category) {
        categories.add(job.category);
      }
    });
    return Array.from(categories);
  }
  
  /**
   * Get available locations from jobs
   * @param {Array} jobs - Array of job listings
   * @returns {Array} - Unique locations
   */
  getAvailableLocations(jobs) {
    const locations = new Set(['ทั้งหมด']);
    jobs.forEach(job => {
      if (job.location) {
        locations.add(job.location);
      }
    });
    return Array.from(locations);
  }
}
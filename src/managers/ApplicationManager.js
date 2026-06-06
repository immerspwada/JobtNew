/**
 * ApplicationManager - Handles job application flow and tracking
 * Manages 3-step application process and application persistence
 */

import { StorageManager } from './StorageManager.js';
import { generateId, formatDate } from '../utils/helpers.js';
import { validateRequired, validateSalary, validateCoverLetter } from '../utils/validation.js';

export const ApplicationStep = {
  PROFILE_REVIEW: 1,
  COVER_LETTER: 2,
  JOB_DETAILS: 3,
  CONFIRMATION: 4
};

export class ApplicationManager {
  constructor() {
    this.storageManager = StorageManager.getInstance();
    this.currentStep = ApplicationStep.PROFILE_REVIEW;
    this.applicationData = {};
    this.applications = this.loadApplications();
  }
  
  /**
   * Load applications from storage
   * @returns {Array} - Array of applications
   */
  loadApplications() {
    return this.storageManager.loadValidatedData('jobthai-applications', 'array', []);
  }
  
  /**
   * Save applications to storage
   */
  saveApplications() {
    this.storageManager.saveData('jobthai-applications', this.applications);
  }
  
  /**
   * Start new application process
   * @param {Object} job - Job to apply for
   * @param {Object} profile - User profile data
   */
  startApplication(job, profile) {
    this.currentStep = ApplicationStep.PROFILE_REVIEW;
    this.applicationData = {
      jobId: job.id,
      jobTitle: job.title,
      companyName: job.company,
      applicantProfile: { ...profile },
      startDate: null,
      expectedSalary: job.salary_min || '',
      coverLetter: '',
      submittedDate: null,
      status: 'draft'
    };
  }
  
  /**
   * Get current application step
   * @returns {number} - Current step number
   */
  getCurrentStep() {
    return this.currentStep;
  }
  
  /**
   * Get current application data
   * @returns {Object} - Current application data
   */
  getApplicationData() {
    return { ...this.applicationData };
  }
  
  /**
   * Proceed to next step with validation
   * @param {Object} stepData - Data for current step
   * @returns {Object} - Result with success status and errors
   */
  proceedToNextStep(stepData) {
    const result = { success: false, errors: [], nextStep: null };
    
    switch (this.currentStep) {
      case ApplicationStep.PROFILE_REVIEW:
        result = this.validateProfileStep(stepData);
        if (result.success) {
          this.applicationData.applicantProfile = { ...stepData };
          this.currentStep = ApplicationStep.COVER_LETTER;
          result.nextStep = ApplicationStep.COVER_LETTER;
        }
        break;
        
      case ApplicationStep.COVER_LETTER:
        result = this.validateCoverLetterStep(stepData);
        if (result.success) {
          this.applicationData.coverLetter = stepData.coverLetter;
          this.currentStep = ApplicationStep.JOB_DETAILS;
          result.nextStep = ApplicationStep.JOB_DETAILS;
        }
        break;
        
      case ApplicationStep.JOB_DETAILS:
        result = this.validateJobDetailsStep(stepData);
        if (result.success) {
          this.applicationData.startDate = stepData.startDate;
          this.applicationData.expectedSalary = stepData.expectedSalary;
          const submitResult = this.submitApplication();
          return submitResult;
        }
        break;
        
      default:
        result.errors.push('Invalid application step');
    }
    
    return result;
  }
  
  /**
   * Validate profile review step
   * @param {Object} profileData - Profile data to validate
   * @returns {Object} - Validation result
   */
  validateProfileStep(profileData) {
    const errors = [];
    
    if (!validateRequired(profileData.name)) {
      errors.push('กรุณากรอกชื่อ-นามสกุล');
    }
    
    if (!validateRequired(profileData.email)) {
      errors.push('กรุณากรอกอีเมล');
    }
    
    if (!validateRequired(profileData.phone)) {
      errors.push('กรุณากรอกเบอร์โทรศัพท์');
    }
    
    return {
      success: errors.length === 0,
      errors
    };
  }
  
  /**
   * Validate cover letter step
   * @param {Object} coverData - Cover letter data to validate
   * @returns {Object} - Validation result
   */
  validateCoverLetterStep(coverData) {
    const errors = [];
    
    if (!validateCoverLetter(coverData.coverLetter || '')) {
      errors.push('ข้อความแนะนำตัวต้องไม่เกิน 1,000 ตัวอักษร');
    }
    
    return {
      success: errors.length === 0,
      errors
    };
  }
  
  /**
   * Validate job details step
   * @param {Object} jobData - Job details data to validate
   * @returns {Object} - Validation result
   */
  validateJobDetailsStep(jobData) {
    const errors = [];
    
    if (!validateRequired(jobData.expectedSalary)) {
      errors.push('กรุณากรอกเงินเดือนที่คาดหวัง');
    } else if (!validateSalary(jobData.expectedSalary)) {
      errors.push('กรุณากรอกเงินเดือนที่ถูกต้อง');
    }
    
    if (!validateRequired(jobData.startDate)) {
      errors.push('กรุณาเลือกวันที่สามารถเริ่มงานได้');
    }
    
    return {
      success: errors.length === 0,
      errors
    };
  }
  
  /**
   * Submit the application
   * @returns {Object} - Submission result
   */
  submitApplication() {
    // Check if already applied to this job
    const existingApplication = this.applications.find(
      app => app.jobId === this.applicationData.jobId
    );
    
    if (existingApplication) {
      return {
        success: false,
        alreadyApplied: true,
        message: 'คุณเคยสมัครตำแหน่งนี้แล้ว'
      };
    }
    
    // Create final application
    const application = {
      ...this.applicationData,
      id: generateId(),
      submittedDate: new Date(),
      status: 'submitted'
    };
    
    // Add to applications list
    this.applications.push(application);
    this.saveApplications();
    
    // Reset application state
    this.currentStep = ApplicationStep.CONFIRMATION;
    
    return {
      success: true,
      alreadyApplied: false,
      application,
      message: 'ส่งใบสมัครสำเร็จ'
    };
  }
  
  /**
   * Get all applications
   * @returns {Array} - Array of applications
   */
  getApplications() {
    return [...this.applications];
  }
  
  /**
   * Get application by ID
   * @param {string} applicationId - Application ID
   * @returns {Object|null} - Application or null if not found
   */
  getApplicationById(applicationId) {
    return this.applications.find(app => app.id === applicationId) || null;
  }
  
  /**
   * Get applications for a specific job
   * @param {string} jobId - Job ID
   * @returns {Array} - Array of applications for the job
   */
  getApplicationsForJob(jobId) {
    return this.applications.filter(app => app.jobId === jobId);
  }
  
  /**
   * Check if user has applied to a job
   * @param {string} jobId - Job ID to check
   * @returns {boolean} - True if already applied
   */
  hasAppliedToJob(jobId) {
    return this.applications.some(app => app.jobId === jobId);
  }
  
  /**
   * Update application status
   * @param {string} applicationId - Application ID
   * @param {string} status - New status
   * @returns {boolean} - True if updated successfully
   */
  updateApplicationStatus(applicationId, status) {
    const application = this.applications.find(app => app.id === applicationId);
    if (application) {
      application.status = status;
      this.saveApplications();
      return true;
    }
    return false;
  }
  
  /**
   * Get application statistics
   * @returns {Object} - Application statistics
   */
  getApplicationStats() {
    const total = this.applications.length;
    const statusCounts = this.applications.reduce((counts, app) => {
      counts[app.status] = (counts[app.status] || 0) + 1;
      return counts;
    }, {});
    
    return {
      total,
      submitted: statusCounts.submitted || 0,
      reviewed: statusCounts.reviewed || 0,
      interview: statusCounts.interview || 0,
      accepted: statusCounts.accepted || 0,
      rejected: statusCounts.rejected || 0
    };
  }
}
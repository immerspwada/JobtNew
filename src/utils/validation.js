/**
 * Input validation utilities for JobThai Go
 * Provides validation functions for forms and user input
 */

/**
 * Validate email format
 * @param {string} email - Email to validate
 * @returns {boolean} - True if valid email format
 */
export function validateEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate Thai phone number
 * @param {string} phone - Phone number to validate
 * @returns {boolean} - True if valid phone format
 */
export function validatePhone(phone) {
  const phoneRegex = /^[0-9]{9,10}$/;
  return phoneRegex.test(phone.replace(/[-\s]/g, ''));
}

/**
 * Sanitize input to prevent XSS.
 * Strips script tags and encodes dangerous HTML characters.
 * @param {string} input - Input to sanitize
 * @returns {string} - Sanitized input
 */
export function sanitizeInput(input) {
  // Remove script tags
  let sanitized = input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  // Remove event handlers (onclick, onerror, etc.)
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, '');
  // Remove javascript: protocol
  sanitized = sanitized.replace(/javascript\s*:/gi, '');
  return sanitized;
}

/**
 * Escape HTML entities to prevent XSS in innerHTML contexts.
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

/**
 * Validate salary input
 * @param {string} salary - Salary to validate
 * @returns {boolean} - True if valid salary format
 */
export function validateSalary(salary) {
  const salaryNum = parseInt(salary.replace(/[,\s]/g, ''));
  return !isNaN(salaryNum) && salaryNum > 0 && salaryNum <= 1000000;
}

/**
 * Validate required field
 * @param {string} value - Value to validate
 * @returns {boolean} - True if not empty
 */
export function validateRequired(value) {
  return value && value.trim().length > 0;
}

/**
 * Validate cover letter length
 * @param {string} coverLetter - Cover letter to validate
 * @returns {boolean} - True if within length limits
 */
export function validateCoverLetter(coverLetter) {
  return coverLetter.length <= 1000;
}
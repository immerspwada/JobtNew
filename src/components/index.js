/**
 * JobThai Go — Components Module Index
 *
 * This directory contains UI component modules for JobThai Go PWA.
 * Components are responsible for rendering HTML and handling
 * user interactions for each feature area.
 *
 * ## Component Catalogue
 *
 * ### Job Display
 * - JobCard        — renders a single job listing card (title, company, salary, tags, save button)
 * - JobDetail      — bottom sheet with full job description and requirements
 *
 * ### Search & Filtering
 * - SearchHeader   — search input and location selector in the hero section
 * - FilterSheet    — bottom sheet for work mode and salary range filters
 * - CategoryChips  — horizontal chip row for category selection
 *
 * ### Application Flow
 * - ApplySheet     — 3-step application bottom sheet
 *   ├── Step1ProfileReview  — read-only profile confirmation
 *   ├── Step2JobDetails     — expected salary and availability picker
 *   └── Step3Confirmation   — summary before final submit
 *
 * ### Profile
 * - ProfileScreen  — displays profile card, completion bar, and menu
 * - ProfileEditSheet — bottom sheet form to edit personal information
 *
 * ### Shared / Utility UI
 * - BottomSheet    — generic swipe-to-close sheet wrapper
 * - EmptyState     — empty-list placeholder with icon, heading, and subtitle
 * - SkeletonLoader — placeholder cards shown while data is loading
 * - Toast          — transient feedback notification (auto-dismisses after 2.4 s)
 * - LocationSheet  — location picker sheet
 *
 * ## Usage Pattern
 *
 * Components are implemented as pure functions that return HTML strings
 * and are rendered via `element.innerHTML = componentFn(data)`.
 * Event handling is done via event delegation in src/main.js.
 *
 * Example:
 *   import { renderCard } from './components/JobCard.js';
 *   listEl.innerHTML = jobs.map(renderCard).join('');
 *
 * @module components
 */

// Re-export components as they are created:
// export { renderCard, renderSkeleton } from './JobCard.js';
// export { renderEmptyState } from './EmptyState.js';
// export { renderToast } from './Toast.js';

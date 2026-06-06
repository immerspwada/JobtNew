# Design Document: JobThai Go

## Overview

JobThai Go เป็น Progressive Web Application (PWA) สำหรับการค้นหาและสมัครงานที่ออกแบบมาเพื่อการใช้งานบนมือถือโดยเฉพาะ ระบบใช้สถาปัตยกรรมแบบ Client-side เพียงอย่างเดียว โดยเก็บข้อมูลทั้งหมดใน Local Storage ของเบราว์เซอร์

## Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    JobThai Go PWA                           │
├─────────────────────────────────────────────────────────────┤
│  Presentation Layer (UI Components)                        │
│  ┌─────────────┬─────────────┬─────────────┬─────────────┐  │
│  │   Search    │ Saved Jobs  │Applications │   Profile   │  │
│  │   Screen    │   Screen    │   Screen    │   Screen    │  │
│  └─────────────┴─────────────┴─────────────┴─────────────┘  │
├─────────────────────────────────────────────────────────────┤
│  Business Logic Layer                                       │
│  ┌─────────────┬─────────────┬─────────────┬─────────────┐  │
│  │Job Search & │  Job Save   │Application  │   Profile   │  │
│  │Filter Logic │   Manager   │   Manager   │   Manager   │  │
│  └─────────────┴─────────────┴─────────────┴─────────────┘  │
├─────────────────────────────────────────────────────────────┤
│  Data Layer                                                 │
│  ┌─────────────┬─────────────┬─────────────┬─────────────┐  │
│  │  Job Data   │ Saved Jobs  │Applications │   Profile   │  │
│  │   Store     │    Store    │    Store    │    Store    │  │
│  └─────────────┴─────────────┴─────────────┴─────────────┘  │
├─────────────────────────────────────────────────────────────┤
│  Storage Layer (Local Storage / Session Storage)           │
└─────────────────────────────────────────────────────────────┘
```

### Component Architecture

#### 1. Core Components

**App Component**

- รูทคอมโพเนนต์หลักที่จัดการ routing และ global state
- จัดการ bottom navigation และ layout หลัก
- ควบคุมการโหลดข้อมูลเริ่มต้นจาก Local Storage

**Navigation Component**

- Bottom navigation bar พร้อม 4 หมวดหลัก
- การจัดการ active state และ navigation transitions
- รองรับ touch gestures และ accessibility

#### 2. Feature Components

**Search Module**

```javascript
SearchScreen
├── SearchHeader (location selector, search input)
├── FilterBar (category, work mode, salary filters)
├── JobList (virtualized list of job cards)
└── JobDetailBottomSheet (detailed job information)
```

**Saved Jobs Module**

```javascript
SavedJobsScreen
├── SavedJobsList (list of bookmarked jobs)
├── JobCard (reusable job display component)
└── EmptyState (when no saved jobs exist)
```

**Applications Module**

```javascript
ApplicationsScreen
├── ApplicationsList (list of submitted applications)
├── ApplicationCard (application status and details)
├── ApplicationFlow (3-step application process)
│   ├── Step1: ProfileReview
│   ├── Step2: CoverLetter
│   └── Step3: JobDetails
└── ApplicationConfirmation
```

**Profile Module**

```javascript
ProfileScreen
├── ProfileForm (editable profile information)
├── ProfileDisplay (read-only profile view)
└── ProfileValidation (form validation logic)
```

#### 3. Shared Components

**JobCard Component**

- แสดงข้อมูลงานพื้นฐาน (title, company, salary, location)
- Save/unsave functionality
- Company logo หรือ initials display
- Job tags (employment type, work arrangement, experience level)

**BottomSheet Component**

- Modal component สำหรับแสดงรายละเอียด
- รองรับ swipe gestures
- Responsive height adjustment

**FilterComponent**

- Multi-select filter interface
- Category, work mode, และ salary range filters
- Clear และ apply filter actions

## Data Models

### Job Listing Model

```javascript
interface JobListing {
  id: string;
  title: string;
  company: {
    name: string;
    logo?: string;
  };
  salary: {
    min?: number;
    max?: number;
    currency: 'THB';
  };
  location: string;
  workMode: 'onsite' | 'remote' | 'hybrid';
  category: string;
  employmentType: 'full-time' | 'part-time' | 'contract' | 'internship';
  experienceLevel: 'entry' | 'mid' | 'senior' | 'executive';
  description: string;
  requirements: string[];
  tags: string[];
  postedDate: Date;
  isActive: boolean;
}
```

### Application Model

```javascript
interface Application {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  applicantProfile: {
    name: string;
    email: string;
    phone: string;
    resumeFilename: string;
  };
  coverLetter: string;
  startDate: Date;
  expectedSalary: number;
  submittedDate: Date;
  status: 'submitted' | 'reviewed' | 'interview' | 'rejected' | 'accepted';
}
```

### Profile Model

```javascript
interface Profile {
  name: string;
  email: string;
  phone: string;
  resumeFilename: string;
  location?: string;
  preferredCategories?: string[];
  preferredSalaryRange?: {
    min: number;
    max: number;
  };
}
```

### Filter State Model

```javascript
interface FilterState {
  searchTerm: string;
  location: string;
  categories: string[];
  workModes: string[];
  salaryRange: {
    min?: number;
    max?: number;
  };
  employmentTypes: string[];
  experienceLevel?: string;
}
```

## Business Logic

### Search and Filtering Logic

**Search Algorithm**

```javascript
function searchJobs(jobs: JobListing[], filters: FilterState): JobListing[] {
  return jobs.filter(job => {
    // Text search in title and company name
    const matchesSearch = !filters.searchTerm ||
      job.title.toLowerCase().includes(filters.searchTerm.toLowerCase()) ||
      job.company.name.toLowerCase().includes(filters.searchTerm.toLowerCase());

    // Location filter
    const matchesLocation = !filters.location ||
      job.location === filters.location;

    // Category filter
    const matchesCategory = filters.categories.length === 0 ||
      filters.categories.includes(job.category);

    // Work mode filter
    const matchesWorkMode = filters.workModes.length === 0 ||
      filters.workModes.includes(job.workMode);

    // Salary range filter
    const matchesSalary = !filters.salaryRange.min && !filters.salaryRange.max ||
      (job.salary.min >= (filters.salaryRange.min || 0) &&
       job.salary.max <= (filters.salaryRange.max || Infinity));

    return matchesSearch && matchesLocation && matchesCategory &&
           matchesWorkMode && matchesSalary;
  });
}
```

### Data Persistence Strategy

**Local Storage Manager**

```javascript
class StorageManager {
  private static instance: StorageManager;
  private storage: Storage;

  constructor() {
    // Fallback to sessionStorage if localStorage unavailable
    this.storage = this.isLocalStorageAvailable() ?
      localStorage : sessionStorage;
  }

  saveData<T>(key: string, data: T): boolean {
    try {
      this.storage.setItem(key, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error('Storage error:', error);
      return false;
    }
  }

  loadData<T>(key: string): T | null {
    try {
      const data = this.storage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error('Storage error:', error);
      return null;
    }
  }

  private isLocalStorageAvailable(): boolean {
    try {
      const test = '__storage_test__';
      localStorage.setItem(test, test);
      localStorage.removeItem(test);
      return true;
    } catch {
      return false;
    }
  }
}
```

### Application Flow Management

**Application State Machine**

```javascript
enum ApplicationStep {
  PROFILE_REVIEW = 1,
  COVER_LETTER = 2,
  JOB_DETAILS = 3,
  CONFIRMATION = 4
}

class ApplicationManager {
  private currentStep: ApplicationStep = ApplicationStep.PROFILE_REVIEW;
  private applicationData: Partial<Application> = {};

  proceedToNextStep(stepData: any): boolean {
    switch (this.currentStep) {
      case ApplicationStep.PROFILE_REVIEW:
        this.applicationData.applicantProfile = stepData;
        this.currentStep = ApplicationStep.COVER_LETTER;
        return true;
      case ApplicationStep.COVER_LETTER:
        this.applicationData.coverLetter = stepData.coverLetter;
        this.currentStep = ApplicationStep.JOB_DETAILS;
        return true;
      case ApplicationStep.JOB_DETAILS:
        this.applicationData.startDate = stepData.startDate;
        this.applicationData.expectedSalary = stepData.expectedSalary;
        return this.submitApplication();
      default:
        return false;
    }
  }

  private submitApplication(): boolean {
    const application: Application = {
      ...this.applicationData as Application,
      id: generateId(),
      submittedDate: new Date(),
      status: 'submitted'
    };

    return StorageManager.getInstance().saveApplication(application);
  }
}
```

## User Interface Design

### Mobile-First Design Principles

**Touch-Friendly Interface**

- ขนาดปุ่มขั้นต่ำ 44px x 44px ตาม iOS Human Interface Guidelines
- Spacing ระหว่างองค์ประกอบขั้นต่ำ 8px
- การใช้ gestures: swipe, tap, long press

**Bottom Navigation Design**

```css
.bottom-navigation {
  position: fixed;
  bottom: 0;
  width: 100%;
  height: 60px;
  background: #ffffff;
  border-top: 1px solid #e0e0e0;
  display: flex;
  justify-content: space-around;
  align-items: center;
  z-index: 1000;
}

.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px;
  min-width: 44px;
  min-height: 44px;
}
```

**Responsive Layout**

- Mobile-first approach (320px - 768px)
- Flexible grid system
- Adaptive typography (16px base, 1.2 scale ratio)

### Color Scheme and Typography

**Primary Colors**

- Primary Blue: #2196F3
- Secondary Green: #4CAF50
- Accent Orange: #FF9800
- Background Gray: #F5F5F5
- Text Dark: #212121
- Text Light: #757575

**Typography Scale**

- Heading 1: 24px, Bold
- Heading 2: 20px, Semi-bold
- Body: 16px, Regular
- Caption: 14px, Regular
- Small: 12px, Regular

## Error Handling

### Storage Error Handling

```javascript
class ErrorHandler {
  static handleStorageError(error: Error, fallbackAction?: () => void): void {
    console.error('Storage operation failed:', error);

    // Show user-friendly message
    NotificationManager.showToast(
      'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง',
      'error'
    );

    // Execute fallback if provided
    if (fallbackAction) {
      fallbackAction();
    }
  }

  static handleNetworkError(error: Error): void {
    NotificationManager.showToast(
      'ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ กรุณาตรวจสอบการเชื่อมต่อ',
      'warning'
    );
  }
}
```

### Graceful Degradation

- เมื่อ Local Storage ไม่พร้อมใช้งาน ระบบจะใช้ Session Storage แทน
- เมื่อ JavaScript ถูกปิด ระบบจะแสดงข้อความแจ้งให้เปิด JavaScript
- เมื่อเกิดข้อผิดพลาด ระบบจะแสดง error boundary และให้ผู้ใช้รีเฟรชหน้า

## Performance Optimization

### Loading Strategy

- Lazy loading สำหรับ job images และ company logos
- Virtual scrolling สำหรับ job lists ที่มีข้อมูลมาก
- Code splitting ตาม route หลัก

### Caching Strategy

```javascript
class CacheManager {
  private static readonly CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours

  static cacheJobData(jobs: JobListing[]): void {
    const cacheData = {
      data: jobs,
      timestamp: Date.now()
    };
    StorageManager.getInstance().saveData('job_cache', cacheData);
  }

  static getCachedJobData(): JobListing[] | null {
    const cached = StorageManager.getInstance().loadData<any>('job_cache');

    if (!cached || Date.now() - cached.timestamp > this.CACHE_DURATION) {
      return null;
    }

    return cached.data;
  }
}
```

### Bundle Size Optimization

- Tree shaking สำหรับ unused code
- Minification และ compression
- Critical CSS inlining
- Service Worker สำหรับ caching static assets

## Progressive Web App Features

### Web App Manifest

```json
{
  "name": "JobThai Go",
  "short_name": "JobThai",
  "description": "ระบบสมัครงานภาษาไทยสำหรับมือถือ",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#2196F3",
  "orientation": "portrait-primary",
  "icons": [
    {
      "src": "/icons/icon-192x192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-512x512.png",
      "sizes": "512x512",
      "type": "image/png"
    }
  ]
}
```

### Service Worker Strategy

```javascript
// Cache-first strategy for static assets
// Network-first strategy for job data
// Offline fallback for critical pages

const CACHE_NAME = "jobthai-go-v1";
const STATIC_ASSETS = [
  "/",
  "/styles.css",
  "/app.js",
  "/icons/icon-192x192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.url.includes("/api/")) {
    // Network-first for API calls
    event.respondWith(networkFirst(event.request));
  } else {
    // Cache-first for static assets
    event.respondWith(cacheFirst(event.request));
  }
});
```

## Security Considerations

### Data Validation

```javascript
class Validator {
  static validateEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  static validatePhone(phone: string): boolean {
    const phoneRegex = /^[0-9]{9,10}$/;
    return phoneRegex.test(phone.replace(/[-\s]/g, ''));
  }

  static sanitizeInput(input: string): string {
    return input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  }
}
```

### XSS Prevention

- Input sanitization สำหรับ user-generated content
- Content Security Policy (CSP) headers
- การใช้ textContent แทน innerHTML เมื่อเป็นไปได้

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Search Filtering Accuracy

_For any_ search term and job dataset, all returned results SHALL contain the search term in either job title or company name

**Validates: Requirements 1.2**

### Property 2: Category Filter Consistency

_For any_ selected category and job dataset, all returned results SHALL belong to the selected category

**Validates: Requirements 1.3**

### Property 3: Multi-Criteria Filter Conjunction

_For any_ combination of filters (work mode, salary range, category), all returned results SHALL match ALL selected criteria simultaneously

**Validates: Requirements 1.4**

### Property 4: Job Detail Display Completeness

_For any_ job listing, the detail view SHALL display all required fields: title, company name, salary range, location, work mode, description, and requirements

**Validates: Requirements 2.1, 2.2**

### Property 5: Job Tag Rendering Completeness

_For any_ job listing, the rendered job card SHALL display all required tags: employment type, work arrangement, and experience level

**Validates: Requirements 2.4**

### Property 6: Save State Persistence

_For any_ job that is saved, the job SHALL appear in the saved jobs list and persist after application reload

**Validates: Requirements 3.1, 3.3, 3.4**

### Property 7: Save Toggle Behavior

_For any_ job, performing save followed by unsave SHALL result in the job being removed from the saved jobs list

**Validates: Requirements 3.2**

### Property 8: Visual Save State Indication

_For any_ job listing, the visual representation SHALL clearly indicate whether the job is currently saved or not

**Validates: Requirements 3.5**

### Property 9: Application Data Persistence

_For any_ completed application, the application data SHALL be saved to local storage and persist after application reload

**Validates: Requirements 4.5, 5.3**

### Property 10: Application Confirmation Display

_For any_ submitted application, a confirmation message SHALL be displayed to the user

**Validates: Requirements 4.6**

### Property 11: Application Tracking Completeness

_For any_ submitted application, the application SHALL appear in the applications list with job details, submission date, and status

**Validates: Requirements 5.1, 5.2, 5.4**

### Property 12: Profile Data Pre-filling

_For any_ stored profile information, application forms SHALL be pre-filled with the stored profile data

**Validates: Requirements 9.3**

### Property 13: Profile Data Persistence

_For any_ profile information that is saved, the data SHALL persist in local storage and be restored on application reload

**Validates: Requirements 9.4, 11.3**

### Property 14: Location-Based Filtering

_For any_ selected location and job dataset, all returned results SHALL match the selected location

**Validates: Requirements 8.3**

### Property 15: Notification Display Accuracy

_For any_ generated notification, tapping the notification button SHALL display the notification with correct content

**Validates: Requirements 10.2**

### Property 16: Event-Driven Toast Notifications

_For any_ important system event (application submission, status update), a toast notification SHALL be displayed

**Validates: Requirements 10.4**

### Property 17: Storage Error Graceful Handling

_For any_ local storage error condition, the system SHALL continue to function using session storage without losing core functionality

**Validates: Requirements 11.4, 11.5**

### Property 18: Data Storage Completeness

_For any_ user-generated data (saved jobs, applications, profile), the data SHALL be stored in local storage for offline access

**Validates: Requirements 11.1**

## Testing Strategy

### Property-Based Testing Configuration

- Minimum 100 iterations per property test
- Each property test references its design document property
- Tag format: **Feature: jobthai-go, Property {number}: {property_text}**

### Unit Testing Focus Areas

- Input validation and sanitization
- Error handling edge cases
- Component rendering with specific data
- Storage fallback mechanisms

### Integration Testing Scope

- PWA installation and offline functionality
- Performance requirements (load time < 2 seconds)
- Cross-browser compatibility
- Touch gesture handling

## Deployment and Build Process

### Build Configuration

```javascript
// webpack.config.js
module.exports = {
  entry: "./src/index.js",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "[name].[contenthash].js",
  },
  optimization: {
    splitChunks: {
      chunks: "all",
      cacheGroups: {
        vendor: {
          test: /[\\/]node_modules[\\/]/,
          name: "vendors",
          chunks: "all",
        },
      },
    },
  },
  plugins: [
    new WorkboxPlugin.GenerateSW({
      clientsClaim: true,
      skipWaiting: true,
    }),
  ],
};
```

### Deployment Checklist

- [ ] Minify and compress all assets
- [ ] Generate service worker with Workbox
- [ ] Validate web app manifest
- [ ] Test PWA installation on multiple devices
- [ ] Verify offline functionality
- [ ] Performance audit with Lighthouse
- [ ] Accessibility audit (WCAG 2.1 AA compliance)
- [ ] Cross-browser testing (Chrome, Safari, Firefox, Edge)

## Future Enhancements

### Phase 2 Features

- Push notifications for job alerts
- Advanced search with boolean operators
- Job recommendation engine
- Social sharing capabilities
- Multi-language support (English, Thai)

### Technical Improvements

- IndexedDB migration for larger data storage
- Background sync for offline applications
- Web Share API integration
- Biometric authentication for profile access
- Real-time job updates via WebSocket

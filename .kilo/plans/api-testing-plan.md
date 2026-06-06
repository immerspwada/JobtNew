# API Testing Plan for JobThai Go Browser Environment

## Overview
This plan outlines the testing strategy for verifying the API model functionality in the browser environment. The goal is to ensure both local SQLite API and Supabase API endpoints work correctly and can be accessed from the frontend PWA.

## Current API Architecture

### Local SQLite API (server.js)
- **Base URL**: `http://localhost:4173`
- **Available Endpoints**:
  - `GET /api/health` - Health check
  - `GET /api/session` - Get user session (local user: "pimchanok.s@email.com")
  - `GET /api/jobs` - Get all job listings
  - `GET /api/jobs/{id}` - Get specific job by ID
  - `GET /api/saved` - Get saved job IDs
  - `PUT /api/saved/{id}` - Toggle save/unsave job
  - `GET /api/applications` - Get submitted applications
  - `POST /api/applications` - Submit new application

### Supabase API (Alternative Backend)
- **Local URL**: `http://localhost:54321`
- **Remote URL**: `https://YOUR_PROJECT_REF.supabase.co`
- **Environment Configuration**: Through `runtime-config.js`

## Testing Implementation Plan

### Phase 1: Local API Testing Interface
1. **Create API Testing Page**
   - Develop a simple HTML page with API testing interface
   - Include endpoint listing and testing controls
   - Display request/response data in real-time

2. **Implement API Client Functions**
   ```javascript
   // Test client for local API endpoints
   async function testLocalAPI(endpoint, method = 'GET', data = null) {
     const url = `http://localhost:4173/api${endpoint}`;
     const options = {
       method,
       headers: { 'Content-Type': 'application/json' }
     };
     if (data) options.body = JSON.stringify(data);
     
     try {
       const response = await fetch(url, options);
       const result = await response.json();
       return { status: response.status, data: result };
     } catch (error) {
       return { status: 'error', data: error.message };
     }
   }
   ```

3. **Test Data Verification**
   - Verify job data structure matches design specification
   - Check save/unsave functionality
   - Test application submission flow

### Phase 2: Supabase API Integration Testing
1. **Environment Configuration Test**
   - Verify runtime-config.js loads correctly
   - Test Supabase client initialization
   - Check environment detection (local vs remote)

2. **Supabase API Endpoints Testing**
   - Test authentication flow
   - Verify database operations (CRUD for jobs, applications, saved jobs)
   - Test real-time subscriptions if available

3. **Fallback Mechanism Testing**
   - Test graceful degradation when Supabase is unavailable
   - Verify local API fallback works correctly

### Phase 3: Cross-Environment Testing
1. **Consistency Verification**
   - Compare data structure between local and Supabase APIs
   - Verify business logic consistency across both environments
   - Test error handling in both environments

2. **Performance Testing**
   - Measure API response times
   - Test concurrent request handling
   - Verify caching mechanisms

### Phase 4: Browser Integration Testing
1. **Frontend API Integration**
   - Test API calls from existing PWA components
   - Verify data binding and state management
   - Test error handling in browser environment

2. **PWA-Specific Testing**
   - Test offline behavior with API caching
   - Verify service worker integration with API calls
   - Test API behavior during PWA installation

## Test Scenarios

### Health Check Test
```javascript
// Test 1: API Health Check
const healthTest = await testLocalAPI('/health');
console.assert(healthTest.status === 200, 'Health check failed');
console.assert(healthTest.data.ok === true, 'Health check data invalid');
```

### Jobs Data Test
```javascript
// Test 2: Jobs Data Retrieval
const jobsTest = await testLocalAPI('/jobs');
console.assert(jobsTest.status === 200, 'Jobs retrieval failed');
console.assert(Array.isArray(jobsTest.data), 'Jobs data not array');
console.assert(jobsTest.data.length > 0, 'No jobs found');
```

### Save/Unsave Test
```javascript
// Test 3: Save/Unsave Functionality
const firstJob = jobsTest.data[0];
const saveTest = await testLocalAPI(`/saved/${firstJob.id}`, 'PUT');
console.assert(saveTest.status === 200, 'Save operation failed');
console.assert(saveTest.data.saved.includes(firstJob.id), 'Job not saved');
```

### Application Test
```javascript
// Test 4: Application Submission
const applicationData = {
  jobId: firstJob.id,
  expectedSalary: '25000',
  startDateOption: 'ทันที',
  coverLetter: 'Test application'
};
const applicationTest = await testLocalAPI('/applications', 'POST', applicationData);
console.assert(applicationTest.status === 201, 'Application failed');
```

## Browser Testing Implementation

### Test Interface HTML Structure
```html
<div class="api-tester">
  <h2>API Testing Interface</h2>
  <div class="endpoint-list">
    <!-- List of available endpoints -->
  </div>
  <div class="test-controls">
    <!-- Test execution controls -->
  </div>
  <div class="test-results">
    <!-- Real-time test results display -->
  </div>
</div>
```

### Test Results Display
```javascript
function displayTestResults(tests) {
  const resultsContainer = document.querySelector('.test-results');
  resultsContainer.innerHTML = tests.map(test => `
    <div class="test-result ${test.passed ? 'passed' : 'failed'}">
      <h3>${test.endpoint} (${test.method})</h3>
      <p>Status: ${test.status}</p>
      <pre>${JSON.stringify(test.data, null, 2)}</pre>
    </div>
  `).join('');
}
```

## Success Criteria

1. **All Local API Endpoints Working**
   - Health check returns 200
   - Jobs data loads successfully
   - Save/unsave functionality works
   - Application submission works

2. **Supabase Integration Functional**
   - Environment detection works
   - Supabase client initializes correctly
   - Database operations function as expected

3. **Browser Integration Verified**
   - API calls work from browser context
   - Error handling displays correctly
   - Data binding functions properly

4. **Performance Requirements Met**
   - API response time < 500ms
   - Concurrent requests handled correctly
   - No JavaScript errors in console

## Testing Commands

To execute the testing plan:

```bash
# Start local development server
npm run dev

# Open browser and navigate to
http://localhost:4173/api-tester.html

# Or run browser console tests
open browser dev tools and run test scripts
```

## Environment Variables Needed

```bash
# Local development (SQLite)
PORT=4173

# Supabase development
SUPABASE_URL=http://localhost:54321
SUPABASE_PUBLISHABLE_KEY=your-local-key

# Supabase production
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-production-key
```

## Next Steps

1. Create the API testing interface page
2. Implement the test client functions
3. Execute test scenarios and document results
4. Fix any identified issues
5. Verify integration with existing PWA components
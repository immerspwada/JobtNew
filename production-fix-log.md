# Production fix log

วันที่ตรวจและแก้ไข: 2026-06-13

## เป้าหมาย

ทำให้ระบบพร้อมใช้งานจริงมากขึ้นใน production โดยแก้จุดที่พังจริงก่อน แล้วลดความเสี่ยงจาก fallback และ configuration ที่ไม่สอดคล้องกัน

## สิ่งที่แก้ไข

### 1. แก้ bug สมัครงานซ้ำแล้วขึ้น 500

- ปรับ `server.js` ให้ตรวจจับ duplicate application ของ SQLite จาก error ที่ runtime ส่งจริง
- ผลลัพธ์หลังแก้:
  - สมัครครั้งแรกได้ `201`
  - สมัครซ้ำได้ `200 {"alreadyApplied":true}`
  - ไม่เกิด `500`

### 2. ปิด fallback ที่เสี่ยงใน production

- ปรับ `src/services/backend.js`
  - เมื่อ Supabase ถูกเปิดใช้งาน แต่ auth ใช้งานไม่ได้ จะ fallback ไปใช้ browser storage แทนการวิ่งเข้า `/api/saved` และ `/api/applications`
  - ทำให้ไม่เกิดความเสี่ยงจากการใช้ Vercel API ร่วมกับ `LOCAL_USER` คงที่
- ปรับ `api/saved.js`, `api/applications.js`, `api/session.js`
  - ถ้ามี Supabase config อยู่แล้ว จะตอบ `503`
  - บังคับให้ caller ใช้งานผ่าน Supabase client จาก browser แทน

### 3. ปรับ health check ให้สะท้อนสถานะจริง

- ปรับ `api/health.js`
  - เดิม: DB fail แต่ตอบ `200`
  - ใหม่: DB fail ตอบ `503`

### 4. ทำให้ environment และ CI สอดคล้องกัน

- ปรับ `package.json`
  - เพิ่ม `engines.node = >=22.5.0`
- ปรับ `.github/workflows/ci.yml`
  - จาก Node `20` เป็น `22.5.0`

## ผลการตรวจสอบ

### ตรวจ syntax และ test

- `npm run lint` ผ่าน
- `npm test` ผ่าน `73/73`

### Smoke test ฝั่ง local server

- `GET /` ตอบ `200`
- `GET /runtime-config.js` ตอบ `200`
- `GET /api/health` ตอบ `200` ในโหมด SQLite local
- `GET /api/jobs` ตอบ `200`
- สมัครงานครั้งแรกสำเร็จ
- สมัครงานซ้ำไม่เกิด `500`
- saved flow ทำงานได้ตามปกติ

### Simulation ฝั่ง production fallback

- เมื่อจำลองว่ามี Supabase config:
  - `api/saved.js` ตอบ `503`
  - `api/applications.js` ตอบ `503`
  - `api/session.js` ตอบ `503`
- เมื่อจำลองว่า Supabase เชื่อมไม่สำเร็จ:
  - `api/health.js` ตอบ `503`

## ไฟล์ที่แก้

- `server.js`
- `src/services/backend.js`
- `api/saved.js`
- `api/applications.js`
- `api/session.js`
- `api/health.js`
- `package.json`
- `.github/workflows/ci.yml`

## สถานะล่าสุด

ระบบดีขึ้นชัดเจนและจุดพังหลักถูกแก้แล้ว โดยเฉพาะ duplicate application, fallback เสี่ยงใน production, health signaling, และ Node/CI mismatch

ยังไม่ได้ deploy production ในรอบนี้ ตามลำดับงานที่กำหนดไว้ ต้องได้รับการยืนยันก่อน แล้วจึงค่อย deploy ด้วย `npx vercel --prod`

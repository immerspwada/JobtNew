# บันทึกการยกระดับคุณภาพโค้ด

วันที่: 2026-06-14

## เป้าหมาย

ยกระดับคุณภาพโค้ดให้สูงมาก โดยลบส่วนที่ไม่จำเป็น ลดความซ้ำซ้อน ทำให้โค้ดที่ใช้งานจริงกับ test สอดคล้องกันมากขึ้น และคงพฤติกรรมระบบเดิมให้มากที่สุด

## แผน 5 ขั้น

1. ตรวจโค้ดจริงที่ใช้งานและระบุส่วนเกิน/ส่วนซ้ำ
2. ลบโค้ดที่ไม่จำเป็นและโค้ดที่ไม่ถูกใช้งานจริง
3. ปรับ flow หลักให้ใช้ validation และ data path แบบเดียวกัน
4. ปรับ test และ logging ให้สะอาดขึ้น
5. ตรวจซ้ำทั้งระบบและสรุปผลก่อน deploy

## ขั้นที่ 1

สถานะ: เสร็จสิ้น

### สิ่งที่ตรวจพบ

- `src/main.js` เป็นไฟล์ขนาดใหญ่และรวมหลายหน้าที่ไว้ในไฟล์เดียว
- มี manager หลายตัวใน `src/managers/` ที่มี test รองรับ แต่ไม่ได้ถูกใช้งานใน flow หลักจริงของแอป
- มี validation ซ้ำกันระหว่าง `src/main.js` กับ `src/utils/validation.js`
- มี utility ที่ไม่ได้ถูกใช้งานจริง เช่น `src/utils/error-handler.js`
- มี dead code อย่าง `mapApp()` ใน `api/applications.js`
- มี test จำนวนมากที่ผูกกับ manager ที่ไม่ได้เป็น source of truth ของแอปจริง

### ส่วนที่มีแนวโน้มลบหรือยุบได้

- `src/managers/ApplicationManager.js`
- `src/managers/ProfileManager.js`
- `src/managers/SavedJobsManager.js`
- `src/managers/SearchManager.js`
- `src/managers/NotificationManager.js`
- `src/utils/error-handler.js`
- `mapApp()` ใน `api/applications.js`
- test ที่อ้างอิง manager ข้างต้นโดยตรง หลังจากย้ายให้ test ผูกกับ flow จริงแทน

### ทางเลือก

#### ทางเลือก A

ลบเฉพาะ dead code และไฟล์ที่ไม่ถูก import ใช้งานจริงก่อน

ข้อดี:
- เสี่ยงต่ำ
- เปลี่ยนโค้ดน้อย

ข้อเสีย:
- `src/main.js` ยังใหญ่
- ความซ้ำซ้อนของ validation และ state ยังอยู่

#### ทางเลือก B

ลบ dead code พร้อมยุบกฎ validation และ behavior หลักให้เหลือ source of truth เดียว โดยยังไม่แยกไฟล์ใหญ่เป็นหลายโมดูลมากนัก

ข้อดี:
- ลดของเกินได้ชัด
- คุณภาพระบบดีขึ้นมากโดยไม่เปลี่ยนโครงสร้างแรงเกินไป

ข้อเสีย:
- ต้องปรับ test หลายไฟล์

#### ทางเลือก C

รีแฟกเตอร์ใหญ่ แยก `src/main.js` ออกเป็นหลายโมดูลพร้อมกันในรอบเดียว

ข้อดี:
- โครงสร้างสะอาดที่สุด

ข้อเสีย:
- เสี่ยงต่อ regression สูงกว่า
- ใช้เวลามากและกระทบหลายจุดพร้อมกัน

### ข้อเสนอแนะ

แนะนำ `ทางเลือก B`

ขอบเขตของรอบนี้:

- ลบไฟล์และฟังก์ชันที่ไม่ถูกใช้งานจริง
- ทำให้ validation ใช้จาก `src/utils/validation.js` ชุดเดียว
- ลดความไม่สอดคล้องระหว่าง flow จริงกับ test
- ยังไม่ทำ refactor ใหญ่ทั้ง `src/main.js` ในรอบเดียว

### ผลการตรวจปัจจุบัน

- `npm run lint` ผ่าน
- `npm test` ผ่าน `73/73`

### หมายเหตุ

ยังไม่มีการลบหรือแก้พฤติกรรมระบบในขั้นที่ 1 รอบนี้ เป็นการตรวจและกำหนดขอบเขตสำหรับขั้นถัดไปเท่านั้น

## ขั้นที่ 2

สถานะ: เสร็จสิ้น

### สิ่งที่ลบออก

- `src/managers/ApplicationManager.js`
- `src/managers/ProfileManager.js`
- `src/managers/SavedJobsManager.js`
- `src/managers/SearchManager.js`
- `src/managers/NotificationManager.js`
- `src/utils/error-handler.js`
- dead code `mapApp()` ใน `api/applications.js`
- test ที่ผูกกับ manager ที่ถูกลบ:
  - `tests/SearchManager.test.js`
  - `tests/location-filter.test.js`

### สิ่งที่ปรับตามหลังการลบ

- ปรับ `tests/integration.test.js` ให้ทดสอบเฉพาะ component/render path ที่ยังเป็นของจริงในระบบ
- ปรับ `tests/property.test.js` ให้ตัดเคสที่ผูกกับ manager และ utility ที่ถูกลบออก
- ปรับ `sw.js`
  - เอาไฟล์ที่ถูกลบออกจาก `PRECACHE_ASSETS`
  - bump cache version เพื่อไม่ให้ cache เก่าค้าง

### ปัญหาที่พบระหว่างขั้นนี้

- หลังลบไฟล์แล้ว `sw.js` ยังอ้างถึงไฟล์เดิมที่ถูกลบอยู่
- ได้แก้ไขเรียบร้อยก่อนปิดขั้นนี้

### ผลการตรวจหลังลบ

- ไม่พบ reference ค้างของไฟล์ที่ถูกลบในโค้ด `.js` ที่ใช้งานจริง
- `npm run lint` ผ่าน
- `npm test` ผ่าน `41/41`

### ผลลัพธ์ของขั้นนี้

- โค้ดส่วนเกินที่ไม่ได้ถูกใช้งานจริงถูกนำออกจาก repo แล้ว
- ชุดทดสอบสอดคล้องกับโค้ดที่ใช้งานจริงมากขึ้น
- service worker cache list สอดคล้องกับไฟล์จริงในโปรเจกต์

## ขั้นที่ 3

สถานะ: เสร็จสิ้น

### สิ่งที่ปรับใน flow หลัก

- ปรับ `src/main.js` ให้ใช้ validation จาก `src/utils/validation.js` โดยตรง
- เลิกเช็กอีเมลแบบง่ายด้วย `includes("@")` แล้วเปลี่ยนเป็น `validateEmail()`
- เพิ่มการตรวจรูปแบบเบอร์โทรด้วย `validatePhone()` ในจุดที่ผู้ใช้กรอกข้อมูลจริง
- เพิ่มการตรวจเงินเดือนที่คาดหวังด้วย `validateSalary()`
- ใช้ `sanitizeInput()` และ helper กลางเพื่อลด logic ซ้ำตอนอ่านค่าจากฟอร์ม

### การทำให้ source of truth ชัดขึ้น

- เพิ่ม helper `persistProfile()` เพื่อรวมการอัปเดตและบันทึก `state.profile` ไว้จุดเดียว
- เพิ่ม helper `validateProfileInput()` เพื่อให้ฟอร์มแก้โปรไฟล์กับฟอร์มสมัครงานใช้กฎชุดเดียวกัน
- เพิ่ม helper `closeTransientSheets()` เพื่อลดโค้ดซ้ำตอนปิด sheet ที่สร้างแบบ dynamic

### ผลต่อคุณภาพโค้ด

- flow หลักอ่านง่ายขึ้น
- กฎ validation ไม่กระจัดกระจาย
- การ persist ข้อมูลโปรไฟล์ไม่ซ้ำหลายรูปแบบ
- ลดความเสี่ยงที่โปรไฟล์และใบสมัครจะใช้กฎ validation คนละชุด

### ผลการตรวจหลังแก้

- `npm run lint` ผ่าน
- `npm test` ผ่าน `41/41`

## ขั้นที่ 4

สถานะ: เสร็จสิ้น

### สิ่งที่ปรับ

- เพิ่ม `src/utils/logger.js` เป็นจุดรวมสำหรับ `logInfo()`, `logWarn()`, `logError()`
- ปรับ `src/managers/StorageManager.js` ให้ใช้ logger กลางแทน `console.*` โดยตรง
- ปรับ `src/lib/safe-storage.js` ให้ใช้ logger กลางเช่นกัน
- ปรับ `package.json`
  - ให้ `npm test` รันด้วย `NODE_ENV=test`
  - ขยาย `lint` ให้ตรวจ `src/managers/StorageManager.js`, `src/utils/logger.js` และ `sw.js`

### ผลลัพธ์เชิงคุณภาพ

- test output สะอาดขึ้นมาก เพราะ log ที่เป็น expected path ในการทดสอบถูกปิดใน test mode
- lint coverage ครอบคลุมไฟล์ที่มีการเปลี่ยนแปลงจริงมากขึ้น
- โค้ด logging มีจุดควบคุมเดียว แทนการกระจาย `console.*` หลายจุดในชั้น storage

### หมายเหตุ

- log เชิง operational บางจุดใน `src/main.js`, `src/services/backend.js`, `src/services/analytics.js` ยังถูกเก็บไว้ เพราะเป็นพฤติกรรมที่ยังมีประโยชน์ต่อ runtime และไม่ได้เป็นแหล่ง noise หลักของ test

### ผลการตรวจหลังแก้

- `npm run lint` ผ่าน
- `npm test` ผ่าน `41/41`
- output ของ test สะอาดขึ้นอย่างชัดเจนเมื่อเทียบกับก่อนเริ่มขั้นนี้

## ขั้นที่ 5

สถานะ: เสร็จสิ้น

### การตรวจซ้ำรอบสุดท้าย

- รัน `npm run lint` ผ่าน
- รัน `npm test` ผ่าน `41/41`
- เปิดเซิร์ฟเวอร์ local และทำ smoke test ผ่านใน endpoint หลัก:
  - `GET /` ได้ `200`
  - `GET /runtime-config.js` ได้ `200`
  - `GET /api/health` ได้ `200`
  - `GET /api/jobs` ได้ `200`

### สรุปผลลัพธ์ทั้งกระบวนการ

- ลบโค้ดส่วนเกินที่ไม่ได้เป็นส่วนหนึ่งของ runtime จริง
- ทำให้ test สะท้อนโค้ดที่ใช้งานจริงมากขึ้น
- รวม validation ของ flow หลักให้มี source of truth ชัดเจน
- ลด log noise ใน test และเพิ่มจุดควบคุม logging
- ขยาย lint coverage ให้ตรงกับไฟล์ที่ใช้งานจริงมากขึ้น
- ปรับ service worker ให้ cache list ตรงกับไฟล์จริงหลัง cleanup

### ไฟล์สำคัญที่เปลี่ยนในรอบนี้

- `src/main.js`
- `src/managers/StorageManager.js`
- `src/lib/safe-storage.js`
- `src/utils/logger.js`
- `sw.js`
- `package.json`
- `api/applications.js`
- `tests/integration.test.js`
- `tests/property.test.js`
- `cleanup-progress.md`

### ไฟล์ที่ถูกลบในรอบนี้

- `src/managers/ApplicationManager.js`
- `src/managers/ProfileManager.js`
- `src/managers/SavedJobsManager.js`
- `src/managers/SearchManager.js`
- `src/managers/NotificationManager.js`
- `src/utils/error-handler.js`
- `tests/SearchManager.test.js`
- `tests/location-filter.test.js`

### สถานะก่อน deploy

ระบบอยู่ในสถานะพร้อม deploy ตามลำดับงานที่กำหนดไว้ แต่ยัง **ไม่ได้ deploy** ในรอบนี้

ขั้นถัดไปตามกติกา:

- รอการยืนยันจากผู้ใช้หลังจบขั้นที่ 5
- เมื่อได้รับการยืนยันแล้ว จึง deploy ด้วย `npx vercel --prod`

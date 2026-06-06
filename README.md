# JobThai Go (Production MVP-ready Baseline)

ต้นแบบระบบสมัครงานภาษาไทยสำหรับมือถือ พร้อม Supabase, SQLite local fallback และ PWA

## ความสามารถ

- ค้นหาและกรองงานตามหมวด รูปแบบการทำงาน และเงินเดือน
- เปิดรายละเอียดและบันทึกงานที่สนใจ
- สมัครงานแบบ 3 ขั้นตอนด้วยโปรไฟล์และเรซูเม่ที่เตรียมไว้
- ติดตามสถานะใบสมัคร และเก็บรายการบันทึก/ใบสมัครถาวรด้วย Supabase หรือ SQLite
- Bottom navigation และ bottom sheet ที่เหมาะกับการใช้งานมือเดียวบนมือถือ

## โครงสร้างใหม่

- `src/main.js`: app orchestration + UI render + event handlers
- `server.js`: HTTP server, REST API และการเชื่อมต่อ SQLite
- `database/schema.sql`: โครงสร้างตารางฐานข้อมูล
- `supabase/migrations`: PostgreSQL schema, trigger, grants และ RLS policies
- `supabase/seed.sql`: ข้อมูลงานเริ่มต้น
- `src/services/backend.js`: client services สำหรับ Supabase พร้อม SQLite/local fallback
- `src/services/supabase.js`: Supabase client และ anonymous authentication
- `src/config.js`: runtime environment config (`local/staging/prod`)
- `src/lib/safe-storage.js`: safe parse และ fallback จาก `localStorage`
- `sw.js`: offline strategy ที่ fallback `index.html` เฉพาะ navigation

## Runtime Config

เซิร์ฟเวอร์อ่านค่าจาก `.env` และส่งเฉพาะ Project URL กับ publishable key ไปยังเบราว์เซอร์:

```bash
cp .env.example .env
```

แก้ `.env`:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

ห้ามใช้ `service_role` หรือ secret key ในไฟล์นี้ เพราะค่าจะถูกส่งไปยัง browser

## Supabase

### เชื่อมโปรเจกต์บน Supabase

1. สร้าง Project ใน Supabase Dashboard
2. เปิด **Authentication > Providers > Anonymous Sign-Ins**
3. คัดลอก Project URL และ Publishable key ลง `.env`
4. Login และ link โปรเจกต์:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
```

5. ส่ง migration และ seed:

```bash
npm run supabase:push
```

Migration เปิด RLS ทุกตาราง โดย:

- `jobs` อ่านได้สำหรับผู้ใช้ทั่วไป
- `profiles`, `saved_jobs`, `applications` จำกัดด้วย `auth.uid()`
- แอปสร้าง anonymous user อัตโนมัติสำหรับผู้ใช้เดโม

### Supabase local

ต้องมี Docker-compatible runtime แล้วรัน:

```bash
npm run supabase:start
npm run supabase:reset
```

Supabase Studio จะอยู่ที่ `http://localhost:54323`

## SQLite fallback

หากไม่มี `.env` ระบบจะสร้างฐานข้อมูล `data/jobthai.db` อัตโนมัติ และใช้ตาราง:

- `users`
- `jobs`
- `saved_jobs`
- `applications`

ดู schema เต็มได้ที่ `database/schema.sql`

## Security Headers (แนะนำบน hosting)

- `Content-Security-Policy`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` ตามความจำเป็น

## เริ่มใช้งาน

ต้องใช้ Node.js 22.5 ขึ้นไป จากนั้นรัน:

```bash
npm run dev
```

แล้วเปิด `http://localhost:4173`

## Test / CI

```bash
npm run lint
npm test
```

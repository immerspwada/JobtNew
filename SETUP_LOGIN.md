# คู่มือการตั้งค่าระบบ LOGIN

ระบบ Login ถูกพัฒนาเสร็จแล้วและพร้อมใช้งาน! 🎉

## สถานะปัจจุบัน

✅ **Database Schema** - `app_config` table พร้อมแล้ว  
✅ **Backend APIs** - Runtime config, Token exchange, Admin config  
✅ **Frontend Services** - Login Service + Session Manager  
✅ **Admin Panel** - UI สำหรับจัดการ config  
✅ **Integration** - เชื่อมทุก component เข้าด้วยกันแล้ว  

## ขั้นตอนการเปิดใช้งาน

### 1. ตั้งค่า LINE LIFF App

1. เข้า [LINE Developers Console](https://developers.line.biz/console/)
2. สร้าง Provider (ถ้ายังไม่มี)
3. สร้าง LINE Login channel หรือใช้ channel ที่มีอยู่
4. ในแท็บ **LIFF**, กด "Add" เพื่อสร้าง LIFF app
   - Endpoint URL: `https://jobt-th-git-master-immerspwadas-projects.vercel.app`
   - Size: Full
   - Scopes: profile, openid, email (แนะนำ)
5. คัดลอก **LIFF ID** (รูปแบบ `1234567890-AbCdEfGh`)
6. ในแท็บ **Basic settings**, คัดลอก:
   - **Channel ID** (ตัวเลข 10 หลัก)
   - **Channel Secret** (hex 32 ตัวอักษร)

### 2. อัพเดท Vercel Environment Variables

เข้า [Vercel Dashboard](https://vercel.com/immerspwadas-projects/jobt-th/settings/environment-variables) และตั้งค่า:

```
LIFF_ID=<LIFF ID ของคุณ>
LINE_CHANNEL_ID=<Channel ID>
LINE_CHANNEL_SECRET=<Channel Secret>
```

จากนั้น Redeploy project

### 3. อัพเดท Database Config (แนะนำ)

หลังจากตั้งค่า Vercel แล้ว ให้ import ข้อมูลลง database เพื่อให้แก้ไขได้โดยไม่ต้อง redeploy:

#### วิธีที่ 1: ผ่าน Admin Panel UI

1. เข้า `https://jobt-th-git-master-immerspwadas-projects.vercel.app/admin`
2. Login ด้วยบัญชีที่มี `is_admin = true`
3. กด **"Import from Environment"**
4. ระบบจะคัดลอก config จาก env vars ลง database

#### วิธีที่ 2: ผ่าน SQL (ถ้า admin panel ยังไม่พร้อม)

```sql
-- ใช้ Service Role Key ของ Supabase
INSERT INTO app_config (key, value, is_secret)
VALUES 
  ('liff_id', '<LIFF_ID>', false),
  ('line_channel_id', '<CHANNEL_ID>', false),
  ('line_channel_secret', '<CHANNEL_SECRET>', true)
ON CONFLICT (key) 
DO UPDATE SET 
  value = EXCLUDED.value,
  updated_at = now();
```

### 4. ตั้งค่า Admin User

ให้สิทธิ์ admin แก่ user แรก:

```sql
UPDATE profiles
SET is_admin = true
WHERE id = '<YOUR_USER_ID>';

-- หรือถ้ายังไม่มี user ให้ login ก่อนแล้วรัน:
UPDATE profiles
SET is_admin = true
WHERE id = (SELECT id FROM profiles ORDER BY created_at LIMIT 1);
```

## การทดสอบ

### Test 1: Runtime Config

เปิด: `https://jobt-th-git-master-immerspwadas-projects.vercel.app/runtime-config.js`

ควรเห็น:
```javascript
window.__JOBTHAI_CONFIG__ = {
  "env": "supabase",
  "supabaseUrl": "https://kxgnademrwrrdvgawqzu.supabase.co",
  "supabasePublishableKey": "sb_publishable_...",
  "liffId": "2007654321-AbCdEfGh",  // ต้องไม่ว่าง
  "analyticsEnabled": false,
  "errorTrackingEnabled": false
};
```

### Test 2: Login Flow

1. เปิดแอปใน LINE app หรือ browser
2. ไปที่แท็บ **"โปรไฟล์"**
3. กด **"เชื่อมต่อกับ LINE"**
4. ระบบจะ redirect ไป LINE Login
5. หลัง authorize แล้ว จะกลับมาที่แอปพร้อม login สำเร็จ
6. ชื่อและรูปโปรไฟล์จาก LINE จะแสดงในแท็บโปรไฟล์

### Test 3: Admin Panel

1. เปิด: `https://jobt-th-git-master-immerspwadas-projects.vercel.app/admin`
2. ควรเห็นฟอร์มแก้ไข LIFF ID, Channel ID, Channel Secret
3. ทดสอบแก้ไข LIFF ID (เช่นเปลี่ยนเลขท้าย) แล้วบันทึก
4. รอ 60 วินาที (cache expire)
5. Reload หน้าแอป → ควรได้ config ใหม่

## Error Handling

### "ระบบยังไม่ได้ตั้งค่า LINE Login"
- LIFF_ID ว่างเปล่า
- ตรวจสอบ Vercel env vars หรือ database

### "LINE token ไม่ถูกต้องหรือหมดอายุ"
- Channel ID ไม่ตรงกับ LIFF app
- ตรวจสอบ LINE_CHANNEL_ID ใน config

### "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้"
- Network issue
- ระบบจะแสดงปุ่ม "ลองอีกครั้ง" (สูงสุด 3 ครั้ง)

### "คุณไม่มีสิทธิ์เข้าถึง" (Admin Panel)
- User ไม่มี `is_admin = true`
- รัน SQL ด้านบนเพื่อให้สิทธิ์

## Architecture

### Login Flow

```
User clicks "Login"
  → Login_Service.loginWithLine()
    → Check config (LIFF_ID present?)
    → Init LIFF (10s timeout)
    → Check if logged in LINE
      → If not: redirect to LINE Login
      → If yes: get idToken
    → POST /api/line-auth { idToken }
      → Verify with LINE API
      → Find/create Supabase user
      → Link line_id to profile
      → Generate Supabase session
      → Return { access_token, refresh_token, user }
    → Session_Manager.establishSession(tokens)
      → Store in localStorage
      → Auto-refresh enabled
  → State updated, UI shows "connected"
```

### Config Priority

```
1. Database (app_config table) ← แก้ไขได้ทันทีผ่าน Admin Panel
2. Environment variables       ← Fallback ถ้า DB unreachable
3. Empty string                ← Default
```

### Session Lifecycle

```
App load
  → initSession()
    → Restore from localStorage
    → Validate expiry
      → If expired: auto-refresh
      → If refresh_token expired: redirect to login
    → Set up online/offline handlers

Logout
  → LIFF.logout()
  → Supabase.signOut()
  → Clear all storage (jobthai-auth, jobthai-profile, jobthai-line-profile)
  → Reset in-memory state
  → Redirect to home
```

## Files Changed

### Backend APIs
- `api/runtime-config.js` - เพิ่ม DB-first config reading
- `api/line-auth.js` - เพิ่ม structured errors, DB config reading
- `api/admin-config.js` - ใหม่ - Admin config management
- `api/_db.js` - เพิ่ม getConfigValue() helper

### Frontend Services
- `src/services/login.js` - ใหม่ - Login orchestration
- `src/services/session-manager.js` - ใหม่ - Session lifecycle
- `src/services/supabase.js` - อัพเดท storageKey
- `src/main.js` - เชื่อม Login_Service + Session_Manager

### Database
- `supabase/migrations/20260615000000_create_app_config_table.sql`
- `supabase/migrations/20260615000001_add_is_admin_to_profiles.sql`

### Admin UI
- `admin.html` - Admin panel standalone page
- `src/admin/` - Admin components (ถ้ามี)

## Next Steps

หลังจากตั้งค่าเสร็จแล้ว:

1. ✅ Test login flow ใน LINE app
2. ✅ Test session persistence (reload page)
3. ✅ Test logout
4. ✅ Test admin panel config changes
5. 🔄 Deploy โปรโมชั่นแรกผ่าน LINE OA
6. 📊 ติดตาม login success rate ผ่าน analytics

---

**ติดปัญหา?**
- ตรวจสอบ Browser Console สำหรับ error messages
- ตรวจสอบ Vercel logs: `vercel logs jobt-th --prod`
- ตรวจสอบ Supabase logs ในแท็บ Logs

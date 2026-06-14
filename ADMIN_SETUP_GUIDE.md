# คู่มือการใช้งานหน้า Admin

## สถานะปัจจุบัน

ระบบ Admin มี 2 แบบที่ทำงานซ้อนกัน ทำให้สับสน:

### 1. **Admin SPA** (เก่า — ควรลบออก)
- ไฟล์: `src/admin/admin-panel.js`
- เป็นส่วนหนึ่งของ SPA หลัก
- ต้องการ LINE Login และตรวจสอบสิทธิ์ `is_admin`
- **ปัญหา**: ซับซ้อนเกินไป ไม่เหมาะกับการตั้งค่าครั้งแรก

### 2. **Admin Standalone** (ใหม่ — แนะนำ) ✅
- ไฟล์: `admin.html`
- เป็นหน้าเดี่ยวๆ แยกจาก SPA
- เปิดได้ทันทีโดยไม่ต้อง login (เหมาะกับการตั้งค่าครั้งแรก)
- URL:
  - **Local**: `http://localhost:4173/admin`
  - **Production**: `https://jobt-th-git-master-immerspwadas-projects.vercel.app/admin`

## สิ่งที่จะแก้ไข

1. ✅ **ลบ Admin SPA** ออกจาก `src/main.js` เพื่อไม่ให้สับสนกับ routing
2. ✅ **ลบไฟล์** `src/admin/admin-panel.js` ที่ไม่ใช้แล้ว
3. ✅ **ทดสอบ** standalone admin ให้แน่ใจว่าทำงานได้
4. ✅ **อัปเดต README** พร้อมวิธีใช้งาน

## วิธีใช้หน้า Admin (หลังแก้ไข)

### การเข้าถึง
```
http://localhost:4173/admin
```

### การตั้งค่า

#### 1. **ตั้งค่า LIFF ID**
- กรอก LIFF ID จาก LINE Developers Console
- รูปแบบ: `2007654321-AbCdEfGh` (ตัวเลข-ตัวอักษร)
- กด "💾 บันทึก"

#### 2. **ตั้งค่า Channel ID**
- กรอกตัวเลข 10 หลัก
- กด "💾 บันทึก"

#### 3. **ตั้งค่า Channel Secret**
- กรอก hex 32 ตัวอักษร (a-f, 0-9)
- กด "💾 บันทึก"

#### 4. **นำเข้าจาก Environment** (ตัวเลือก)
- หากมี env vars ตั้งไว้ใน `.env`:
  - `LIFF_ID`
  - `LINE_CHANNEL_ID`
  - `LINE_CHANNEL_SECRET`
- กด "📥 นำเข้าจาก Environment Variables"
- ระบบจะนำเข้าเฉพาะค่าที่ยังไม่มีในฐานข้อมูล

### ข้อมูลที่เก็บ
- **Local mode**: เก็บใน SQLite (`data/jobthai.db` ตาราง `app_config`)
- **Production mode**: เก็บใน Supabase (`app_config` table)

### กลับหน้าหลัก
- คลิก "← กลับหน้าหลัก" หรือ
- ไปที่ `http://localhost:4173/`

## โครงสร้างที่ชัดเจน (หลังแก้ไข)

```
JobtTH/
├── admin.html              ← หน้า Admin แบบ standalone (ใช้อันนี้)
├── index.html              ← หน้าหลัก SPA
├── src/
│   ├── main.js             ← SPA routing (ไม่มี admin view แล้ว)
│   └── admin/              ← ลบโฟลเดอร์นี้ออก
├── api/
│   ├── admin-config.js     ← API สำหรับ admin
│   └── ...
└── server.js               ← รองรับ /admin → admin.html
```

## คำถามที่พบบ่อย

**Q: ทำไม admin.html ไม่ต้อง login?**  
A: เพื่อให้ตั้งค่า LINE credentials ได้ในครั้งแรก ก่อนที่ระบบ login จะพร้อมใช้งาน

**Q: ปลอดภัยหรือไม่?**  
A: ใน local mode ปลอดภัยเพราะเป็น localhost  
ใน production ควรเพิ่ม basic auth หรือ VPN ถ้าต้องการ

**Q: ถ้าต้องการให้มีการ login เข้า admin ล่ะ?**  
A: ต้องไปแก้ที่ `admin.html` เพิ่ม authentication check หรือใช้ Vercel middleware

**Q: Database ใช้ตัวไหน?**  
A: ตรวจสอบจาก `runtime-config.js`:
- `env: "local"` → SQLite
- `env: "supabase"` → Supabase

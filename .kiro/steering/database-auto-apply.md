---
inclusion: always
---

# Database Auto-Apply Rule

เมื่อมีการพัฒนาฟีเจอร์ใดๆ ที่เกี่ยวข้องกับฐานข้อมูลหรือ SQL ต้องปฏิบัติตามกฎนี้เสมอ:

## กฎหลัก

**ทุกครั้งที่มีการสร้างหรือแก้ไข schema, migration, หรือ seed data — ต้องรัน apply ไปยัง Supabase project โดยอัตโนมัติทันที ไม่ต้องรอให้ user สั่ง**

## Project Reference

- **Project ID:** `kxgnademrwrrdvgawqzu`
- **MCP Server:** `supabase` (via `supabase-hosted` power)

## ขั้นตอนที่ต้องทำอัตโนมัติ

### เมื่อมี DDL (CREATE, ALTER, DROP table/index/function/trigger/policy)
1. ใช้ `apply_migration` ผ่าน MCP ทันที
2. ตั้งชื่อ migration เป็น snake_case สื่อความหมาย เช่น `add_notifications_table`
3. ตรวจสอบด้วย `list_tables` หลัง apply

### เมื่อมี seed data หรือ DML สำหรับ initial data
1. ใช้ `execute_sql` ผ่าน MCP ทันที
2. ใช้ `ON CONFLICT DO UPDATE` เสมอเพื่อให้ idempotent

### เมื่อแก้ไขไฟล์ใน `supabase/migrations/` หรือ `supabase/seed.sql`
1. apply การเปลี่ยนแปลงไปยัง Supabase cloud ทันที

### เมื่อมี RLS policy ใหม่
1. apply migration พร้อม policy ทันที
2. ตรวจสอบด้วย `get_advisors` เพื่อหา security issues

## สิ่งที่ไม่ต้องรอ user confirm
- Apply migration ที่เป็น additive (เพิ่ม table/column ใหม่)
- Insert/upsert seed data
- เพิ่ม RLS policy ใหม่
- เพิ่ม index

## สิ่งที่ต้อง confirm ก่อน (destructive)
- DROP TABLE หรือ DROP COLUMN
- DELETE data จำนวนมาก
- ALTER COLUMN ที่เปลี่ยน type หรือ constraint

---

# ห้าม Mock Data — ใช้ข้อมูลจริงเท่านั้น

## กฎเด็ดขาด

**ห้ามสร้าง mock data, hardcoded data, หรือ placeholder data ในโค้ดทุกกรณี**

## รายละเอียด

- **ห้าม** hardcode ข้อมูล jobs, users, profiles, applications หรือข้อมูลใดๆ ในโค้ด frontend หรือ backend
- **ห้าม** สร้างตัวแปร/array ข้อมูลจำลองเพื่อทดสอบ UI (เช่น `const mockJobs = [...]`)
- **ห้าม** return ข้อมูล dummy จาก function หรือ API endpoint
- **ต้องดึงข้อมูลจาก Supabase** (`project_id: kxgnademrwrrdvgawqzu`) เสมอ
- ถ้าต้องการข้อมูลทดสอบ → ใส่ลงฐานข้อมูลจริงผ่าน `execute_sql` หรือ `apply_migration` เท่านั้น

## ข้อยกเว้นเดียว

- `src/data/jobs.js` — อนุญาตให้มีเป็น **offline fallback** เท่านั้น เมื่อ Supabase ไม่พร้อมใช้งาน ห้ามใช้เป็น primary data source

# Git Auto Commit & Deploy Rule

เมื่องานแก้ไขโค้ดเสร็จแล้ว ต้องปฏิบัติตามกฎนี้เสมอ — ไม่ต้องรอให้ user สั่งแยก

## Vercel Project Info

- **Project ID:** `prj_RQAAPb8wtiG6XnTqbsafNGszbroo`
- **Production URL:** `jobt-th-git-master-immerspwadas-projects.vercel.app`
- **Branch:** `master`
- **Auto-deploy:** เปิดอยู่ผ่าน GitHub integration (push → Vercel builds อัตโนมัติ)

## กฎหลัก

**ทุกครั้งที่แก้ไขโค้ดเสร็จ → commit → push → Vercel deploy อัตโนมัติทันที**

## ขั้นตอนที่ต้องทำอัตโนมัติ

### 1. Stage ไฟล์ที่เปลี่ยน
```bash
git add <ไฟล์ที่แก้ไข>
```
- ห้าม `git add .` แบบ blanket — stage เฉพาะไฟล์ที่เกี่ยวข้องกับ task นั้น
- ยกเว้น `.env`, `*.db`, `node_modules/`

### 2. Commit ด้วย message สื่อความหมาย
```bash
git commit -m "<type>: <สิ่งที่ทำ>"
```
รูปแบบ type:
- `feat:` — ฟีเจอร์ใหม่
- `fix:` — แก้บัก
- `style:` — CSS / UI เท่านั้น ไม่กระทบ logic
- `refactor:` — ปรับโค้ด ไม่เพิ่ม/ลด feature
- `chore:` — config, dependency, tooling
- `db:` — migration, schema, seed

### 3. Push ไปยัง master
```bash
git push origin master
```
Vercel จะ build และ deploy อัตโนมัติหลัง push ภายใน ~1-2 นาที

## สิ่งที่ไม่ต้องรอ user confirm
- Commit + push ทุก task ที่เสร็จสมบูรณ์
- หลาย task ในรอบเดียว → commit รวมหรือแยก commit ตามความเหมาะสม

## สิ่งที่ต้อง confirm ก่อน
- Force push (`git push --force`)
- Push ไปยัง branch อื่นที่ไม่ใช่ `master`
- Revert commit เก่า

## หลัง push
- แจ้ง user ว่า push สำเร็จ และ Vercel จะ deploy ที่ URL นี้:
  `https://jobt-th-git-master-immerspwadas-projects.vercel.app`

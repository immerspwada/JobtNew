---
name: speed-stability
description: ตรวจและเร่งความเร็ว/ความเสถียรของ JobThai Go (Vercel + Supabase + LINE LIFF) ใช้เมื่อผู้ใช้พูดถึง ช้า โหลดนาน เร็วขึ้น เสถียร performance latency cache region หรือก่อนปล่อยฟีเจอร์ใหญ่ขึ้นเว็บจริง
---

# Speed & Stability — JobThai Go

เป้าหมาย: หน้าแรกเห็นงานภายใน ~1 วินาทีบนมือถือ 4G ในไทย, API ที่เรียกบ่อยตอบ < 300 ms, ไม่มีหน้าขาว/ค้างเมื่อบริการใดบริการหนึ่งช้าหรือล่ม

**กฎเหล็ก: วัดก่อนแก้ทุกครั้ง แล้ววัดซ้ำหลังแก้ ห้ามอ้างว่าเร็วขึ้นถ้าไม่มีตัวเลขก่อน/หลัง**

## 1. วัดอะไร (คำสั่งพร้อมใช้ — GET สาธารณะเท่านั้น)

```bash
# เวลาถึงไบต์แรก (ttfb) ของหน้า/ไฟล์/API บนเว็บจริง
for u in / /employer /src/main.js /api/jobs /api/health /runtime-config.js; do
  curl -s -o /dev/null -w "%{http_code} ttfb=%{time_starttransfer}s size=%{size_download}B $u\n" -H 'Accept-Encoding: br,gzip' https://jobt-new.vercel.app$u; done
# ดูว่า function รันที่ region ไหน (x-vercel-id = edge::function-region::id) และโดน cache ไหม
curl -sI https://jobt-new.vercel.app/api/jobs | grep -i -E "x-vercel-id|x-vercel-cache|cache-control"
```
วัดแต่ละ URL ซ้ำ 4 ครั้ง แยก "ครั้งแรก (cold)" กับ "ครั้งถัดไป (warm)" — ตัวเลขที่รายงานต้องบอกทั้งสองแบบ

ฝั่งเบราว์เซอร์ (built-in browser): `performance.getEntriesByType("resource")` ดู waterfall, `performance.getEntriesByType("navigation")[0]` ดู DOMContentLoaded, และ `performance.getEntriesByName("first-contentful-paint")`. จำลองเครือข่ายช้าไม่ได้ในนี้ ให้บอกผู้ใช้ตรง ๆ ว่าตัวเลขจาก localhost/เครื่องนักพัฒนาเร็วกว่ามือถือจริง

ฐานข้อมูล: `get_advisors` (performance + security) และ `execute_sql` กับ `EXPLAIN (ANALYZE, BUFFERS)` ของ query ที่ช้า

## 2. สถานะที่วัดได้จริง (ธ.ค. 2569) — ใช้เป็น baseline

| จุด | ผลวัด | ความหมาย |
|---|---|---|
| หน้า HTML / static จาก edge | 0.18–0.45 s ttfb | ปกติ (edge = `sin1` สิงคโปร์) |
| `/api/jobs` (โดน CDN cache) | ~0.19–0.23 s | ดี |
| `/api/health`, `/api/runtime-config` ที่ cache พลาด | 0.85–2.4 s | **ช้า** |
| **Vercel function รันที่ `iad1` (วอชิงตัน)** แต่ **Supabase อยู่ `eu-west-1` (ไอร์แลนด์)** | ทุก query ข้ามมหาสมุทร | สาเหตุหลักของ API ช้า |
| JS modules ตั้ง `max-age=0, must-revalidate` + SW ดึงเครือข่ายทุกไฟล์ (`cache:"no-cache"`) | ~24 ไฟล์ × 1 round-trip ต่อการเปิดแต่ละครั้ง | waterfall ของ ESM |
| `bootstrap()` ทำทีละขั้น: `loadConfig` → `initSession` → `listJobs` | รอต่อกัน ทั้งที่ `/api/jobs` เป็นข้อมูลสาธารณะ | หน้างานโผล่ช้ากว่าที่ควร |

## 2.1 ทำไปแล้ว (รอ push/วัดบนเว็บจริงหลัง deploy)

- `vercel.json` → `"regions": ["dub1"]` (ข้อ 1 ส่วนระยะสั้น)
- `jobService.listJobs()` ใช้ `/api/jobs` (CDN cache, มีโลโก้/รูปร้านครบ) ก่อน แล้วค่อย fallback ไปถาม Supabase ตรง; `bootstrap()` ยิงขอรายการงานทันทีขนานกับ config และวาดรายการงานที่เก็บไว้ใน `localStorage["jobthai-jobs-cache"]` ก่อน (ข้อ 2). หมายเหตุ: ก่อนแก้ เบราว์เซอร์ดึงงานจาก Supabase ตรง จึงไม่ได้โลโก้/รูปร้านที่ `/api/jobs` เป็นคนแนบ

- DB: migration `20260617070000_rls_performance.sql` (applied) — app_config ใช้ `(select auth.uid())`, `jobs` รวม SELECT policy ของ `authenticated` เหลืออันเดียว (anon แยก). เหลือ advisor 1 ข้อ (`applications` INSERT เรียก `verification_submitted()` — ปล่อยไว้ เพราะเป็นตรรกะความปลอดภัย)
- `index.html`: `modulepreload` ทั้งกราฟโมดูล (22 ไฟล์) + supabase-js, `preconnect` jsdelivr/LINE, LIFF SDK เป็น `defer` (เดิมบล็อกการ parse)
- `src/lib/http.js` `fetchTimeout` (15 s) ใช้กับ API ทุกตัวของ client (admin.html มีฟังก์ชันเทียบเท่าใน inline) + เทสต์ `tests/http.test.js`
- **ห้ามรัน `img_e2e.mjs`/สคริปต์ e2e กับบัญชี dev ที่มีร้านทดสอบ x1 อยู่** — มันเพิ่ม/ลบรูปของร้านจริงในฐานข้อมูล (เคยทำรูปร้าน x1 หาย 1 รูป)

## 3. ลำดับแก้ (ผลมากสุดก่อน) — ทำทีละข้อ วัดทุกข้อ

1. **ย้าย function ไปใกล้ DB**: ใน `vercel.json` ตั้ง `"regions": ["dub1"]` (ดับลิน ใกล้ `eu-west-1`) — ตัดเวลา function↔DB จาก ~80–100 ms/query เหลือไม่กี่ ms. ผลระยะยาวที่ดีที่สุด: สร้าง Supabase ใหม่ที่ `ap-southeast-1` (สิงคโปร์) + `regions: ["sin1"]` เพราะผู้ใช้อยู่ไทย (Supabase เปลี่ยน region โปรเจกต์เดิมไม่ได้ ต้องย้ายข้อมูล/ตั้งค่าใหม่ — ต้องขอผู้ใช้ก่อนทุกครั้ง)
2. **ยิง `listJobs()` ขนานกับ `loadConfig()`/`initSession()`** ใน `src/main.js` `bootstrap()` (`Promise.allSettled`) และเก็บงานล่าสุดไว้ใน `localStorage` เพื่อวาดทันที (stale-while-revalidate ในหน้าเอง) แล้วค่อยแทนด้วยของใหม่
3. **ตัด waterfall ของ JS**: bundle ด้วย esbuild เป็นไฟล์เดียว (ชื่อมี hash) + `Cache-Control: public, max-age=31536000, immutable` + `<link rel="modulepreload">`; หรืออย่างน้อยเพิ่ม `modulepreload` ของ module ลึก ๆ ใน `index.html`. ต้องอัปเดต `sw.js` ให้เสิร์ฟ asset ที่มี hash แบบ cache-first (ตอนนี้ comment บอก cache-first แต่โค้ดเป็น network-first) และ **เพิ่มเลขเวอร์ชัน cache** ทุกครั้งที่เปลี่ยนกลยุทธ์
4. **API ที่ผู้ใช้เปิดแรกสุดต้อง cache ที่ CDN**: `/api/jobs` ทำแล้ว (s-maxage=300 + SWR). ตรวจ `/runtime-config.js`, `/api/theme`, `/api/health` ว่ามี `s-maxage` + `stale-while-revalidate`; health ที่ใช้ทำ uptime monitor ต้องไม่ถูก cache แต่ต้อง "เบา" (ห้ามอ่านตารางใหญ่)
5. **รวม query**: อย่า loop ยิง DB ทีละแถว (N+1). ใช้ `.in()`/join ครั้งเดียว (ตัวอย่างดี: `withImages()` ใน `api/jobs.js`). ทุก list ต้อง `limit` และเลือกเฉพาะคอลัมน์ที่ใช้ (ไม่ใช้ `select("*")` ใน endpoint สาธารณะ)
6. **RLS/Index** (จาก `get_advisors` ล่าสุด): ใน policy เปลี่ยน `auth.uid()` เป็น `(select auth.uid())` (ตาราง `app_config`, `applications`); `jobs` มีหลาย permissive policy สำหรับ SELECT ของ `authenticated` ให้รวมเป็นอันเดียวด้วย `OR`; index ที่ยังไม่เคยใช้ (`employers_reviewed_by_idx`, `app_config_updated_by_idx`, `profiles_verified_by_idx`) ปล่อยไว้ได้ (เล็ก) แต่ต้องมี index ให้ทุก FK/คอลัมน์ที่ filter บ่อย: `jobs(status, expires_at)`, `jobs(employer_id)`, `applications(job_id)`, `applications(user_id)`
7. **รูปภาพ**: ฝั่งอัปโหลดบีบเป็น JPEG ≤ ~500 KB แล้ว (`compressJpeg`). ฝั่งแสดง: `loading="lazy"`, กำหนด `width/height` กัน layout shift, ใส่ `decoding="async"`. Storage `employer-media` เป็น public ให้ CDN cache ได้
8. **ฟอนต์/CSS**: CSS วิกฤตอยู่ inline ใน `index.html` แล้ว ห้ามเพิ่ม `@import`/ฟอนต์ภายนอกที่บล็อกการวาด ถ้าต้องใช้ฟอนต์ให้ self-host + `font-display: swap`
9. **สคริปต์ภายนอก**: LIFF SDK (`static.line-scdn.net`) ต้อง `defer`/โหลดเมื่อจำเป็น และ `<link rel="preconnect">` ไป Supabase + LINE เฉพาะโดเมนที่ใช้ทุกหน้า

## 4. ความเสถียร (ต้องผ่านทุกข้อก่อน push)

- **ทุก `fetch` มี timeout + จัดการ error ที่ผู้ใช้เข้าใจ** (AbortController ~8–10 s) ไม่มีหน้าขาว/สปินเนอร์ค้างตลอดกาล มีปุ่ม "ลองใหม่"
- **ล่มแบบนุ่มนวล**: ถ้า `/api/jobs` ล้มเหลว ให้โชว์งานที่แคชไว้ล่าสุดพร้อมป้าย "ข้อมูลอาจไม่ล่าสุด" แทนหน้าว่าง
- **งานที่ทำซ้ำได้ต้อง idempotent**: สมัครงาน/อนุมัติ/เปลี่ยนสถานะกดซ้ำแล้วไม่เกิดข้อมูลซ้ำ (ใช้ unique constraint เช่น `applications(user_id, job_id)`) และปุ่มต้อง disable ระหว่างส่ง
- **ข้อจำกัดแพลตฟอร์ม**: Vercel Hobby ≤ **12 serverless functions** (ไฟล์ใน `api/` ที่ไม่ขึ้นต้นด้วย `_`) — ก่อนเพิ่ม endpoint ให้ `ls api | grep -v '^_' | wc -l`; ถ้าจะเกินให้รวมเข้า function เดิมหรือใส่เป็น `api/_x.js` แล้ว rewrite. Supabase free: โปรเจกต์พักเมื่อไม่มีการใช้งาน (ตั้ง uptime monitor ที่ `/api/health`). LINE OA: โควตา 300 ข้อความ/เดือน — ส่งเฉพาะเหตุการณ์ตัดสินใจ
- **ห้ามให้ cache เสิร์ฟข้อมูลผิดคน**: endpoint ที่ขึ้นกับผู้ใช้ (`session`, `profile`, `employer`, `applications`, `admin`) ต้อง `Cache-Control: private, no-store`; เฉพาะข้อมูลสาธารณะ (`jobs`, `theme`, `runtime-config`) เท่านั้นที่ cache ที่ CDN
- **Service worker**: เปลี่ยนกลยุทธ์ cache ทุกครั้ง ต้องเพิ่มเลขเวอร์ชันชื่อ cache (`jobthai-static-vN`) และเทสต์ว่าผู้ใช้เก่าที่มี SW เดิมอัปเดตได้ (ไม่ติดโค้ดเก่า)
- **เทสต์**: `npm test` และ `npm run lint` ต้องผ่าน; ทดสอบบนมือถือ 375 px; ล้าง SW/cache ก่อนวัดซ้ำ (`navigator.serviceWorker.getRegistrations()` + `caches.keys()`)

## 5. ขั้นตอนเมื่อผู้ใช้สั่ง "ทำให้เร็วขึ้น"

1. วัด baseline (ข้อ 1) บันทึกตัวเลข
2. เลือก 1 ข้อจากข้อ 3 ที่ได้ผลมากสุดและเสี่ยงต่ำสุด แก้ทีละข้อ
3. วัดซ้ำ รายงานก่อน/หลังเป็นตัวเลข (ไม่ใช่ความรู้สึก) แยก cold/warm
4. รัน `npm test` + ตรวจบนมือถือ 375 px
5. commit ในเครื่อง; **ถามผู้ใช้ก่อนทุกครั้งที่จะ push** (กฎของผู้ใช้) และก่อนเปลี่ยน region/โครงสร้างโครงสร้างพื้นฐานที่ย้อนยาก

## 6. สิ่งที่ยังไม่ได้ทำ/ไม่ได้วัด (อย่าอ้างว่าเสร็จ)

- ยังไม่มีเลข Lighthouse/Core Web Vitals บนมือถือจริงและเครือข่ายไทย (เครื่องมือในนี้จำลองเครือข่ายช้าไม่ได้)
- ยังไม่ได้ทดสอบโหลดพร้อมกันหลายคน (เช่นหลังโพสต์ Facebook): ควรลอง 50–100 คำขอพร้อมกันที่ `/api/jobs` และดูว่าโดน CDN HIT ไหม
- ยังไม่ได้วัดเวลาเปิดภายใน LINE (LIFF webview) ซึ่งช้ากว่าเบราว์เซอร์ปกติ

insert into public.jobs (
  id, title, company, logo, salary, salary_min, salary_max, location,
  mode, category, tags, description, requirements
)
values
  -- เทคโนโลยี
  (
    'frontend',
    'Frontend Developer',
    'GreenCart',
    'GC',
    '50,000 - 80,000 บาท/เดือน',
    50000, 80000,
    'พระโขนง, กรุงเทพฯ',
    'Remote',
    'เทคโนโลยี',
    array['ประจำ', 'Remote', 'React'],
    'พัฒนา storefront ที่เร็วและเข้าถึงได้สำหรับธุรกิจค้าปลีกยุคใหม่ พร้อมร่วมปรับปรุงประสบการณ์ลูกค้า',
    array['ประสบการณ์ React หรือ Vue', 'เข้าใจ Responsive Web และ Accessibility', 'ทำงานร่วมกับ API ได้']
  ),
  (
    'backend-developer',
    'Backend Developer (Node.js)',
    'DataFlow Systems',
    'DF',
    '60,000 - 90,000 บาท/เดือน',
    60000, 90000,
    'สุขุมวิท, กรุงเทพฯ',
    'Hybrid',
    'เทคโนโลยี',
    array['ประจำ', 'Hybrid', 'Node.js'],
    'ออกแบบและพัฒนา REST API และ Microservices สำหรับระบบที่ใช้งานสูง ดูแล Performance และ Security',
    array['ประสบการณ์ Node.js / Express', 'เข้าใจ PostgreSQL หรือ MySQL', 'รู้จัก Docker และ CI/CD']
  ),
  (
    'mobile-developer',
    'Mobile Developer (React Native)',
    'AppWorks Studio',
    'AW',
    '55,000 - 80,000 บาท/เดือน',
    55000, 80000,
    'ทองหล่อ, กรุงเทพฯ',
    'Remote',
    'เทคโนโลยี',
    array['ประจำ', 'Remote', 'React Native'],
    'พัฒนาแอปพลิเคชัน iOS และ Android ด้วย React Native ไปจนถึงการ release และดูแล performance',
    array['ประสบการณ์ React Native อย่างน้อย 2 ปี', 'เคยพับลิชน์ app ผ่าน App Store หรือ Google Play', 'ใช้ TypeScript ได้']
  ),
  -- ออกแบบ
  (
    'product-designer',
    'Product Designer (Mobile App)',
    'FlowPay Thailand',
    'FP',
    '45,000 - 65,000 บาท/เดือน',
    45000, 65000,
    'อโศก, กรุงเทพฯ',
    'Hybrid',
    'ออกแบบ',
    array['ประจำ', 'Hybrid', 'ประสบการณ์ 2-4 ปี'],
    'ออกแบบประสบการณ์การชำระเงินบนแอปที่ใช้งานง่าย ร่วมงานกับ Product และ Engineering เพื่อส่งมอบฟีเจอร์คุณภาพ',
    array['ใช้ Figma และสร้าง Design System ได้', 'มี Portfolio งาน Mobile UI/UX', 'สื่อสารและทดสอบกับผู้ใช้ได้']
  ),
  (
    'ux-researcher',
    'UX Researcher',
    'Insight Lab',
    'IL',
    '40,000 - 60,000 บาท/เดือน',
    40000, 60000,
    'ระยอง, กรุงเทพฯ',
    'Hybrid',
    'ออกแบบ',
    array['ประจำ', 'Hybrid', 'UX Research'],
    'วิจัยและทำความเข้าใจผู้ใช้ เพื่อผลักดันการออกแบบผลิตภัณฑ์ที่ตอบโจทย์ความต้องการของผู้ใช้จริง',
    array['ทำ User Interview และ Usability Testing ได้', 'เขียน Research Report และนำเสนอได้', 'ใช้เครื่องมือ เช่น Maze, Hotjar ได้']
  ),
  -- การตลาด
  (
    'marketing-manager',
    'Marketing Manager (Digital)',
    'BrandX Thailand',
    'BX',
    '55,000 - 75,000 บาท/เดือน',
    55000, 75000,
    'สีลม, กรุงเทพฯ',
    'Hybrid',
    'การตลาด',
    array['ประจำ', 'Hybrid', 'ประสบการณ์ 3-5 ปี'],
    'วางแผนและดำเนินกลยุทธ์ Digital Marketing ครบวงจร ตั้งแต่ SEO, SEM ไปจนถึง Social Media และ Content Strategy',
    array['มีประสบการณ์ Digital Marketing อย่างน้อย 3 ปี', 'เข้าใจ Google Ads และ Meta Ads', 'วิเคราะห์ข้อมูลด้วย Google Analytics ได้']
  ),
  (
    'content-creator',
    'Content Creator & Strategist',
    'GrowthHub',
    'GH',
    '35,000 - 50,000 บาท/เดือน',
    35000, 50000,
    'สาทร, กรุงเทพฯ',
    'Remote',
    'การตลาด',
    array['ประจำ', 'Remote', 'Content Strategy'],
    'สร้างคอนเทนต์ที่น่าสนใจสำหรับสื่อ Social Media หลายช่องทาง รวมถึงวางแผน Content Calendar และ Brand Voice',
    array['เขียนและสื่อสารได้ดี มี Portfolio', 'แมนเนจอย่างน้อย 1 บัญชี Social Media', 'เข้าใจ Trend และพฤติกรรมผู้บริโภคบน Digital']
  ),
  -- การเงิน
  (
    'financial-analyst',
    'Financial Analyst',
    'FinSight Co.',
    'FS',
    '45,000 - 65,000 บาท/เดือน',
    45000, 65000,
    'สิลอม, กรุงเทพฯ',
    'On-site',
    'การเงิน',
    array['ประจำ', 'On-site', 'ประสบการณ์ 1-3 ปี'],
    'วิเคราะห์ข้อมูลทางการเงินและจัดทำรายงานเพื่อสนับสนุนการตัดสินใจทางธุรกิจ ร่วมทำแบบจำลอง Financial Model',
    array['วุฒิปริญญาการเงิน, บัญชี หรือสาขาเกี่ยวข้อง', 'ใช้ Excel หรือ Financial Modeling Tools ได้', 'วิเคราะห์ข้อมูลและนำเสนอได้ชัดเจน']
  ),
  (
    'accounting-staff',
    'Accounting Staff',
    'ProTax Advisory',
    'PT',
    '28,000 - 38,000 บาท/เดือน',
    28000, 38000,
    'บางรัก, กรุงเทพฯ',
    'On-site',
    'การเงิน',
    array['ประจำ', 'On-site', 'ยินดีรับนักศึกษาจบ'],
    'จัดการเอกสารทางบัญชี ปิดบัญชีรายเดือน และจัดทำรายงานภาษีเบื้องต้นย้อนหลัง ปิดงบรายปี',
    array['วุฒิปริญญาบัญชีหรือการเงิน', 'ใช้โปรแกรมบัญชีสำเร็จรูปได้', 'ละเอียดและตรงต่อเวลา']
  )
on conflict (id) do update set
  title = excluded.title,
  company = excluded.company,
  logo = excluded.logo,
  salary = excluded.salary,
  salary_min = excluded.salary_min,
  salary_max = excluded.salary_max,
  location = excluded.location,
  mode = excluded.mode,
  category = excluded.category,
  tags = excluded.tags,
  description = excluded.description,
  requirements = excluded.requirements;


-- Seed initial app_config values (login system configuration keys)
-- Values are empty placeholders; populate via Admin Panel "Import from Environment"
insert into public.app_config (key, value, is_secret)
values
  ('liff_id', '', false),
  ('line_channel_id', '', false),
  ('line_channel_secret', '', true)
on conflict (key) do nothing;

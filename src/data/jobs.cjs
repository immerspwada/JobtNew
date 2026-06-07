// CommonJS version of jobs seed — used by api/ serverless functions on Vercel
// Keep in sync with jobs.js (ESM version used by frontend/server.js)
const jobsSeed = [
  // เทคโนโลยี
  {
    id: "frontend",
    title: "Frontend Developer",
    company: "GreenCart",
    logo: "GC",
    salary: "50,000 - 80,000 บาท/เดือน",
    salary_min: 50000,
    salary_max: 80000,
    location: "พระโขนง, กรุงเทพฯ",
    mode: "Remote",
    category: "เทคโนโลยี",
    tags: ["ประจำ", "Remote", "React"],
    description: "พัฒนา storefront ที่เร็วและเข้าถึงได้สำหรับธุรกิจค้าปลีกยุคใหม่ พร้อมร่วมปรับปรุงประสบการณ์ลูกค้า",
    requirements: ["ประสบการณ์ React หรือ Vue", "เข้าใจ Responsive Web และ Accessibility", "ทำงานร่วมกับ API ได้"]
  },
  {
    id: "backend-developer",
    title: "Backend Developer (Node.js)",
    company: "DataFlow Systems",
    logo: "DF",
    salary: "60,000 - 90,000 บาท/เดือน",
    salary_min: 60000,
    salary_max: 90000,
    location: "สุขุมวิท, กรุงเทพฯ",
    mode: "Hybrid",
    category: "เทคโนโลยี",
    tags: ["ประจำ", "Hybrid", "Node.js"],
    description: "ออกแบบและพัฒนา REST API และ Microservices สำหรับระบบที่ใช้งานสูง ดูแล Performance และ Security",
    requirements: ["ประสบการณ์ Node.js / Express", "เข้าใจ PostgreSQL หรือ MySQL", "รู้จัก Docker และ CI/CD"]
  },
  {
    id: "mobile-developer",
    title: "Mobile Developer (React Native)",
    company: "AppWorks Studio",
    logo: "AW",
    salary: "55,000 - 80,000 บาท/เดือน",
    salary_min: 55000,
    salary_max: 80000,
    location: "ทองหล่อ, กรุงเทพฯ",
    mode: "Remote",
    category: "เทคโนโลยี",
    tags: ["ประจำ", "Remote", "React Native"],
    description: "พัฒนาแอปพลิเคชัน iOS และ Android ด้วย React Native ไปจนถึงการ release และดูแล performance",
    requirements: ["ประสบการณ์ React Native อย่างน้อย 2 ปี", "เคยพับลิชน์ app ผ่าน App Store หรือ Google Play", "ใช้ TypeScript ได้"]
  },
  // ออกแบบ
  {
    id: "product-designer",
    title: "Product Designer (Mobile App)",
    company: "FlowPay Thailand",
    logo: "FP",
    salary: "45,000 - 65,000 บาท/เดือน",
    salary_min: 45000,
    salary_max: 65000,
    location: "อโศก, กรุงเทพฯ",
    mode: "Hybrid",
    category: "ออกแบบ",
    tags: ["ประจำ", "Hybrid", "ประสบการณ์ 2-4 ปี"],
    description: "ออกแบบประสบการณ์การชำระเงินบนแอปที่ใช้งานง่าย ร่วมงานกับ Product และ Engineering เพื่อส่งมอบฟีเจอร์คุณภาพ",
    requirements: ["ใช้ Figma และสร้าง Design System ได้", "มี Portfolio งาน Mobile UI/UX", "สื่อสารและทดสอบกับผู้ใช้ได้"]
  },
  {
    id: "ux-researcher",
    title: "UX Researcher",
    company: "Insight Lab",
    logo: "IL",
    salary: "40,000 - 60,000 บาท/เดือน",
    salary_min: 40000,
    salary_max: 60000,
    location: "ระยอง, กรุงเทพฯ",
    mode: "Hybrid",
    category: "ออกแบบ",
    tags: ["ประจำ", "Hybrid", "UX Research"],
    description: "วิจัยและทำความเข้าใจผู้ใช้ เพื่อผลักดันการออกแบบผลิตภัณฑ์ที่ตอบโจทย์ความต้องการของผู้ใช้จริง",
    requirements: ["ทำ User Interview และ Usability Testing ได้", "เขียน Research Report และนำเสนอได้", "ใช้เครื่องมือ เช่น Maze, Hotjar ได้"]
  },
  // การตลาด
  {
    id: "marketing-manager",
    title: "Marketing Manager (Digital)",
    company: "BrandX Thailand",
    logo: "BX",
    salary: "55,000 - 75,000 บาท/เดือน",
    salary_min: 55000,
    salary_max: 75000,
    location: "สีลม, กรุงเทพฯ",
    mode: "Hybrid",
    category: "การตลาด",
    tags: ["ประจำ", "Hybrid", "ประสบการณ์ 3-5 ปี"],
    description: "วางแผนและดำเนินกลยุทธ์ Digital Marketing ครบวงจร ตั้งแต่ SEO, SEM ไปจนถึง Social Media และ Content Strategy",
    requirements: ["มีประสบการณ์ Digital Marketing อย่างน้อย 3 ปี", "เข้าใจ Google Ads และ Meta Ads", "วิเคราะห์ข้อมูลด้วย Google Analytics ได้"]
  },
  {
    id: "content-creator",
    title: "Content Creator & Strategist",
    company: "GrowthHub",
    logo: "GH",
    salary: "35,000 - 50,000 บาท/เดือน",
    salary_min: 35000,
    salary_max: 50000,
    location: "สาทร, กรุงเทพฯ",
    mode: "Remote",
    category: "การตลาด",
    tags: ["ประจำ", "Remote", "Content Strategy"],
    description: "สร้างคอนเทนต์ที่น่าสนใจสำหรับสื่อ Social Media หลายช่องทาง รวมถึงวางแผน Content Calendar และ Brand Voice",
    requirements: ["เขียนและสื่อสารได้ดี มี Portfolio", "แมนเนจอย่างน้อย 1 บัญชี Social Media", "เข้าใจ Trend และพฤติกรรมผู้บริโภคบน Digital"]
  },
  // การเงิน
  {
    id: "financial-analyst",
    title: "Financial Analyst",
    company: "FinSight Co.",
    logo: "FS",
    salary: "45,000 - 65,000 บาท/เดือน",
    salary_min: 45000,
    salary_max: 65000,
    location: "สิลอม, กรุงเทพฯ",
    mode: "On-site",
    category: "การเงิน",
    tags: ["ประจำ", "On-site", "ประสบการณ์ 1-3 ปี"],
    description: "วิเคราะห์ข้อมูลทางการเงินและจัดทำรายงานเพื่อสนับสนุนการตัดสินใจทางธุรกิจ ร่วมทำแบบจำลอง Financial Model",
    requirements: ["วุฒิปริญญาการเงิน, บัญชี หรือสาขาเกี่ยวข้อง", "ใช้ Excel หรือ Financial Modeling Tools ได้", "วิเคราะห์ข้อมูลและนำเสนอได้ชัดเจน"]
  },
  {
    id: "accounting-staff",
    title: "Accounting Staff",
    company: "ProTax Advisory",
    logo: "PT",
    salary: "28,000 - 38,000 บาท/เดือน",
    salary_min: 28000,
    salary_max: 38000,
    location: "บางรัก, กรุงเทพฯ",
    mode: "On-site",
    category: "การเงิน",
    tags: ["ประจำ", "On-site", "ยินดีรับนักศึกษาจบ"],
    description: "จัดการเอกสารทางบัญชี ปิดบัญชีรายเดือน และจัดทำรายงานภาษีเบื้องต้นย้อนหลัง ปิดงบรายปี",
    requirements: ["วุฒิปริญญาบัญชีหรือการเงิน", "ใช้โปรแกรมบัญชีสำเร็จรูปได้", "ละเอียดและตรงต่อเวลา"]
  }
];

module.exports = { jobsSeed };

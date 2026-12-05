# NBU-IR — คลังปัญญามหาวิทยาลัยนอร์ทกรุงเทพ

ระบบคลังวิทยานิพนธ์/งานวิจัย (Institutional Repository) สร้างด้วย Next.js 16 (App Router) + Supabase (Postgres + pgvector) + OpenAI

## เริ่มต้นใช้งาน

```bash
npm install
cp .env.example .env.local   # แล้วกรอกค่า
npm run dev
```

### ตัวแปรสภาพแวดล้อม

| ตัวแปร | จำเป็น | คำอธิบาย |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | URL ของโปรเจกต์ Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | anon key (ใช้ฝั่งสาธารณะ) |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ (ฝั่งแอดมิน) | service role key ใช้เฉพาะบนเซิร์ฟเวอร์ — **ห้ามตั้งชื่อขึ้นต้นด้วย `NEXT_PUBLIC_`** ถ้าไม่ตั้ง ระบบจะ fallback ไปใช้ anon key (ฟีเจอร์ authority / ตรวจข้อมูลซ้ำจะใช้ไม่ได้) |
| `OPENAI_API_KEY` | ✅ | ใช้สร้าง embedding, สรุปบทคัดย่อ, แชท |
| `ADMIN_PASSWORD` | ✅ | รหัสผ่านเข้าหน้าแอดมิน |
| `NEXT_PUBLIC_SITE_URL` | แนะนำ | URL หลักของเว็บ (ใช้ใน sitemap, PID, OAI-PMH) ค่าเริ่มต้น `https://nbu-ir.vercel.app` |
| `OAI_ADMIN_EMAIL` | – | อีเมลผู้ดูแลใน OAI-PMH `Identify` |
| `OAI_REPOSITORY_IDENTIFIER` | – | ส่วน `repositoryIdentifier` ของ OAI identifier (ค่าเริ่มต้น = hostname ของเว็บ) |
| `DUPLICATE_SIMILARITY_THRESHOLD` | – | ค่า similarity ที่ถือว่าอาจซ้ำตอนนำเข้า (ค่าเริ่มต้น `0.95`) |
| `SEMANTIC_MIN_SIMILARITY` | – | ค้นแบบ Semantic: similarity ขั้นต่ำที่แสดง (ค่าเริ่มต้น `0.25`) |
| `SEMANTIC_MAX_RESULTS` | – | ค้นแบบ Semantic: จำนวนผลลัพธ์สูงสุด (ค่าเริ่มต้น `200`) |

> `next build` ทำงานได้แม้ไม่มี env — client ของ Supabase/OpenAI ถูกสร้างตอนใช้งานจริงเท่านั้น

### Database migrations

ไฟล์อยู่ใน `supabase/migrations/` (รันซ้ำได้ปลอดภัย) — รันตามลำดับผ่าน Supabase SQL Editor หรือ `supabase db push`

1. `20261205000001_persistent_identifier.sql` — คอลัมน์ `pid`, `doi`, `created_at`, `updated_at`, trigger กำหนด PID อัตโนมัติ และตาราง `deleted_theses` (tombstone)
2. `20261205000002_authority_control.sql` — ตาราง `authority_variants` และ RPC `authority_value_counts`, `authority_merge`
3. `20261205000003_duplicate_detection.sql` — HNSW index บน embedding, ตาราง `duplicate_dismissals`, RPC `find_similar_theses`, `find_duplicate_candidates`
4. `20261205000004_search_and_stats.sql` — trigram index (`pg_trgm`) สำหรับการค้นหา, RPC `increment_thesis_stat` (นับยอดวิว/ดาวน์โหลดแบบ atomic) และ `thesis_import_stats` (สถิติแอดมินด้วย GROUP BY)
5. `20261205000005_compact_thesis_chunks.sql` — ลดพื้นที่ข้อมูล Chat AI: ลบ ivfflat index ของ `thesis_chunks`, เปลี่ยน embedding เป็น `halfvec(512)`, เพิ่มคอลัมน์ `chapter` / `is_summary` และปรับ `hybrid_search_thesis_chunks` (ต้องใช้ pgvector ≥ 0.7)
6. `20261205000006_search_relevance.sql` — RPC `match_thesis_ids` (ค้นแบบ Semantic คืนเฉพาะ id + similarity) และ trigram index บนบทคัดย่อ

> หมายเหตุ: schema เดิม (`theses`, `thesis_chunks`, `usage_logs`, RPC `match_theses`, `hybrid_search_thesis_chunks`, `get_top_stats_by_date`, view `view_major_counts`) ยังไม่มีไฟล์ SQL ใน repo ควร export จาก Supabase มาเก็บไว้

แอปยังทำงานได้ก่อนรัน migration (หน้า PID / ตรวจซ้ำจะ fallback อย่างปลอดภัย) แต่ฟีเจอร์ใหม่จะใช้ได้เต็มที่หลังรันครบ

## ฟีเจอร์หลัก

### การค้นหา (แบ่งหน้าฝั่งเซิร์ฟเวอร์)

`POST /api/search` รับคำค้น + ตัวกรอง (`filters`), ค้นหาในผลลัพธ์ (`refine`), `sortBy`, `page`, `pageSize`
แล้วตอบกลับเฉพาะรายการในหน้านั้น พร้อม `total`, `totalPages` และจำนวนของแต่ละตัวกรอง (`facets`)
เซิร์ฟเวอร์ดึงเฉพาะคอลัมน์ที่ใช้กรอง (ไม่มีบทคัดย่อ/embedding) แล้วค่อยดึงข้อมูลเต็มเฉพาะหน้าที่แสดง
โหมด Semantic แคช embedding ของคำค้นไว้ เปลี่ยนหน้า/ตัวกรองจึงไม่เรียก OpenAI ซ้ำ
- โหมด Keyword เรียงตาม "ตรงที่สุด" เป็นค่าเริ่มต้น (พบในชื่อเรื่อง > คำสำคัญ > ผู้แต่ง/อาจารย์ > สาขา) และช่อง "ทุกเขตข้อมูล" ค้นในบทคัดย่อด้วย
- ไฮไลต์คำค้นบนการ์ด ถ้าคำค้นอยู่แค่ในบทคัดย่อจะแสดงข้อความช่วงที่พบ
- เงื่อนไขการค้นหาและเลขหน้าอยู่ใน URL (`?q=...&field=...&mode=semantic&page=2`) แชร์ลิงก์/กดย้อนกลับได้ (ตัวกรองด้านข้างยังไม่เก็บใน URL)

### Chat AI (ถาม-ตอบกับงานวิจัย)

ในหน้าแก้ไขรายการ กด "เตรียมไฟล์สำหรับ Chat AI" แล้วเลือก PDF **ทั้งเล่ม** ระบบจะ
- แยกบทอัตโนมัติจากหัวข้อ "บทที่ N" / "CHAPTER N" และข้ามส่วนหน้า (ปก บทคัดย่อ สารบัญ) กับส่วนท้าย (บรรณานุกรม ภาคผนวก)
- ตัดหัวกระดาษ/ท้ายกระดาษที่ซ้ำทุกหน้า และต่อข้อความภาษาไทยโดยไม่แทรกช่องว่างกลางคำ
- ให้เลือกแต่ละบทว่าจะ "เก็บเต็ม", "AI สรุป" (ค่าเริ่มต้นของบทที่ 2) หรือ "ข้าม" พร้อมประมาณจำนวนชิ้นและพื้นที่

แต่ละชิ้นเก็บข้อความ ≤ 800 ตัวอักษร + embedding 512 มิติแบบ `halfvec` (ราว 3–4 KB ต่อชิ้น)

### สถิติการใช้งาน

ยอดวิว/ดาวน์โหลดบวกด้วย RPC `increment_thesis_stat` ในคำสั่งเดียว (ไม่ตกหล่นเมื่อมีคนกดพร้อมกัน และบันทึก `usage_logs` ไปพร้อมกัน)
หลังรัน migration 4 แล้ว สามารถตัดสิทธิ์ `update` ตาราง `theses` ของ role `anon` ออกได้

### OAI-PMH 2.0 — `/oai`

รองรับ 6 verbs (`Identify`, `ListMetadataFormats`, `ListSets`, `ListIdentifiers`, `ListRecords`, `GetRecord`) ด้วย metadata `oai_dc`
ทั้ง GET และ POST, หน้าละ 100 รายการพร้อม resumption token แบบ stateless, รองรับ `from`/`until` (ระดับวันและวินาที), รายการที่ถูกลบ (`deletedRecord=transient`)

- Identifier: `oai:<repositoryIdentifier>:<id>`
- Sets: `thesis`, `independent-study`, `research-report`, `conference-paper`, `doctoral`, `masters`, `bachelors`
- `dc:type` มีค่า `info:eu-repo/semantics/*` เพื่อให้ harvester (เช่น TDC, BASE, OpenAIRE) จัดประเภทได้
- ไม่เปิดเผยลิงก์ไฟล์ Google Drive ใน metadata

ทดสอบ: `https://<site>/oai?verb=Identify`

### Persistent identifier (PID)

ทุกรายการได้รหัสถาวร `NBU-IR-000123` (กำหนดโดย trigger, แก้ไขไม่ได้) และลิงก์ถาวร `/pid/NBU-IR-000123` ที่ redirect (308) ไปหน้ารายการ
ถ้ารายการถูกลบ ลิงก์ถาวรจะแสดงหน้า "ถูกถอนออก" แทน 404 — รองรับ DOI (กรอกในหน้าแก้ไข) และแสดงใน meta `citation_doi` / OAI

### Authority control — `/admin/authority`

รวมชื่อผู้แต่ง/อาจารย์ที่ปรึกษา/สาขา/คำสำคัญที่สะกดต่างกันให้เป็นรูปแบบมาตรฐาน
- ระบบจัดกลุ่มค่าที่คล้ายกัน (ตัดคำนำหน้า เช่น ดร., ผศ., นาย, Dr. แล้วเทียบด้วย Dice + Levenshtein)
- กดรวม → แก้ไขข้อมูลเดิมทั้งหมด และบันทึกเป็นกฎ เพื่อแปลงค่าอัตโนมัติตอนนำเข้า/แก้ไขในอนาคต

### ตรวจจับข้อมูลซ้ำด้วย embedding — `/admin/duplicates`

- ตอนนำเข้า (CSV / TDC) ระบบเทียบ embedding กับรายการเดิม ถ้าคล้ายเกินเกณฑ์จะตอบ `409 possible_duplicate` ให้ผู้ใช้ยืนยันก่อน (ส่ง `force: true` เพื่อบันทึกต่อ)
- หน้าสแกนทั้งคลังทีละชุด แสดงคู่ที่น่าจะซ้ำ เลือก "ไม่ซ้ำ" (จำไว้ไม่แสดงอีก) หรือลบได้
- หน้าแก้ไขรายการมีปุ่ม "ตรวจหารายการที่คล้ายกัน"

## โครงสร้างโค้ด

```
app/lib/            โค้ดฝั่งเซิร์ฟเวอร์ที่ใช้ร่วมกัน (env, supabase, openai, validation, errors, pid, ...)
app/lib/oai/        OAI-PMH (protocol, xml, dc mapping, token, handler)
app/lib/authority/  normalize / cluster (pure) และ server (DB)
app/utils/          ฟังก์ชันฝั่ง client (http, drive, pdf, ภาษาไทย)
app/admin/_components/  คอมโพเนนต์ของหน้าแอดมิน
supabase/migrations/    SQL migrations
tests/              unit tests (vitest)
proxy.ts            ตรวจ cookie แอดมิน (Next 16 เปลี่ยนชื่อจาก middleware)
```

## Scripts

```bash
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run check       # รวมทั้งสามอย่าง
npm run build
```

CI (`.github/workflows/ci.yml`) รัน lint, typecheck, test และ build ทุก push/PR

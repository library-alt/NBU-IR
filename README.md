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
| `ADMIN_SESSION_SECRET` | แนะนำ | กุญแจเซ็น cookie ของแอดมิน (ข้อความสุ่มยาว ≥ 32 ตัวอักษร) ถ้าไม่ตั้งจะสร้างจาก `ADMIN_PASSWORD` — เปลี่ยนค่านี้ = บังคับออกจากระบบทุกเครื่อง |
| `NEXT_PUBLIC_SITE_URL` | แนะนำ | URL หลักของเว็บ (ใช้ใน sitemap, PID, OAI-PMH) ค่าเริ่มต้น `https://nbu-ir.vercel.app` |
| `OAI_ADMIN_EMAIL` | – | อีเมลผู้ดูแลใน OAI-PMH `Identify` |
| `OAI_REPOSITORY_IDENTIFIER` | – | ส่วน `repositoryIdentifier` ของ OAI identifier (ค่าเริ่มต้น = hostname ของเว็บ) |
| `OAI_PAGE_SIZE` | – | จำนวนรายการต่อหน้าของ OAI-PMH (10–500, ค่าเริ่มต้น 100) — เพิ่มถ้า harvester หยุดหลังดึงไม่กี่หน้า |
| `DUPLICATE_SIMILARITY_THRESHOLD` | – | ค่า similarity ที่ถือว่าอาจซ้ำตอนนำเข้า (ค่าเริ่มต้น `0.95`) |
| `KOHA_OPAC_URL` | – | URL ของ Koha OPAC สำหรับปุ่ม "ค้นใน Koha" ตรงช่องเลขเรียกหนังสือ (ค่าเริ่มต้น `https://lib.northbkk.ac.th`; ต้องเปิด syspref `ILS-DI`) |
| `KOHA_ACCESS_KEY` | – | ไม่บังคับ: รหัส (ตัวอักษร/ตัวเลข 16–128 ตัว) ที่แนบเป็น `&nbuir_key=…` ท้ายคำค้น Koha ให้ผู้ดูแลตั้ง fail2ban `ignoreregex = nbuir_key=<รหัส>` ใน jail ที่นับการค้น OPAC (IP ของ Vercel เปลี่ยนตลอด จึงใช้ `ignoreip` ไม่ได้) |
| `SUBJECT_HEADING_API_URL` | – | URL ของระบบค้นหัวเรื่อง Smart Subject Finder สำหรับปุ่ม "ค้นหัวเรื่อง" ตรงช่องหัวเรื่อง (ค่าเริ่มต้น `https://subjectheading.vercel.app`) |
| `SUBJECT_HEADING_API_KEY` | – | ไม่บังคับ: key ที่ตั้งไว้ใน `SEARCH_API_KEYS` ของระบบหัวเรื่อง ส่งใน header `X-API-Key` เพื่อได้โควตาแยก (ไม่ตั้งก็ใช้ได้ จำกัด 60 ครั้ง/นาที) |
| `SEMANTIC_MIN_SIMILARITY` | – | ค้นแบบ Semantic: similarity ขั้นต่ำที่แสดง (ค่าเริ่มต้น `0.25`) |
| `SEMANTIC_MAX_RESULTS` | – | ค้นแบบ Semantic: จำนวนผลลัพธ์สูงสุด (ค่าเริ่มต้น `200`) |
| `HYBRID_MIN_SIMILARITY` | – | ค้นแบบผสม: similarity ขั้นต่ำของผลจากความหมายที่นำมารวม (ค่าเริ่มต้น `0.3`) |
| `HYBRID_SEMANTIC_LIMIT` | – | ค้นแบบผสม: จำนวนผลจากความหมายสูงสุดที่นำมารวม (ค่าเริ่มต้น `50`) |
| `COHERE_API_KEY` | – | ใช้ Cohere Rerank จัดลำดับผลค้นหา/ชิ้นเนื้อหาของ Chat AI (แม่นและเร็วที่สุด) |
| `RERANK_PROVIDER` | – | `cohere` / `openai` / `none` (ค่าเริ่มต้น: `cohere` ถ้ามีคีย์ ไม่งั้น `openai`) |
| `COHERE_RERANK_MODEL` | – | ค่าเริ่มต้น `rerank-v3.5` (รองรับภาษาไทย) |
| `SEARCH_RERANK` | – | `1`/`0` เปิด/ปิด rerank ผลค้นหา 30 อันดับแรก (ค่าเริ่มต้น: เปิดเมื่อใช้ Cohere) |
| `RATE_LIMIT_SALT` | – | เกลือสำหรับ hash IP ในระบบจำกัดคำขอ (ค่าเริ่มต้นใช้ `ADMIN_SESSION_SECRET`) |
| `RATE_LIMIT_DISABLED` | – | `1` = ปิดการจำกัดคำขอ (ใช้ตอนทดสอบเท่านั้น) |

> `next build` ทำงานได้แม้ไม่มี env — client ของ Supabase/OpenAI ถูกสร้างตอนใช้งานจริงเท่านั้น

### Database migrations

ไฟล์อยู่ใน `supabase/migrations/` (รันซ้ำได้ปลอดภัย) — รันตามลำดับผ่าน Supabase SQL Editor หรือ `supabase db push`

1. `20261205000001_persistent_identifier.sql` — คอลัมน์ `pid`, `doi`, `created_at`, `updated_at`, trigger กำหนด PID อัตโนมัติ และตาราง `deleted_theses` (tombstone)
2. `20261205000002_authority_control.sql` — ตาราง `authority_variants` และ RPC `authority_value_counts`, `authority_merge`
3. `20261205000003_duplicate_detection.sql` — HNSW index บน embedding, ตาราง `duplicate_dismissals`, RPC `find_similar_theses`, `find_duplicate_candidates`
4. `20261205000004_search_and_stats.sql` — trigram index (`pg_trgm`) สำหรับการค้นหา, RPC `increment_thesis_stat` (นับยอดวิว/ดาวน์โหลดแบบ atomic) และ `thesis_import_stats` (สถิติแอดมินด้วย GROUP BY)
5. `20261205000005_compact_thesis_chunks.sql` — ลดพื้นที่ข้อมูล Chat AI: ลบ ivfflat index ของ `thesis_chunks`, เปลี่ยน embedding เป็น `halfvec(512)`, เพิ่มคอลัมน์ `chapter` / `is_summary` และปรับ `hybrid_search_thesis_chunks` (ต้องใช้ pgvector ≥ 0.7)
6. `20261205000006_search_relevance.sql` — RPC `match_thesis_ids` (ค้นแบบ Semantic คืนเฉพาะ id + similarity) และ trigram index บนบทคัดย่อ
7. `20261205000007_security_quality_insights.sql` — RPC `rate_limit_hit` (จำกัดคำขอร่วมกันทุกเซิร์ฟเวอร์), ตาราง `search_logs` + RPC `log_search` / `search_suggestions` / `search_log_summary`, เพิ่ม "ประเภทการวิจัย" ใน Authority control และแปลงปีที่พิมพ์ ค.ศ. → พ.ศ. (เช่น `2020` → `2563`)
8. `20261206000008_thesis_findings.sql` — คอลัมน์ `findings` (ข้อค้นพบที่ AI สกัด), `findings_version`, `findings_stale`, `findings_updated_at` และ trigger ที่ทำเครื่องหมาย "ต้องสกัดใหม่" เมื่อแก้บทคัดย่อ/บทสรุป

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
- เงื่อนไขการค้นหาและเลขหน้าอยู่ใน URL (`?q=...&field=...&mode=hybrid&page=2`) แชร์ลิงก์/กดย้อนกลับได้ (ตัวกรองด้านข้างยังไม่เก็บใน URL)
- ตัวเลขของตัวกรองนับตามตัวกรองที่เลือกในกลุ่มอื่น (disjunctive faceting) ตัวเลือกที่ไม่เกี่ยวข้องจะหายไป

**โหมดผสม (Hybrid, ค่าเริ่มต้น)** ค้นด้วยคำค้นและความหมายพร้อมกัน แล้วรวมลำดับด้วย Reciprocal Rank Fusion
รายการที่ติดอันดับดีทั้งสองแบบจะขึ้นก่อน และยังเจองานที่ใช้คำต่างกันแต่ความหมายเดียวกัน
ใช้ได้กับช่อง "ทุกเขตข้อมูล" แบบไม่มีเงื่อนไขขั้นสูง (นอกนั้นใช้ Keyword อัตโนมัติ) ถ้า OpenAI ใช้ไม่ได้จะได้ผลคำค้นตามปกติ

**Reranker** (ตั้ง `COHERE_API_KEY`) จัดลำดับผลค้นหา 30 อันดับแรกของโหมดผสม/Semantic ใหม่ตามความเกี่ยวข้องจริง

**Autocomplete** (`GET /api/suggest?q=`) แนะนำจากคำค้นยอดนิยม (ต้องมีคนค้น ≥ 2 ครั้ง), คำสืบค้น, ชื่อเรื่อง, สาขา, อาจารย์ที่ปรึกษา และผู้แต่ง

**ประวัติคำค้น** บันทึกคำค้น 1 ครั้งต่อการกดค้นหา (ไม่เก็บ IP/ข้อมูลผู้ใช้ ลบอัตโนมัติหลัง 1 ปี) ดูสรุปที่ `/admin/search-insights`: คำค้นยอดนิยม และคำค้นที่ไม่พบผลลัพธ์

### Chat AI (ถาม-ตอบกับงานวิจัย)

ในหน้าแก้ไขรายการ กด "เตรียมไฟล์สำหรับ Chat AI" แล้วเลือก PDF **ทั้งเล่ม** ระบบจะ
- แยกบทอัตโนมัติจากหัวข้อ "บทที่ N" / "CHAPTER N" และข้ามส่วนหน้า (ปก บทคัดย่อ สารบัญ) กับส่วนท้าย (บรรณานุกรม ภาคผนวก)
- ตัดหัวกระดาษ/ท้ายกระดาษที่ซ้ำทุกหน้า และต่อข้อความภาษาไทยโดยไม่แทรกช่องว่างกลางคำ
- ให้เลือกแต่ละบทว่าจะ "เก็บเต็ม", "AI สรุป" (ค่าเริ่มต้นของบทที่ 2) หรือ "ข้าม" พร้อมประมาณจำนวนชิ้นและพื้นที่

แต่ละชิ้นเก็บข้อความ ≤ 800 ตัวอักษร + embedding 512 มิติแบบ `halfvec` (ราว 3–4 KB ต่อชิ้น)

ตอนถาม: ค้น 20 ชิ้นที่เกี่ยวข้อง → reranker เลือก 8 ชิ้นที่ตรงที่สุด → AI ตอบแบบ streaming (ทยอยแสดงทีละส่วน, NDJSON) พร้อมปุ่ม [หน้า X] เปิดดูข้อความต้นฉบับ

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

### ข้อค้นพบสำคัญ (AI) — `/admin/findings`

AI อ่านบทคัดย่อ (ไทย/อังกฤษ) และบทสรุปของแต่ละเล่ม แล้วสกัดเป็นข้อมูลโครงสร้าง (`app/lib/findings.ts`):
ประเภทหลักฐาน (ทดลอง/เชิงปริมาณ/เชิงคุณภาพ/ผสานวิธี/วิจัยและพัฒนา/บทความวิชาการ), สรุป 1-2 ประโยค, วัตถุประสงค์, ตัวแปรต้น/ตาม, ประชากร/กลุ่มตัวอย่าง (+ จำนวน), บริบท, ข้อค้นพบ 3-6 ข้อ (ทิศทาง: บวก/ลบ/ไม่พบ/ผสม/พรรณนา + ตัวเลขสถิติ) และข้อเสนอแนะ
เป็นฐานข้อมูลของการถาม-ตอบจากงานวิจัยหลายเรื่อง (แบบ Consensus) และผู้ช่วยค้นหางานวิจัยในขั้นถัดไป

- หน้าแอดมินแสดงสถานะทั้งคลัง และสกัดทีละชุด (6 เล่ม) หยุด/ทำต่อได้
- นำเข้ารายการใหม่ → สกัดอัตโนมัติเบื้องหลัง, แก้บทคัดย่อ/บทสรุป → trigger ทำเครื่องหมายแล้วสกัดใหม่อัตโนมัติ
- หน้าแก้ไขรายการมีกล่อง "ข้อค้นพบสำคัญ (AI)" ดูผลและกดสกัดใหม่ได้
- เปลี่ยนรูปแบบการสกัด → เพิ่ม `FINDINGS_VERSION` แล้วเล่มเดิมจะถูกนับเป็น "รอสกัด"
- ค่าใช้จ่ายราว 0.03 บาทต่อเล่ม (gpt-4o-mini)
- รุ่น 2: ทิศทางบวก/ลบ/ไม่พบ ใช้เฉพาะสิ่งที่งานนั้นทดสอบเอง, ข้อจำกัด/ความท้าทายเป็น "พรรณนา", ตัวเลขที่อ้างจากงานอื่นไม่นับเป็นสถิติ และบทความวิชาการ/ทบทวนวรรณกรรมทุกข้อเป็น "พรรณนา" (บังคับในโค้ด)

### ส่งออก MARC 21 ไป MATRIX (Koha) — `/admin/marc`

สร้างไฟล์ระเบียนบรรณานุกรม MARC 21 (UTF-8, `.mrc` หรือ MARCXML) ตามช่วงวันที่ที่เพิ่ม/แก้ไข เพื่อนำเข้า MATRIX ผ่าน Koha **Tools → Stage MARC records for import**
(Koha 18.11 ยังเพิ่มระเบียนผ่าน REST API ไม่ได้) — ไฟล์สร้างในเบราว์เซอร์ (`app/lib/marc.ts`) จึงส่งออกทั้งคลังได้โดยไม่ติดขีดจำกัดขนาดคำตอบ

- อิงรูปแบบที่ห้องสมุดใช้: เลขเรียก 090 ($a หมวด / $b เลขผู้แต่ง + ปี), 942 `$2 lcc $c RE`, ไม่สร้างข้อมูลตัวเล่ม (952)
- เพิ่ม 246 ชื่อภาษาอังกฤษ, 502 หมายเหตุวิทยานิพนธ์, 520 บทคัดย่อ, 653 คำสำคัญ, 700 อาจารย์ที่ปรึกษา, 856 ลิงก์ถาวร
- 035 `(NBU-IR)NBU-IR-000123` ใช้เป็น matchpoint ใน Koha (ตั้ง "Ignore incoming record" เมื่อพบรายการเดิม → นำเข้าซ้ำไม่เกิดรายการซ้ำ)

### SRU (Z39.50 ผ่าน HTTP) — `/sru`

ให้ MATRIX/Koha ค้นและดึงระเบียน MARCXML ไปลงรายการทีละเล่ม (Cataloging → New from Z39.50/SRU) — Z39.50 แบบดั้งเดิม (TCP พอร์ต 210) รันบน Vercel ไม่ได้ จึงใช้ SRU 1.1/1.2
- operation: `explain`, `searchRetrieve` (สูงสุด 50 ระเบียนต่อครั้ง) · ภาษาค้น CQL: `and` / `or` / `not`, วงเล็บ, relation `=` `all` `any` `==` `exact`
- index: `any`, `title`, `author`, `advisor`, `subject`, `abstract`, `callnumber`, `pid`, `year` (รับชื่อ `dc.*` / `bath.*` ด้วย)
- ตั้งค่าใน Koha: Administration → Z39.50/SRU servers → New SRU server — Hostname `https://nbu-ir.vercel.app`, Port `443`, Database `sru`, Syntax MARC21, Encoding utf8,
  Additional SRU options `sru=get,sru_version=1.1`, Search fields mapping: Title→`title`, Author→`author`, Subject→`subject`, Keyword→`any`, LC call number→`callnumber`, Control number→`pid`
- ทดสอบ: `https://<site>/sru?operation=searchRetrieve&version=1.1&query=title%3D%22การพัฒนา%22&maximumRecords=2`

### ความปลอดภัย

- แอดมินใช้ cookie ที่มีลายเซ็น HMAC-SHA256 + วันหมดอายุ (8 ชั่วโมง) ปลอมหรือแก้ไขไม่ได้
- `proxy.ts` ตรวจทั้งหน้า `/admin/*` และ API `/api/admin/*` และทุก route ใต้ `/api/admin` เรียก `assertAdmin` ซ้ำ (มีเทสต์บังคับ)
- จำกัดการเดารหัสผ่าน 5 ครั้ง / 15 นาที, Chat AI 20 คำถาม / 10 นาที, ค้นหาด้วย AI 40 ครั้ง / นาที ต่อ IP
- security headers (HSTS, nosniff, Referrer-Policy, ห้ามฝังหน้าแอดมินใน iframe)

### Google Scholar

หน้า `/thesis/[id]` มี meta `citation_*` (ปี ค.ศ., ผู้แต่ง 1 tag ต่อคน, สถาบัน, PDF, DOI), Dublin Core และ JSON-LD (`Thesis` / `ScholarlyArticle`)
ข้อจำกัด: Google Scholar ชอบไฟล์ PDF ที่อยู่บนโดเมนเดียวกับหน้าเว็บ — ลิงก์ Google Drive อาจไม่ถูกดึงเนื้อหาเต็ม (ส่วน metadata ยังถูกจัดทำดัชนีได้)

### Authority control — `/admin/authority`

รวมค่าที่สะกดต่างกันให้เป็นรูปแบบมาตรฐาน: สาขาวิชา, อาจารย์ที่ปรึกษา, ประเภททรัพยากร, ระดับการศึกษา และประเภทการวิจัย
- ระบบจัดกลุ่มค่าที่คล้ายกัน (ตัดคำนำหน้า เช่น ดร., ผศ., นาย, Dr. แล้วเทียบด้วย Dice + Levenshtein)
- กดรวม → แก้ไขข้อมูลเดิมทั้งหมด และบันทึกเป็นกฎ เพื่อแปลงค่าอัตโนมัติตอนนำเข้า/แก้ไขในอนาคต

### สมาชิก (เข้าสู่ระบบด้วย Google) + รายการที่ถูกใจ — `/favorites`

- ปุ่ม "เข้าสู่ระบบด้วย Google" มุมขวาบน · ปุ่มหัวใจในผลการค้นหา หน้าต่างรายละเอียด และหน้า `/thesis/[id]`
- ทำงานฝั่งเซิร์ฟเวอร์ทั้งหมดผ่าน Supabase Auth (PKCE): session อยู่ใน cookie `httpOnly` ไม่มี key/token ในเบราว์เซอร์
- ตาราง `user_favorites` มี RLS: ผู้ใช้เห็น/เพิ่ม/ลบได้เฉพาะของตัวเอง (migration `20261208000009_user_favorites.sql`)
- กันการโจมตี: ตรวจ Origin ของคำขอเปลี่ยนข้อมูล (CSRF), ปลายทางหลังล็อกอินต้องเป็น path ในเว็บเดียวกัน (open redirect), rate limit, จำกัด 1,000 รายการต่อคน

**ตั้งค่าครั้งแรก**
1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application)
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
   - OAuth consent screen: ตั้งชื่อแอป/โลโก้ และเปลี่ยนสถานะเป็น In production
2. Supabase → Authentication → Sign In / Providers → Google: เปิดใช้ แล้วใส่ Client ID / Client Secret
3. Supabase → Authentication → URL Configuration
   - Site URL: `https://nbu-ir.vercel.app`
   - Redirect URLs: `https://nbu-ir.vercel.app/auth/callback` (และ `http://localhost:3000/auth/callback` สำหรับพัฒนา)
4. รัน migration `20261208000009_user_favorites.sql`

### ส่งออกรายการอ้างอิง (BibTeX / RIS) — `/cite/[id]?format=ris|bibtex`

- หน้ารายการ → ปุ่ม "อ้างอิง" มีปุ่มดาวน์โหลด RIS (EndNote / Zotero / Mendeley) และ BibTeX (LaTeX / JabRef)
- หน้า "รายการที่ถูกใจ" ส่งออกทั้งหมด (หรือเฉพาะที่ค้นพบ) เป็นไฟล์เดียว
- ปีเป็น ค.ศ., ผู้แต่ง 1 ค่าต่อคน, อาจารย์ที่ปรึกษา (RIS `A3`), DOI ถ้ามี ไม่งั้น URL ถาวร (PID) — โค้ดอยู่ที่ `app/lib/citation.ts`
- `?inline=1` แสดงเป็นข้อความในเบราว์เซอร์แทนการดาวน์โหลด

### FAIR Signposting

หน้า `/thesis/[id]` มี `<link>` แบบมีชนิดใน `<head>` ให้เครื่องมืออัตโนมัติ (FAIR checker, OpenAIRE, Zotero) อ่านได้:
`cite-as` (DOI หรือ URL ถาวร), `type` (schema.org AboutPage + Thesis/ScholarlyArticle), `item` (ไฟล์ PDF),
`describedby` (RIS, BibTeX, Dublin Core ผ่าน OAI-PMH) — และไฟล์ `/cite/...` ส่ง header `Link: <หน้ารายการ>; rel="describes"` กลับ (`app/lib/signposting.ts`)

### การเข้าถึง (WCAG 2.1 AA)

- ตรวจด้วย axe-core ทุกหน้าหลักทั้งโหมดสว่าง/มืด (หน้าแรก, ผลค้นหา, หน้าต่างรายละเอียด, สถิติ, `/thesis/[id]`, `/favorites`, หน้าแอดมิน) — 0 ข้อผิดพลาด
- ปุ่มไอคอน/ช่องเลือกทุกตัวมีชื่อ (3 ภาษา), ความต่างสีตัวอักษร ≥ 4.5:1, `lang` ของหน้าเปลี่ยนตามภาษาที่เลือก และข้อความภาษาอังกฤษมี `lang="en"`
- ลิงก์ "ข้ามไปยังเนื้อหาหลัก" (กด Tab ครั้งแรก), เส้นโฟกัสชัดเจนเมื่อใช้แป้นพิมพ์, ชื่อเรื่องในผลค้นหาเป็นปุ่มที่กด Enter ได้
- หน้าต่างป๊อปอัปใช้ `useDialog` (`app/hooks/useDialog.ts`): `role="dialog"`, กด Esc ปิด, Tab วนในหน้าต่าง, คืนโฟกัสเมื่อปิด
- เคารพการตั้งค่า "ลดการเคลื่อนไหว" ของระบบปฏิบัติการ
- เมื่อเพิ่มหน้า/ปุ่มใหม่: ปุ่มที่มีแต่ไอคอนต้องมี `aria-label`, ข้อความสีเทาบนพื้นขาวใช้อย่างน้อย `text-slate-500` (บนพื้น `slate-100` ใช้ `slate-600`) และในโหมดมืดใช้ `dark:text-slate-400`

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

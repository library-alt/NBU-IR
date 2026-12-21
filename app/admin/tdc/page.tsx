// app/admin/tdc/page.tsx
"use client";

import { useState } from "react";
import { toLibraryTitleCase } from "../../lib/title-case";
import { TextSelect, ArrowRight, Save, Loader2, CheckCircle2, HardDrive, Link as LinkIcon, Plus, Minus, Bookmark, Users, UserCheck, Sparkles, ExternalLink, AlertTriangle } from "lucide-react";
import type { DuplicateCandidate, Thesis } from "../../types/thesis";
import { EDUCATION_LEVELS, MAJOR_FILTER_OPTIONS, RESEARCH_TYPES, RESOURCE_TYPES } from "../../constants/catalog";
import { canonicalMajor, facultyForMajor, facultyOptions, majorOptions } from "../../lib/programs";
import { usePrograms } from "../_lib/usePrograms";
import { useToast } from "../../components/ui/Toaster";
import { stripPersonTitles } from "../../lib/authority/normalize";
import { toDriveDirectDownload } from "../../utils/drive";
import { HttpError, errorMessage, fetchJson } from "../../utils/http";
import { extractPdfPages, renderPdfPageImages } from "../../utils/pdfChunker";
import { structureThesis, type PageText, type StructuredThesis } from "../../utils/thesisStructure";
import { parseDegree } from "../../lib/degree";
import { splitSubjectHeadings } from "../../lib/thesis";
import { buildIndexChunks, defaultModes, uploadIndexChunks } from "../_lib/chatIndex";
import { ComboInput } from "../_components/ComboInput";
import { KohaCallNumberLookup } from "../_components/KohaCallNumberLookup";
import { SubjectHeadingLookup } from "../_components/SubjectHeadingLookup";
import { addSubjectHeading } from "../../lib/subject-headings";
import { isEnglishOnly } from "../../lib/title";
import { PossibleDuplicates } from "../_components/PossibleDuplicates";

interface ExtractedPdf {
  title_th?: string;
  title_en?: string;
  author?: string;
  co_authors?: string[];
  advisors?: string[];
  publish_year?: string;
  education_level?: string;
  major?: string;
  resource_type?: string;
  keywords?: string;
  abstract_th?: string;
  abstract_en?: string;
  research_type?: string;
  sample_size?: string;
  instruments?: string;
  statistics?: string;
  language?: string;
  subject_headings?: string[] | string;
}

interface SummarizeResponse {
  summary: string;
  methodology?: Partial<Pick<Thesis, "research_type" | "sample_size" | "instruments" | "statistics">>;
}

interface ImportResponse {
  success: boolean;
  status: "success" | "duplicate" | "possible_duplicate";
  id?: string | number;
  pid?: string | null;
  title?: string;
  matches?: DuplicateCandidate[];
}

/** ผลการบันทึก 1 เล่ม (แสดงในกล่องยืนยัน แล้วกด ตกลง เพื่อเริ่มเล่มถัดไป) */
interface SavedResult {
  id: string | number;
  pid: string | null;
  title: string;
  chat: "none" | "done" | "failed";
  chatChunks?: number;
  chatError?: string;
}

const MAX_SUMMARY_CHARS = 100_000;
const META_PAGES = 10;

const pagesToText = (pages: PageText[]) => pages.map((p) => p.lines.join("\n")).join("\n");

/** ข้อความทั้งเล่มสำหรับ AI สรุป (ยาวเกินให้ตัดช่วงกลางเล่ม) */
function summaryText(text: string): string {
  return text.length > MAX_SUMMARY_CHARS
    ? `${text.slice(0, MAX_SUMMARY_CHARS / 2)}\n\n...[ละเว้นเนื้อหากลางเล่ม]...\n\n${text.slice(-MAX_SUMMARY_CHARS / 2)}`
    : text;
}

// ตัดตำแหน่งทางวิชาการและคำนำหน้าชื่อ (ใช้ตัวเดียวกับระบบ Authority Control)
const cleanAdvisorTitle = stripPersonTitles;

const comboClass = "w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400";

export default function TDCExtractPage() {
  const toast = useToast();
  const [rawText, setRawText] = useState("");
  const [extractedData, setExtractedData] = useState<Partial<Thesis>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isPdfExtracting, setIsPdfExtracting] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{status: 'idle'|'success'|'duplicate'|'error', msg: string}>({status: 'idle', msg: ''});
  const [possibleDuplicates, setPossibleDuplicates] = useState<DuplicateCandidate[]>([]);
  
  // จัดการผู้แต่งหลัก, ผู้แต่งร่วม และอาจารย์ที่ปรึกษา
  const [authorList, setAuthorList] = useState<string[]>(['']);
  const [coAuthorList, setCoAuthorList] = useState<string[]>([]);
  const [advisorList, setAdvisorList] = useState<string[]>([]);

  // Checkbox ไม่เผยแพร่บน TDC
  const [isNotPublishedOnTDC, setIsNotPublishedOnTDC] = useState(false);
  /** เมนูย่อยฝั่งซ้าย: อัปโหลด PDF เป็นวิธีหลัก วางข้อความ TDC เป็นทางเลือก */
  const [source, setSource] = useState<"pdf" | "tdc">("pdf");

  // PDF ที่อ่านไว้แล้ว: ใช้เตรียมข้อมูล Chat AI ต่อหลังบันทึก โดยไม่ต้องอัปโหลดซ้ำ
  const [pdfStructure, setPdfStructure] = useState<StructuredThesis | null>(null);
  const [pdfName, setPdfName] = useState("");
  const [prepareChat, setPrepareChat] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedResult | null>(null);

  const { programs } = usePrograms();
  const degreeInfo = parseDegree(extractedData.major);
  const curriculum = degreeInfo.degree ? `หลักสูตร${degreeInfo.degree}` : "";
  const hasTitle = Boolean(extractedData.title_th?.trim() || extractedData.title_en?.trim());
  const busy = isSaving || isPdfExtracting;

  /** ล้างฟอร์มทั้งหมด เพื่อเริ่มเล่มถัดไป */
  const resetAll = () => {
    setRawText("");
    setExtractedData({});
    setAuthorList([""]);
    setCoAuthorList([]);
    setAdvisorList([]);
    setIsNotPublishedOnTDC(false);
    setSaveStatus({ status: "idle", msg: "" });
    setPossibleDuplicates([]);
    setPdfStructure(null);
    setPdfName("");
    setPrepareChat(true);
    setProgress(null);
    setSaved(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ⭐️ อัปโหลด PDF ครั้งเดียว: อ่านทั้งเล่ม → AI สกัดบรรณานุกรม (10 หน้าแรก) + AI สรุปทั้งเล่ม พร้อมกัน
  //    และเก็บโครงสร้างเล่มไว้เตรียมข้อมูล Chat AI ตอนบันทึก
  const handleExtractFromPDF = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsPdfExtracting(true);
    setSaveStatus({ status: 'idle', msg: '' });
    setPossibleDuplicates([]);
    try {
      setProgress('กำลังอ่าน PDF...');
      const pages = await extractPdfPages(file, (done, total) => setProgress(`กำลังอ่าน PDF หน้า ${done}/${total}`));
      const images = await renderPdfPageImages(file, 2);
      const metaText = pagesToText(pages.slice(0, META_PAGES));
      if (!metaText.trim()) throw new Error("ไม่สามารถอ่านตัวหนังสือจากไฟล์ PDF ได้ (อาจเป็นไฟล์สแกนภาพ)");

      setProgress('AI กำลังสกัดข้อมูลบรรณานุกรมและสรุปเนื้อหาทั้งเล่ม...');
      const [metaResult, summaryResult] = await Promise.allSettled([
        fetchJson<ExtractedPdf>('/api/admin/extract-pdf', { method: 'POST', json: images.length ? { text: metaText, images } : { text: metaText } }),
        fetchJson<SummarizeResponse>('/api/admin/summarize', { method: 'POST', json: { text: summaryText(pagesToText(pages)) } }),
      ]);
      if (metaResult.status === 'rejected') throw metaResult.reason;
      const data = metaResult.value;
      const summary = summaryResult.status === 'fulfilled' ? summaryResult.value : null;
      const method = summary?.methodology ?? {};
      const headings = Array.isArray(data.subject_headings) ? data.subject_headings.join('\n') : data.subject_headings || '';
      // เล่มภาษาอังกฤษ: ไม่มีชื่อภาษาไทย (กันกรณี AI แปลชื่อมาเอง)
      const englishOnly = data.language === 'eng';

      setExtractedData(prev => ({
        ...prev,
        title_th: englishOnly ? '' : data.title_th || '',
        title_en: data.title_en || '',
        publish_year: data.publish_year || '',
        education_level: data.education_level || '',
        major: canonicalMajor(data.major, programs),
        faculty: facultyForMajor(data.major, programs) || prev.faculty || '',
        resource_type: data.resource_type || 'วิทยานิพนธ์',
        keywords: data.keywords || '',
        subject_headings: splitSubjectHeadings(headings).join('\n'),
        abstract_th: data.abstract_th || '',
        abstract_en: data.abstract_en || '',
        ai_summary: summary?.summary || prev.ai_summary || '',
        research_type: method.research_type || data.research_type || '',
        sample_size: method.sample_size || data.sample_size || '',
        instruments: method.instruments || data.instruments || '',
        statistics: method.statistics || data.statistics || '',
      }));

      if (data.author) setAuthorList([data.author]);
      if (data.co_authors && Array.isArray(data.co_authors)) setCoAuthorList(data.co_authors);
      // ตัดตำแหน่งทางวิชาการของอาจารย์ที่ปรึกษาออก
      if (data.advisors && Array.isArray(data.advisors)) {
        setAdvisorList(data.advisors.map((adv: string) => cleanAdvisorTitle(adv)));
      }

      const structure = structureThesis(pages);
      setPdfStructure(structure.sections.length > 0 ? structure : null);
      setPdfName(file.name);
      setPrepareChat(structure.sections.length > 0);

      if (summaryResult.status === 'rejected') {
        toast.error(`สกัดข้อมูลบรรณานุกรมแล้ว แต่ AI สรุปเนื้อหาไม่สำเร็จ: ${errorMessage(summaryResult.reason)}`);
      } else {
        toast.success(`AI อ่าน PDF ${pages.length} หน้าเสร็จแล้ว: สกัดข้อมูล + สรุปเนื้อหาเรียบร้อย กรุณาตรวจสอบก่อนบันทึก`);
      }
    } catch (err) {
      toast.error("สกัดข้อมูลล้มเหลว: " + errorMessage(err));
    } finally {
      setIsPdfExtracting(false);
      setProgress(null);
    }
  };

  // ระบบ Parse ข้อมูลดิบจาก TDC
  const parseTDCData = () => {
    if (!rawText.trim()) return;

    const lines = rawText.split('\n').map(l => l.trim()).filter(l => l !== '');
    
    const parsed: Partial<Thesis> = { 
      keywords: '', 
      abstract_th: '', 
      abstract_en: '', 
      drive_url: '', 
      tdc_url: '', 
      resource_type: 'วิทยานิพนธ์',
      call_number: ''
    };
    
    const keywordsList: string[] = [];
    const headingList: string[] = [];
    const abstracts: string[] = [];
    const extractedAdvisors: string[] = [];
    const extractedCoAuthors: string[] = [];
    let thesisLevel = '';
    let thesisDescipline = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const parts = line.split('\t').map(p => p.trim()).filter(p => p !== '');
      const tag = parts[0] || '';
      const val = parts.length > 1 ? parts[parts.length - 1] : '';
      const nextLine = lines[i + 1] || '';

      if (tag === 'DC.Title' || tag === 'Title') {
        parsed.title_th = val || nextLine;
      }
      else if (tag === 'DC.Title.Alternative' || tag === 'TitleAlternative') {
        parsed.title_en = val || nextLine;
      }
      else if (tag === 'DC.Creator' || tag === 'Creator' || tag.startsWith('Meta name :')) {
        let authorVal = val || nextLine;
        if (tag.startsWith('Meta name :')) {
          authorVal = tag.replace('Meta name :', '').split('Date create')[0].trim();
        }
        const cleaned = authorVal.replace(/\s+และ\s+/g, ', ').replace(/\s+and\s+/ig, ', ').replace(/,,/g, ',');
        const authors = cleaned.split(',').map(a => a.trim()).filter(Boolean);
        if (authors.length > 0) {
          setAuthorList([authors[0]]);
          if (authors.length > 1) {
            extractedCoAuthors.push(...authors.slice(1));
          }
        }
      }
      else if (tag === 'DC.Subject') {
        const subj = val || nextLine;
        if (subj && !keywordsList.includes(subj)) keywordsList.push(subj);
      }
      else if (tag === 'DC.Subject.Control') {
        let ctrlSubj = parts.length > 2 ? parts.slice(2).join(' ') : val;
        if (!ctrlSubj && nextLine && !nextLine.startsWith('DC.')) ctrlSubj = nextLine;
        if (lines[i + 1] && (lines[i + 1].startsWith('--') || lines[i + 1].startsWith('จัดการ --'))) {
          ctrlSubj += ' ' + lines[i + 1];
          i++;
        }
        ctrlSubj = ctrlSubj.replace(/\s+/g, ' ').trim();
        // หัวเรื่องควบคุม (ThaSH) → ช่องหัวเรื่อง
        if (ctrlSubj && !headingList.includes(ctrlSubj)) headingList.push(ctrlSubj);
      }
      else if (tag === 'DC.Description.Abstract' || (tag === 'DescriptionAbstract' && nextLine !== 'Publisher')) {
        const abs = val || nextLine;
        if (abs && !abstracts.includes(abs)) abstracts.push(abs);
      }
      else if (tag === 'DC.Contributor' || tag === 'Contributor') {
        const personName = val || nextLine;
        const nextLineTag = lines[i + 1] || '';
        const nextNextLine = lines[i + 2] || '';
        
        let role = '';
        if (nextLineTag.includes('DC.Contributor.Role')) {
          const roleParts = nextLineTag.split('\t').map(p => p.trim()).filter(Boolean);
          role = roleParts.length > 1 ? roleParts[roleParts.length - 1] : nextNextLine;
          i++;
        }

        if (personName && personName !== 'อาจารย์ที่ปรึกษา' && personName !== 'ผู้แต่งร่วม') {
          if (role.includes('ร่วม') || role.includes('ผู้แต่ง')) {
            if (!extractedCoAuthors.includes(personName)) extractedCoAuthors.push(personName);
          } else {
            // ตัดตำแหน่งวิชาการออก
            const cleanAdv = cleanAdvisorTitle(personName);
            if (!extractedAdvisors.includes(cleanAdv)) extractedAdvisors.push(cleanAdv);
          }
        }
      }
      else if (tag === 'DC.Date.Created' || tag === 'DateCreated') {
        parsed.publish_year = val || nextLine;
      }
      else if (tag === 'DC.Thesis.Level' || tag === 'ThesisLevel') {
        thesisLevel = val || nextLine;
      }
      else if (tag === 'DC.Thesis.Descipline' || tag === 'ThesisDescipline') {
        thesisDescipline = val || nextLine;
      }
      else if (tag === 'DC.Type' || tag.startsWith('Document type')) {
        const t = val || nextLine;
        if (t.includes('วิทยานิพนธ์')) parsed.resource_type = 'วิทยานิพนธ์';
        else if (t.includes('สารนิพนธ์')) parsed.resource_type = 'สารนิพนธ์';
        else if (t.includes('รายงานวิจัย')) parsed.resource_type = 'รายงานวิจัย';
        else if (t.includes('บทความวิจัย')) parsed.resource_type = 'บทความวิจัยการประชุมวิชาการระดับชาติมหาวิทยาลัยนอร์ทกรุงเทพ';
      }
      else if (line.includes('http://tdc.thailis.or.th') || line.includes('http://dcms.thailis.or.th')) {
        const urlMatch = line.match(/https?:\/\/[^\s]+/);
        if (urlMatch && !parsed.tdc_url) parsed.tdc_url = urlMatch[0].replace(/^http:\/\//i, 'https://');
      }
    }

    if (thesisLevel) {
      if (thesisLevel.includes('เอก')) parsed.education_level = 'ระดับปริญญาเอก';
      else if (thesisLevel.includes('โท')) parsed.education_level = 'ระดับปริญญาโท';
      else if (thesisLevel.includes('ตรี')) parsed.education_level = 'ปริญญาตรี';
      else parsed.education_level = thesisLevel;
    }

    if (thesisDescipline) {
      if (thesisDescipline === 'การจัดการ') {
        parsed.major = parsed.education_level === 'ระดับปริญญาเอก' 
          ? 'หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการจัดการ' 
          : 'หลักสูตรบริหารธุรกิจมหาบัณฑิต สาขาวิชาการจัดการ';
      } else {
        parsed.major = thesisDescipline;
      }
    }

    parsed.major = canonicalMajor(parsed.major, programs);
    parsed.faculty = facultyForMajor(parsed.major, programs) || '';
    if (keywordsList.length > 0) parsed.keywords = keywordsList.join(', ');
    if (headingList.length > 0) parsed.subject_headings = headingList.join('\n');
    if (abstracts.length > 0) parsed.abstract_th = abstracts[0];
    if (abstracts.length > 1) parsed.abstract_en = abstracts[1];

    setCoAuthorList(extractedCoAuthors);
    setAdvisorList(extractedAdvisors);
    if (isNotPublishedOnTDC) parsed.tdc_url = '';

    // เล่มภาษาอังกฤษใน TDC: DC.Title เป็นชื่ออังกฤษ → ย้ายไปช่องชื่ออังกฤษ
    if (parsed.title_th && !/[\u0E00-\u0E7F]/.test(parsed.title_th) && !parsed.title_en) {
      parsed.title_en = parsed.title_th;
      parsed.title_th = '';
    }

    setExtractedData(parsed);
    setPdfStructure(null);
    setPdfName('');
    setSaveStatus({status: 'idle', msg: ''});
    setPossibleDuplicates([]);
  };

  const handleSaveToDB = async (force = false) => {
    if (!hasTitle) {
      toast.error("กรุณากรอกชื่อเรื่องอย่างน้อย 1 ภาษา (ไทย หรือ อังกฤษ สำหรับงานภาษาอังกฤษ)");
      return;
    }

    setIsSaving(true);
    setSaveStatus({status: 'idle', msg: ''});
    setPossibleDuplicates([]);

    const allAuthors = [...authorList, ...coAuthorList].map(a => a.trim()).filter(Boolean).join(', ');
    const row = {
      'ชื่อวิทยานิพนธ์': extractedData.title_th,
      'ชื่อวิทยานิพนธ์ ภาษาอังกฤษ': extractedData.title_en,
      'ชื่อผู้จัดทำ': allAuthors,
      'ปีที่พิมพ์': extractedData.publish_year,
      'ระดับการศึกษา': extractedData.education_level,
      'สาขาวิชา': extractedData.major,
      'ประเภททรัพยากร': extractedData.resource_type || 'วิทยานิพนธ์',
      'บทคัดย่อไทย': extractedData.abstract_th,
      'บทคัดย่อภาษาอังกฤษ': extractedData.abstract_en,
      'อาจารย์ที่ปรึกษา 1': advisorList[0] || '',
      'อาจารย์ที่ปรึกษา 2': advisorList[1] || '',
      'อาจารย์ที่ปรึกษา 3': advisorList[2] || '',
      'TDC': isNotPublishedOnTDC ? '' : extractedData.tdc_url,
      'Google Drive': toDriveDirectDownload(extractedData.drive_url),
      'คำสืบค้น': extractedData.keywords,
      'เลขเรียกหนังสือ': extractedData.call_number || '',
      'ประเภทการวิจัย': extractedData.research_type || '',
      'กลุ่มตัวอย่าง': extractedData.sample_size || '',
      'เครื่องมือวิจัย': extractedData.instruments || '',
      'สถิติที่ใช้': extractedData.statistics || '',
      'คณะ': extractedData.faculty || '',
      'หัวเรื่อง': extractedData.subject_headings || '',
      'DOI': extractedData.doi || '',
      'ai_summary': extractedData.ai_summary || '',
    };

    try {
      const data = await fetchJson<ImportResponse>('/api/admin/import', { method: 'POST', json: { row, force } });
      if (data.status === 'duplicate') {
        setSaveStatus({status: 'duplicate', msg: 'มีข้อมูลนี้ในระบบแล้ว (ชื่อเรื่องและประเภทตรงกัน)'});
        return;
      }
      const result: SavedResult = {
        id: data.id ?? '',
        pid: data.pid ?? null,
        title: data.title || extractedData.title_th || extractedData.title_en || '',
        chat: 'none',
      };
      // เตรียมข้อมูล Chat AI จาก PDF ที่อ่านไว้แล้ว (ไม่ต้องอัปโหลดซ้ำ)
      if (pdfStructure && prepareChat && data.id !== undefined) {
        try {
          setProgress('กำลังเตรียมข้อมูล Chat AI...');
          const chunks = await buildIndexChunks(pdfStructure, defaultModes(pdfStructure), setProgress);
          await uploadIndexChunks(data.id, chunks, setProgress);
          result.chat = 'done';
          result.chatChunks = chunks.length;
        } catch (chatErr) {
          result.chat = 'failed';
          result.chatError = errorMessage(chatErr);
        }
      }
      setSaved(result);
    } catch (err) {
      const body = err instanceof HttpError ? (err.body as ImportResponse | null) : null;
      if (body?.status === 'possible_duplicate') {
        setPossibleDuplicates(body.matches || []);
        setSaveStatus({status: 'duplicate', msg: 'AI พบรายการที่เนื้อหาใกล้เคียงมาก กรุณาตรวจสอบก่อนบันทึก'});
      } else {
        setSaveStatus({status: 'error', msg: errorMessage(err)});
      }
    } finally {
      setIsSaving(false);
      setProgress(null);
    }
  };

  const set = <K extends keyof Thesis>(key: K, value: Thesis[K]) => setExtractedData((prev) => ({ ...prev, [key]: value }));
  const recordUrl = saved ? (saved.pid ? `/pid/${encodeURIComponent(saved.pid)}` : `/thesis/${saved.id}`) : '';

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto text-slate-800 bg-slate-100 min-h-screen flex flex-col">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-blue-700 flex items-center gap-3">
            <TextSelect className="w-8 h-8" /> คัดลอก Metadata จาก TDC / PDF
          </h1>
          <p className="text-slate-500 font-medium mt-1">อัปโหลดไฟล์ PDF ทั้งเล่มครั้งเดียว — AI สกัดบรรณานุกรม สรุปเนื้อหา และเตรียม Chat AI ให้ (หรือวางข้อความจาก TDC)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1">
        
        {/* คอลัมน์ซ้าย: เมนูย่อย 1) อัปโหลด PDF (หลัก) 2) วางข้อความ TDC */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex flex-col lg:self-start lg:sticky lg:top-6">
          <div role="tablist" aria-label="วิธีนำเข้าข้อมูล" className="flex gap-1 p-1 mb-5 bg-slate-100 rounded-2xl">
            {([
              ["pdf", "1. อัปโหลด PDF ทั้งเล่ม"],
              ["tdc", "2. วางข้อความ TDC"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={source === key}
                onClick={() => setSource(key)}
                className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-bold transition-colors ${source === key ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {source === "pdf" ? (
            <div role="tabpanel" className="flex flex-col">
              <input type="file" accept="application/pdf" id="extract-pdf-btn" onChange={handleExtractFromPDF} className="hidden" disabled={busy} />
              <label
                htmlFor="extract-pdf-btn"
                className={`${busy ? "pointer-events-none opacity-80 " : "cursor-pointer hover:border-emerald-500 hover:bg-emerald-50/60 "}min-h-[380px] flex flex-col items-center justify-center gap-4 p-8 text-center border-2 border-dashed border-emerald-300 bg-emerald-50/30 rounded-3xl transition-colors`}
              >
                <span className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md">
                  {isPdfExtracting ? <Loader2 className="w-8 h-8 animate-spin" /> : <Sparkles className="w-8 h-8 text-amber-200" />}
                </span>
                <span className="text-lg font-extrabold text-emerald-800">{isPdfExtracting ? "กำลังประมวลผล PDF..." : "เลือกไฟล์ PDF ทั้งเล่ม"}</span>
                <span className="text-sm text-slate-500 max-w-sm">AI สกัดข้อมูลบรรณานุกรม สรุปเนื้อหา และเตรียมข้อมูล Chat AI ให้ในครั้งเดียว แล้วตรวจผลทางขวาก่อนบันทึก</span>
                {!isPdfExtracting && <span className="mt-1 bg-emerald-600 text-white font-bold py-2.5 px-5 rounded-xl text-sm shadow-sm">เลือกไฟล์...</span>}
              </label>
              {progress && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700 text-center">{progress}</p>}
            </div>
          ) : (
            <div role="tabpanel" className="flex-1 flex flex-col">
              <div className="flex justify-between items-center mb-3">
                <p className="text-sm text-slate-500">คัดลอกทั้งหน้าจากเว็บ TDC มาวาง</p>
                <span className="text-xs text-slate-400">Ctrl+A & Ctrl+V</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                aria-label="ข้อความดิบจาก TDC"
                className="w-full flex-1 p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:border-blue-500 font-mono text-xs text-slate-600 resize-none min-h-[440px]"
                placeholder="วางเนื้อหาจากเว็บ TDC ที่นี่..."
              />
              <button onClick={parseTDCData} disabled={!rawText.trim()} className="w-full mt-4 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md cursor-pointer">
                วิเคราะห์และดึงข้อมูลจากข้อความ <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* คอลัมน์ขวา: ผลลัพธ์ที่ดึงได้ */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex flex-col h-full overflow-hidden">
          <h2 className="font-bold text-lg mb-4 text-slate-700">ผลลัพธ์ที่ดึงได้ (Extracted Data)</h2>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-4">
            <div><label htmlFor="tdc-title-th" className="block text-xs font-bold text-slate-500 mb-1">ชื่อเรื่อง (TH) <span className="font-normal text-slate-400">— งานภาษาอังกฤษเว้นว่างได้</span></label><input id="tdc-title-th" type="text" value={extractedData.title_th || ''} onChange={e => setExtractedData({...extractedData, title_th: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-blue-700 outline-none focus:border-blue-400" /></div>
            <div><label htmlFor="tdc-title-en" className="block text-xs font-bold text-slate-500 mb-1">ชื่อเรื่อง (EN)</label><div className="flex gap-2"><input id="tdc-title-en" type="text" value={extractedData.title_en || ''} onChange={e => setExtractedData({...extractedData, title_en: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400" /><button type="button" onClick={() => setExtractedData({...extractedData, title_en: toLibraryTitleCase(extractedData.title_en)})} title="ปรับตัวพิมพ์ตามหลักบรรณารักษ์ (คำแรกตัวใหญ่ ชื่อเฉพาะตัวใหญ่ ที่เหลือตัวเล็ก)" aria-label="ปรับตัวพิมพ์ชื่อเรื่องภาษาอังกฤษ" className="shrink-0 px-3 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700">Aa</button></div></div>
            
            {/* เลขเรียกหนังสือ + DOI */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200">
              <label htmlFor="tdc-call-number" className="block text-xs font-bold text-amber-800 mb-1 flex items-center gap-1.5"><Bookmark className="w-3.5 h-3.5" /> เลขเรียกหนังสือ (Call Number)</label>
              <div className="flex gap-2">
              <input id="tdc-call-number" type="text" value={extractedData.call_number || ''} onChange={e => setExtractedData({...extractedData, call_number: e.target.value})} className="w-full p-2 bg-white border border-amber-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-amber-400" placeholder="เช่น วพ 333.72 ว472น 2568" />
              <KohaCallNumberLookup title={extractedData.title_th || extractedData.title_en || ''} author={authorList[0] || extractedData.author || ''} onPick={(cn) => { set('call_number', cn); toast.success(`ใช้เลขเรียกหนังสือ ${cn} จาก Koha แล้ว`); }} />
              </div>
            </div>
            <div className="bg-emerald-50/60 p-3 rounded-xl border border-emerald-200">
              <label htmlFor="tdc-doi" className="block text-xs font-bold text-emerald-800 mb-1">DOI (ถ้ามี)</label>
              <input id="tdc-doi" type="text" value={extractedData.doi || ''} onChange={e => set('doi', e.target.value)} className="w-full p-2 bg-white border border-emerald-200 rounded-lg text-sm font-mono text-slate-800 outline-none focus:border-emerald-400" placeholder="เช่น 10.14456/nbu.2025.12" />
            </div>
            </div>

            {/* ผู้จัดทำหลัก */}
            <div className="bg-slate-50 p-3 border border-slate-200 rounded-xl">
              <label className="block text-xs font-bold text-slate-600 mb-2">ผู้จัดทำหลัก</label>
              {authorList.map((author, idx) => (
                <div key={idx} className="flex items-center gap-1.5 mb-1.5">
                  <input type="text" value={author} onChange={e => { const n = [...authorList]; n[idx] = e.target.value; setAuthorList(n); }} className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400" placeholder="ชื่อ - นามสกุล ผู้จัดทำหลัก" />
                </div>
              ))}
            </div>

            {/* ผู้แต่งร่วม */}
            <div className="bg-blue-50/50 p-3 border border-blue-200 rounded-xl space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-blue-800 flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> ผู้แต่งร่วม (Co-Authors)</label>
                <button type="button" onClick={() => setCoAuthorList([...coAuthorList, ''])} className="text-xs font-bold text-blue-600 bg-white border border-blue-200 hover:bg-blue-50 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors">
                  <Plus className="w-3 h-3" /> เพิ่มผู้แต่งร่วม
                </button>
              </div>
              {coAuthorList.length === 0 ? (
                <p className="text-xs text-slate-400 italic">ไม่มีข้อมูลผู้แต่งร่วม (สามารถกดปุ่มเพิ่มได้)</p>
              ) : (
                coAuthorList.map((coAuthor, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <div className="bg-white border border-blue-200 text-blue-500 font-bold px-2.5 py-2 rounded-lg text-xs">{idx + 1}</div>
                    <input type="text" value={coAuthor} onChange={e => { const n = [...coAuthorList]; n[idx] = e.target.value; setCoAuthorList(n); }} className="w-full p-2 bg-white border border-blue-200 rounded-lg text-sm outline-none focus:border-blue-400" placeholder="ชื่อ - นามสกุล ผู้แต่งร่วม" />
                    <button type="button" onClick={() => { const n = [...coAuthorList]; n.splice(idx, 1); setCoAuthorList(n); }} className="p-2 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Minus className="w-4 h-4" /></button>
                  </div>
                ))
              )}
            </div>

            {/* ⭐️ อาจารย์ที่ปรึกษา (ตัดตำแหน่งวิชาการออกแล้ว) */}
            <div className="bg-indigo-50/50 p-3 border border-indigo-200 rounded-xl space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" /> อาจารย์ที่ปรึกษา (ไม่มีคำนำหน้าและตำแหน่งวิชาการ)
                </label>
                <button type="button" onClick={() => setAdvisorList([...advisorList, ''])} className="text-xs font-bold text-indigo-600 bg-white border border-indigo-200 hover:bg-indigo-50 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors">
                  <Plus className="w-3 h-3" /> เพิ่มที่ปรึกษา
                </button>
              </div>
              {advisorList.length === 0 ? (
                <p className="text-xs text-slate-400 italic">ไม่มีข้อมูลที่ปรึกษา (สามารถกดปุ่มเพิ่มได้)</p>
              ) : (
                advisorList.map((adv, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <div className="bg-white border border-indigo-200 text-indigo-500 font-bold px-2.5 py-2 rounded-lg text-xs">ที่ปรึกษา {idx + 1}</div>
                    <input 
                      type="text" 
                      value={adv} 
                      onChange={e => { 
                        const n = [...advisorList]; 
                        n[idx] = cleanAdvisorTitle(e.target.value); 
                        setAdvisorList(n); 
                      }} 
                      className="w-full p-2 bg-white border border-indigo-200 rounded-lg text-sm outline-none focus:border-indigo-400" 
                      placeholder="เช่น พงษ์ศักดิ์ เพชรสถิตย์" 
                    />
                    <button type="button" onClick={() => { const n = [...advisorList]; n.splice(idx, 1); setAdvisorList(n); }} className="p-2 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Minus className="w-4 h-4" /></button>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">ปีที่พิมพ์</label>
                <input type="text" value={extractedData.publish_year || ''} onChange={e => setExtractedData({...extractedData, publish_year: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400" placeholder="เช่น 2568" />
              </div>
              <div className="relative">
                <label className="block text-xs font-bold text-slate-400 mb-1">ระดับการศึกษา</label>
                <ComboInput value={extractedData.education_level || ''} onChange={v => setExtractedData({...extractedData, education_level: v})} options={EDUCATION_LEVELS} placeholder="เลือก/พิมพ์" inputClassName={comboClass} />
              </div>
              <div className="relative">
                <label className="block text-xs font-bold text-slate-400 mb-1">หลักสูตร / สาขาวิชา</label>
                <ComboInput value={extractedData.major || ''} onChange={v => setExtractedData(prev => ({...prev, major: v, faculty: facultyForMajor(v, programs) || prev.faculty}))} options={majorOptions(programs, MAJOR_FILTER_OPTIONS.filter((m) => !m.startsWith("หลักสูตร")))} placeholder="เลือก/พิมพ์" inputClassName={comboClass} listClassName="w-[280px]" />
              </div>
              <div className="relative">
                <label className="block text-xs font-bold text-slate-400 mb-1">ประเภททรัพยากร</label>
                <ComboInput value={extractedData.resource_type || ''} onChange={v => setExtractedData({...extractedData, resource_type: v})} options={RESOURCE_TYPES} placeholder="เลือก/พิมพ์" inputClassName={comboClass} listClassName="right-0 w-[280px]" />
              </div>
            </div>

            {/* คณะ / หลักสูตร / ปริญญา / สาขา (เหมือนฟอร์มแก้ไข) */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div><label htmlFor="tdc-faculty" className="block text-xs font-bold text-slate-500 mb-1">คณะ (Faculty)</label><div className="relative"><ComboInput id="tdc-faculty" value={extractedData.faculty || ''} onChange={v => set('faculty', v)} options={facultyOptions(programs)} inputClassName={comboClass} placeholder="เติมอัตโนมัติจากหลักสูตร" /></div></div>
                <div><span className="block text-xs font-bold text-slate-500 mb-1">หลักสูตร (Curriculum)</span><p className="p-2.5 border border-slate-200 rounded-lg bg-white text-sm text-slate-700 min-h-[42px]">{curriculum || <span className="text-slate-500">— เลือกในช่อง “หลักสูตร / สาขาวิชา” —</span>}</p></div>
              </div>
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-3 text-xs">
                <div className="flex gap-1.5"><dt className="font-bold text-slate-600">ชื่อปริญญา:</dt><dd className="text-slate-800">{degreeInfo.degree || "-"}</dd></div>
                <div className="flex gap-1.5"><dt className="font-bold text-slate-600">สาขาวิชา:</dt><dd className="text-slate-800">{degreeInfo.discipline || "-"}</dd></div>
              </dl>
            </div>

            {/* โซนลิงก์ TDC + Checkbox */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5"><LinkIcon className="w-3.5 h-3.5"/> ลิงก์เอกสาร TDC</label>
                <label className="flex items-center gap-2 cursor-pointer bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 hover:bg-amber-100 transition-colors">
                  <input type="checkbox" checked={isNotPublishedOnTDC} onChange={(e) => { setIsNotPublishedOnTDC(e.target.checked); if (e.target.checked) setExtractedData(prev => ({ ...prev, tdc_url: '' })); }} className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer" />
                  <span className="text-xs font-bold text-amber-800">ไม่ได้เผยแพร่ที่เว็บ Thai Digital Collection</span>
                </label>
              </div>
              <input type="text" value={isNotPublishedOnTDC ? 'ไม่ได้เผยแพร่บน TDC' : (extractedData.tdc_url || '')} onChange={e => setExtractedData({...extractedData, tdc_url: e.target.value})} disabled={isNotPublishedOnTDC} className={`w-full p-2.5 rounded-lg text-sm outline-none transition-colors border ${isNotPublishedOnTDC ? 'bg-slate-200/60 text-slate-400 border-slate-300 italic cursor-not-allowed' : 'bg-white border-slate-200 text-blue-600 focus:border-blue-400'}`} placeholder="https://tdc.thailis.or.th/..." />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1 flex items-center gap-1"><HardDrive className="w-3 h-3"/> Google Drive URL</label>
              <input type="text" value={extractedData.drive_url || ''} onChange={e => setExtractedData({...extractedData, drive_url: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-emerald-600 outline-none focus:border-emerald-400" placeholder="วางลิงก์ Google Drive" />
            </div>

            <div>
              <div className="flex items-end justify-between gap-2 mb-1">
                <label htmlFor="tdc-subject-headings" className="block text-xs font-bold text-slate-500">หัวเรื่อง (Subject Heading)</label>
                <SubjectHeadingLookup value={extractedData.subject_headings} keywords={extractedData.keywords} title={extractedData.title_th || extractedData.title_en} preferEnglish={isEnglishOnly(extractedData)} onAdd={(h) => { setExtractedData((prev) => ({ ...prev, subject_headings: addSubjectHeading(prev.subject_headings, h) })); toast.success(`เพิ่มหัวเรื่อง "${h}" แล้ว`); }} />
              </div>
              <textarea id="tdc-subject-headings" value={extractedData.subject_headings || ''} onChange={e => set('subject_headings', e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400 h-20" placeholder={"บรรทัดละ 1 หัวเรื่อง เช่น\nการจัดการ -- วิจัย\n(เล่มภาษาอังกฤษ: Management -- Research)"} />
              <p className="mt-1 text-xs text-slate-500">เล่มภาษาไทยใช้หัวเรื่องภาษาไทย เล่มภาษาอังกฤษใช้หัวเรื่องภาษาอังกฤษตามเล่ม · ส่งออก MARC 650</p>
            </div>
            <div><label className="block text-xs font-bold text-slate-400 mb-1">คำสืบค้น (Keywords)</label><textarea value={extractedData.keywords || ''} onChange={e => setExtractedData({...extractedData, keywords: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400 h-20" /></div>
            <div><label className="block text-xs font-bold text-slate-400 mb-1">บทคัดย่อ (TH)</label><textarea value={extractedData.abstract_th || ''} onChange={e => setExtractedData({...extractedData, abstract_th: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400 h-24" /></div>
            {/* ระเบียบวิธีวิจัย (AI สกัดจากบทคัดย่อ) — ใช้เป็นตัวกรองในหน้าค้นหา */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-purple-50/50 border border-purple-100 rounded-xl">
              <div className="relative">
                <label className="block text-xs font-bold text-slate-400 mb-1">ประเภทการวิจัย</label>
                <ComboInput value={extractedData.research_type || ''} onChange={v => setExtractedData({...extractedData, research_type: v})} options={RESEARCH_TYPES} placeholder="เลือก/พิมพ์" inputClassName={comboClass} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">กลุ่มตัวอย่าง</label>
                <input type="text" value={extractedData.sample_size || ''} onChange={e => setExtractedData({...extractedData, sample_size: e.target.value})} className={comboClass} placeholder="เช่น ผู้บริโภค จำนวน 384 คน" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">เครื่องมือวิจัย</label>
                <input type="text" value={extractedData.instruments || ''} onChange={e => setExtractedData({...extractedData, instruments: e.target.value})} className={comboClass} placeholder="เช่น แบบสอบถาม, แบบสัมภาษณ์" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">สถิติที่ใช้</label>
                <input type="text" value={extractedData.statistics || ''} onChange={e => setExtractedData({...extractedData, statistics: e.target.value})} className={comboClass} placeholder="เช่น ร้อยละ, ค่าเฉลี่ย, t-test" />
              </div>
            </div>
            <div><label className="block text-xs font-bold text-slate-400 mb-1">บทคัดย่อ (EN)</label><textarea value={extractedData.abstract_en || ''} onChange={e => setExtractedData({...extractedData, abstract_en: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400 h-24" /></div>

            {/* AI สรุปเนื้อหา + Chat AI (ได้จากการอัปโหลด PDF ครั้งเดียวด้านบน) */}
            <div className="p-3 border-2 border-indigo-100 bg-indigo-50/50 rounded-xl space-y-2">
              <label htmlFor="tdc-ai-summary" className="block text-xs font-bold text-indigo-800">✨ AI สรุปเนื้อหา (AI Summary)</label>
              <textarea id="tdc-ai-summary" value={extractedData.ai_summary || ''} onChange={e => set('ai_summary', e.target.value)} className="w-full p-3 border border-indigo-200 rounded-lg outline-none focus:border-indigo-500 min-h-[140px] text-sm leading-relaxed bg-white" placeholder="อัปโหลด PDF ทั้งเล่มด้วยปุ่มสีเขียวด้านบน AI จะสรุปเนื้อหามาไว้ที่นี่อัตโนมัติ" />
              {pdfStructure ? (
                <label className="flex items-start gap-2 text-xs text-indigo-900 cursor-pointer">
                  <input type="checkbox" checked={prepareChat} onChange={e => setPrepareChat(e.target.checked)} className="mt-0.5 w-4 h-4 rounded" />
                  <span>⚡ เตรียมข้อมูล Chat AI จากไฟล์ <b>{pdfName}</b> ต่อทันทีหลังบันทึก ({pdfStructure.sections.length} ส่วน — ข้ามปก บรรณานุกรม และภาคผนวกอัตโนมัติ)</span>
                </label>
              ) : (
                <p className="text-xs text-slate-500">ยังไม่ได้อัปโหลด PDF — ถ้าอัปโหลด ระบบจะเตรียม Chat AI ให้ตอนบันทึกด้วย</p>
              )}
            </div>

          </div>

          <div className="pt-4 border-t border-slate-100 mt-4">
             {saveStatus.status !== 'idle' && (
               <div className={`p-3 rounded-xl mb-4 text-sm font-bold flex items-center gap-2 ${saveStatus.status === 'success' ? 'bg-emerald-50 text-emerald-600' : saveStatus.status === 'duplicate' ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600'}`}>
                  {saveStatus.status === 'success' && <CheckCircle2 className="w-5 h-5" />}
                  {saveStatus.msg}
               </div>
             )}
             {possibleDuplicates.length > 0 && (
               <div className="mb-4 space-y-2">
                 <PossibleDuplicates matches={possibleDuplicates} />
                 <button onClick={() => handleSaveToDB(true)} disabled={isSaving} className="w-full text-sm font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 py-2.5 rounded-xl disabled:opacity-50">
                   ตรวจสอบแล้ว ไม่ใช่ข้อมูลซ้ำ — บันทึกต่อ
                 </button>
               </div>
             )}
             <button onClick={() => handleSaveToDB()} disabled={!hasTitle || busy} className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md cursor-pointer">
                {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} 
                {isSaving ? (progress || 'กำลังบันทึกลงฐานข้อมูล...') : 'บันทึกลงฐานข้อมูล (Save to Database)'}
              </button>
          </div>
        </div>
      </div>

      {/* กล่องแจ้งผลการบันทึก: กด ตกลง เพื่อล้างฟอร์มและทำเล่มถัดไป */}
      {saved && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-labelledby="saved-title" aria-describedby="saved-desc" className="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 shrink-0" />
              <div>
                <h2 id="saved-title" className="text-xl font-extrabold text-emerald-700">ดำเนินการเสร็จเรียบร้อยแล้ว</h2>
                <p id="saved-desc" className="text-sm text-slate-600">บันทึกข้อมูลและสร้าง AI Embedding สำเร็จ</p>
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-sm">
              <p className="font-bold text-blue-700">{saved.title}</p>
              {saved.pid && <p className="font-mono text-xs text-slate-500">{saved.pid}</p>}
              <a href={recordUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-bold break-all">
                {recordUrl} <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
              {extractedData.ai_summary ? <p className="text-xs text-emerald-700">✓ บันทึก AI สรุปเนื้อหาแล้ว</p> : null}
              {saved.chat === 'done' && <p className="text-xs text-emerald-700">✓ เตรียมข้อมูล Chat AI แล้ว ({saved.chatChunks} ส่วน)</p>}
              {saved.chat === 'failed' && (
                <p className="text-xs text-amber-700 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> เตรียม Chat AI ไม่สำเร็จ: {saved.chatError} — เปิดแก้ไขเล่มนี้ในหน้าจัดการข้อมูลเพื่อทำใหม่ได้</p>
              )}
            </div>
            <button type="button" autoFocus onClick={resetAll} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl">
              ตกลง (ล้างข้อมูล เริ่มเล่มถัดไป)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
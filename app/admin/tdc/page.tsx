// app/admin/tdc/page.tsx
"use client";

import { useState } from "react";
import { toLibraryTitleCase } from "../../lib/title-case";
import { TextSelect, ArrowRight, Save, Loader2, CheckCircle2, HardDrive, Link as LinkIcon, Plus, Minus, Bookmark, Users, UserCheck, Sparkles } from "lucide-react";
import type { DuplicateCandidate, Thesis } from "../../types/thesis";
import { EDUCATION_LEVELS, MAJOR_OPTIONS, RESEARCH_TYPES, RESOURCE_TYPES } from "../../constants/catalog";
import { useToast } from "../../components/ui/Toaster";
import { stripPersonTitles } from "../../lib/authority/normalize";
import { toDriveDirectDownload } from "../../utils/drive";
import { HttpError, errorMessage, fetchJson } from "../../utils/http";
import { extractPdfText } from "../../utils/pdfChunker";
import { ComboInput } from "../_components/ComboInput";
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
}

interface ImportResponse {
  success: boolean;
  status: "success" | "duplicate" | "possible_duplicate";
  matches?: DuplicateCandidate[];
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

  // ⭐️ อัปโหลด PDF เพื่อสกัดข้อมูล 10 หน้าแรกอัตโนมัติ
  const handleExtractFromPDF = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsPdfExtracting(true);
    try {
      const extractedText = await extractPdfText(file, 10);
      if (!extractedText.trim()) throw new Error("ไม่สามารถอ่านตัวหนังสือจากไฟล์ PDF ได้");

      const data = await fetchJson<ExtractedPdf>('/api/admin/extract-pdf', { method: 'POST', json: { text: extractedText } });

      setExtractedData(prev => ({
        ...prev,
        title_th: data.title_th || '',
        title_en: data.title_en || '',
        publish_year: data.publish_year || '',
        education_level: data.education_level || '',
        major: data.major || '',
        resource_type: data.resource_type || 'วิทยานิพนธ์',
        keywords: data.keywords || '',
        abstract_th: data.abstract_th || '',
        abstract_en: data.abstract_en || '',
        research_type: data.research_type || '',
        sample_size: data.sample_size || '',
        instruments: data.instruments || '',
        statistics: data.statistics || '',
      }));

      if (data.author) setAuthorList([data.author]);
      if (data.co_authors && Array.isArray(data.co_authors)) setCoAuthorList(data.co_authors);
      
      // ตัดตำแหน่งทางวิชาการของอาจารย์ที่ปรึกษาออก
      if (data.advisors && Array.isArray(data.advisors)) {
        setAdvisorList(data.advisors.map((adv: string) => cleanAdvisorTitle(adv)));
      }

      toast.success("AI สกัดข้อมูลจาก 10 หน้าแรกสำเร็จ กรุณาตรวจสอบก่อนบันทึก");
    } catch (err) {
      toast.error("สกัดข้อมูลล้มเหลว: " + errorMessage(err));
    } finally {
      setIsPdfExtracting(false);
      e.target.value = '';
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
        if (ctrlSubj && !keywordsList.includes(ctrlSubj)) keywordsList.push(ctrlSubj);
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

    if (keywordsList.length > 0) parsed.keywords = keywordsList.join(', ');
    if (abstracts.length > 0) parsed.abstract_th = abstracts[0];
    if (abstracts.length > 1) parsed.abstract_en = abstracts[1];

    setCoAuthorList(extractedCoAuthors);
    setAdvisorList(extractedAdvisors);
    if (isNotPublishedOnTDC) parsed.tdc_url = '';

    setExtractedData(parsed);
    setSaveStatus({status: 'idle', msg: ''});
    setPossibleDuplicates([]);
  };

  const handleSaveToDB = async (force = false) => {
    if (!extractedData.title_th) {
      toast.error("ไม่พบชื่อเรื่องวิทยานิพนธ์ กรุณาตรวจสอบข้อมูล");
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
    };

    try {
      const data = await fetchJson<ImportResponse>('/api/admin/import', { method: 'POST', json: { row, force } });
      if (data.status === 'duplicate') setSaveStatus({status: 'duplicate', msg: 'มีข้อมูลนี้ในระบบแล้ว (ชื่อเรื่องและประเภทตรงกัน)'});
      else setSaveStatus({status: 'success', msg: 'บันทึกข้อมูลและสร้าง AI Embedding สำเร็จแล้ว!'});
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
    }
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto text-slate-800 bg-slate-100 min-h-screen flex flex-col">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-blue-700 flex items-center gap-3">
            <TextSelect className="w-8 h-8" /> คัดลอก Metadata จาก TDC / PDF
          </h1>
          <p className="text-slate-500 font-medium mt-1">คัดลอกข้อความ TDC หรืออัปโหลดไฟล์ PDF 10 หน้าแรก ระบบจะสกัดข้อมูลให้ครบถ้วนในที่เดียว</p>
        </div>

        {/* ปุ่มอัปโหลด PDF สกัด 10 หน้าแรก */}
        <div>
          <input type="file" accept="application/pdf" id="extract-pdf-btn" onChange={handleExtractFromPDF} className="hidden" />
          <label htmlFor="extract-pdf-btn" className="cursor-pointer bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold py-3 px-5 rounded-2xl flex items-center gap-2 transition-all shadow-md hover:scale-105 active:scale-95 text-sm">
            {isPdfExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
            <span>{isPdfExtracting ? 'กำลังอ่าน 10 หน้าแรก...' : '⚡ อัปโหลด PDF สกัดข้อมูลอัตโนมัติ (10 หน้าแรก)'}</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1">
        
        {/* คอลัมน์ซ้าย: วางข้อความดิบ TDC */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex flex-col">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-lg text-slate-700">1. วางข้อความดิบ (TDC Raw Text)</h2>
            <span className="text-xs text-slate-400">Ctrl+A & Ctrl+V</span>
          </div>
          <textarea 
            value={rawText} 
            onChange={(e) => setRawText(e.target.value)} 
            className="w-full flex-1 p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:border-blue-500 font-mono text-xs text-slate-600 resize-none min-h-[500px]" 
            placeholder="วางเนื้อหาจากเว็บ TDC ที่นี่ หรือกดปุ่มสีเขียวด้านบนเพื่อสกัดจาก PDF..." 
          />
          <button onClick={parseTDCData} disabled={!rawText.trim()} className="w-full mt-4 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md cursor-pointer">
            วิเคราะห์และดึงข้อมูลจากข้อความ <ArrowRight className="w-5 h-5" />
          </button>
        </div>

        {/* คอลัมน์ขวา: ผลลัพธ์ที่ดึงได้ */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex flex-col h-full overflow-hidden">
          <h2 className="font-bold text-lg mb-4 text-slate-700">2. ผลลัพธ์ที่ดึงได้ (Extracted Data)</h2>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-4">
            <div><label className="block text-xs font-bold text-slate-400 mb-1">ชื่อเรื่อง (TH)</label><input type="text" value={extractedData.title_th || ''} onChange={e => setExtractedData({...extractedData, title_th: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-blue-700 outline-none focus:border-blue-400" /></div>
            <div><label htmlFor="tdc-title-en" className="block text-xs font-bold text-slate-500 mb-1">ชื่อเรื่อง (EN)</label><div className="flex gap-2"><input id="tdc-title-en" type="text" value={extractedData.title_en || ''} onChange={e => setExtractedData({...extractedData, title_en: e.target.value})} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400" /><button type="button" onClick={() => setExtractedData({...extractedData, title_en: toLibraryTitleCase(extractedData.title_en)})} title="ปรับตัวพิมพ์ตามหลักบรรณารักษ์ (คำแรกตัวใหญ่ ชื่อเฉพาะตัวใหญ่ ที่เหลือตัวเล็ก)" aria-label="ปรับตัวพิมพ์ชื่อเรื่องภาษาอังกฤษ" className="shrink-0 px-3 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700">Aa</button></div></div>
            
            {/* เลขเรียกหนังสือ */}
            <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200">
              <label className="block text-xs font-bold text-amber-800 mb-1 flex items-center gap-1.5"><Bookmark className="w-3.5 h-3.5" /> เลขเรียกหนังสือ (Call Number)</label>
              <input type="text" value={extractedData.call_number || ''} onChange={e => setExtractedData({...extractedData, call_number: e.target.value})} className="w-full p-2 bg-white border border-amber-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-amber-400" placeholder="เช่น วพ 333.72 ว472น 2568" />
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
                <label className="block text-xs font-bold text-slate-400 mb-1">สาขาวิชา</label>
                <ComboInput value={extractedData.major || ''} onChange={v => setExtractedData({...extractedData, major: v})} options={MAJOR_OPTIONS} placeholder="เลือก/พิมพ์" inputClassName={comboClass} listClassName="w-[280px]" />
              </div>
              <div className="relative">
                <label className="block text-xs font-bold text-slate-400 mb-1">ประเภททรัพยากร</label>
                <ComboInput value={extractedData.resource_type || ''} onChange={v => setExtractedData({...extractedData, resource_type: v})} options={RESOURCE_TYPES} placeholder="เลือก/พิมพ์" inputClassName={comboClass} listClassName="right-0 w-[280px]" />
              </div>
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
             <button onClick={() => handleSaveToDB()} disabled={!extractedData.title_th || isSaving || isPdfExtracting} className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md cursor-pointer">
                {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} 
                {isSaving ? 'กำลังบันทึกลงฐานข้อมูล...' : 'บันทึกลงฐานข้อมูล (Save to Database)'}
              </button>
          </div>
        </div>
      </div>
    </div>
  );
}
// app/utils/drive.ts
// แปลงลิงก์ Google Drive แบบต่างๆ

/** ลิงก์สำหรับดาวน์โหลดไฟล์โดยตรง */
export function toDriveDirectDownload(url: string | null | undefined): string {
  if (!url) return '';
  const matchOpen = url.match(/\/open\?id=([a-zA-Z0-9-_]+)/);
  if (matchOpen?.[1]) return `https://drive.google.com/uc?export=download&id=${matchOpen[1]}`;
  const matchFile = url.match(/\/file\/d\/([a-zA-Z0-9-_]+)\//);
  if (matchFile?.[1]) return `https://drive.google.com/uc?export=download&id=${matchFile[1]}`;
  return url;
}

/** ลิงก์สำหรับเปิดดูตัวอย่าง */
export function toDrivePreview(url: string | null | undefined): string {
  return url ? url.replace(/\/view(\?usp=sharing)?$/, '/preview') : '';
}

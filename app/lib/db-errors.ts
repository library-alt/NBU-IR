// app/lib/db-errors.ts
// ตรวจรหัสข้อผิดพลาดของ Postgres / PostgREST ที่บอกว่ายังไม่ได้รัน migration

type DbError = { code?: string | null } | null | undefined;

/** ไม่พบฟังก์ชัน RPC (ยังไม่ได้สร้าง หรือ schema cache ยังไม่อัปเดต) */
export function isMissingFunction(error: DbError): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

/** ข้อมูลซ้ำกับ unique / primary key ที่มีอยู่แล้ว */
export function isUniqueViolation(error: DbError): boolean {
  return error?.code === '23505';
}

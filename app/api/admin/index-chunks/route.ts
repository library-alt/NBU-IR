// app/api/admin/index-chunks/route.ts
// เตรียมข้อมูลสำหรับ Chat AI: แบ่งเนื้อหา PDF เป็นชิ้น → สร้าง embedding → บันทึกลง thesis_chunks
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { AppError, handleRouteError, readJson } from '../../../lib/errors';
import { CHUNK_EMBEDDING_DIMENSIONS, embedTexts } from '../../../lib/openai';
import { getAdminSupabase } from '../../../lib/supabase';
import { idSchema, indexChunksRequestSchema } from '../../../lib/validation';

/** ลบชิ้นเนื้อหาเดิมของเล่มนี้ (ก่อนสร้างใหม่) */
export async function DELETE(req: Request) {
  try {
    assertAdmin(req);
    const thesisId = idSchema.parse(new URL(req.url).searchParams.get('thesisId'));
    const supabase = getAdminSupabase();
    const { error } = await supabase.from('thesis_chunks').delete().eq('thesis_id', thesisId);
    if (error) throw error;
    await supabase.from('theses').update({ has_chat: false }).eq('id', thesisId);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/index-chunks:delete');
  }
}

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { thesisId, chunks, startIndex } = indexChunksRequestSchema.parse(await readJson(req));
    const embeddings = await embedTexts(chunks.map((c) => c.content), CHUNK_EMBEDDING_DIMENSIONS);

    const supabase = getAdminSupabase();
    const { error } = await supabase.from('thesis_chunks').insert(
      chunks.map((chunk, index) => ({
        thesis_id: thesisId,
        page_number: chunk.pageNumber,
        chunk_index: startIndex + index,
        content: chunk.content,
        // ส่งเป็นข้อความ "[...]" ให้ฐานข้อมูลแปลงเป็น vector/halfvec เอง
        embedding: JSON.stringify(embeddings[index]),
        chapter: chunk.chapter ?? null,
        is_summary: chunk.isSummary ?? false,
      })),
    );
    if (error) {
      if (error.code === 'PGRST204' || error.code === '42703') {
        throw new AppError(500, 'ฐานข้อมูลยังไม่มีคอลัมน์ chapter / is_summary — กรุณารัน migration 20261205000005');
      }
      throw error;
    }

    await supabase.from('theses').update({ has_chat: true }).eq('id', thesisId);
    return NextResponse.json({ success: true, count: chunks.length });
  } catch (err) {
    return handleRouteError(err, 'admin/index-chunks');
  }
}

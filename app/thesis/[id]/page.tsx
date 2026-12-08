// app/thesis/[id]/page.tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSiteUrl } from '../../lib/env';
import { getPid, persistentUrl } from '../../lib/pid';
import { buildJsonLd, buildScholarMeta, INSTITUTION_TH, jsonLdString } from '../../lib/scholar';
import { splitKeywords, splitPeople } from '../../lib/thesis';
import { getThesis } from '../../lib/thesis-repo';
import { landingPageLinks } from '../../lib/signposting';
import { getRepositoryId } from '../../lib/oai/handler';
import ThesisDetailClient from './ThesisDetailClient';

interface Props {
  params: Promise<{ id: string }>;
}

// SEO + Google Scholar (Highwire Press) + Dublin Core meta tags (ดู lib/scholar.ts)
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const thesis = await getThesis(id);
  if (!thesis) return { title: 'ไม่พบข้อมูลวิทยานิพนธ์' };

  const siteUrl = getSiteUrl();
  const title = thesis.title_th || thesis.title_en || `วิทยานิพนธ์ ${INSTITUTION_TH}`;
  const description = thesis.abstract_th
    ? thesis.abstract_th.slice(0, 160) + '...'
    : `วิทยานิพนธ์/งานวิจัย โดย ${thesis.author || INSTITUTION_TH}`;
  const keywords = splitKeywords(thesis.keywords);

  return {
    title: `${title} | คลังปัญญามหาวิทยาลัยนอร์ทกรุงเทพ`,
    description,
    keywords: keywords.length > 0 ? keywords : undefined,
    alternates: { canonical: `${siteUrl}/thesis/${thesis.id}` },
    openGraph: { title, description, type: 'article', siteName: 'NBU Institutional Repository', authors: splitPeople(thesis.author) },
    other: buildScholarMeta(thesis, siteUrl),
  };
}

export default async function ThesisPage({ params }: Props) {
  const { id } = await params;
  const thesis = await getThesis(id);
  if (!thesis) notFound();
  const siteUrl = getSiteUrl();
  const signposts = landingPageLinks(thesis, siteUrl, getRepositoryId());

  return (
    <>
      {/* FAIR Signposting (React วาง <link> ไว้ใน <head> ให้เอง) */}
      {signposts.map((l) => <link key={`${l.rel}:${l.href}`} rel={l.rel} href={l.href} type={l.type} />)}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(buildJsonLd(thesis, siteUrl)) }} />
      <ThesisDetailClient thesis={thesis} pid={getPid(thesis)} persistentLink={persistentUrl(siteUrl, thesis)} />
    </>
  );
}

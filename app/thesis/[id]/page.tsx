// app/thesis/[id]/page.tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSiteUrl } from '../../lib/env';
import { doiUrl, getPid, persistentUrl } from '../../lib/pid';
import { getThesis } from '../../lib/thesis-repo';
import ThesisDetailClient from './ThesisDetailClient';

interface Props {
  params: Promise<{ id: string }>;
}

const INSTITUTION = 'มหาวิทยาลัยนอร์ทกรุงเทพ';

// SEO + Google Scholar (Highwire Press) + Dublin Core meta tags
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const thesis = await getThesis(id);
  if (!thesis) return { title: 'ไม่พบข้อมูลวิทยานิพนธ์' };

  const siteUrl = getSiteUrl();
  const title = thesis.title_th || thesis.title_en || 'วิทยานิพนธ์ มหาวิทยาลัยนอร์ทกรุงเทพ';
  const description = thesis.abstract_th
    ? thesis.abstract_th.slice(0, 160) + '...'
    : `วิทยานิพนธ์/งานวิจัย โดย ${thesis.author || INSTITUTION}`;
  const authors = thesis.author ? thesis.author.split(/,|และ|and/i).map((a) => a.trim()).filter(Boolean) : [];
  const pidUrl = persistentUrl(siteUrl, thesis);
  const doi = doiUrl(thesis.doi);

  return {
    title: `${title} | คลังปัญญามหาวิทยาลัยนอร์ทกรุงเทพ`,
    description,
    keywords: thesis.keywords ? thesis.keywords.split(',') : undefined,
    alternates: { canonical: `${siteUrl}/thesis/${thesis.id}` },
    openGraph: { title, description, type: 'article', siteName: 'NBU Institutional Repository', authors },
    other: {
      citation_title: title,
      citation_author: authors.length > 0 ? authors : thesis.author || '',
      citation_publication_date: thesis.publish_year || '',
      citation_dissertation_institution: 'มหาวิทยาลัยนอร์ทกรุงเทพ (North Bangkok University)',
      citation_abstract: thesis.abstract_th || thesis.abstract_en || '',
      citation_keywords: thesis.keywords || '',
      citation_public_url: pidUrl,
      ...(doi ? { citation_doi: doi.replace('https://doi.org/', '') } : {}),
      ...(thesis.drive_url ? { citation_pdf_url: thesis.drive_url } : {}),
      'dc.title': title,
      'dc.creator': thesis.author || '',
      'dc.date': thesis.publish_year || '',
      'dc.publisher': INSTITUTION,
      'dc.subject': thesis.keywords || '',
      'dc.identifier': [pidUrl, getPid(thesis), ...(doi ? [doi] : [])],
    },
  };
}

export default async function ThesisPage({ params }: Props) {
  const { id } = await params;
  const thesis = await getThesis(id);
  if (!thesis) notFound();

  return <ThesisDetailClient thesis={thesis} pid={getPid(thesis)} persistentLink={persistentUrl(getSiteUrl(), thesis)} />;
}

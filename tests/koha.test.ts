import { describe, expect, it } from 'vitest';
import { withKohaAccessKey, biblionumberFromDetailUrl, cleanMarcValue, extractBiblionumbers, kohaRecordsUrl, kohaSearchUrl, parseKohaRecords } from '../app/lib/koha';

const marc = `<record xmlns="http://www.loc.gov/MARC21/slim">
  <leader>00000nam a22000007a 4500</leader>
  <controlfield tag="001">77</controlfield>
  <datafield tag="090" ind1=" " ind2=" "><subfield code="a">วพ 658.3</subfield><subfield code="b">ป623ก 2568</subfield></datafield>
  <datafield tag="100" ind1="0" ind2=" "><subfield code="a">ปิยวัฒน์ ทองดี,</subfield></datafield>
  <datafield tag="245" ind1="1" ind2="0"><subfield code="a">การเตรียมความพร้อมเพื่อคุณภาพชีวิตที่ดี /</subfield><subfield code="c">ปิยวัฒน์ ทองดี.</subfield></datafield>
  <datafield tag="260" ind1=" " ind2=" "><subfield code="a">กรุงเทพฯ :</subfield><subfield code="b">มหาวิทยาลัยนอร์ทกรุงเทพ,</subfield><subfield code="c">2568.</subfield></datafield>
  <datafield tag="502" ind1=" " ind2=" "><subfield code="b">รัฐประศาสนศาสตรมหาบัณฑิต</subfield><subfield code="c">มหาวิทยาลัยนอร์ทกรุงเทพ</subfield></datafield>
  <datafield tag="952" ind1=" " ind2=" "><subfield code="a">MAIN</subfield><subfield code="o">วพ 658.3 ป623ก 2568</subfield><subfield code="p">B0001</subfield><subfield code="y">TH</subfield></datafield>
  <datafield tag="952" ind1=" " ind2=" "><subfield code="o">วพ 658.3 ป623ก 2568 ฉ.2</subfield></datafield>
  <datafield tag="999" ind1=" " ind2=" "><subfield code="c">77</subfield></datafield>
</record>`;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

describe('Koha OPAC / ILS-DI', () => {
  it('ดึง biblionumber จากผลค้นหา RSS หรือ HTML ตามลำดับ ไม่ซ้ำ', () => {
    const rss = '<item><link>https://lib/cgi-bin/koha/opac-detail.pl?biblionumber=77</link></item><a href="opac-detail.pl?biblionumber=77&amp;x">x</a><link>opac-detail.pl?biblionumber=12</link>';
    expect(extractBiblionumbers(rss)).toEqual(['77', '12']);
    expect(extractBiblionumbers(rss, 1)).toEqual(['77']);
  });

  it('อ่าน MARCXML ตรง: ชื่อเรื่อง ผู้แต่ง ปี เลขเรียกจากตัวเล่มก่อน แล้วจาก 090', () => {
    const [r] = parseKohaRecords(`<collection>${marc}</collection>`);
    expect(r.biblionumber).toBe('77');
    expect(r.title).toBe('การเตรียมความพร้อมเพื่อคุณภาพชีวิตที่ดี');
    expect(r.author).toBe('ปิยวัฒน์ ทองดี');
    expect(r.year).toBe('2568');
    expect(r.callNumbers).toEqual(['วพ 658.3 ป623ก 2568', 'วพ 658.3 ป623ก 2568 ฉ.2']);
    expect(r.items).toHaveLength(2);
    expect(r.note).toContain('รัฐประศาสนศาสตรมหาบัณฑิต');
  });

  it('อ่านคำตอบ ILS-DI GetRecords ที่ escape MARCXML ไว้ และใช้ตัวเล่มจาก <items>', () => {
    const noItems = marc.replace(/<datafield tag="952"[\s\S]*?<\/datafield>/g, '');
    const xml = `<?xml version="1.0"?><GetRecords>
      <record><biblionumber>77</biblionumber><items><item><biblionumber>77</biblionumber><itemcallnumber>วพ 658.3 ป623ก 2568</itemcallnumber><barcode>B0001</barcode><homebranch>30000</homebranch><homebranchname>สำนักหอสมุด ศูนย์การศึกษานอกที่ตั้งนนทบุรี</homebranchname></item></items><marcxml>${escape(noItems)}</marcxml></record>
      <record><biblionumber>90</biblionumber><marcxml><![CDATA[${noItems.replace('<subfield code="c">77</subfield>', '<subfield code="c">90</subfield>').replace('การเตรียม', 'เล่มที่สอง')}]]></marcxml></record>
    </GetRecords>`;
    const records = parseKohaRecords(xml, ['77', '90']);
    expect(records.map((r) => r.biblionumber)).toEqual(['77', '90']);
    expect(records[0].callNumbers).toEqual(['วพ 658.3 ป623ก 2568']);
    expect(records[0].items[0]).toMatchObject({ barcode: 'B0001', branch: 'สำนักหอสมุด ศูนย์การศึกษานอกที่ตั้งนนทบุรี' });
    // ไม่มีตัวเล่ม: ใช้เลขเรียกจาก 090
    expect(records[1].title.startsWith('เล่มที่สอง')).toBe(true);
    expect(records[1].callNumbers).toEqual(['วพ 658.3 ป623ก 2568']);
  });

  it('ตัดเครื่องหมายท้ายแบบบรรณารักษ์ และสร้าง URL', () => {
    expect(cleanMarcValue('ชื่อเรื่อง /')).toBe('ชื่อเรื่อง');
    expect(cleanMarcValue('กรุงเทพฯ :')).toBe('กรุงเทพฯ');
    expect(cleanMarcValue(' 2568. ')).toBe('2568');
    expect(kohaSearchUrl('https://lib', 'วราภร', 'author')).toBe('https://lib/cgi-bin/koha/opac-search.pl?idx=au&q=%E0%B8%A7%E0%B8%A3%E0%B8%B2%E0%B8%A0%E0%B8%A3');
    expect(kohaSearchUrl('https://lib', 'การ จัดการ')).toBe('https://lib/cgi-bin/koha/opac-search.pl?idx=ti&q=%E0%B8%81%E0%B8%B2%E0%B8%A3%20%E0%B8%88%E0%B8%B1%E0%B8%94%E0%B8%81%E0%B8%B2%E0%B8%A3');
    expect(biblionumberFromDetailUrl('https://lib/cgi-bin/koha/opac-detail.pl?biblionumber=4521')).toBe('4521');
    expect(biblionumberFromDetailUrl('https://lib/cgi-bin/koha/opac-search.pl?q=x')).toBeNull();
    expect(kohaRecordsUrl('https://lib', ['1', '2'])).toBe('https://lib/cgi-bin/koha/ilsdi.pl?service=GetRecords&id=1+2');
  });
});

describe('withKohaAccessKey', () => {
  it('appends the key only when set', () => {
    expect(withKohaAccessKey('https://lib/x.pl?q=a', null)).toBe('https://lib/x.pl?q=a');
    expect(withKohaAccessKey('https://lib/x.pl?q=a', 'abc123')).toBe('https://lib/x.pl?q=a&nbuir_key=abc123');
  });
});

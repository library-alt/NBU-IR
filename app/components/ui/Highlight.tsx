// app/components/ui/Highlight.tsx
// แสดงข้อความพร้อมไฮไลต์คำค้น
import { splitByTerms } from "../../utils/highlight";

export function Highlight({ text, words }: { text: string | null | undefined; words: readonly string[] }) {
  if (!text) return null;
  if (words.length === 0) return <>{text}</>;
  return (
    <>
      {splitByTerms(text, words).map((part, i) =>
        part.match ? (
          <mark key={i} className="bg-yellow-200/80 dark:bg-yellow-600/40 text-inherit rounded px-0.5">{part.text}</mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

// app/admin/_components/ComboInput.tsx
// ช่องกรอกข้อความที่มีรายการตัวเลือกให้เลือก (หรือพิมพ์เองได้)
"use client";

import { useState } from "react";

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  placeholder?: string;
  inputClassName?: string;
  listClassName?: string;
  id?: string;
}

export function ComboInput({ id, value, onChange, options, placeholder = "เลือกหรือพิมพ์", inputClassName = "", listClassName = "w-full" }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        className={inputClassName}
        placeholder={placeholder}
      />
      {open && (
        <ul className={`absolute z-50 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto ${listClassName}`}>
          {options.map((option) => (
            <li
              key={option}
              onMouseDown={() => onChange(option)}
              className="px-4 py-2.5 hover:bg-blue-50 cursor-pointer text-sm text-slate-700 border-b border-slate-50 last:border-0 leading-snug"
            >
              {option}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

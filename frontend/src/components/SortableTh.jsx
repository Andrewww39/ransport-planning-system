import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export default function SortableTh({ label, field, sortBy, sortDir, onSort, className = '' }) {
  const isActive = sortBy === field;

  return (
    <th className={`px-4 py-3 font-medium ${className}`}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1.5 transition-colors ${
          isActive
            ? 'text-[#065F46] dark:text-[#10B981] font-semibold'
            : 'text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ArrowUp className="h-3.5 w-3.5 shrink-0 text-[#065F46] dark:text-[#10B981]" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[#065F46] dark:text-[#10B981]" />
          )
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        )}
      </button>
    </th>
  );
}

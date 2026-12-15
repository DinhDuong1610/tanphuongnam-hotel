import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        'text-[var(--text-xs)]',
        'text-[var(--text-sm)]',
        'text-[var(--text-base)]',
        'text-[var(--text-md)]',
        'text-[var(--text-lg)]',
        'text-[var(--text-xl)]',
        'text-[var(--text-2xl)]',
      ],
    },
  },
});

/** Merge Tailwind CSS class names safely without misclassifying font-size tokens as colors. */
export function cn(...inputs: ClassValue[]): string {
  return customTwMerge(clsx(inputs));
}

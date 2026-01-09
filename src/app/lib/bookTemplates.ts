import { BookTemplate } from '../types';

export interface TemplateStyles {
  cover: {
    container: string;
    inner: string;
    border: string;
    bg: string;
    text: string;
    accent: string;
    iconBg: string;
  };
  page: {
    bg: string;
    text: string;
    border: string;
    dropCap: string;
  };
  backCover: {
    container: string;
    inner: string;
    bg: string;
    text: string;
    button: string;
  };
  spread: {
    bg: string;
    border: string;
  };
}

export function getTemplateStyles(template: BookTemplate): TemplateStyles {
  switch (template) {
    case BookTemplate.CLASSIC:
      return {
        cover: {
          container: 'bg-[#4a3b32] text-amber-100 border-amber-900/40',
          inner: 'bg-[#2c241f] border-amber-500/30',
          border: 'border-amber-500/40',
          bg: 'bg-[#4a3b32]',
          text: 'text-amber-100',
          accent: 'text-amber-400',
          iconBg: 'bg-amber-500/10',
        },
        page: {
          bg: 'bg-[#fdfbf7]',
          text: 'text-stone-900',
          border: 'border-white',
          dropCap: 'text-amber-900',
        },
        backCover: {
          container: 'bg-[#4a3b32] text-amber-100 border-amber-900/40',
          inner: 'bg-[#2c241f] border-amber-500/20',
          bg: 'bg-[#4a3b32]',
          text: 'text-amber-100',
          button: 'bg-amber-700 hover:bg-amber-600',
        },
        spread: {
          bg: 'bg-[#fdfbf7]',
          border: 'border-stone-300/50',
        },
      };

    case BookTemplate.MODERN:
      return {
        cover: {
          container: 'bg-gradient-to-br from-slate-800 to-slate-900 text-slate-100 border-slate-600/40',
          inner: 'bg-slate-900/80 border-blue-400/30',
          border: 'border-blue-400/40',
          bg: 'bg-slate-800',
          text: 'text-slate-100',
          accent: 'text-blue-400',
          iconBg: 'bg-blue-500/10',
        },
        page: {
          bg: 'bg-white',
          text: 'text-slate-800',
          border: 'border-slate-200',
          dropCap: 'text-blue-600',
        },
        backCover: {
          container: 'bg-gradient-to-br from-slate-800 to-slate-900 text-slate-100 border-slate-600/40',
          inner: 'bg-slate-900/80 border-blue-400/20',
          bg: 'bg-slate-800',
          text: 'text-slate-100',
          button: 'bg-blue-600 hover:bg-blue-500',
        },
        spread: {
          bg: 'bg-white',
          border: 'border-slate-200/50',
        },
      };

    case BookTemplate.WHIMSICAL:
      return {
        cover: {
          container: 'bg-gradient-to-br from-purple-600 to-pink-500 text-white border-purple-400/40',
          inner: 'bg-purple-900/60 border-pink-300/30',
          border: 'border-pink-300/40',
          bg: 'bg-purple-600',
          text: 'text-white',
          accent: 'text-pink-300',
          iconBg: 'bg-pink-500/20',
        },
        page: {
          bg: 'bg-gradient-to-b from-pink-50 to-purple-50',
          text: 'text-purple-900',
          border: 'border-pink-200',
          dropCap: 'text-purple-600',
        },
        backCover: {
          container: 'bg-gradient-to-br from-purple-600 to-pink-500 text-white border-purple-400/40',
          inner: 'bg-purple-900/60 border-pink-300/20',
          bg: 'bg-purple-600',
          text: 'text-white',
          button: 'bg-pink-500 hover:bg-pink-400',
        },
        spread: {
          bg: 'bg-gradient-to-b from-pink-50 to-purple-50',
          border: 'border-pink-200/50',
        },
      };

    default:
      return getTemplateStyles(BookTemplate.CLASSIC);
  }
}


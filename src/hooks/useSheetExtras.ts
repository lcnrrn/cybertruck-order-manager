import { useEffect, useState } from 'react';
import { loadSheetExtras, SHEET_EXTRAS_EVENT, type SheetExtras } from '../google/sheetExtras';

export function useSheetExtras(): SheetExtras {
  const [extras, setExtras] = useState<SheetExtras>(() => loadSheetExtras());
  useEffect(() => {
    const on = () => setExtras(loadSheetExtras());
    window.addEventListener(SHEET_EXTRAS_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(SHEET_EXTRAS_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return extras;
}

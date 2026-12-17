/** Authorship line, fixed to the bottom of every page. `--made-by-h` keeps the sidebar, assistant and page content clear of it. */
export function MadeBy() {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-[60] flex h-[var(--made-by-h)] items-center justify-center border-t border-white/10 bg-blue-950 px-3 text-xs text-blue-100 print:static">
      <p className="truncate">Made with <span role="img" aria-label="love">💖</span> by <span className="font-medium text-white">Sadiya Maheen Siddiqui</span></p>
    </footer>
  );
}

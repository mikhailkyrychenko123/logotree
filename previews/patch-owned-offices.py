from pathlib import Path
import sys
path = Path(sys.argv[1])
source = path.read_text(encoding="utf-8")
start = source.index("  for (const home of homes) {", source.index("export function showOwnedOffices()"))
end = source.index("  dialog.append(header, body);", start)
cards = source[start:end].replace("  for (const home of homes) {", "  const cards = homes.map(home => {")
assert cards.endswith("    body.append(button);\n  }\n")
cards = cards.removesuffix("    body.append(button);\n  }\n") + '''    return button;
  });
  const list = make('div', 'branch-owned-list');
  body.append(list);
  const pageSize = 2;
  const pageCount = Math.ceil(cards.length / pageSize);
  let page = 0;
  const pager = make('nav', 'branch-owned-pager');
  pager.setAttribute('aria-label', 'Office pages');
  const previous = make('button', '', '‹');
  const next = make('button', '', '›');
  previous.setAttribute('aria-label', 'Previous offices');
  next.setAttribute('aria-label', 'Next offices');
  const count = make('span', '');
  count.setAttribute('aria-live', 'polite');
  function renderPage() {
    const offset = page * pageSize;
    list.replaceChildren(...cards.slice(offset, offset + pageSize));
    count.textContent = (page + 1) + ' / ' + pageCount;
    previous.disabled = page === 0;
    next.disabled = page === pageCount - 1;
  }
  previous.onclick = () => { page--; renderPage(); if (previous.disabled) next.focus(); };
  next.onclick = () => { page++; renderPage(); if (next.disabled) previous.focus(); };
  if (pageCount > 1) {
    pager.append(previous, count, next);
    body.append(pager);
  }
  renderPage();
'''
path.write_text(source[:start]+cards+source[end:],encoding="utf-8")

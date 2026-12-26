import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { countChanges } from './lib/changes.ts';
import { count } from './lib/format.ts';
import { search } from './lib/search.ts';
import { ManagePage } from './manage/ManagePage.tsx';
import { ComparePage } from './pages/Compare.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { EventPage, EventsPage } from './pages/Events.tsx';
import { GroupBuyPage, GroupBuysPage } from './pages/GroupBuys.tsx';
import { Methodology } from './pages/Methodology.tsx';
import { PeptidePage, PeptidesPage } from './pages/Peptides.tsx';
import { PricesPage } from './pages/Prices.tsx';
import { SearchPage } from './pages/Search.tsx';
import { TestingPage } from './pages/Testing.tsx';
import { go, useRoute, type Route } from './router.ts';
import { searchIndexOf, setPreview, useDb, useStore } from './store.ts';
import { Icon, PageHead, useDismiss } from './ui/base.tsx';

const NAV: [string, string, string][] = [
  ['', 'Dashboard', 'M4 13h6V4H4zM14 20h6V11h-6zM4 20h6v-3H4zM14 7h6V4h-6z'],
  ['group-buys', 'Group Buys', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 5.500a3 3 0 0 1 0 5.500M17.500 14.500c2.200.8 3.500 2.800 3.500 5.500'],
  ['events', 'Events', 'M5 5h14v15H5zM5 9.500h14M9 3v4M15 3v4'],
  ['peptides', 'Peptides', 'M6 18.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4M12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 18.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4M7 14.700l4-6M13 8.700l4 6'],
  ['prices', 'Price History', 'M4 4v16h16M7.500 15l4-5 3 3 5-7'],
  ['testing', 'Testing', 'M10 3v6l-5 9a2 2 0 0 0 1.800 3h10.400a2 2 0 0 0 1.800-3l-5-9V3M8.500 3h7M7.500 15h9'],
  ['compare', 'Compare', 'M4 5h6v14H4zM14 5h6v14h-6z'],
  ['manage', 'Data Management', 'M12 8c4.400 0 7-1.100 7-2.500S16.400 3 12 3 5 4.100 5 5.500 7.600 8 12 8M5 5.500v13C5 19.900 7.600 21 12 21s7-1.100 7-2.500v-13M5 12c0 1.400 2.600 2.500 7 2.500s7-1.100 7-2.500'],
  ['methodology', 'Methodology', 'M5 4h9l5 5v11H5zM14 4v5h5M8.500 13h7M8.500 16.500h5'],
];

function Page({ route }: { route: Route }) {
  const [section = '', id] = route.path;
  const key = id ?? '';
  switch (section) {
    case '':
      return <Dashboard />;
    case 'group-buys':
      return id ? <GroupBuyPage key={key} id={id} params={route.params} /> : <GroupBuysPage />;
    case 'events':
      return id ? <EventPage key={key} id={id} params={route.params} /> : <EventsPage params={route.params} />;
    case 'peptides':
      return id ? <PeptidePage key={key} id={id} params={route.params} /> : <PeptidesPage />;
    case 'prices':
      return <PricesPage params={route.params} />;
    case 'testing':
      return <TestingPage params={route.params} />;
    case 'compare':
      return <ComparePage params={route.params} />;
    case 'manage':
      return <ManagePage tab={id ?? 'records'} params={route.params} />;
    case 'methodology':
      return <Methodology />;
    case 'search':
      return <SearchPage q={route.params.get('q') ?? ''} />;
    default:
      return <PageHead title="Page not found">Use the navigation to find what you need.</PageHead>;
  }
}

function GlobalSearch() {
  const db = useDb();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const ref = useDismiss<HTMLFormElement>(open, () => setOpen(false));
  const hits = useMemo(() => (open ? search(searchIndexOf(db), q).slice(0, 8) : []), [db, q, open]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, textarea, select')) return;
      e.preventDefault();
      input.current?.focus();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  const leave = (href: string) => {
    go(href);
    setOpen(false);
    setQ('');
    input.current?.blur();
  };
  return (
    <form
      class="global-search"
      role="search"
      ref={ref}
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && hits[active]) leave(hits[active].href);
        else if (q.trim()) leave(`#/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Icon d="M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13M15.500 15.500 20 20" />
      <input
        ref={input}
        type="search"
        role="combobox"
        list={undefined}
        aria-expanded={open && q !== ''}
        aria-controls="search-results"
        aria-activedescendant={active >= 0 ? `hit-${active}` : undefined}
        aria-label="Search group buys, events, peptides, vendors, laboratories and testing categories"
        placeholder="Search group buys, events, peptides, labs"
        value={q}
        autocomplete="off"
        onFocus={() => setOpen(true)}
        onInput={(e) => {
          setQ(e.currentTarget.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setActive((a) => Math.max(-1, Math.min(hits.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))));
        }}
      />
      {open && q.trim() && (
        <div class="popover results" id="search-results" role="listbox">
          {hits.map((h, i) => (
            <a key={h.kind + h.id} id={`hit-${i}`} role="option" aria-selected={i === active} href={h.href} onClick={() => (setOpen(false), setQ(''))}>
              <span>
                {h.label}
                {h.detail && <small>{h.detail}</small>}
              </span>
              <span class="kind">{h.kind}</span>
            </a>
          ))}
          {hits.length ? (
            <a class="all" href={`#/search?q=${encodeURIComponent(q.trim())}`} onClick={() => setOpen(false)}>
              See all results and prices
            </a>
          ) : (
            <p class="empty">No matches for "{q}".</p>
          )}
        </div>
      )}
    </form>
  );
}

function usePreference(key: 'theme' | 'density', values: [string, string]) {
  const root = document.documentElement;
  const [value, set] = useState(root.dataset[key] ?? values[0]);
  const toggle = () => {
    const next = value === values[0] ? values[1] : values[0];
    root.dataset[key] = next;
    try {
      localStorage.setItem(`gbscout-${key}`, next);
    } catch {}
    set(next);
  };
  return [value, toggle] as const;
}

const Banner = ({ kind, children }: { kind: string; children: ComponentChildren }) => <div class={`banner ${kind}`}>{children}</div>;

export function App() {
  const s = useStore();
  const db = useDb();
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  const [theme, toggleTheme] = usePreference('theme', ['light', 'dark']);
  const [density, toggleDensity] = usePreference('density', ['comfortable', 'compact']);
  const main = useRef<HTMLElement>(null);
  const path = route.path.join('/');
  const first = useRef(true);
  useEffect(() => {
    setMenu(false);
    if (first.current) first.current = false;
    else {
      scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [path]);
  const demo = useMemo(() => db.ds.events.some((e) => e.isDemo) || db.ds.groupBuys.some((g) => g.isDemo), [db]);
  const edits = countChanges(s.changes);
  const section = route.path[0] ?? '';
  return (
    <div class="shell">
      <a
        class="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <nav class={menu ? 'side open' : 'side'} id="nav" aria-label="Main">
        <a class="brand" href="#/">
          <img src="./favicon.svg" width="28" height="28" alt="" />
          GBScout
        </a>
        <ul>
          {NAV.map(([href, label, icon]) => (
            <li key={href}>
              <a href={`#/${href}`} aria-current={section === href ? 'page' : undefined} onClick={() => setMenu(false)}>
                <Icon d={icon} />
                {label}
                {href === 'manage' && edits > 0 && <span class="count">{edits}</span>}
              </a>
            </li>
          ))}
        </ul>
        <p class="side-note">A reference database. GBScout does not sell anything, and being listed is not an endorsement.</p>
      </nav>
      {menu && <button type="button" class="scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
      <div class="column">
        <div class="topbar">
          <button type="button" class="icon-btn menu-btn" aria-label="Menu" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>
            <Icon d="M4 7h16M4 12h16M4 17h16" size={20} />
          </button>
          <GlobalSearch />
          <button type="button" class="icon-btn density-btn" aria-pressed={density === 'compact'} title={density === 'compact' ? 'Use comfortable spacing' : 'Use compact spacing'} aria-label="Compact spacing" onClick={toggleDensity}>
            <Icon d={density === 'compact' ? 'M4 6h16M4 10h16M4 14h16M4 18h16' : 'M4 6h16M4 12h16M4 18h16'} />
          </button>
          <button type="button" class="icon-btn" title={theme === 'dark' ? 'Use light mode' : 'Use dark mode'} aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
            <Icon d={theme === 'dark' ? 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400' : 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500'} />
          </button>
        </div>
        {s.status === 'ready' && demo && (
          <Banner kind="demo">
            <strong>Demonstration data.</strong> The organizations, events, prices, vendors, laboratories and test results shown here are fictional.
          </Banner>
        )}
        {s.preview && edits > 0 && (
          <Banner kind="draft">
            <strong>Previewing your draft.</strong> You are seeing {count(edits, 'change')} that nobody else can see.{' '}
            <button type="button" class="link" onClick={() => setPreview(false)}>
              Show the published site
            </button>
          </Banner>
        )}
        <main id="main" ref={main} tabIndex={-1}>
          {s.status === 'loading' ? (
            <p class="empty" role="status">
              Loading the database.
            </p>
          ) : s.status === 'error' ? (
            <PageHead title="The database could not be loaded">
              {s.error} Reload the page to try again. If it keeps happening, check the latest data change in the repository.
            </PageHead>
          ) : (
            <Page route={route} />
          )}
        </main>
      </div>
    </div>
  );
}

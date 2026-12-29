import { Link } from 'react-router-dom';
import { type GroceryLine, formatQuantity } from '../../shared/grocery';
import { api, useAction, useApi } from '../api';
import { ErrorText, Loading } from '../components/ui';
import { shortDate } from '../dates';

interface Groceries { lines: GroceryLine[]; sources: { id: number; title: string; date: string | null }[] }

export function GroceriesPage() {
  const { data, error, reload, setData } = useApi<Groceries>('/groceries');
  const action = useAction();
  if (!data) return <div className="column"><h1>Groceries</h1><Loading error={error} retry={reload} /></div>;
  const act = (work: () => Promise<unknown>) => action.run(async () => { try { await work(); } finally { await reload(); } });
  const toggle = (line: GroceryLine) => {
    if (action.busy) return;
    setData({ ...data, lines: data.lines.map((l) => (l === line ? { ...l, checked: !l.checked } : l)) });
    void act(() => api('POST', '/groceries/check', { ids: line.ids, checked: !line.checked }));
  };
  return (
    <div className="column">
      <header className="page-head"><h1>Groceries</h1>
        {data.lines.some((l) => l.checked) && <button disabled={action.busy} onClick={() => act(() => api('POST', '/groceries/clear-checked'))}>Clear checked</button>}
      </header>
      <ErrorText>{action.error || error}</ErrorText>
      {data.lines.length === 0 ? (
        <p className="empty">Nothing to buy. Open a home cooked meal on the <Link to="/">calendar</Link> or a <Link to="/recipes">recipe</Link> and choose “Add to grocery list”.</p>
      ) : <>
        <ul className="checklist">{data.lines.map((l) => (
          <li key={l.ids[0]}><label className={l.checked ? 'checked' : ''}>
            <input type="checkbox" checked={l.checked} onChange={() => toggle(l)} />
            <span>{[formatQuantity(l.quantity), l.unit].filter(Boolean).join(' ')} <strong>{l.name}</strong></span>
          </label></li>
        ))}</ul>
        <section>
          <h2>From these meals</h2>
          <ul className="rows">{data.sources.map((s) => (
            <li key={s.id}><span>{s.title} {s.date && <span className="muted">{shortDate(s.date)}</span>}</span>
              <button disabled={action.busy} aria-label={`Remove ${s.title} ingredients`} onClick={() => act(() => api('DELETE', `/groceries/sources/${s.id}`))}>Remove</button></li>
          ))}</ul>
        </section>
      </>}
    </div>
  );
}

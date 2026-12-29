import { useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CalendarItem, CalendarResponse } from '../../shared/types';
import { useApi } from '../api';
import { ChoreForm, EditChore, MealForm } from '../components/CalendarForms';
import { ItemDetails } from '../components/ItemDetails';
import { Dialog, ErrorText, Icon } from '../components/ui';
import { dayOfMonth, longDate, monthDays, monthGrid, monthTitle, shiftMonth, shortDate, weekday } from '../dates';

type View =
  | { type: 'day'; date: string }
  | { type: 'item'; item: CalendarItem }
  | { type: 'edit'; item: CalendarItem }
  | { type: 'add'; kind: CalendarItem['kind']; date: string };

const MAX_PER_CELL = 4;
const KIND = { chore: 'Chore', home: 'Home cooked meal', restaurant: 'Restaurant meal' };
const itemKey = (i: CalendarItem) => (i.kind !== 'chore' ? `meal-${i.mealId}` : i.completionId ? `done-${i.completionId}` : `chore-${i.choreId}-${i.date}`);

const phone = window.matchMedia('(max-width: 760px)');
const usePhone = () => useSyncExternalStore((cb) => { phone.addEventListener('change', cb); return () => phone.removeEventListener('change', cb); }, () => phone.matches);

function ItemButton({ item, onOpen, showDate }: { item: CalendarItem; onOpen: (item: CalendarItem) => void; showDate?: boolean }) {
  const status = item.kind === 'chore' ? item.status : item.slot;
  return (
    <button className={`item ${item.kind} ${item.kind === 'chore' ? item.status : ''}`} title={item.title}
      aria-label={`${KIND[item.kind]}: ${item.title}, ${status}${showDate ? `, ${longDate(item.date)}` : ''}`}
      onClick={(e) => { e.stopPropagation(); onOpen(item); }}>
      <Icon name={status === 'done' ? 'done' : item.kind} />
      <span className="item-title">{item.title}</span>
      {item.kind === 'chore' && item.recurring && <Icon name="repeat" />}
      {showDate && <span className="item-date">{shortDate(item.date)}</span>}
    </button>
  );
}

export function CalendarPage({ today: initialToday }: { today: string }) {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View | null>(null);
  const isPhone = usePhone();
  const asked = params.get('month') ?? '';
  const month = /^(19|2\d)\d\d-(0[1-9]|1[0-2])$/.test(asked) ? asked : initialToday.slice(0, 7);
  const weeks = monthGrid(month);
  const { data, error, reload } = useApi<CalendarResponse>(`/calendar?from=${weeks[0]![0]}&to=${weeks.at(-1)![6]}`);
  const today = data?.today ?? initialToday;
  const itemsOn = (date: string) => data?.items.filter((i) => i.date === date) ?? [];

  const go = (to: string) => setParams({ month: to });
  const close = () => setView(null);
  const open = (item: CalendarItem) => setView({ type: 'item', item });
  const saved = async () => { await reload(); close(); };
  // The open item, as of the latest refresh.
  const current = (item: CalendarItem) =>
    [...(data?.items ?? []), ...(data?.overdue ?? [])].find((i) => itemKey(i) === itemKey(item)) ?? item;
  const dayLabel = (date: string) => {
    const n = itemsOn(date).length;
    return `${longDate(date)}${date === today ? ', today' : ''}${n ? `, ${n} item${n === 1 ? '' : 's'}` : ''}`;
  };

  // Phones start at today; earlier days in the current month are one tap away.
  const [showEarlier, setShowEarlier] = useState(false);
  const folded = isPhone && !showEarlier && month === today.slice(0, 7) && dayOfMonth(today) > 1;
  const agendaDays = monthDays(month).filter((d) => !folded || d >= today);

  return (
    <div className="calendar">
      <header className="page-head">
        <h1 aria-live="polite">{monthTitle(month)}</h1>
        <div className="actions">
          <button className="icon-button" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}><Icon name="left" /></button>
          <button onClick={() => go(today.slice(0, 7))}>Today</button>
          <button className="icon-button" aria-label="Next month" onClick={() => go(shiftMonth(month, 1))}><Icon name="right" /></button>
          <button className="primary" onClick={() => setView({ type: 'day', date: month === today.slice(0, 7) ? today : `${month}-01` })}><Icon name="plus" />Add</button>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      {!!data?.overdue.length && (
        <section className="overdue" aria-label="Overdue">
          <h2>Overdue</h2>
          <ul>{data.overdue.map((i) => <li key={itemKey(i)}><ItemButton item={i} onOpen={open} showDate /></li>)}</ul>
        </section>
      )}
      {folded && <button className="earlier" onClick={() => setShowEarlier(true)}>Show earlier days</button>}
      {isPhone ? (
        <ol className="agenda">{agendaDays.map((date) => (
          <li key={date} data-date={date} className={date === today ? 'today' : ''}>
            <button className="day" aria-label={dayLabel(date)} onClick={() => setView({ type: 'day', date })}><b>{dayOfMonth(date)}</b>{weekday(date)}</button>
            <ul>{itemsOn(date).map((i) => <li key={itemKey(i)}><ItemButton item={i} onOpen={open} /></li>)}</ul>
          </li>
        ))}</ol>
      ) : (
        <table>
          <thead><tr>{weeks[0]!.map((d) => <th key={d} scope="col">{weekday(d)}</th>)}</tr></thead>
          <tbody>{weeks.map((week) => <tr key={week[0]}>{week.map((date) => {
            const items = itemsOn(date);
            const shown = items.length > MAX_PER_CELL ? items.slice(0, MAX_PER_CELL - 1) : items;
            const openDay = () => setView({ type: 'day', date });
            return (
              <td key={date} data-date={date} className={`${date === today ? 'today' : ''} ${date.startsWith(month) ? '' : 'outside'}`} onClick={openDay}>
                <button className="day" aria-label={dayLabel(date)} onClick={(e) => { e.stopPropagation(); openDay(); }}>{dayOfMonth(date)}</button>
                <ul>{shown.map((i) => <li key={itemKey(i)}><ItemButton item={i} onOpen={open} /></li>)}</ul>
                {shown.length < items.length && <span className="more">{items.length - shown.length} more</span>}
              </td>
            );
          })}</tr>)}</tbody>
        </table>
      )}
      <ul className="legend" aria-label="Key">
        <li className="chore"><Icon name="chore" />Chore</li><li className="done"><Icon name="done" />Done</li><li className="home"><Icon name="home" />Home cooked</li>
        <li className="restaurant"><Icon name="restaurant" />Restaurant</li><li><Icon name="repeat" />Repeats</li>
      </ul>

      {view && (
        <Dialog onClose={close} title={view.type === 'day' ? longDate(view.date)
          : view.type === 'item' ? view.item.title
            : view.type === 'edit' ? `Edit ${view.item.kind === 'chore' ? 'chore' : 'meal'}` : `New ${KIND[view.kind].toLowerCase()}`}>
          {view.type === 'day' && <>
            {itemsOn(view.date).length > 0 && <ul className="day-items">{itemsOn(view.date).map((i) => <li key={itemKey(i)}><ItemButton item={i} onOpen={open} /></li>)}</ul>}
            <h3>Add</h3>
            <div className="add-options">{(['chore', 'home', 'restaurant'] as const).map((kind) => (
              <button key={kind} className={kind} onClick={() => setView({ type: 'add', kind, date: view.date })}><Icon name={kind} />{KIND[kind]}</button>
            ))}</div>
          </>}
          {view.type === 'item' && <ItemDetails item={current(view.item)} reload={reload} onClose={close} onEdit={() => setView({ type: 'edit', item: current(view.item) })} />}
          {view.type === 'edit' && (view.item.kind === 'chore'
            ? <EditChore id={view.item.choreId} onSaved={saved} onCancel={close} />
            : <MealForm type={view.item.kind} meal={view.item} date={view.item.date} onSaved={saved} onCancel={close} />)}
          {view.type === 'add' && (view.kind === 'chore'
            ? <ChoreForm date={view.date} onSaved={saved} onCancel={close} />
            : <MealForm type={view.kind} date={view.date} onSaved={saved} onCancel={close} />)}
        </Dialog>
      )}
    </div>
  );
}

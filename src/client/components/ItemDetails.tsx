import { Link } from 'react-router-dom';
import type { CalendarItem, ChoreItem, MealItem } from '../../shared/types';
import { api, useAction } from '../api';
import { frequency, longDate } from '../dates';
import { ConfirmButton, ErrorText } from './ui';

interface Props { reload: () => Promise<void>; onClose: () => void; onEdit: () => void }

export const ItemDetails = ({ item, ...props }: Props & { item: CalendarItem }) =>
  (item.kind === 'chore' ? <ChoreDetails item={item} {...props} /> : <MealDetails item={item} {...props} />);

function ChoreDetails({ item, reload, onClose, onEdit }: Props & { item: ChoreItem }) {
  const { busy, error, run } = useAction();
  const act = (work: () => Promise<unknown>) => run(async () => { try { await work(); onClose(); } finally { await reload(); } });
  return (
    <>
      <dl>
        <dt>{item.status === 'done' ? 'Done' : item.status === 'projected' ? 'Planned for' : 'Due'}</dt>
        <dd>{longDate(item.date)}{item.status === 'overdue' && <span className="tag late">Overdue</span>}
          {item.status === 'done' && item.completedBy && ` by ${item.completedBy}`}</dd>
        {item.dueDate && item.dueDate !== item.date && <><dt>Was due</dt><dd>{longDate(item.dueDate)}</dd></>}
        {item.recurring && <><dt>Repeats</dt><dd>{frequency(item.every!, item.unit!)}</dd></>}
        {item.notes && <><dt>Notes</dt><dd className="prewrap">{item.notes}</dd></>}
      </dl>
      {item.status === 'projected' && <p className="muted">This date may move. It’s counted from when the chore before it is done.</p>}
      <ErrorText>{error}</ErrorText>
      <div className="actions">
        {(item.status === 'due' || item.status === 'overdue') && (
          <button className="primary" disabled={busy} onClick={() => act(() => api('POST', `/chores/${item.choreId}/complete`, { dueDate: item.date }))}>Mark done</button>
        )}
        {item.canUndo && <button disabled={busy} onClick={() => act(() => api('DELETE', `/completions/${item.completionId}`))}>Undo done</button>}
        <button onClick={onEdit}>Edit</button>
        <ConfirmButton label="Delete" busy={busy} confirm="Delete chore"
          question={item.recurring ? 'Delete this chore, with all its dates and history?' : 'Delete this chore?'}
          onConfirm={() => act(() => api('DELETE', `/chores/${item.choreId}`))} />
      </div>
    </>
  );
}

function MealDetails({ item, reload, onClose, onEdit }: Props & { item: MealItem }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <dl>
        <dt>{item.kind === 'home' ? 'Home cooked' : 'Restaurant'}</dt>
        <dd>{item.slot[0]!.toUpperCase() + item.slot.slice(1)}, {longDate(item.date)}</dd>
      </dl>
      <ErrorText>{error}</ErrorText>
      <div className="actions">
        {item.kind === 'home' && <>
          {item.onGroceryList ? <span className="success" role="status">On grocery list</span>
            : <button className="primary" disabled={busy} onClick={() => run(async () => { try { await api('POST', '/groceries', { mealId: item.mealId }); } finally { await reload(); } })}>Add to grocery list</button>}
          <Link className="button" to={`/recipes/${item.recipeId}`}>View recipe</Link>
        </>}
        <button onClick={onEdit}>Edit</button>
        <ConfirmButton label="Delete" question="Remove this meal from the calendar?" confirm="Remove meal" busy={busy}
          onConfirm={() => run(async () => { await api('DELETE', `/meals/${item.mealId}`); onClose(); await reload(); })} />
      </div>
    </>
  );
}

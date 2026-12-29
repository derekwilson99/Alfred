import { type FormEvent, useState } from 'react';
import type { FrequencyUnit } from '../../shared/recurrence';
import { type MealItem, type RecipeSummary, SLOTS, type Slot } from '../../shared/types';
import { api, useAction, useApi } from '../api';
import { RecipeForm } from './RecipeForm';
import { ErrorText, Field, Loading } from './ui';

interface Done { onSaved: () => Promise<void>; onCancel: () => void }
export interface Chore { id: number; name: string; notes: string; recurring: boolean; every: number | null; unit: FrequencyUnit | null; date: string | null }
const UNITS: FrequencyUnit[] = ['day', 'week', 'month', 'year'];

export function EditChore({ id, ...done }: Done & { id: number }) {
  const { data, error, reload } = useApi<Chore>(`/chores/${id}`);
  return data ? <ChoreForm key={id} chore={data} {...done} /> : <Loading error={error} retry={reload} />;
}

export function ChoreForm({ chore, date: initialDate, onSaved, onCancel }: Done & { chore?: Chore; date?: string }) {
  const [name, setName] = useState(chore?.name ?? '');
  const [notes, setNotes] = useState(chore?.notes ?? '');
  const [date, setDate] = useState(chore ? chore.date : initialDate!);
  const [recurring, setRecurring] = useState(chore?.recurring ?? false);
  const [every, setEvery] = useState(String(chore?.every ?? 1));
  const [unit, setUnit] = useState<FrequencyUnit>(chore?.unit ?? 'week');
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A finished one-time chore keeps its date; the server ignores the one sent here.
    const body = { name, notes, date: date ?? '2000-01-01', recurring, ...(recurring && { every: Number(every), unit }) };
    void run(async () => { await (chore ? api('PUT', `/chores/${chore.id}`, body) : api('POST', '/chores', body)); await onSaved(); });
  };
  return (
    <form onSubmit={submit}>
      <Field label="Chore name"><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus /></Field>
      {date !== null && <Field label={recurring ? (chore ? 'Next date' : 'First date') : 'Date'}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>}
      {!chore && <label className="check"><input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />Repeats</label>}
      {recurring && <>
        <div className="frequency">
          <Field label="Every"><input type="number" min={1} max={999} step={1} value={every} onChange={(e) => setEvery(e.target.value)} required /></Field>
          <Field label="Unit"><select value={unit} onChange={(e) => setUnit(e.target.value as FrequencyUnit)}>
            {UNITS.map((u) => <option key={u} value={u}>{u}{every === '1' ? '' : 's'}</option>)}
          </select></Field>
        </div>
        <p className="muted">Counted from the day it’s marked done, so finishing late or early moves the next date.</p>
      </>}
      <Field label="Notes (optional)"><textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <ErrorText>{error}</ErrorText>
      <div className="actions"><button className="primary" disabled={busy}>Save chore</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function MealForm({ type, meal, date: initialDate, onSaved, onCancel }: Done & { type: MealItem['kind']; meal?: MealItem; date: string }) {
  const [date, setDate] = useState(initialDate);
  const [slot, setSlot] = useState<Slot>(meal?.slot ?? 'dinner');
  const [restaurant, setRestaurant] = useState(meal?.title ?? '');
  const [recipeId, setRecipeId] = useState(meal?.recipeId ? String(meal.recipeId) : '');
  const [writing, setWriting] = useState(false);
  const recipes = useApi<RecipeSummary[]>('/recipes');
  const { busy, error, run } = useAction();

  if (writing) {
    return <RecipeForm onCancel={() => setWriting(false)}
      onSaved={async (id) => { await recipes.reload(); setRecipeId(String(id)); setWriting(false); }} />;
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { type, date, slot, ...(type === 'home' ? { recipeId: Number(recipeId) } : { restaurant }) };
    void run(async () => { await (meal ? api('PUT', `/meals/${meal.mealId}`, body) : api('POST', '/meals', body)); await onSaved(); });
  };
  return (
    <form onSubmit={submit}>
      {type === 'restaurant'
        ? <Field label="Restaurant"><input value={restaurant} onChange={(e) => setRestaurant(e.target.value)} required maxLength={120} autoFocus /></Field>
        : !recipes.data ? <Loading error={recipes.error} retry={recipes.reload} /> : (
          <div className="with-button">
            <Field label="Recipe"><select value={recipeId} onChange={(e) => setRecipeId(e.target.value)} required>
              <option value="" disabled>{recipes.data.length ? 'Choose a recipe' : 'No recipes yet'}</option>
              {recipes.data.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select></Field>
            <button type="button" onClick={() => setWriting(true)}>New recipe</button>
          </div>
        )}
      <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
      <Field label="Meal"><select value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
        {SLOTS.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
      </select></Field>
      <ErrorText>{error}</ErrorText>
      <div className="actions"><button className="primary" disabled={busy}>Save meal</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

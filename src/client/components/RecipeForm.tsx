import { type FormEvent, useRef, useState } from 'react';
import { formatQuantity, parseQuantity } from '../../shared/grocery';
import type { Recipe } from '../../shared/types';
import { api, useAction } from '../api';
import { ErrorText, Field, Icon } from './ui';

export function RecipeForm({ recipe, onSaved, onCancel }: { recipe?: Recipe; onSaved: (id: number) => void | Promise<void>; onCancel: () => void }) {
  const nextKey = useRef(0);
  const blankIngredient = () => ({ key: nextKey.current++, quantity: '', unit: '', name: '' });
  const blankStep = (text = '') => ({ key: nextKey.current++, text });
  const [title, setTitle] = useState(recipe?.title ?? '');
  const [ingredients, setIngredients] = useState(() => recipe
    ? recipe.ingredients.map((i) => ({ ...blankIngredient(), ...i, quantity: formatQuantity(i.quantity) })) : [blankIngredient()]);
  const [steps, setSteps] = useState(() => (recipe ? recipe.steps.map((s) => blankStep(s)) : [blankStep()]));
  const { busy, error, run, setError } = useAction();

  const edit = (index: number, change: Partial<(typeof ingredients)[number]>) =>
    setIngredients(ingredients.map((x, i) => (i === index ? { ...x, ...change } : x)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const used = ingredients.filter((i) => i.name.trim() || i.quantity.trim() || i.unit.trim());
    const parsed = [];
    for (const i of used) {
      const quantity = parseQuantity(i.quantity);
      if (!i.name.trim()) return setError('Every ingredient needs a name.');
      if (quantity === undefined) return setError(`“${i.quantity}” isn’t a quantity. Try 2, 1.5 or 1 1/2, or leave it blank.`);
      parsed.push({ quantity, unit: i.unit, name: i.name });
    }
    const texts = steps.map((s) => s.text.trim()).filter(Boolean);
    if (!parsed.length) return setError('Add at least one ingredient.');
    if (!texts.length) return setError('Add at least one step.');
    const body = { title, ingredients: parsed, steps: texts };
    void run(async () => {
      if (recipe) { await api('PUT', `/recipes/${recipe.id}`, body); await onSaved(recipe.id); }
      else await onSaved((await api<{ id: number }>('POST', '/recipes', body)).id);
    });
  };

  return (
    <form className="recipe-form" onSubmit={submit}>
      <Field label="Recipe name"><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} autoFocus /></Field>
      <fieldset>
        <legend>Ingredients</legend>
        <div className="ingredient head" aria-hidden="true"><span>Qty</span><span>Unit</span><span>Ingredient</span></div>
        {ingredients.map((x, i) => (
          <div className="ingredient" key={x.key}>
            <input aria-label={`Ingredient ${i + 1} quantity`} value={x.quantity} maxLength={12} onChange={(e) => edit(i, { quantity: e.target.value })} />
            <input aria-label={`Ingredient ${i + 1} unit`} value={x.unit} maxLength={30} autoCapitalize="none" onChange={(e) => edit(i, { unit: e.target.value })} />
            <input aria-label={`Ingredient ${i + 1} name`} value={x.name} maxLength={120} onChange={(e) => edit(i, { name: e.target.value })} />
            <button type="button" className="icon-button" aria-label={`Remove ingredient ${i + 1}`} disabled={ingredients.length === 1}
              onClick={() => setIngredients(ingredients.filter((_, n) => n !== i))}><Icon name="close" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setIngredients([...ingredients, blankIngredient()])}><Icon name="plus" />Add ingredient</button>
      </fieldset>
      <fieldset>
        <legend>Procedure</legend>
        {steps.map((s, i) => (
          <div className="step" key={s.key}>
            <span aria-hidden="true">{i + 1}.</span>
            <textarea aria-label={`Step ${i + 1}`} rows={2} maxLength={4000} value={s.text}
              onChange={(e) => setSteps(steps.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)))} />
            <button type="button" className="icon-button" aria-label={`Move step ${i + 1} up`} disabled={i === 0}
              onClick={() => setSteps(steps.map((x, n) => (n === i - 1 ? s : n === i ? steps[i - 1]! : x)))}><Icon name="up" /></button>
            <button type="button" className="icon-button" aria-label={`Remove step ${i + 1}`} disabled={steps.length === 1}
              onClick={() => setSteps(steps.filter((_, n) => n !== i))}><Icon name="close" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setSteps([...steps, blankStep()])}><Icon name="plus" />Add step</button>
      </fieldset>
      <ErrorText>{error}</ErrorText>
      <div className="actions"><button className="primary" disabled={busy}>Save recipe</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

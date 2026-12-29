import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatQuantity } from '../../shared/grocery';
import type { Recipe, RecipeSummary } from '../../shared/types';
import { api, useAction, useApi } from '../api';
import { RecipeForm } from '../components/RecipeForm';
import { ConfirmButton, ErrorText, Loading } from '../components/ui';

export function RecipesPage() {
  const { data, error, reload } = useApi<RecipeSummary[]>('/recipes');
  return (
    <div className="column">
      <header className="page-head"><h1>Recipes</h1><Link className="button primary" to="/recipes/new">New recipe</Link></header>
      {!data ? <Loading error={error} retry={reload} />
        : data.length === 0 ? <p className="empty">No recipes yet. Add one to schedule it as a home cooked meal.</p>
          : <ul className="rows links">{data.map((r) => (
            <li key={r.id}><Link to={`/recipes/${r.id}`}><strong>{r.title}</strong>
              <span className="muted">{r.ingredientCount} ingredient{r.ingredientCount === 1 ? '' : 's'}</span></Link></li>
          ))}</ul>}
    </div>
  );
}

export function NewRecipePage() {
  const navigate = useNavigate();
  return <div className="column"><h1>New recipe</h1><RecipeForm onSaved={(id) => navigate(`/recipes/${id}`, { replace: true })} onCancel={() => navigate('/recipes')} /></div>;
}

export function EditRecipePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useApi<Recipe>(`/recipes/${id}`);
  const back = () => navigate(`/recipes/${id}`, { replace: true });
  return <div className="column"><h1>Edit recipe</h1>{data ? <RecipeForm key={id} recipe={data} onSaved={back} onCancel={back} /> : <Loading error={error} retry={reload} />}</div>;
}

export function RecipePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useApi<Recipe>(`/recipes/${id}`);
  const action = useAction();
  const [added, setAdded] = useState(false);
  return (
    <div className="column">
      <Link to="/recipes">All recipes</Link>
      {!data ? <><h1>Recipe</h1><Loading error={error} retry={reload} /></> : (
        <article>
          <h1>{data.title}</h1>
          <div className="actions">
            <button className="primary" disabled={action.busy} onClick={() => action.run(async () => { await api('POST', '/groceries', { recipeId: data.id }); setAdded(true); })}>Add to grocery list</button>
            <Link className="button" to={`/recipes/${data.id}/edit`}>Edit</Link>
            <ConfirmButton label="Delete" question="Delete this recipe?" confirm="Delete recipe" busy={action.busy}
              onConfirm={() => action.run(async () => { await api('DELETE', `/recipes/${data.id}`); navigate('/recipes', { replace: true }); })} />
          </div>
          <div role="status">{added && <p className="success">Added to the grocery list. <Link to="/groceries">View list</Link></p>}</div>
          <ErrorText>{action.error}</ErrorText>
          <div className="recipe">
            <section><h2>Ingredients</h2><ul>{data.ingredients.map((i, n) => (
              <li key={n}>{[formatQuantity(i.quantity), i.unit].filter(Boolean).join(' ')} <strong>{i.name}</strong></li>
            ))}</ul></section>
            <section><h2>Procedure</h2><ol>{data.steps.map((s, n) => <li key={n}>{s}</li>)}</ol></section>
          </div>
        </article>
      )}
    </div>
  );
}

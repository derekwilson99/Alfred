export const SCHEMA = `
CREATE TABLE households (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  household_id INTEGER REFERENCES households(id) ON DELETE SET NULL,
  is_owner INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX users_household ON users(household_id);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE invites (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE chores (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  notes TEXT NOT NULL,
  recurring INTEGER NOT NULL,
  every INTEGER,
  unit TEXT CHECK (unit IN ('day', 'week', 'month', 'year')),
  next_due TEXT, -- NULL once a non-recurring chore is done
  CHECK (recurring = 0 OR (every > 0 AND unit IS NOT NULL AND next_due IS NOT NULL))
);
CREATE INDEX chores_household ON chores(household_id, next_due);
CREATE TABLE chore_completions (
  id INTEGER PRIMARY KEY,
  chore_id INTEGER NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  name TEXT NOT NULL, -- the chore's name at the time
  due_date TEXT NOT NULL,
  completed_date TEXT NOT NULL,
  completed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX completions_chore ON chore_completions(chore_id, completed_date);
CREATE TABLE recipes (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL
);
CREATE INDEX recipes_household ON recipes(household_id);
CREATE TABLE recipe_ingredients (
  id INTEGER PRIMARY KEY,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  quantity REAL,
  unit TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE INDEX ingredients_recipe ON recipe_ingredients(recipe_id, position);
CREATE TABLE recipe_steps (
  id INTEGER PRIMARY KEY,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX steps_recipe ON recipe_steps(recipe_id, position);
CREATE TABLE meals (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('home', 'restaurant')),
  date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id INTEGER REFERENCES recipes(id),
  restaurant TEXT,
  CHECK ((type = 'home') = (recipe_id IS NOT NULL) AND (type = 'restaurant') = (restaurant IS NOT NULL))
);
CREATE INDEX meals_household ON meals(household_id, date);
CREATE INDEX meals_recipe ON meals(recipe_id);
-- One row per "add to grocery list"; its items are copies of the ingredients.
CREATE TABLE grocery_sources (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  meal_id INTEGER UNIQUE REFERENCES meals(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  date TEXT
);
CREATE INDEX sources_household ON grocery_sources(household_id);
CREATE TABLE grocery_items (
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES grocery_sources(id) ON DELETE CASCADE,
  quantity REAL,
  unit TEXT NOT NULL,
  name TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX items_source ON grocery_items(source_id);
`;

export const EMAIL_CONFIRMATION = `
ALTER TABLE users ADD COLUMN email_confirmed_at TEXT; -- NULL until the emailed link is used
UPDATE users SET email_confirmed_at = created_at; -- accounts from before this existed stay usable
CREATE TABLE email_confirmations (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX confirmations_user ON email_confirmations(user_id);
ALTER TABLE password_resets ADD COLUMN emailed INTEGER NOT NULL DEFAULT 0; -- 1 when sent to the account's address
`;

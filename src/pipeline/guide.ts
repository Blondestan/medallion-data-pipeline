/** What each step is called, what it does and how it looks in SQL. The app itself does the same work in TypeScript. */
export const LAYERS = ['raw', 'bronze', 'silver', 'gold'] as const;
export type Layer = (typeof LAYERS)[number];

export interface StepGuide {
  layer: Layer;
  title: string;
  text: string;
  sql?: string;
}

export const GUIDE = {
  arrive: {
    layer: 'raw',
    title: 'Three messy files arrive',
    text: 'A bank, a card terminal and an office spreadsheet describe the same business. Each writes dates, amounts and names its own way, and some lines are damaged.',
  },
  land: {
    layer: 'bronze',
    title: 'Copy every line, change nothing',
    text: 'Bronze keeps the data exactly as it arrived, mistakes included. If a later step has a bug, you can start again from here without asking the bank for the file.',
    sql: `CREATE TABLE bronze_payments AS
SELECT 'bank.csv' AS source, line, text FROM bank_file
UNION ALL
SELECT 'cards.jsonl', line, text FROM card_file
UNION ALL
SELECT 'office.txt', line, text FROM office_file;`,
  },
  stamp: {
    layer: 'bronze',
    title: 'Stamp where each line came from',
    text: 'Every line gets a record number, a batch, a load date and a fingerprint of its text. Now any number in a report can be traced back to one line in one file.',
    sql: `SELECT
  row_number() OVER (ORDER BY source, line) AS record,
  *,
  :batch       AS batch,
  current_date AS loaded_on,
  md5(text)    AS fingerprint
FROM bronze_payments;`,
  },
  parse: {
    layer: 'silver',
    title: 'Split the lines into columns',
    text: 'Three file formats become one table with the same six columns. A line that was cut off cannot be split, so it is set aside with the reason.',
    sql: `-- The bank file. The other two have a query of their own.
SELECT
  record,
  split_part(text, ';', 1) AS payment_id,
  split_part(text, ';', 2) AS paid_on,
  split_part(text, ';', 3) AS merchant,
  split_part(text, ';', 4) AS category,
  split_part(text, ';', 5) AS amount,
  split_part(text, ';', 6) AS currency
FROM bronze_payments
WHERE source = 'bank.csv'
  AND length(text) - length(replace(text, ';', '')) = 5;`,
  },
  types: {
    layer: 'silver',
    title: 'Turn text into dates and numbers',
    text: 'The same day can be 03.09.2026 in one file and 3 Sep 2026 in another. Now all dates and amounts have one type. What makes no sense becomes NULL, never a guess.',
    sql: `-- The bank file: 03.09.2026 and -1.234,50
SELECT
  * EXCLUDE (paid_on, amount),
  try_strptime(paid_on, '%d.%m.%Y')::DATE AS paid_on,
  TRY_CAST(replace(replace(amount, '.', ''), ',', '.')
    AS DECIMAL(12, 2)) AS amount
FROM parsed;`,
  },
  standardise: {
    layer: 'silver',
    title: 'Give every name one spelling',
    text: 'Extra spaces, capitals and small typos disappear by matching each name with the list of known merchants. The list also fills in a missing category.',
    sql: `SELECT
  p.* EXCLUDE (merchant, category, currency),
  coalesce(m.name, trim(p.merchant)) AS merchant,
  coalesce(c.category, m.category)   AS category,
  coalesce(s.code, upper(trim(p.currency))) AS currency
FROM typed p
LEFT JOIN merchants m
  ON levenshtein(lower(regexp_replace(trim(p.merchant), '\\s+', ' ', 'g')),
                 lower(m.name)) <= 2
LEFT JOIN (SELECT DISTINCT category FROM merchants) c
  ON lower(c.category) = lower(trim(p.category))
LEFT JOIN currency_symbols s
  ON s.symbol = trim(p.currency);`,
  },
  check: {
    layer: 'silver',
    title: 'Set aside what cannot be trusted',
    text: 'Each record has to pass four checks: a real date, not in the future, an amount and a known currency. The ones that fail are kept with their reason, so someone can fix them at the source.',
    sql: `SELECT *,
  CASE
    WHEN paid_on IS NULL        THEN 'The date does not exist'
    WHEN paid_on > current_date THEN 'The date is in the future'
    WHEN amount IS NULL         THEN 'The amount is missing'
    WHEN currency NOT IN (SELECT currency FROM rates)
                                THEN 'The currency is unknown'
  END AS problem
FROM standardised;
-- problem IS NULL goes on, the rest is set aside.`,
  },
  duplicates: {
    layer: 'silver',
    title: 'Count every payment once',
    text: 'Systems often send the same payment twice. The copies may be spelled differently, but they share a payment number, so only the first one stays.',
    sql: `SELECT * FROM checked
QUALIFY row_number() OVER (
  PARTITION BY payment_id ORDER BY record
) = 1;`,
  },
  convert: {
    layer: 'silver',
    title: 'Convert everything to euros',
    text: 'Dollars, pounds and francs cannot be added up. Joining a table of exchange rates gives every payment an amount in euros. These are fixed demo rates.',
    sql: `SELECT u.*, r.rate,
  round(u.amount * r.rate, 2) AS amount_eur
FROM unique_payments u
JOIN rates r USING (currency);`,
  },
  model: {
    layer: 'gold',
    title: 'Arrange the data for questions',
    text: 'Gold splits the data into one long table of facts and a small table that describes the merchants. This is called a star schema, and it keeps reports fast and simple.',
    sql: `CREATE TABLE dim_merchant AS
SELECT row_number() OVER (ORDER BY merchant) AS merchant_key,
       merchant, category
FROM (SELECT DISTINCT merchant, category FROM silver_payments);

CREATE TABLE fact_payment AS
SELECT s.record, s.payment_id, d.merchant_key,
       s.paid_on, s.amount_eur
FROM silver_payments s
JOIN dim_merchant d USING (merchant, category);`,
  },
  summarise: {
    layer: 'gold',
    title: 'Add it up',
    text: 'Now the sums are easy, because every hard decision was made in silver. One table answers how each month went, the other where the money goes.',
    sql: `SELECT
  strftime(paid_on, '%Y-%m') AS month,
  count(*) AS payments,
  coalesce(sum(amount_eur)  FILTER (amount_eur > 0), 0) AS money_in,
  coalesce(-sum(amount_eur) FILTER (amount_eur < 0), 0) AS money_out,
  sum(amount_eur) AS result
FROM fact_payment
GROUP BY month ORDER BY month;`,
  },
  conclude: {
    layer: 'gold',
    title: 'Draw conclusions',
    text: 'The three messy files can now answer real questions.',
  },
} as const satisfies Record<string, StepGuide>;

export type StepName = keyof typeof GUIDE;

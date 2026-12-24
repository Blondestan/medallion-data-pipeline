export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Demo rates in ten-thousandths of a euro. Whole numbers keep every sum exact. */
export const RATES: Readonly<Record<Currency, number>> = { EUR: 10_000, USD: 8_800, GBP: 11_500, CHF: 10_600 };

export interface Merchant {
  name: string;
  category: string;
  /** In cents of the merchant's currency. Money that goes out is negative. */
  from: number;
  to: number;
  perMonth: number;
  currency: Currency;
}

export interface Scenario {
  label: string;
  merchants: readonly Merchant[];
}

function merchant(name: string, category: string, from: number, to: number, perMonth: number, currency: Currency = 'EUR'): Merchant {
  return { name, category, from: from * 100, to: to * 100, perMonth, currency };
}

/** All names are made up. They differ enough that a typo can only mean one of them. */
export const SCENARIOS = {
  bakery: {
    label: 'A corner bakery',
    merchants: [
      merchant('Counter Sales', 'Shop income', 1100, 1900, 4),
      merchant('Harbour Bistro', 'Wholesale income', 500, 900, 2),
      merchant('Golden Mill', 'Ingredients', -520, -260, 4),
      merchant('Swift Vans', 'Delivery', -190, -80, 3, 'GBP'),
      merchant('Paperleaf', 'Packaging', -160, -60, 2, 'USD'),
      merchant('Brightwatt', 'Energy', -420, -330, 1),
      merchant('Old Town Estates', 'Rent', -1500, -1500, 1),
    ],
  },
  household: {
    label: 'A family household',
    merchants: [
      merchant('Monthly Payroll', 'Salary', 2700, 2700, 1),
      merchant('Weekend Lessons', 'Side income', 90, 210, 2, 'CHF'),
      merchant('Greenbasket', 'Groceries', -140, -45, 6),
      merchant('Citytram', 'Transport', -45, -15, 3),
      merchant('Cinema Aurora', 'Fun', -70, -25, 2),
      merchant('Streambox', 'Subscriptions', -18, -18, 1, 'USD'),
      merchant('Brightwatt', 'Energy', -150, -110, 1),
      merchant('Homestead Rentals', 'Rent', -950, -950, 1),
    ],
  },
  studio: {
    label: 'A design studio with clients abroad',
    merchants: [
      merchant('Atlas Robotics', 'Client work', 2200, 4200, 2, 'USD'),
      merchant('Fjord Outfitters', 'Client work', 1200, 2600, 1, 'GBP'),
      merchant('Bluebird Media', 'Client work', 900, 1900, 1, 'CHF'),
      merchant('Helping Hands', 'Freelancers', -900, -400, 4),
      merchant('Cloudnest', 'Software', -120, -30, 4, 'USD'),
      merchant('Skylark Trains', 'Travel', -260, -70, 3),
      merchant('Deskhaven', 'Rent', -1100, -1100, 1),
    ],
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;

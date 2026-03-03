/**
 * deck.js
 * Generates and manages the custom Uno deck.
 * Deck composition:
 *   - Double base UNO deck (216 cards)
 *   - 4 x +6 cards (1 per color)
 *   - 8 x +10 "No Mercy" wild cards
 */

const COLORS = ['red', 'green', 'blue', 'yellow'];

const BASE_CARD_TYPES = [
  { type: 'number', value: '0', count: 1 },
  { type: 'number', value: '1', count: 2 },
  { type: 'number', value: '2', count: 2 },
  { type: 'number', value: '3', count: 2 },
  { type: 'number', value: '4', count: 2 },
  { type: 'number', value: '5', count: 2 },
  { type: 'number', value: '6', count: 2 },
  { type: 'number', value: '7', count: 2 },
  { type: 'number', value: '8', count: 2 },
  { type: 'number', value: '9', count: 2 },
  { type: 'action', value: 'skip', count: 2 },
  { type: 'action', value: 'reverse', count: 2 },
  { type: 'action', value: '+2', count: 2 },
];

const WILD_CARD_TYPES = [
  { type: 'wild', value: 'wild', count: 4 },
  { type: 'wild', value: '+4', count: 4 },
];

/**
 * Generates a single base UNO deck (108 cards).
 * @returns {Array} Array of card objects
 */
function generateBaseDeck() {
  const deck = [];
  let idCounter = 0;

  // Colored cards
  for (const color of COLORS) {
    for (const cardDef of BASE_CARD_TYPES) {
      for (let i = 0; i < cardDef.count; i++) {
        deck.push({
          id: `card_${idCounter++}`,
          type: cardDef.type,
          value: cardDef.value,
          color,
          stackable: cardDef.value !== '+10', // +10 cards cannot be stacked
        });
      }
    }
  }

  // Wild cards
  for (const cardDef of WILD_CARD_TYPES) {
    for (let i = 0; i < cardDef.count; i++) {
      deck.push({
        id: `card_${idCounter++}`,
        type: cardDef.type,
        value: cardDef.value,
        color: 'wild',
        stackable: true,
      });
    }
  }

  return deck;
}

/**
 * Generates the full custom deck (double base deck + +6 cards + No Mercy cards).
 * @returns {Array} Shuffled array of card objects
 */
function generateDeck() {
  // Two full base decks (108 cards each)
  const deck1 = generateBaseDeck();
  const deck2 = generateBaseDeck();

  // Re-assign IDs for second deck to avoid collisions
  const offset = deck1.length;
  deck2.forEach((card, i) => {
    card.id = `card_${offset + i}`;
  });

  // 4 x "+6" cards (1 of each color)
  let idCounter = offset + deck2.length;
  const plusSixCards = [];
  for (const color of COLORS) {
    plusSixCards.push({
      id: `card_${idCounter++}`,
      type: 'action',
      value: '+6',
      color: color,
      stackable: true,
    });
  }

  // 4 x "+10 No Mercy" wild cards
  const noMercyCards = [];
  for (let i = 0; i < 4; i++) {
    noMercyCards.push({
      id: `card_nm_${i}`,
      type: 'wild',
      value: '+10',
      color: 'wild',
      stackable: false, // +10 cannot be stacked
      skipsNext: true,  // +10 automatically skips next player
    });
  }

  const fullDeck = [...deck1, ...deck2, ...plusSixCards, ...noMercyCards];
  return shuffle(fullDeck);
}

/**
 * Fisher-Yates shuffle algorithm.
 * @param {Array} deck
 * @returns {Array} Shuffled deck
 */
function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

module.exports = { generateDeck, shuffle };

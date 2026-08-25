/**
 * Practice session quips — what the score card says after five rounds.
 *
 * Each bucket has enough entries that a player scoring the same bracket
 * repeatedly still gets variety. `randomQuip` picks one at random using
 * `Math.random`, which is fine for flavour text.
 */

const QUIPS: Record<number, readonly string[]> = {
  0: [
    'Zero?! Lagta hai earphones mein lo-fi chal rahi thi 🎧',
    'Koi nahi yaar, sab seekh jayega 😢',
    'Bhai, gaane sunna shuru kar pehle 😅',
    'Alexa se pooch le next time 🤖',
    'Itna bura toh Tiktok pe bhi nahi hota 💀',
    'Shunya — par tera confidence toh 100 hai!',
    'Arey yaar! Radio band karke aaya tha kya?',
    'Kuch nahi — restart kar, duniya mein second chances hote hain!',
    'Bollywood ne tujhe disown kar diya officially 📜',
    'Zero goals, zero guesses — full vibe tho 🧘',
    'Gaane bhool gaya ya kabhi sune hi nahi? 🤔',
    'Bhai Spotify Wrapped mein sirf podcast hai kya?',
    'Yeh practice round tha, next mein dhoom machayega! 💪',
    'Lagta hai tune sirf Hollywood dekhi hai 🎬',
    "Don't worry — Sachin bhi pehle match mein out ho gaya tha 🏏",
  ],

  1: [
    'Ek toh sahi kiya, wahi bahut hai 😅',
    'At least one! Chal, start toh hua',
    'Ek ka ek — quality over quantity 👌',
    'Baby steps yaar, baby steps 🍼',
    'One correct! Pehla kadam chand ki taraf ✨',
    'Ek sahi guess = ek medal in my book 🥉',
    'Bhai 20% accuracy — kuch toh hai! 📊',
    'Ek aur sahi hota toh party deta main!',
    'Low score, high hopes — agle round mein aag laga! 🔥',
    'Arre at least blank nahi gaya, respect! 🫡',
    'Ek gaana pehchana — baaki time mein headphones lagao 🎧',
    'Tu aur main jaante hain — yeh warm-up tha 😉',
    'One is better than none, philosophy bhi strong hai teri!',
    'Ek sahi — ab ye ek tera lucky charm ban gaya 🍀',
    'Chalo ek toh aaya, warna zero pe meme ban jaata 😂',
  ],

  2: [
    'Hmm, thoda aur gaane sun bhai',
    'Do sahi — chai ke saath radio lagao ab ☕',
    'Two out of five — average ka raja 👑',
    'Do gaane pehchane, teen bhool gaye — balanced hai life ⚖️',
    'Not bad not great — interval snacks wali performance 🍿',
    'Paas toh nahi hua par fail bhi nahi — just vibing 😌',
    'Bhai 40% — board exam mein pass ho jaata! 📝',
    'Do gaane sahi — filmon mein interval break lena padta hai 🎬',
    'Half-baked nahi, half-cooked — thoda aur pakao 🍳',
    'Two correct — ek aur sahi karta toh majority aa jaati!',
    'Thoda aur practice — tu paanch pe pahunchega, trust the process 🧠',
    'Do sahi guess — Bollywood quiz mein participation certificate milega 📃',
    'Hmm, antakshari mein bhi aisi haalat hoti hai kya? 🎤',
    'Two right means three wrong — glass half-empty ya half-full? 🥛',
    'Arey chalega! Rome bhi ek din mein nahi bana tha 🏛️',
  ],

  3: [
    'Not bad yaar, par aur practice kar! 💪',
    'Theek hai, half the battle won!',
    'Teen sahi — above average, respect! 🙌',
    'Majority mil gayi! Coalition government ban sakti hai 🏛️',
    'Three right — almost there, ek aur push chahiye!',
    '60% — first class mein nahi aaya par pass zaroor hua 🎓',
    'Achha hai! Antakshari mein tujhe team mein rakhenge 👍',
    'Teen gaane — tu genuine Bollywood fan hai confirmed ✅',
    'Halfway se upar — Sharma ji ke bete se toh better hai 😏',
    'Noice! Three correct — filmy knowledge solid hai teri 🎬',
    'Arey wah! Teen sahi — ab do aur practice kar full marks ke liye!',
    'Three out of five — blockbuster nahi par hit zaroor hai 🎞️',
    'Decent innings! Ab agle round mein century maar 🏏',
    'Teen sahi — yeh consistency hai bhai, keep going! 📈',
    'Bollywood IQ: Above Average — certificate print kar le 🖨️',
    'Three right — tu uss zone mein hai jahan se legends bante hain 🌟',
  ],

  4: [
    'Bada achha! Ek aur aur legend ban jaata! 🏆',
    'Almost perfect — Bollywood ka encyclopedia hai tu! 📚',
    'Chaar sahi — sirf ek chhuta, kya baat hai! 🔥',
    'Yaar tu toh professional level pe hai 🎯',
    '80% accuracy — IIT mein nahi toh Bollywood quiz mein seat pakki 🪑',
    'Ek hi galat — usko bhi sahi kar deta toh statue lagta tera! 🗿',
    'Four right! Jukebox hai tu human wala 📻',
    'Boss level unlocked — ek aur practice aur tu invincible hai 💎',
    'Char sahi guess — Bollywood trivia night mein tujhe bulana padega!',
    'Almost flawless — yeh toh goosebumps wali performance thi 🙌',
    'Kya batting hai! Four boundaries, ek dot ball 🏏',
    '4/5 — itna close! Pehchaan kaun level: Expert 🧐',
    'Bahut badiya! Ek chhuka, but tera overall game strong hai 💪',
    'Four correct — Filmfare mein nomination aa jayegi teri 🏅',
    'Tu genius hai bhai, bas ek slip hua — next time full marks! ✨',
    'Chaar sahi — Spotify ne tujhe "Bollywood ke Baadshah" ka tag diya 👑',
  ],

  5: [
    'Bhai tu toh Lata Mangeshkar hai! 🎤',
    'Perfect score! Filmon mein casting mil jayegi tujhe! 🎬',
    'Full marks — tujhe koi nahi rok sakta! 🚀',
    'Five for five! Bollywood ka Google hai tu 🔍',
    'Paanch ka paanch — yeh toh legendary hai! 🏆',
    'Perfect! Kishore Kumar bhi heaven se clap kar raha hoga 👏',
    'Arre waah! Standing ovation from the entire nation! 🇮🇳',
    'Tu toh filmy encyclopedia nikla — salaam! 🫡',
    'All correct! Kaan mein Dolby Atmos lagaya hai kya? 🔊',
    'Paanch sahi — tere liye toh alag se trophy banana padega 🏅',
    'Sab sahi! Tera Bollywood knowledge > Wikipedia 📖',
    'Perfect score — tu toh asli OG filmi keeda hai 🐛',
    'Bhai phenomenal! Gaano ki pehchaan mein PhD mil jayegi tujhe 🎓',
    'Five out of five — Bollywood ka Sherlock Holmes! 🕵️',
    'Full marks! Teri playlist mein sirf hits hai confirmed ✅',
    'Wah kya scene hai! Perfect round — sabko bata de 🗣️',
    'Flawless victory! Mortal Kombat wali feeling aa rahi hai 🎮',
    'Panch ka panch — Sharma ji ka beta bhi jealous hai 😏',
    'All five correct — tu jukebox hai battery wala 🔋',
    'Legendary! Agar Bollywood quiz Olympics hota toh gold tera 🥇',
  ],
};

/**
 * A random quip for the given score. Pure fun — `Math.random` is fine here
 * because this is flavour text, not security.
 */
export function randomQuip(correct: number, total: number): string|undefined {
  // Normalise to 5-round scale if total ever changes.
  const bracket = total === 0 ? 0 : Math.round((correct / total) * 5);
  const clamped = Math.min(Math.max(bracket, 0), 5);
  const pool = QUIPS[clamped];
  if (pool === undefined || pool.length === 0) return '';
  return pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
}

import type { CategoryId, Expense } from './types'

export interface Merchant {
  id: string
  name: string
  /** Used to load the brand's own site icon */
  domain: string
  /** Brand colour, for the letter tile shown before the logo loads or when offline */
  color: string
  /** Text colour on that tile, for light brand colours */
  ink?: string
  category: CategoryId
}

const m = (category: CategoryId, list: [id: string, name: string, domain: string, color: string, ink?: string][]): Merchant[] =>
  list.map(([id, name, domain, color, ink]) => ({ id, name, domain, color, ink, category }))

/** Popular places in India, grouped by the category they're logged under. */
export const MERCHANTS: Merchant[] = [
  ...m('food', [
    ['zomato', 'Zomato', 'zomato.com', '#E23744'],
    ['swiggy', 'Swiggy', 'swiggy.com', '#FC8019'],
    ['dominos', "Domino's", 'dominos.co.in', '#006491'],
    ['mcdonalds', "McDonald's", 'mcdonaldsindia.com', '#DA291C'],
    ['kfc', 'KFC', 'kfc.co.in', '#E4002B'],
    ['burgerking', 'Burger King', 'burgerking.in', '#D62300'],
    ['pizzahut', 'Pizza Hut', 'pizzahut.co.in', '#EE3A43'],
    ['subway', 'Subway', 'subway.com', '#008C15'],
    ['starbucks', 'Starbucks', 'starbucks.in', '#00704A'],
    ['ccd', 'Café Coffee Day', 'cafecoffeeday.com', '#C8102E'],
    ['chaayos', 'Chaayos', 'chaayos.com', '#2E7D32'],
    ['haldirams', "Haldiram's", 'haldirams.com', '#E31E24'],
    ['eatsure', 'EatSure', 'eatsure.com', '#F15A22'],
  ]),
  ...m('groceries', [
    ['blinkit', 'Blinkit', 'blinkit.com', '#F8CB46', '#1C1C1E'],
    ['zepto', 'Zepto', 'zeptonow.com', '#5A189A'],
    // Rebranded from Swiggy Instamart in May 2025; blue is its primary colour now.
    ['instamart', 'Instamart', 'swiggy.com', '#2F5BEA'],
    ['bigbasket', 'BigBasket', 'bigbasket.com', '#84C225'],
    ['bbnow', 'BB Now', 'bigbasket.com', '#84C225'],
    ['flipkartminutes', 'Flipkart Minutes', 'flipkart.com', '#2874F0'],
    // Amazon's 10–30 minute delivery in India.
    ['amazonnow', 'Amazon Now', 'amazon.in', '#FF9900', '#1C1C1E'],
    ['jiomart', 'JioMart', 'jiomart.com', '#0078AD'],
    ['dmart', 'DMart', 'dmart.in', '#00A04A'],
    ['naturesbasket', "Nature's Basket", 'naturesbasket.co.in', '#7AB547'],
    ['licious', 'Licious', 'licious.in', '#E41D36'],
    ['countrydelight', 'Country Delight', 'countrydelight.in', '#2F7D32'],
    ['moremegastore', 'More', 'moreretail.in', '#F37021'],
  ]),
  ...m('shopping', [
    ['amazon', 'Amazon', 'amazon.in', '#FF9900', '#1C1C1E'],
    ['flipkart', 'Flipkart', 'flipkart.com', '#2874F0'],
    ['myntra', 'Myntra', 'myntra.com', '#FF3F6C'],
    ['ajio', 'AJIO', 'ajio.com', '#2C4152'],
    ['meesho', 'Meesho', 'meesho.com', '#F43397'],
    ['nykaa', 'Nykaa', 'nykaa.com', '#FC2779'],
    ['hm', 'H&M', 'hm.com', '#E50010'],
    ['zara', 'Zara', 'zara.com', '#000000'],
    ['uniqlo', 'Uniqlo', 'uniqlo.com', '#FF0000'],
    ['westside', 'Westside', 'westside.com', '#1C1C1E'],
    ['lifestyle', 'Lifestyle', 'lifestylestores.com', '#E21F26'],
    ['max', 'Max Fashion', 'maxfashion.in', '#0B4EA2'],
    ['tatacliq', 'Tata CLiQ', 'tatacliq.com', '#DA1C5C'],
    ['decathlon', 'Decathlon', 'decathlon.in', '#0082C3'],
    ['nike', 'Nike', 'nike.com', '#111111'],
    ['adidas', 'Adidas', 'adidas.co.in', '#000000'],
    ['puma', 'Puma', 'puma.com', '#1C1C1E'],
    ['ikea', 'IKEA', 'ikea.com', '#0058A3'],
    ['croma', 'Croma', 'croma.com', '#0B9C8F'],
    ['reliancedigital', 'Reliance Digital', 'reliancedigital.in', '#E42529'],
    ['apple', 'Apple', 'apple.com', '#1C1C1E'],
    ['lenskart', 'Lenskart', 'lenskart.com', '#000042'],
    ['firstcry', 'FirstCry', 'firstcry.com', '#F7941D'],
    ['pepperfry', 'Pepperfry', 'pepperfry.com', '#F16521'],
  ]),
  ...m('transport', [
    ['uber', 'Uber', 'uber.com', '#000000'],
    ['ola', 'Ola', 'olacabs.com', '#1C1C1E'],
    ['rapido', 'Rapido', 'rapido.bike', '#F9C935', '#1C1C1E'],
    ['nammayatri', 'Namma Yatri', 'nammayatri.in', '#FCC32C', '#1C1C1E'],
    ['metro', 'Metro', 'delhimetrorail.com', '#5E2B97'],
    ['indianoil', 'Indian Oil', 'iocl.com', '#F37022'],
    ['hp', 'HP Petrol', 'hindustanpetroleum.com', '#0057A8'],
    ['bpcl', 'Bharat Petroleum', 'bharatpetroleum.in', '#FFCC00', '#1C1C1E'],
    ['shell', 'Shell', 'shell.in', '#FBCE07', '#DD1D21'],
    ['yulu', 'Yulu', 'yulu.bike', '#2BB673'],
  ]),
  ...m('fun', [
    ['bookmyshow', 'BookMyShow', 'bookmyshow.com', '#F84464'],
    ['district', 'District', 'district.in', '#6A1B9A'],
    ['pvr', 'PVR INOX', 'pvrcinemas.com', '#1C1C1E'],
    ['netflix', 'Netflix', 'netflix.com', '#E50914'],
    ['primevideo', 'Prime Video', 'primevideo.com', '#00A8E1'],
    ['hotstar', 'JioHotstar', 'hotstar.com', '#0F1014'],
    ['spotify', 'Spotify', 'spotify.com', '#1DB954'],
    ['youtube', 'YouTube Premium', 'youtube.com', '#FF0000'],
    ['sonyliv', 'SonyLIV', 'sonyliv.com', '#1C1C1E'],
    ['steam', 'Steam', 'steampowered.com', '#171A21'],
    ['playstation', 'PlayStation', 'playstation.com', '#003791'],
    ['timezone', 'Timezone', 'timezonegames.com', '#E4002B'],
  ]),
  ...m('bills', [
    ['airtel', 'Airtel', 'airtel.in', '#E40000'],
    ['jio', 'Jio', 'jio.com', '#0F3CC9'],
    ['vi', 'Vi', 'myvi.in', '#E60000'],
    ['bsnl', 'BSNL', 'bsnl.co.in', '#1C75BC'],
    ['actfibernet', 'ACT Fibernet', 'actcorp.in', '#E2231A'],
    ['tataplay', 'Tata Play', 'tataplay.com', '#E10070'],
    ['tatapower', 'Tata Power', 'tatapower.com', '#0072BC'],
    ['adanielectricity', 'Adani Electricity', 'adanielectricity.com', '#0B74B8'],
    ['bescom', 'BESCOM', 'bescom.co.in', '#1F5AA6'],
    ['paytm', 'Paytm', 'paytm.com', '#00BAF2'],
    ['phonepe', 'PhonePe', 'phonepe.com', '#5F259F'],
    ['gpay', 'Google Pay', 'pay.google.com', '#4285F4'],
    ['cred', 'CRED', 'cred.club', '#1C1C1E'],
    ['icloud', 'iCloud+', 'icloud.com', '#3693F3'],
    ['googleone', 'Google One', 'one.google.com', '#4285F4'],
  ]),
  ...m('health', [
    ['apollo', 'Apollo 24|7', 'apollo247.com', '#00838F'],
    ['pharmeasy', 'PharmEasy', 'pharmeasy.in', '#10847E'],
    ['1mg', 'Tata 1mg', '1mg.com', '#FF6F61'],
    ['netmeds', 'Netmeds', 'netmeds.com', '#24AEB1'],
    ['practo', 'Practo', 'practo.com', '#14BEF0'],
    ['cultfit', 'cult.fit', 'cult.fit', '#1C1C1E'],
    ['medplus', 'MedPlus', 'medplusmart.com', '#0E7C3A'],
  ]),
  ...m('gifts', [
    ['fnp', 'Ferns N Petals', 'fnp.com', '#7D8035'],
    ['igp', 'IGP', 'igp.com', '#E91E63'],
    ['archies', 'Archies', 'archiesonline.com', '#D71920'],
    ['amazonpay', 'Amazon Pay gift card', 'amazon.in', '#FF9900', '#1C1C1E'],
  ]),
  ...m('travel', [
    ['makemytrip', 'MakeMyTrip', 'makemytrip.com', '#E7372A'],
    ['goibibo', 'Goibibo', 'goibibo.com', '#2276E3'],
    ['cleartrip', 'Cleartrip', 'cleartrip.com', '#F77728'],
    ['ixigo', 'ixigo', 'ixigo.com', '#FC790D'],
    ['irctc', 'IRCTC', 'irctc.co.in', '#213D77'],
    ['redbus', 'redBus', 'redbus.in', '#D84E55'],
    ['indigo', 'IndiGo', 'goindigo.in', '#001B94'],
    ['airindia', 'Air India', 'airindia.com', '#DA0E29'],
    ['akasa', 'Akasa Air', 'akasaair.com', '#FF6D38'],
    ['spicejet', 'SpiceJet', 'spicejet.com', '#E31E24'],
    ['airbnb', 'Airbnb', 'airbnb.co.in', '#FF5A5F'],
    ['oyo', 'OYO', 'oyorooms.com', '#EE2E24'],
    ['booking', 'Booking.com', 'booking.com', '#003580'],
    ['agoda', 'Agoda', 'agoda.com', '#5C2D91'],
  ]),
]

const byId = new Map(MERCHANTS.map((x) => [x.id, x]))
export const merchant = (id?: string): Merchant | undefined => (id ? byId.get(id) : undefined)

/** A category's brands, the ones you use most first. */
export function merchantsFor(category: CategoryId, expenses: Expense[]): Merchant[] {
  const uses = new Map<string, number>()
  for (const e of expenses) if (e.merchant) uses.set(e.merchant, (uses.get(e.merchant) ?? 0) + 1)
  const list = MERCHANTS.filter((x) => x.category === category)
  return list
    .map((x, i) => ({ x, i, n: uses.get(x.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((r) => r.x)
}

export function searchMerchants(q: string): Merchant[] {
  const t = q.trim().toLowerCase()
  if (!t) return MERCHANTS
  return MERCHANTS.filter((x) => x.name.toLowerCase().includes(t) || x.id.includes(t.replace(/\s+/g, '')))
}

/** The brand's own site icon, at a size good for a 40px tile on a retina screen. */
export const logoUrl = (x: Merchant) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(x.domain)}&sz=128`

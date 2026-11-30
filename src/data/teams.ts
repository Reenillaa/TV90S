import type { Sport } from '../lib/types';

export interface KnownTeam {
  key: string;
  name: string;
  short: string;
  sport: Sport;
  aliases: string[];
  /** Colores de equipación: [principal, secundario]. */
  colors: [string, string];
  /**
   * Ruta de la miniatura del escudo en upload.wikimedia.org («en|commons/thumb/x/xy/Archivo.svg»).
   * Se carga en tiempo de ejecución; los escudos no se incluyen en el build.
   */
  logo?: string;
  city?: string;
}

/** Equipos conocidos con alias habituales, colores y escudo. Las claves ya están normalizadas. */
export const KNOWN_TEAMS: KnownTeam[] = [
  // NFL
  { key: 'patriots', logo: 'en/thumb/b/b9/New_England_Patriots_logo.svg', sport: 'nfl', name: 'New England Patriots', short: 'NE', city: 'Foxborough', colors: ['#002244', '#C60C30'], aliases: ['new england patriots', 'ne patriots', 'patriots', 'new england', 'ne', 'nwe', 'pats'] },
  { key: 'bills', logo: 'commons/thumb/a/a9/Buffalo_Bills_logo_1974-present.svg', sport: 'nfl', name: 'Buffalo Bills', short: 'BUF', city: 'Orchard Park', colors: ['#00338D', '#C60C30'], aliases: ['buffalo bills', 'bills', 'buffalo', 'buf', 'buf bills'] },
  { key: 'chiefs', logo: 'commons/thumb/e/e1/Kansas_City_Chiefs_logo.svg', sport: 'nfl', name: 'Kansas City Chiefs', short: 'KC', city: 'Kansas City', colors: ['#E31837', '#FFB81C'], aliases: ['kansas city chiefs', 'chiefs', 'kansas city', 'kc', 'kc chiefs'] },
  { key: 'ravens', logo: 'en/thumb/1/16/Baltimore_Ravens_logo.svg', sport: 'nfl', name: 'Baltimore Ravens', short: 'BAL', city: 'Baltimore', colors: ['#241773', '#9E7C0C'], aliases: ['baltimore ravens', 'ravens', 'baltimore', 'bal'] },
  { key: 'eagles', logo: 'en/thumb/8/8e/Philadelphia_Eagles_logo.svg', sport: 'nfl', name: 'Philadelphia Eagles', short: 'PHI', city: 'Filadelfia', colors: ['#004C54', '#A5ACAF'], aliases: ['philadelphia eagles', 'eagles', 'philadelphia', 'phi'] },
  { key: 'cowboys', logo: 'commons/thumb/1/15/Dallas_Cowboys.svg', sport: 'nfl', name: 'Dallas Cowboys', short: 'DAL', city: 'Arlington', colors: ['#003594', '#869397'], aliases: ['dallas cowboys', 'cowboys', 'dallas', 'dal'] },
  { key: '49ers', logo: 'commons/thumb/3/3a/San_Francisco_49ers_logo.svg', sport: 'nfl', name: 'San Francisco 49ers', short: 'SF', city: 'Santa Clara', colors: ['#AA0000', '#B3995D'], aliases: ['san francisco 49ers', '49ers', 'niners', 'san francisco', 'sf'] },
  { key: 'seahawks', logo: 'en/thumb/8/8e/Seattle_Seahawks_logo.svg', sport: 'nfl', name: 'Seattle Seahawks', short: 'SEA', city: 'Seattle', colors: ['#002244', '#69BE28'], aliases: ['seattle seahawks', 'seahawks', 'seattle', 'sea'] },
  { key: 'packers', logo: 'commons/thumb/5/50/Green_Bay_Packers_logo.svg', sport: 'nfl', name: 'Green Bay Packers', short: 'GB', city: 'Green Bay', colors: ['#203731', '#FFB612'], aliases: ['green bay packers', 'packers', 'green bay', 'gb'] },
  { key: 'bears', logo: 'commons/thumb/5/5c/Chicago_Bears_logo.svg', sport: 'nfl', name: 'Chicago Bears', short: 'CHI', city: 'Chicago', colors: ['#0B162A', '#C83803'], aliases: ['chicago bears', 'bears', 'chicago', 'chi'] },
  { key: 'lions', logo: 'en/thumb/7/71/Detroit_Lions_logo.svg', sport: 'nfl', name: 'Detroit Lions', short: 'DET', city: 'Detroit', colors: ['#0076B6', '#B0B7BC'], aliases: ['detroit lions', 'lions', 'detroit', 'det'] },
  { key: 'vikings', logo: 'en/thumb/4/48/Minnesota_Vikings_logo.svg', sport: 'nfl', name: 'Minnesota Vikings', short: 'MIN', city: 'Minneapolis', colors: ['#4F2683', '#FFC62F'], aliases: ['minnesota vikings', 'vikings', 'minnesota', 'min'] },
  { key: 'jets', logo: 'en/thumb/6/6b/New_York_Jets_logo.svg', sport: 'nfl', name: 'New York Jets', short: 'NYJ', city: 'East Rutherford', colors: ['#125740', '#FFFFFF'], aliases: ['new york jets', 'ny jets', 'jets', 'nyj'] },
  { key: 'dolphins', logo: 'en/thumb/3/37/Miami_Dolphins_logo.svg', sport: 'nfl', name: 'Miami Dolphins', short: 'MIA', city: 'Miami Gardens', colors: ['#008E97', '#FC4C02'], aliases: ['miami dolphins', 'dolphins', 'miami', 'mia'] },
  // Fútbol
  { key: 'real-madrid', logo: 'en/thumb/5/56/Real_Madrid_CF.svg', sport: 'futbol', name: 'Real Madrid', short: 'RMA', city: 'Madrid', colors: ['#FEBE10', '#00529F'], aliases: ['real madrid', 'real madrid cf', 'r madrid', 'rma'] },
  { key: 'barcelona', logo: 'en/thumb/4/47/FC_Barcelona_(crest).svg', sport: 'futbol', name: 'FC Barcelona', short: 'FCB', city: 'Barcelona', colors: ['#A50044', '#004D98'], aliases: ['barcelona', 'fc barcelona', 'barca', 'fcb'] },
  { key: 'atletico', logo: 'en/thumb/f/f9/Atletico_Madrid_Logo_2024.svg', sport: 'futbol', name: 'Atlético de Madrid', short: 'ATM', city: 'Madrid', colors: ['#CB3524', '#272E61'], aliases: ['atletico madrid', 'atletico de madrid', 'atleti', 'at madrid', 'atm', 'club atletico de madrid'] },
  { key: 'sevilla', logo: 'en/thumb/3/3b/Sevilla_FC_logo.svg', sport: 'futbol', name: 'Sevilla FC', short: 'SEV', city: 'Sevilla', colors: ['#D70F21', '#F2F2F2'], aliases: ['sevilla', 'sevilla fc', 'sev'] },
  { key: 'betis', sport: 'futbol', name: 'Real Betis', short: 'BET', city: 'Sevilla', colors: ['#00954C', '#F2F2F2'], aliases: ['real betis', 'betis', 'real betis balompie', 'bet'] },
  { key: 'valencia', logo: 'en/thumb/c/ce/Valenciacf.svg', sport: 'futbol', name: 'Valencia CF', short: 'VAL', city: 'Valencia', colors: ['#EE7F00', '#1D1D1B'], aliases: ['valencia', 'valencia cf', 'val'] },
  { key: 'arsenal', logo: 'en/thumb/5/53/Arsenal_FC.svg', sport: 'futbol', name: 'Arsenal', short: 'ARS', city: 'Londres', colors: ['#EF0107', '#063672'], aliases: ['arsenal', 'arsenal fc', 'ars'] },
  { key: 'liverpool', logo: 'en/thumb/0/0c/Liverpool_FC.svg', sport: 'futbol', name: 'Liverpool', short: 'LIV', city: 'Liverpool', colors: ['#C8102E', '#00B2A9'], aliases: ['liverpool', 'liverpool fc', 'liv'] },
  { key: 'bayern', logo: 'commons/thumb/8/8d/FC_Bayern_München_logo_(2024).svg', sport: 'futbol', name: 'Bayern Múnich', short: 'BAY', city: 'Múnich', colors: ['#DC052D', '#0066B2'], aliases: ['bayern', 'bayern munich', 'bayern munchen', 'fc bayern', 'fc bayern munchen', 'bay'] },
  { key: 'inter', logo: 'commons/thumb/0/05/FC_Internazionale_Milano_2021.svg', sport: 'futbol', name: 'Inter de Milán', short: 'INT', city: 'Milán', colors: ['#0068A8', '#1D1D1B'], aliases: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale milano', 'int'] },
];

/** Artículo de Wikipedia de cada equipo, para localizar su escudo. */
export const WIKI_TITLES: Record<string, string> = {
  patriots: 'New England Patriots', bills: 'Buffalo Bills', chiefs: 'Kansas City Chiefs', ravens: 'Baltimore Ravens',
  eagles: 'Philadelphia Eagles', cowboys: 'Dallas Cowboys', '49ers': 'San Francisco 49ers', seahawks: 'Seattle Seahawks',
  packers: 'Green Bay Packers', bears: 'Chicago Bears', lions: 'Detroit Lions', vikings: 'Minnesota Vikings',
  jets: 'New York Jets', dolphins: 'Miami Dolphins', 'real-madrid': 'Real Madrid CF', barcelona: 'FC Barcelona',
  atletico: 'Atlético Madrid', sevilla: 'Sevilla FC', betis: 'Real Betis', valencia: 'Valencia CF',
  arsenal: 'Arsenal F.C.', liverpool: 'Liverpool F.C.', bayern: 'FC Bayern Munich', inter: 'Inter Milan',
};

import type { Sport } from '../lib/types';

interface KnownTeam {
  key: string;
  name: string;
  short: string;
  sport: Sport;
  aliases: string[];
}

/** Equipos conocidos con sus alias habituales. Las claves son ya normalizadas. */
export const KNOWN_TEAMS: KnownTeam[] = [
  { key: 'patriots', sport: 'nfl', name: 'New England Patriots', short: 'NE', aliases: ['new england patriots', 'ne patriots', 'patriots', 'new england', 'ne', 'nwe', 'pats'] },
  { key: 'bills', sport: 'nfl', name: 'Buffalo Bills', short: 'BUF', aliases: ['buffalo bills', 'bills', 'buffalo', 'buf', 'buf bills'] },
  { key: 'chiefs', sport: 'nfl', name: 'Kansas City Chiefs', short: 'KC', aliases: ['kansas city chiefs', 'chiefs', 'kansas city', 'kc', 'kc chiefs'] },
  { key: 'ravens', sport: 'nfl', name: 'Baltimore Ravens', short: 'BAL', aliases: ['baltimore ravens', 'ravens', 'baltimore', 'bal'] },
  { key: 'eagles', sport: 'nfl', name: 'Philadelphia Eagles', short: 'PHI', aliases: ['philadelphia eagles', 'eagles', 'philadelphia', 'phi'] },
  { key: 'cowboys', sport: 'nfl', name: 'Dallas Cowboys', short: 'DAL', aliases: ['dallas cowboys', 'cowboys', 'dallas', 'dal'] },
  { key: '49ers', sport: 'nfl', name: 'San Francisco 49ers', short: 'SF', aliases: ['san francisco 49ers', '49ers', 'niners', 'san francisco', 'sf'] },
  { key: 'seahawks', sport: 'nfl', name: 'Seattle Seahawks', short: 'SEA', aliases: ['seattle seahawks', 'seahawks', 'seattle', 'sea'] },
  { key: 'packers', sport: 'nfl', name: 'Green Bay Packers', short: 'GB', aliases: ['green bay packers', 'packers', 'green bay', 'gb'] },
  { key: 'bears', sport: 'nfl', name: 'Chicago Bears', short: 'CHI', aliases: ['chicago bears', 'bears', 'chicago', 'chi'] },
  { key: 'lions', sport: 'nfl', name: 'Detroit Lions', short: 'DET', aliases: ['detroit lions', 'lions', 'detroit', 'det'] },
  { key: 'vikings', sport: 'nfl', name: 'Minnesota Vikings', short: 'MIN', aliases: ['minnesota vikings', 'vikings', 'minnesota', 'min'] },
  { key: 'jets', sport: 'nfl', name: 'New York Jets', short: 'NYJ', aliases: ['new york jets', 'ny jets', 'jets', 'nyj'] },
  { key: 'real-madrid', sport: 'futbol', name: 'Real Madrid', short: 'RMA', aliases: ['real madrid', 'real madrid cf', 'r madrid', 'rma'] },
  { key: 'barcelona', sport: 'futbol', name: 'FC Barcelona', short: 'FCB', aliases: ['barcelona', 'fc barcelona', 'barca', 'fcb'] },
  { key: 'atletico', sport: 'futbol', name: 'Atlético de Madrid', short: 'ATM', aliases: ['atletico madrid', 'atletico de madrid', 'atleti', 'at madrid', 'atm', 'club atletico de madrid'] },
  { key: 'sevilla', sport: 'futbol', name: 'Sevilla FC', short: 'SEV', aliases: ['sevilla', 'sevilla fc', 'sev'] },
  { key: 'betis', sport: 'futbol', name: 'Real Betis', short: 'BET', aliases: ['real betis', 'betis', 'real betis balompie', 'bet'] },
  { key: 'valencia', sport: 'futbol', name: 'Valencia CF', short: 'VAL', aliases: ['valencia', 'valencia cf', 'val'] },
  { key: 'arsenal', sport: 'futbol', name: 'Arsenal', short: 'ARS', aliases: ['arsenal', 'arsenal fc', 'ars'] },
  { key: 'liverpool', sport: 'futbol', name: 'Liverpool', short: 'LIV', aliases: ['liverpool', 'liverpool fc', 'liv'] },
  { key: 'bayern', sport: 'futbol', name: 'Bayern Múnich', short: 'BAY', aliases: ['bayern', 'bayern munich', 'bayern munchen', 'fc bayern', 'fc bayern munchen', 'bay'] },
  { key: 'inter', sport: 'futbol', name: 'Inter de Milán', short: 'INT', aliases: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale milano', 'int'] },
];

// Custom league files: real or made-up teams and players, loaded by the player on
// their own device. The published game ships none; this only reads what you give it.
// The file is untrusted data: every field is checked, nothing in it is executed.
import type { Position, Ratings } from "../db/schema";
import { RATING_KEYS } from "../engine/players";
import { tr } from "../i18n";

export const LEAGUE_FILE_FORMAT = "hoops-gm-league";
export const MAX_LEAGUE_FILE_BYTES = 5 * 1024 * 1024;

export interface CustomPlayer {
  name: string;
  position: Position;
  age: number;
  heightCm: number;
  overall: number;
  potential: number;
  /** Optional skill shape; the game fits it to `overall`. */
  ratings?: Partial<Ratings>;
  contract: { salary: number; years: number }; // salary in thousands per year
  injury: { type: string; gamesRemaining: number } | null;
}

export interface CustomTeam {
  city: string;
  name: string;
  abbrev: string;
  conference: 0 | 1;
  colors: { primary: string; secondary: string };
  players: CustomPlayer[];
}

export interface CustomLeague {
  name: string;
  season: number;
  teams: CustomTeam[];
  salaryCap?: number;
  luxuryTax?: number;
}

const POSITIONS: Position[] = ["PG", "SG", "SF", "PF", "C"];
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Reads and checks a league file. Throws a plain-language error naming what is wrong. */
export function parseLeagueFile(text: string): CustomLeague {
  if (text.length > MAX_LEAGUE_FILE_BYTES) throw new Error(tr("檔案太大（上限 5 MB）", "File is too large (limit 5 MB)"));
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error(tr("不是有效的 JSON 檔案", "Not a valid JSON file")); }
  const o = raw as Record<string, unknown>;
  if (!o || o.format !== LEAGUE_FILE_FORMAT) throw new Error(tr("不是 Hoops GM 的聯盟檔案", "Not a Hoops GM league file"));
  if (!Array.isArray(o.teams)) throw new Error(tr("檔案裡沒有球隊", "The file has no teams"));
  const teams = o.teams as Record<string, unknown>[];
  if (teams.length < 4 || teams.length > 30 || teams.length % 2 !== 0) {
    throw new Error(tr(`球隊數要是 4 到 30 之間的偶數（目前 ${teams.length}）`, `Number of teams must be an even number from 4 to 30 (it has ${teams.length})`));
  }
  const str = (v: unknown, what: string, max = 40) => {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error(tr(`${what}無效`, `Invalid ${what}`));
    return v.trim();
  };
  const int = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : fallback;

  const seen = new Set<string>();
  const parsed: CustomTeam[] = teams.map((t, i) => {
    const where = tr(`第 ${i + 1} 隊的`, `team ${i + 1} `);
    const abbrev = str(t.abbrev, where + tr("縮寫", "abbreviation"), 4).toUpperCase();
    if (seen.has(abbrev)) throw new Error(tr(`球隊縮寫 ${abbrev} 重複`, `Team abbreviation ${abbrev} is used twice`));
    seen.add(abbrev);
    const colors = (t.colors ?? {}) as Record<string, unknown>;
    const players = Array.isArray(t.players) ? (t.players as Record<string, unknown>[]) : [];
    if (players.length === 0) throw new Error(tr(`${abbrev} 沒有球員`, `${abbrev} has no players`));
    if (players.length > 25) throw new Error(tr(`${abbrev} 球員太多（最多 25 人）`, `${abbrev} has too many players (25 at most)`));
    return {
      city: str(t.city, where + tr("城市", "city")),
      name: str(t.name, where + tr("隊名", "name")),
      abbrev,
      conference: t.conference === "West" || t.conference === 1 ? 1 : 0,
      colors: {
        primary: typeof colors.primary === "string" && HEX.test(colors.primary) ? colors.primary : "#444b55",
        secondary: typeof colors.secondary === "string" && HEX.test(colors.secondary) ? colors.secondary : "#e5e7eb",
      },
      players: players.map((p, j) => {
        const pw = tr(`${abbrev} 第 ${j + 1} 位球員的`, `${abbrev} player ${j + 1} `);
        const overall = int(p.overall, 25, 99, NaN);
        if (Number.isNaN(overall)) throw new Error(pw + tr("總評無效", "overall is missing"));
        const ratingsIn = (p.ratings ?? null) as Record<string, unknown> | null;
        const ratings = ratingsIn
          ? Object.fromEntries(RATING_KEYS.filter((k) => typeof ratingsIn[k] === "number").map((k) => [k, int(ratingsIn[k], 1, 99, 50)]))
          : undefined;
        const c = (p.contract ?? {}) as Record<string, unknown>;
        const inj = (p.injury ?? null) as Record<string, unknown> | null;
        const position = POSITIONS.includes(p.position as Position) ? (p.position as Position) : "SF";
        return {
          name: str(p.name, pw + tr("姓名", "name"), 60),
          position,
          age: int(p.age, 17, 45, 25),
          heightCm: int(p.heightCm, 160, 240, 200),
          overall,
          potential: Math.max(overall, int(p.potential, 25, 99, overall)),
          ratings: ratings as Partial<Ratings> | undefined,
          contract: { salary: int(c.salary, 500, 80000, 1100), years: int(c.years, 1, 5, 1) },
          injury: inj && typeof inj.type === "string" ? { type: inj.type.slice(0, 40), gamesRemaining: int(inj.gamesRemaining, 1, 82, 3) } : null,
        };
      }),
    };
  });
  return {
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 40) : tr("自訂聯盟", "Custom league"),
    season: int(o.season, 1950, 2200, 2027),
    teams: parsed,
    salaryCap: typeof o.salaryCap === "number" ? int(o.salaryCap, 10000, 500000, 0) : undefined,
    luxuryTax: typeof o.luxuryTax === "number" ? int(o.luxuryTax, 10000, 600000, 0) : undefined,
  };
}

/** First and last name from one string: everything before the last space is the first name. */
export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  // Keep suffixes with the last name: "Ron Harper Jr." -> "Ron" + "Harper Jr."
  const suffix = /^(Jr\.?|Sr\.?|II|III|IV|V)$/i;
  if (parts.length >= 3 && suffix.test(parts[parts.length - 1])) {
    return { firstName: parts.slice(0, -2).join(" "), lastName: parts.slice(-2).join(" ") };
  }
  return parts.length === 1 ? { firstName: "", lastName: parts[0] } : { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

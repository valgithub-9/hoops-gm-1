import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { FREE_AGENT, SaveDb } from "../db/schema";
import { advanceThrough } from "../data/advance";
import { parseLeagueFile, splitName } from "../data/customLeague";
import { createLeague } from "../data/league";
import { fitRatings, overall } from "../engine/players";
import { payroll } from "../rules/cap";

const db = new SaveDb();

/** A small made-up league in the file format. Real files look the same, just bigger. */
function file(teams = 4, perTeam = 17) {
  return {
    format: "hoops-gm-league", version: 1, name: "Test League", season: 2031,
    teams: Array.from({ length: teams }, (_, t) => ({
      city: `City ${t}`, name: `Team${t}`, abbrev: `T${t}`, conference: t < teams / 2 ? "East" : "West",
      colors: { primary: "#112233", secondary: "#ffffff" },
      players: Array.from({ length: perTeam }, (_, i) => ({
        name: i === 0 ? `Star Player${t} Jr.` : `Player ${t}-${i}`,
        position: ["PG", "SG", "SF", "PF", "C"][i % 5], age: 22 + (i % 12), heightCm: 190 + i,
        overall: 90 - i * 3 - t, potential: 92 - i * 3,
        ratings: i === 0 ? { three: 95, inside: 40, passing: 70 } : undefined,
        contract: { salary: 40000 - i * 2000, years: 1 + (i % 4) },
        injury: i === 1 ? { type: "Sprained ankle", gamesRemaining: 4 } : null,
      })),
    })),
  };
}

describe("league files", () => {
  it("rejects files that are not league files, with a reason", () => {
    expect(() => parseLeagueFile("{oops")).toThrow(/JSON/);
    expect(() => parseLeagueFile(JSON.stringify({ format: "other" }))).toThrow(/不是|Not/);
    expect(() => parseLeagueFile(JSON.stringify({ ...file(), teams: file(3).teams }))).toThrow(/偶數|even/);
    const dup = file(); dup.teams[1].abbrev = "T0";
    expect(() => parseLeagueFile(JSON.stringify(dup))).toThrow(/T0/);
    const noOvr = file(); (noOvr.teams[0].players[0] as Record<string, unknown>).overall = "great";
    expect(() => parseLeagueFile(JSON.stringify(noOvr))).toThrow();
  });

  it("splits names, keeping suffixes with the last name", () => {
    expect(splitName("Ron Harper Jr.")).toEqual({ firstName: "Ron", lastName: "Harper Jr." });
    expect(splitName("Mara Okafor-Lindqvist")).toEqual({ firstName: "Mara", lastName: "Okafor-Lindqvist" });
    expect(splitName("Kestrel")).toEqual({ firstName: "", lastName: "Kestrel" });
  });

  it("fits ratings to the overall while keeping the shape", () => {
    for (const target of [40, 60, 75, 90]) {
      const r = fitRatings("SG", target, { three: 95, inside: 40 });
      expect(Math.abs(overall("SG", r) - target)).toBeLessThanOrEqual(1);
      expect(r.three).toBeGreaterThan(r.inside);
    }
  });

  it("starts a league from the file: real contracts, best 15 kept, injuries, a cap from the payrolls", async () => {
    const custom = parseLeagueFile(JSON.stringify(file()));
    const id = await createLeague(db, { name: "", numTeams: 0, gamesPerSeason: 20, userTeamIndex: 1, difficulty: "normal", seed: "c", custom });
    const league = (await db.leagues.get(id))!;
    expect(league.name).toBe("Test League");
    expect(league.season).toBe(2031);
    const teams = await db.teams.where("leagueId").equals(id).toArray();
    expect(teams.map((t) => t.abbrev).sort()).toEqual(["T0", "T1", "T2", "T3"]);
    expect(teams.find((t) => t.isUser)!.abbrev).toBe("T1");
    const contracts = await db.contracts.where("leagueId").equals(id).toArray();
    for (const t of teams) {
      const roster = await db.players.where("[leagueId+teamId]").equals([id, t.id]).toArray();
      expect(roster).toHaveLength(15);
      const star = roster.find((p) => p.lastName.startsWith("Player") && p.lastName.endsWith("Jr."))!;
      expect(star.firstName).toBe("Star");
      expect(contracts.find((c) => c.playerId === star.id)!.salaryPerYear).toBe(40000);
      expect(roster.filter((p) => p.injury)).toHaveLength(1);
    }
    // The two weakest per team became free agents.
    const fas = await db.players.where("[leagueId+teamId]").equals([id, FREE_AGENT]).toArray();
    expect(fas.filter((p) => p.firstName === "Player").length).toBe(8);
    // Cap just under the median payroll, so some teams have room and some do not.
    const pays = teams.map((t) => payroll(contracts, t.id, league.season));
    expect(pays.some((p) => p > league.settings.salaryCap)).toBe(true);
    expect(league.settings.luxuryTax).toBeGreaterThan(league.settings.salaryCap);
    // And it plays.
    await advanceThrough(db, id);
    expect((await db.leagues.get(id))!.day).toBe(20);
  }, 60_000);
});

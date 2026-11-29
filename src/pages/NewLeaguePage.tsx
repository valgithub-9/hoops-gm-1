import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Dices, FileUp } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field, Input, Select } from "../components/ui/Field";
import { Ovr } from "../components/ui/RatingBar";
import { TeamChip } from "../components/ui/TeamChip";
import { parseLeagueFile, type CustomLeague } from "../data/customLeague";
import { previewTeams } from "../data/league";
import { sim } from "../worker/client";
import { cn } from "../lib/cn";
import { tr } from "../i18n";

const randomSeed = () => Math.random().toString(36).slice(2, 10);
const TEAM_COUNTS = [8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30];
const gameCounts = () => [{ v: 82, label: tr("82 場（完整賽季）", "82 games (full season)") }, { v: 41, label: tr("41 場（半季）", "41 games (half season)") }, { v: 20, label: tr("20 場（快速）", "20 games (quick)") }];

type TeamChoice = { city: string; name: string; abbrev: string; colors: { primary: string }; conference: 0 | 1; best?: { name: string; overall: number } };

// S02
export function NewLeaguePage() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"random" | "file">("random");
  const [custom, setCustom] = useState<CustomLeague | null>(null);
  const [fileError, setFileError] = useState<string>();
  const [name, setName] = useState(() => tr("我的聯盟", "My League"));
  const [numTeams, setNumTeams] = useState(30);
  const [games, setGames] = useState(82);
  const [difficulty, setDifficulty] = useState<"easy" | "normal" | "hard">("normal");
  const [seed, setSeed] = useState(randomSeed);
  const [teamIndex, setTeamIndex] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();
  const generated = useMemo(() => previewTeams(seed, numTeams), [seed, numTeams]);

  const fromFile = mode === "file";
  const teams: TeamChoice[] = fromFile
    ? (custom?.teams ?? []).map((t) => {
        const best = [...t.players].sort((a, b) => b.overall - a.overall)[0];
        return { ...t, best: best && { name: best.name, overall: best.overall } };
      })
    : generated.map((t, i) => ({ ...t, conference: i < numTeams / 2 ? 0 : 1 }));
  const count = teams.length;
  const nameError = name.trim().length === 0 ? tr("請輸入聯盟名稱", "Enter a league name") : name.length > 40 ? tr("最多 40 字", "40 characters at most") : undefined;
  const chosen = teams[Math.min(teamIndex, Math.max(0, count - 1))];

  const load = async (f: File | undefined) => {
    if (!f) return;
    setFileError(undefined);
    try {
      const league = parseLeagueFile(await f.text());
      setCustom(league);
      setName(league.name);
      setTeamIndex(0);
    } catch (e) {
      setCustom(null);
      setFileError(e instanceof Error ? e.message : String(e));
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const create = async () => {
    if (nameError || (fromFile && !custom)) return;
    setCreating(true);
    setError(undefined);
    try {
      const id = await sim.createLeague({
        name, numTeams: count, gamesPerSeason: games, userTeamIndex: Math.min(teamIndex, count - 1), difficulty, seed,
        custom: fromFile ? custom! : undefined,
      });
      navigate(`/l/${id}/team`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCreating(false);
    }
  };

  const tab = (m: "random" | "file", label: string) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setTeamIndex(0); }}
      className={cn("rounded-md px-4 h-[40px] text-sm font-semibold", mode === m ? "bg-accent text-on-accent" : "bg-surface-raised text-text-muted hover:text-text")}>
      {label}
    </button>
  );

  return (
    <div className="min-h-dvh px-4 py-6">
      <div className="mx-auto max-w-[880px] space-y-6">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{tr("返回", "Back")}</Link>
        <h1 className="font-display text-xl uppercase tracking-wide">{tr("開新聯盟", "New league")}</h1>

        <div role="tablist" aria-label={tr("聯盟來源", "Where the league comes from")} className="flex flex-wrap gap-2">
          {tab("random", tr("隨機虛構聯盟", "Random fictional league"))}
          {tab("file", tr("從聯盟檔案載入", "Load a league file"))}
        </div>

        {fromFile && (
          <Card title={tr("聯盟檔案", "League file")}>
            <div className="space-y-3">
              <p className="text-sm text-text-muted">
                {tr("載入 .json 聯盟檔案，可以用真實或自己編的球隊和球員來玩。檔案只會存在這個瀏覽器裡，不會上傳到任何地方。",
                  "Load a .json league file to play with real or made-up teams and players. The file stays in this browser; nothing is uploaded.")}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={() => fileInput.current?.click()}><FileUp className="size-4" aria-hidden />{tr("選擇檔案", "Choose file")}</Button>
                <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" aria-label={tr("選擇聯盟檔案", "Choose a league file")} onChange={(e) => load(e.target.files?.[0])} />
                {custom && (
                  <span className="text-sm text-success" role="status">
                    {tr(`已載入「${custom.name}」：${custom.teams.length} 隊、${custom.teams.reduce((n, t) => n + t.players.length, 0)} 位球員，${custom.season} 球季`,
                      `Loaded "${custom.name}": ${custom.teams.length} teams, ${custom.teams.reduce((n, t) => n + t.players.length, 0)} players, ${custom.season} season`)}
                  </span>
                )}
              </div>
              {fileError && <p className="text-sm text-danger" role="alert">{tr("無法載入：", "Could not load it: ")}{fileError}</p>}
              <p className="text-xs text-text-subtle">
                {tr("每隊保留總評最高的 15 人，其餘成為自由球員；不足 13 人會補上替補球員。選秀新秀為虛構球員。",
                  "Each team keeps its 15 best players by overall; the rest become free agents, and short rosters get depth players. Draft prospects are fictional.")}
              </p>
            </div>
          </Card>
        )}

        <Card title={tr("聯盟設定", "League settings")}>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={tr("聯盟名稱", "League name")} error={nameError}>{(f) =>
              <Input id={f.id} aria-invalid={f.invalid} aria-describedby={f.describedBy} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Field label={tr("難度", "Difficulty")} hint={tr("會影響 AI 交易的精明程度", "How hard the AI bargains in trades")}>{(f) =>
              <Select id={f.id} aria-describedby={f.describedBy} value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
                <option value="easy">{tr("輕鬆", "Easy")}</option><option value="normal">{tr("一般", "Normal")}</option><option value="hard">{tr("困難", "Hard")}</option>
              </Select>}
            </Field>
            {!fromFile && (
              <Field label={tr("球隊數", "Teams")}>{(f) =>
                <Select id={f.id} value={numTeams} onChange={(e) => setNumTeams(+e.target.value)}>
                  {TEAM_COUNTS.map((n) => <option key={n} value={n}>{tr(`${n} 隊`, `${n} teams`)}</option>)}
                </Select>}
              </Field>
            )}
            <Field label={tr("每季場數", "Games per season")}>{(f) =>
              <Select id={f.id} value={games} onChange={(e) => setGames(+e.target.value)}>
                {gameCounts().map((g) => <option key={g.v} value={g.v}>{g.label}</option>)}
              </Select>}
            </Field>
          </div>
        </Card>

        {(!fromFile || custom) && (
          <Card title={tr("選擇你的球隊", "Choose your team")} action={!fromFile && (
            <Button size="sm" variant="secondary" onClick={() => { setSeed(randomSeed()); setTeamIndex(0); }}>
              <Dices className="size-4" aria-hidden />{tr("重新產生聯盟", "New random league")}
            </Button>
          )}>
            {!fromFile && <p className="mb-3 text-xs text-text-subtle">{tr("聯盟種子：", "League seed: ")}<span className="font-mono">{seed}</span>{tr("。同一個種子會產生同樣的聯盟。", ". The same seed always makes the same league.")}</p>}
            <div role="radiogroup" aria-label={tr("選擇球隊", "Choose a team")} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {teams.map((t, i) => {
                const selected = i === teamIndex;
                return (
                  <button key={t.abbrev} type="button" role="radio" aria-checked={selected} onClick={() => setTeamIndex(i)}
                    className={cn("flex items-center gap-3 rounded-md border p-2 text-left transition-colors duration-fast",
                      selected ? "border-accent bg-accent/10 shadow-glow" : "border-border bg-surface-raised hover:border-border-input")}>
                    <TeamChip abbrev={t.abbrev} primary={t.colors.primary} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display uppercase">{t.city} {t.name}</span>
                      <span className="block truncate text-xs text-text-muted">
                        {t.conference === 0 ? tr("東區", "East") : tr("西區", "West")}{t.best ? ` · ${t.best.name}` : ""}
                      </span>
                    </span>
                    {t.best && <Ovr value={t.best.overall} size="sm" />}
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        {error && <p className="rounded-md border border-danger/40 p-3 text-sm text-danger" role="alert">{tr("建立失敗：", "Could not create the league: ")}{error}</p>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => navigate("/")}>{tr("取消", "Cancel")}</Button>
          <Button size="lg" loading={creating} disabled={!!nameError || (fromFile && !custom)} onClick={create}>
            {creating ? tr("產生聯盟中…", "Creating league…")
              : fromFile && !custom ? tr("先載入檔案", "Load a file first")
              : tr(`接手 ${chosen?.name ?? ""}`, `Take over the ${chosen?.name ?? ""}`)}
          </Button>
        </div>
      </div>
    </div>
  );
}

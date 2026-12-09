// Stage 0 of the Sim tab plan: record how the Birdies course generator and d20 putting behave
// today, so the TypeScript port can be checked against them. Compiled together with the
// UNCHANGED engine sources from C:\dev\birdies-unity\Assets\Scripts\Engine by run.ps1.
// Nothing in the Birdies project is written to.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using Birdies.Engine;

internal static class Exporter
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    static string F(double v) => v.ToString("R", Inv);
    static string Q(string s) => "\"" + (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
    static string P(Vec2 p) => "[" + F(p.X) + "," + F(p.Y) + "]";

    static int Main(string[] args)
    {
        string outDir = Path.GetFullPath(args[0]);
        string birdiesRoot = args[1];
        int seeds = args.Length > 2 ? int.Parse(args[2], Inv) : 12;
        Directory.CreateDirectory(outDir);
        var started = DateTime.UtcNow;

        Comparison(outDir, seeds);
        LatestFixtures(outDir, seeds);
        SavedCourses(outDir, Path.Combine(birdiesRoot, "Assets", "Resources", "Birdies", "Courses"));
        PuttingFixtures(outDir);

        Console.WriteLine($"Done in {(DateTime.UtcNow - started).TotalSeconds:0} s");
        return 0;
    }

    // ------------------------------------------------------------------ hole statistics
    const string StatsHeader = "generation,mode,biome,seed,hole,par,yards,archetype,doglegs,attempts,fallback,valid,greenside_bunkers,fairway_bunkers,pot_bunkers,ponds,creeks,water_cells,rocks,shore_rocks,tree_cells,tree_top_avg_yd,tree_base_avg_yd,green_cells,green_family,pin_spots,fairway_width,elevation_change_ft,island,grid_w,grid_h,rejections";

    static string Stats(int gen, string mode, BiomeId biome, uint seed, GeneratedHole g)
    {
        var h = g.Hole;
        var grid = h.Grid;
        int water = 0, trees = 0, green = 0;
        double top = 0, bas = 0;
        for (int i = 0; i < grid.Length; i++)
        {
            var s = grid.Surface[i];
            if (s == Surface.Water) water++;
            else if (s == Surface.Green) green++;
            else if (s == Surface.Trees)
            {
                trees++;
                var c = new Vec2((i % grid.Width + 0.5) * grid.CellYards, (i / grid.Width + 0.5) * grid.CellYards);
                var t = Flight.TreeOver(h, c).GetValueOrDefault();
                top += t.Top; bas += t.Base;
            }
        }
        int Kind(BunkerKind k) => h.Bunkers?.Count(b => b.Kind == k) ?? 0;
        return string.Join(",", new[]
        {
            gen.ToString(Inv), mode, biome.ToString(), seed.ToString(Inv), h.Number.ToString(Inv), h.Par.ToString(Inv),
            h.Yards.ToString(Inv), h.Archetype.ToString(), (h.Doglegs?.Count ?? 0).ToString(Inv),
            g.Attempts.ToString(Inv), g.Fallback ? "1" : "0", g.Validation != null && g.Validation.Ok ? "1" : "0",
            Kind(BunkerKind.Greenside).ToString(Inv), Kind(BunkerKind.Fairway).ToString(Inv), Kind(BunkerKind.Pot).ToString(Inv),
            (h.Water?.Count(w => w.Kind == WaterKind.Pond) ?? 0).ToString(Inv), (h.Water?.Count(w => w.Kind == WaterKind.Creek) ?? 0).ToString(Inv),
            water.ToString(Inv), (h.Rocks?.Count ?? 0).ToString(Inv), h.ShoreRocks.ToString(Inv),
            trees.ToString(Inv), trees > 0 ? (top / trees).ToString("0.00", Inv) : "", trees > 0 ? (bas / trees).ToString("0.00", Inv) : "",
            green.ToString(Inv), h.GreenFamily.ToString(Inv), h.PinCandidates.Count.ToString(Inv), h.FairwayWidth.ToString(Inv),
            h.ElevationChange.ToString("0.0", Inv), h.Island ? "1" : "0", grid.Width.ToString(Inv), grid.Height.ToString(Inv),
            (g.Rejected?.Count ?? 0).ToString(Inv),
        });
    }

    static uint SeedFor(int i) => Noise.HashSeed(20261209u, (uint)i);

    static List<GeneratedHole> Make(CoursePlan plan) =>
        Enumerable.Range(0, plan.Count).AsParallel().AsOrdered().Select(plan.Make).ToList();

    // ------------------------------------------------------------------ generation 3 vs 4 vs 5
    static void Comparison(string outDir, int seeds)
    {
        var lines = new List<string> { StatsHeader };
        var oldBiomes = new[] { BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Tropical };
        foreach (int gen in new[] { 3, 4 })
            foreach (var biome in oldBiomes)
                for (int s = 0; s < seeds; s++)
                {
                    uint seed = SeedFor(s);
                    var plan = CourseBuilder.PlanCourse(seed, biome, gen, 18);
                    foreach (var g in Make(plan)) lines.Add(Stats(gen, "Normal", biome, seed, g));
                    Console.WriteLine($"gen {gen} {biome} seed {s + 1}/{seeds}");
                }
        foreach (var mode in new[] { CourseMode.Normal, CourseMode.ParThree, CourseMode.Championship })
            foreach (var biome in CourseDesign.Settings)
                for (int s = 0; s < seeds; s++)
                {
                    uint seed = SeedFor(s);
                    var design = new CourseDesign(seed, mode, biome, 18);
                    foreach (var g in Make(design.Plan())) lines.Add(Stats(5, mode.ToString(), biome, seed, g));
                    Console.WriteLine($"gen 5 {mode} {biome} seed {s + 1}/{seeds}");
                }
        File.WriteAllLines(Path.Combine(outDir, "generator-comparison.csv"), lines);
    }

    // ------------------------------------------------------------------ latest generator fixtures
    static void LatestFixtures(string outDir, int seeds)
    {
        var sb = new StringBuilder();
        sb.Append("{\"about\":\"Birdies generation 5 (CourseDesign, SAS1 codes): one record per hole. fingerprint = CourseIdentity.HoleFingerprint (SHA-256 of grid surface, feature, elevation, firmness, tree base/top, conditions).\",\"holes\":[\n");
        bool first = true;
        int full = 0;
        // FileMode.Create replaces the zip from an earlier run.
        using (var zipFile = new FileStream(Path.Combine(outDir, "latest-full-holes.zip"), FileMode.Create))
        using (var zip = new ZipArchive(zipFile, ZipArchiveMode.Create))
        {
            foreach (var mode in new[] { CourseMode.Normal, CourseMode.ParThree, CourseMode.Championship })
                foreach (var biome in CourseDesign.Settings)
                    for (int s = 0; s < seeds; s++)
                    {
                        var design = new CourseDesign(SeedFor(s), mode, biome, 18);
                        var holes = Make(design.Plan());
                        for (int i = 0; i < holes.Count; i++)
                        {
                            var g = holes[i];
                            var h = g.Hole;
                            if (!first) sb.Append(",\n");
                            first = false;
                            sb.Append("{\"code\":").Append(Q(design.Code)).Append(",\"hole\":").Append(i + 1)
                              .Append(",\"seed\":").Append(h.Seed).Append(",\"par\":").Append(h.Par).Append(",\"yards\":").Append(h.Yards)
                              .Append(",\"archetype\":").Append(Q(h.Archetype.ToString())).Append(",\"attempts\":").Append(g.Attempts)
                              .Append(",\"fallback\":").Append(g.Fallback ? "true" : "false")
                              .Append(",\"tee\":").Append(P(h.Tee)).Append(",\"pin\":").Append(P(h.Pin))
                              .Append(",\"pins\":[").Append(string.Join(",", h.PinCandidates.Select(P))).Append("]")
                              .Append(",\"fingerprint\":").Append(Q(CourseIdentity.HoleFingerprint(h))).Append("}");
                            // Full grids for hole 1 of each mode/biome on the first seed (15 holes).
                            if (s == 0 && i == 0) { WriteFullHole(zip, $"{mode}-{biome}-s{s + 1}-h{i + 1}.json", design.Code, g); full++; }
                        }
                    }
        }
        sb.Append("\n]}\n");
        File.WriteAllText(Path.Combine(outDir, "latest-fingerprints.json"), sb.ToString());
        Console.WriteLine($"latest fixtures written, {full} full holes");
    }

    static void WriteFullHole(ZipArchive zip, string name, string code, GeneratedHole g)
    {
        var h = g.Hole;
        var grid = h.Grid;
        var surf = new byte[grid.Length];
        var feat = new byte[grid.Length];
        var elev = new byte[grid.Length * 4];
        var firm = new byte[grid.Length * 4];
        var tops = new byte[grid.Length * 4];
        var bases = new byte[grid.Length * 4];
        for (int i = 0; i < grid.Length; i++)
        {
            surf[i] = (byte)grid.Surface[i];
            feat[i] = unchecked((byte)grid.Feature[i]);
            Buffer.BlockCopy(BitConverter.GetBytes(grid.Elevation[i]), 0, elev, i * 4, 4);
            Buffer.BlockCopy(BitConverter.GetBytes(grid.Firmness[i]), 0, firm, i * 4, 4);
            if (grid.Surface[i] == Surface.Trees)
            {
                var c = new Vec2((i % grid.Width + 0.5) * grid.CellYards, (i / grid.Width + 0.5) * grid.CellYards);
                var t = Flight.TreeOver(h, c).GetValueOrDefault();
                Buffer.BlockCopy(BitConverter.GetBytes((float)t.Top), 0, tops, i * 4, 4);
                Buffer.BlockCopy(BitConverter.GetBytes((float)t.Base), 0, bases, i * 4, 4);
            }
        }
        string Blob(Blob b) => "{\"c\":" + P(b.Center) + ",\"ra\":" + F(b.Ra) + ",\"rb\":" + F(b.Rb) + ",\"angle\":" + F(b.Angle) + ",\"wobble\":" + F(b.Wobble) + ",\"seed\":" + b.Seed + "}";
        var c0 = h.Conditions;
        string json = "{\"code\":" + Q(code) + ",\"number\":" + h.Number + ",\"seed\":" + h.Seed + ",\"par\":" + h.Par + ",\"yards\":" + h.Yards +
            ",\"biome\":" + Q(h.Biome.ToString()) + ",\"generation\":" + h.Generation + ",\"archetype\":" + Q(h.Archetype.ToString()) +
            ",\"tee\":" + P(h.Tee) + ",\"teeDirection\":" + P(h.TeeDirection) + ",\"pin\":" + P(h.Pin) +
            ",\"path\":[" + string.Join(",", (h.Path ?? new List<Vec2>()).Select(P)) + "]" +
            ",\"pins\":[" + string.Join(",", h.PinCandidates.Select(P)) + "]" +
            ",\"green\":" + Blob(h.Green) + ",\"greenLobes\":[" + string.Join(",", h.GreenLobes.Select(Blob)) + "]" +
            ",\"bunkers\":[" + string.Join(",", h.Bunkers.Select(b => "{\"kind\":" + Q(b.Kind.ToString()) + ",\"depth\":" + F(b.Depth) + ",\"shape\":" + Blob(b) + "}")) + "]" +
            ",\"rocks\":[" + string.Join(",", h.Rocks.Select(Blob)) + "]" +
            ",\"water\":[" + string.Join(",", h.Water.Select(w => "{\"kind\":" + Q(w.Kind.ToString()) + ",\"stakes\":" + Q(w.Stakes.ToString()) + "}")) + "]" +
            ",\"conditions\":{\"stimp\":" + F(c0.Stimp) + ",\"windMph\":" + F(c0.WindMph) + ",\"windFromDeg\":" + F(c0.WindFromDeg) +
            ",\"firmness\":" + F(c0.Firmness) + ",\"fairwaySpeed\":" + F(c0.FairwaySpeed) + ",\"spinGrip\":" + F(c0.SpinGrip) + "}" +
            ",\"grid\":{\"width\":" + grid.Width + ",\"height\":" + grid.Height + ",\"cellYards\":" + grid.CellYards +
            ",\"note\":\"base64, row-major from (0,0); surface/feature bytes (feature is sbyte, -1 = none); elevation feet, firmness, treeTop/treeBase yards as little-endian float32\"" +
            ",\"surface\":\"" + Convert.ToBase64String(surf) + "\",\"feature\":\"" + Convert.ToBase64String(feat) +
            "\",\"elevation\":\"" + Convert.ToBase64String(elev) + "\",\"firmness\":\"" + Convert.ToBase64String(firm) +
            "\",\"treeTop\":\"" + Convert.ToBase64String(tops) + "\",\"treeBase\":\"" + Convert.ToBase64String(bases) + "\"}" +
            ",\"fingerprint\":" + Q(CourseIdentity.HoleFingerprint(h)) + "}";
        var entry = zip.CreateEntry(name, CompressionLevel.Optimal);
        using (var w = new StreamWriter(entry.Open())) w.Write(json);
    }

    // ------------------------------------------------------------------ saved courses (Season 1, Ironstone Ledge…)
    static void SavedCourses(string outDir, string dir)
    {
        var sb = new StringBuilder("{\"courses\":[\n");
        bool first = true;
        foreach (var file in Directory.GetFiles(dir, "*.txt").OrderBy(f => f))
        {
            var recipe = CourseRecipe.Parse(File.ReadAllText(file));
            var course = recipe.Build(out var drifted);
            var profile = recipe.ResolveConditions();
            var holes = Enumerable.Range(0, recipe.Holes.Count).Select(i =>
            {
                var h = recipe.BuildHole(i, profile);
                return "{\"hole\":" + (i + 1) + ",\"par\":" + h.Par + ",\"yards\":" + h.Yards + ",\"edited\":" + (recipe.Holes[i].Edited ? "true" : "false") +
                       ",\"fingerprint\":" + Q(CourseIdentity.HoleFingerprint(h)) + "}";
            });
            if (!first) sb.Append(",\n");
            first = false;
            sb.Append("{\"file\":").Append(Q(Path.GetFileName(file))).Append(",\"name\":").Append(Q(recipe.Name))
              .Append(",\"generation\":").Append(recipe.Generation).Append(",\"biome\":").Append(Q(recipe.Biome.ToString()))
              .Append(",\"drifted\":[").Append(string.Join(",", drifted)).Append("]")
              .Append(",\"courseFingerprint\":").Append(Q(CourseIdentity.Fingerprint(recipe)))
              .Append(",\"holes\":[").Append(string.Join(",", holes)).Append("]}");
            File.Copy(file, Path.Combine(outDir, "saved-" + Path.GetFileName(file)), true);
            Console.WriteLine($"saved course {Path.GetFileName(file)}: gen {recipe.Generation}, drifted {drifted.Count}");
        }
        sb.Append("\n]}\n");
        File.WriteAllText(Path.Combine(outDir, "saved-courses.json"), sb.ToString());
    }

    // ------------------------------------------------------------------ d20 putting (v2, as the game uses it)
    static void PuttingFixtures(string outDir)
    {
        var sb = new StringBuilder("{\"ladder\":[\n");
        var rows = new List<string>();
        for (double feet = 0.5; feet <= 80.0001; feet += 0.5)
            rows.Add("{\"feet\":" + F(feet) + ",\"dc\":" + Putting.LadderDc(feet) + ",\"tourDc\":" + Putting.TourLadderDc(feet) +
                     ",\"tourMake\":" + F(Putting.TourMake(feet)) + ",\"tapIn\":" + (Putting.IsTapIn(feet) ? "true" : "false") + "}");
        sb.Append(string.Join(",\n", rows)).Append("\n],\"makeRange\":[");
        sb.Append(string.Join(",", Enumerable.Range(1, 30).Select(t => "{\"total\":" + t + ",\"feet\":" + F(Putting.MakeRange(t)) + "}")));
        sb.Append("],\"leave\":[\n");
        rows.Clear();
        foreach (double feet in new[] { 3.0, 6, 10, 15, 20, 30, 45, 60 })
            for (int dc = 1; dc <= 26; dc++)
                for (int total = 1; total <= 25; total++)
                    rows.Add("[" + F(feet) + "," + dc + "," + total + "," + F(Putting.LeaveFeet(feet, dc, total)) + "]");
        sb.Append(string.Join(",\n", rows)).Append("\n],\"reads\":[\n");

        // Reads and outcomes on real greens: Parkland and Mountains Normal, first seed, holes 1–4.
        rows.Clear();
        foreach (var biome in new[] { BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains })
        {
            var design = new CourseDesign(SeedFor(0), CourseMode.Normal, biome, 9);
            var holes = Make(design.Plan());
            for (int i = 0; i < 4; i++)
            {
                var h = holes[i].Hole;
                for (int k = 0; k < 8; k++)
                {
                    double ang = k * Math.PI / 4;
                    double dist = 2 + k * 2.5; // yards
                    var ball = new Vec2(h.Pin.X + Math.Cos(ang) * dist, h.Pin.Y + Math.Sin(ang) * dist);
                    if (!Putting.CanPutt(h, ball)) continue;
                    var read = Putting.ReadV2(h, ball);
                    int add = Putting.ReadDcAdd(read, out string why);
                    var outcomes = new List<string>();
                    for (int total = 1; total <= 20; total++)
                    {
                        var tier = total == 1 ? Tier.Disaster : total >= read.Dc ? Tier.Good : Tier.Miss;
                        var result = new ShotResult { Input = new ShotInput(read.Dc, 0), Total = total, Tier = tier, Success = total >= read.Dc || total == 20 };
                        var o = Putting.OutcomeV2(new Rng(Noise.HashSeed(h.Seed, (uint)(k * 100 + total))), h, ball, read, result);
                        outcomes.Add("{\"total\":" + total + ",\"holed\":" + (o.Holed ? "true" : "false") + ",\"end\":" + P(o.End) + ",\"leaveFeet\":" + F(o.LeaveFeet) + ",\"words\":" + Q(o.Words) + "}");
                    }
                    rows.Add("{\"code\":" + Q(design.Code) + ",\"hole\":" + (i + 1) + ",\"ball\":" + P(ball) +
                             ",\"feet\":" + F(read.Feet) + ",\"breakPct\":" + F(read.BreakPct) + ",\"slopePct\":" + F(read.SlopePct) +
                             ",\"stimp\":" + F(read.Stimp) + ",\"fringe\":" + (read.Fringe ? "true" : "false") + ",\"dc\":" + read.Dc +
                             ",\"ladderDc\":" + read.LadderDc + ",\"readAdd\":" + add + ",\"why\":" + Q(why) + ",\"outcomes\":[" + string.Join(",", outcomes) + "]}");
                }
            }
        }
        sb.Append(string.Join(",\n", rows)).Append("\n]}\n");
        File.WriteAllText(Path.Combine(outDir, "putting-d20.json"), sb.ToString());
        Console.WriteLine($"putting fixtures written, {rows.Count} reads");
    }
}

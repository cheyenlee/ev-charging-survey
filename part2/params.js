/* 由 build.py 依 config/exp12.json 自動產生，請勿手改 */
const STIMULUS_VERSION = "R5_12S_SPLIT_VS_JOINED";
const FIXED = [["Z5", [5, 10], [10, 0], "zero_Z"], ["Z10", [5, 10], [15, 0], "zero_Z"], ["N5", [5, 20], [10, 10], "zero_N"], ["N10", [5, 20], [15, 10], "zero_N"], ["H20x10", [5, 25], [15, 5], "holdout"], ["H20x30", [5, 25], [35, 5], "holdout"], ["H10x15", [5, 15], [20, 5], "holdout"]];
const STEPS = [1, 0.5, 0.25], FINAL = 0.125;
const WAIT_DIFFS = [20, 10], HEAVY_DRIVE = 5, LIGHT_WAIT = 5;

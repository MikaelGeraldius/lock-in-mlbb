# Progress Log

## Session 2026-12-13
- Initialized planning files.
- Researched meta sources: mlbbhub.com (ranked tier list per rank, MPL ID/PH/MY stats + drafts), Liquipedia (MPL drafts). No official Moonton API found.
- Wrote task_plan.md (6 phases), findings.md (requirements, open questions, data model, scoring).
- Waiting on user: hero power meaning, draft modes / sides, data source choice.
- No code written yet.

## Session 2026-12-13 (build)
- User: mlbbhub + Liquipedia OK; plays both sides; hero power = hero list; laptop second screen; dark.
- Liquipedia blocked (CAPTCHA). mlbbhub: /api/stats (robots-allowed), /heroes, /counter/<slug>, /mpl/{id,ph,my}/stats parsed from Next.js RSC payload.
- Built: scripts/update-meta.mjs (ran OK: 133 heroes, 6 ranked brackets, 3 MPL regions, counters for all), src/engine.js, src/ui.js, index.html, styles.css, tests/engine.test.js (7/7 pass), .github/workflows/update-meta.yml, README.md, PRODUCT.md.
- Checks: taste lint 0/0; inspect --app 0 FAIL, 2 WARN (tiny-text from 133 hero labels at 12px; panel-void above the hero-list input pinned to the column foot); impeccable detect: no findings.
- Browser-tested: ranked + MPL full drafts, counter suggestions after enemy picks, hero-list bans, type+Enter lock, Ctrl+Z, slot clear.

## Session 2026-12-13 (deploy)
- git init (main), commit 195bdac, public repo MikaelGeraldius/lock-in-mlbb, Pages build_type=workflow.
- Workflow now: push -> test + deploy; schedule 11:30 UTC / dispatch -> refresh meta, commit if changed, deploy.
- First deploy run green. Live site verified: 133 heroes, 5 suggestions, no broken portraits.
- Manual refresh run 49110046061 green: scraped 133 heroes from GitHub runner, committed 1a38761, redeployed.
- Ranked bans now two simultaneous rounds (3 each, then rest); same-round duplicate bans allowed; tests 9/9.
- Legend bans 2+2 (user-confirmed); Epic 3 in one round; tests 10/10.
- Ranked bans entered per team per round (B3 R3 B2 R2); synergy scraped from /heroes/<slug> (all 133), scored for picks (allies) and bans (enemy pairs), shown on cards and team rows; tests 12/12.
- 2026-12-14: counter risk. Picks penalised for open counters (hard >= +3% WR in an open enemy lane weighs most, warning shown); bans protect own-list heroes from hard counters; team rows warn in red. Real data: Claude first pick drops to #97 with Lesley open. Tests 13/13.

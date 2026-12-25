# Daily Golf

One mini golf hole a day, the same hole for everyone.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev -- --host` | Run locally; open the Network address on your phone |
| `npm run build` | Typecheck and build the site into `dist/` |
| `npm run test:holes` | Check every hand-made hole can be finished at or under par |
| `npm run generate` | Generate, test and schedule the next 30 days of holes |
| `npm run generate -- 60` | Schedule the next 60 days instead |

## Playing other holes

The 📅 button (and "Play past holes" on the result card) lists the last 30 days. Past holes are
saved like normal ones; scores on days you missed are marked "played late".

Add `?day=5` to the address to open a specific day. Future days open in practice mode (nothing is saved).
Add `?seed=123` to preview a brand-new generated hole (par shown is a rough guess).
Add `&level=0.9` to that to preview at a difficulty from 0 (Monday-easy) to 1 (Sunday-hard).

## Weekly difficulty

Generated holes follow the week: Monday and Tuesday are short par 2s with no water,
midweek holes are par 3s with slopes and ponds, and the weekend brings long holes,
windmills and par 4s. The levels are in `WEEK` in `src/daily.ts`.

## Course pieces

Walls, posts, bumpers, sand, water, slopes (shaded with arrows; they push the ball),
windmills (time your shot) and one-way gates (yellow dashed line; cross it in the arrow's direction only).

## Where things live

- `src/generator.ts`: builds a random hole from a seed number.
- `src/generated-holes.ts`: the scheduled daily holes. Once a day is in here it never changes.
- `scripts/generate-holes.ts`: plays each candidate hole with a solver, rejects bad ones, sets par.
- `src/holes.ts`: hand-made holes, used for any day without a generated hole.
- `src/physics.ts`: ball movement, walls, sand, water, cup.
- `src/daily.ts`: which hole is today's, saving progress, share text.
- `src/render.ts`: drawing.
- `src/main.ts`: aiming, game flow, result card.

## Automatic hole generation

`scripts/auto-generate.ps1` keeps the next 30 days scheduled. To have Windows run it
every Sunday at 3 a.m. (or as soon as the PC is on, if it was off), run this once in PowerShell:

```powershell
$script = "$HOME\dev\daily-golf\scripts\auto-generate.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 3am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3)
Register-ScheduledTask -TaskName "Daily Golf - generate holes" -Action $action -Trigger $trigger -Settings $settings
```

- Run it right now: `Start-ScheduledTask "Daily Golf - generate holes"`
- See what it did: `scripts/auto-generate.log`
- Turn it off: `Unregister-ScheduledTask "Daily Golf - generate holes"`

Once the project is on GitHub, a scheduled GitHub Action can do the same job in the cloud
and commit the new holes; then the Windows task can be turned off.

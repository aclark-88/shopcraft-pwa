# Onsite Lakehouse Kitchen Build — Master Workflow Plan

> **Scope:** Drawer-heavy U-shaped 32mm frameless lakehouse kitchen + island (~15–22 drawers, zero upper wall cabinets along stone wall, 1 tall pantry with shelves, ~6–8 hinged doors total, tall oven & panel-ready fridge towers, floating oak shelves, stepped hood).
> **Standard Base Architecture (ShopCraft Master Default):** **`768 mm` (`24 × 32 mm`)** Base Boxes with **Captured Bottom**, **`1/4"` (`6 mm`) Grooved Back + `3/4"` (`18.5 mm`) Inset Rear Nailers**, sitting on **Separate `100 mm` Toe-Kick Ladders** whose outer sleepers align directly under the `768 mm` sides (`868 mm` total before countertop; **Hafele AXILO** leveling feet remain an optional toggle in ShopCraft Master Settings).
> **Focus:** Pure onsite building, milling, assembly, and installation (no finishing workflow).

---

## 1. Confirmed Onsite Tool Loadout (Zero Stationary Shop Tools)

| Station | Tools to Bring Onsite |
|---|---|
| **Sheet Breakdown** | **Festool TS 55 / TS 60** + guide rails + **TSO Parallel Guides** (w/ Narrow Stock Pro & Flip Stops) + **Blue Rail Square** + **Strawbyte 2.2mm Waste Side Jigs (×2)** + **BORA Centipede `CK15S` (4'×8', 30")** + **2× 2" Rigid XPS Foam Boards** *(set `~1mm` LOWER than TrackTop MFT)* + **Gorilla Gripper / Stanley Panel Carrier** *(for 70-lb slick UV sheets)* |
| **Precision Crosscut & Narrow Rips** | **Festool `CSC SYS 50`** + **`UG-CSC-SYS` Cart** + **Folding Outfeed Roller Stand** *(for 96" rips)* + **`4× 5.0Ah HP` + `TCL 6 DUO` Energy Set (`578675`)** + **TSO Extended Miter Fence (`61-574`) & Sacrificial Pair** + **TSO 1,000mm Extended Rip Fence** + **BORA Centipede `CK6S` (2'×4', 30")** + **TrackTubes Centipede MFT Bundle (Basic: `QuadTrack` + `TrackTop MFT` 96mm/20mm)** + **Benchdog 1150mm MK2 Fence & RH Support Fence** (+ Quad & Rail Dogs, **COMBI MAX 160mm**) |
| **Dust Control** | **Festool CT 26** + **`CT-VA 20` Cyclone Pre-Separator** + **Bluetooth Hose Remote** *(auto-pairs directly with the 4× 5.0Ah Bluetooth batteries)* |
| **Joinery & Routing** | **Lamello Zeta P2** (`Tenso P-14` & `Clamex P-14`) + **Festool Domino DF 500** (+ Pro Mount) + **Pocket-Hole Jig** *(1/2" setting + 1" fine-thread pan-head `SML-F1` screws)* + **Festool OF 1400 EQ** (+ `491469` edge guide + **1/4" (`6mm`) spiral upcut bit** for batch rear back grooves, extension table, ToolCurve anti-tip) + **DeWalt 20V Trim Router** |
| **Edge Banding** | **FastCap Quad Trimmer** + **Macro Flush Cut Pliers (`80487`)** + **SpeedRoller Pro (`98038`)** + banding iron + Edge Supply veneer rolls |
| **Drawer & Hardware Jigs** | **Rockler Undermount Drawer Slide Jig** + **Rockler JIG IT Undermount Drilling Guide** + **Kreg `KHI-Slide`** + **Rockler Drawer Front Installation Clamps** + **True Position Tools MAX** *(pantry shelf pins + all pulls/knobs)* + **Rockler `JIG IT` Hinge Plate Template A** + **Make it Snappy Self-Centering Bits** + **Milescraft 7300** + **RUITOOL / Kreg `KHI-CDIJ` Door Jigs** |
| **Fastening, Clamping & Leveling** | **DeWalt `DCN681B` 18GA Narrow Crown Stapler** (1-1/4" staples), **18GA Brad Nailer**, **23GA Pin Nailer**, **ATOMIC Multi-Head Drill**, `DCD1007`, `DCF850B` + **Festool `SYS3-COMBI M 337` (`577767`)** *(+ `SYS3 ORG M 89` organizers for fasteners/hardware)* + **FastCap Glu-Bot** + **Freebird Interiors `'The Team Player'` 3D Squares** *(2× Mini + 2× Original Midi)* + **CAV 90° Corner Alignment Jigs (×4, 18mm)** + **WEN `CL436R`** + **Bessey `BES8511` Alignment Clamps** + **Composite Shims & 6' Level** *(for dead-flat `100mm` toe-kick ladders; optional **Hafele AXILO** if toggled in Master Settings)* |
| **Layout & Scribing** | **CAV Adjustable Scribe Jigs (×3, 16–24mm MK2)** + **CAV 10-Offset Scribing Block** + **U-Scribe Jigs** + **Pica `30402`** + **DeWalt Cross-Line Laser + `DW0737` / `DW0881T` Tripods**, **Bosch GLM165-40**, **Franklin ProSensor Stud Finder**, **Festool VECTURO OSC 18**, **KM Tools Pull Saws** & **Metric Brad Point Bits**, **FastCap `PSSR-25` Tapes** |

> **Leave in the Garage:** Integrated 10" DeWalt table saw, **DeWalt 12" miter saw** *(unless running tall sprung cove crown on final trim day; `CSC SYS 50` cuts cleaner 45° toe-kick, hood, & stepped-cap miters)*, DeWalt thickness planer, DW618 router table (+ Whiteside `6009` Shaker set), **your garage Festool MFT/3 cart** *(replaced onsite by `CK6S` + TrackTubes)*, and all sanders/finishing gear. Pre-mill solid hardwood & 5-piece Shaker doors/drawer fronts at home and transport them flat.

---

## 2. Onsite Room Layout (U-Shaped Production Triangle)

Park your **CT 26 + `CT-VA 20` Cyclone** in the center hub so one hose reaches every station:

```mermaid
flowchart LR
  A["BORA CK15S 4x8 + 2in Foam\n(Full-Sheet Rips w/ TS 55/60 + TSO\n& MFT Outfeed Support)"] <--> B["BORA CK6S + TrackTubes MFT\n+ Benchdog MK2 Fence\n(Strip Banding, Crosscuts, 1/4in Grooves, Flat Hardware)"]
  B --> C["CSC SYS 50 on UG Cart\n(Offcut Stretchers, Toe-Kick Ladders,\nDrawer Blanks, 25x13 Notches, -10° Scribes)"]
  C --> D["Assembly & Install Zone\n(Freebird 3D + CAV, 100mm Toe-Kick Ladders, Laser)"]
  H(("Center Dust Hub\nCT 26 + CT-VA 20\nBluetooth Auto-Start")) -.-> A
  H -.-> B
  H -.-> C
```

---

## 3. Carcass Construction Spec (32mm Frameless · Separate 100mm Toe-Kick Ladder)

> **Direct Vertical Compression Load Path (`Stone Slab → 768mm Full-Height Sides → Side-Aligned Toe-Kick Sleepers → Floor`):**
> Every base cabinet box is built to the exact 32mm grid height of **`768 mm` (`24 × 32 mm`)** — NEVER `868 mm` — and sits on a **separate `100 mm` toe-kick ladder** (`768 + 100 = 868 mm` total elevation before the 38mm countertop).
> * **Captured Bottom (`between_sides`):** Bottom deck is captured cleanly between full-height `768 mm` sides — every interior opening is uniform, all vertical load runs straight down the `768 mm` sides directly onto the **outer cross sleepers of the `100 mm` ladder** aligned flush underneath them, and zero bottom-panel end grain shows on exposed cabinet ends.
> * **`1/4"` Grooved Back + `3/4"` Inset Rear Nailers (`captured_nailers`):** Saves ~3–4 full sheets of 3/4" ply and cuts box weight by ~35% compared to full 3/4" backs. A **`6 mm` × `6 mm` (`1/4"`) dado groove** is milled **`18.5 mm` (`3/4"`) inset** from the rear edge of both sides and the bottom deck, allowing two **`3/4"` (`18.5 × 80 mm`) rear nailer strips** to lock flush behind the `1/4"` back for rock-solid wall anchoring and self-squaring rigidity.
> * **Optional AXILO Mode:** Prefer Hafele AXILO leveling feet on a run? Toggle **Toe-Kick Base System → Hafele AXILO** in ShopCraft **Master Settings** — all cut lists, 3D/exploded views, and hardware BOM auto-recalculate while keeping base carcasses locked at `768 mm`.

### Exact Base Carcass Geometry & Cut Math (`W` = Cabinet Width, `H_box = 768 mm`, `TK = 100 mm`, `D = 610 mm`, `T = 18.5 mm`, `groove = 6 mm`, `nailerInset = 18.5 mm`)

| Part | Orientation | Cut Dimensions | Notes |
|---|---|---|---|
| **Left & Right Sides (×2)** | **Full `768 mm` height** (`24 × 32 mm`) | `768 mm × D` | Mill **`6 mm × 6 mm` rear groove inset `18.5 mm`** from rear edge; sit directly atop outer sleepers of `100 mm` toe-kick ladder |
| **Captured Bottom Deck (×1)** | **Captured between** sides, flush w/ bottom edge | `(W − 2T) × D` | Mill matching **`6 mm × 6 mm` rear groove inset `18.5 mm`** from rear edge; edge-band front edge flush |
| **Front & Rear Top Stretchers (×2)** | **Captured between** sides, flush w/ top | `(W − 2T) × 100 mm` | Locks top opening exact to `W − 2T`; **stand Sink Base front stretcher vertical** (on edge) for stiffness |
| **`1/4"` Grooved Back Panel (×1)** | **Captured in `6 mm` grooves**, inset `18.5 mm` from rear | `(W − 2T + 11) × (H_box − 2T + 11) × 6 mm` | `11 mm` = `2 × 6 mm` groove depth − `1 mm` slip fit; slides cleanly into sides & bottom and squares the carcass |
| **`3/4"` Inset Rear Nailers (×2)** | **Top & Bottom**, flush behind `1/4"` back inside `18.5 mm` inset | `(W − 2T) × 80 mm × 18.5 mm` | Top nailer sits directly under rear top stretcher; bottom nailer sits on captured bottom — lags hit any wall stud without bulging behind the box |
| **Separate `100 mm` Toe-Kick Ladder** | **Leveled & anchored to floor FIRST** | Rails (×2): `Run_W × 100 mm`<br>Cross Sleepers: `(D − 75 − 2T) × 100 mm` | **CRITICAL:** Align outer & seam cross sleepers **directly underneath every `768 mm` cabinet side** (`75 mm` front toe-kick setback) so countertop weight transfers straight to the floor! |

> **Flat Blum `563H` Slide Layout Datum (Captured Bottom Offset!):**
> Because the `18.5 mm` bottom deck sits **captured BETWEEN** the `768 mm` sides, the inside top surface of the bottom deck sits **`+18.5 mm` above the bottom edge of the side panel**. When pre-mounting Blum Tandem `563H` slides flat before assembly, mark your first slide screw line **`37 mm` up from the top of the captured bottom deck = `55.5 mm` (`18.5 + 37`) up from the bottom edge of the `768 mm` side**!

### Carcass Joinery, Material & Kitchen-Specific Rules
* **Material:** **3/4" (calipered ~18.0–18.5mm) Prefinished UV-2S Maple or Euro/Baltic Birch Plywood** (11- or 13-ply veneer core; never MDF core in base boxes) + **1/4" (`6mm`) Prefinished UV Maple Plywood** for grooved backs & drawer bottoms. Use **Titebond Melamine Glue** on UV-to-raw joints.
* **Hidden Base Boxes (Fastest & Zero Connector Cost):** Square 18mm panels dead-true in 3D hands-free with your **Freebird Interiors Original Midi 3D Squares (×2)** + **CAV 90° Corner Alignment Jigs (×4)**, tack flush with 2–3 **`1-1/4"` 18GA narrow crown staples (`DCN681B`, dialed slightly sub-flush so nothing sits proud when ganging)** to kill all skate on UV ply, then drive **1-5/8" cabinet screws** right behind them (pre-drilled w/ Festool 3.5mm Centrotec).
* **90" Tall Oven, Fridge & Pantry Towers:** **Lamello `Clamex P-14`** knockdown connectors so you can dry-fit around the sloped ceiling & stone wall before locking rigid; **double up (1-1/2") + Domino `8×40mm`** the fixed support shelf under a double wall oven. Build tall towers on their own `100 mm` separate toe-kick plinth just like base boxes.
* **Exposed Ends (Oven Tower, Fridge Tower, Island):** Build structural boxes fast with outside screws, level/gang on the dead-flat toe-kick ladders, then fasten **applied 3/4" finished Shaker / Rift White Oak end panels** cleanly from **inside** the boxes (hidden behind Blum slides/plates).
* **Induction Cooktop Base:** Check exact cooktop under-counter clearance & front air-intake slot before cutting; drop/recess front stretcher as required.
* **U-Shape Inside Corners:** Always include a **1-1/2" to 2" (38–50mm) L-shaped filler** in both inside corners so brass drawer pulls never collide with perpendicular drawer fronts.
* **Stone Wall Transition:** Best practice is ending ledgestone at counter height (cabinets sit tight to drywall, stone sits on countertop); if stone runs full-height behind tall towers, scribe applied end panels / fillers using your `CSC SYS 50` (`-10°` back bevel) + `VECTURO OSC 18`.

---

## 4. Drawer Box Sourcing & Method #1 Build Plan (15–22 Drawers)

> **Why Method #1 (Blanks + Pocket Holes) Beats Dominoes & Rabbets Onsite:** 1/2" (12.7mm) maple ply is too thin for clean Domino mortises, and the `CSC SYS 50` doesn't take a dado stack for batch rabbets. Buying **prefinished UV maple drawer blanks** and capturing the **sub-front & back between the sides with outward-facing pocket holes** requires only pure 90° crosscuts, zero clamps, zero interior finishing, and leaves **100% spotless outer UV maple sides**.

### A. Material Spec to Order
* **Drawer Sides / Fronts / Backs:** **1/2" (12.7mm) × 96" Prefinished UV Maple Plywood Drawer-Side Blanks** — UV clear-coated both faces, pre-banded top edge, **pre-grooved 1/4" bottom dado at a `1/2"` (13mm) bottom reveal** (engineered specifically for Blum Tandem undermount slides). Order in standard heights matching your drawer stacks (typically 4" for shallow top drawers, 6"–8" for mid/deep pot drawers).
* **Drawer Bottoms & Carcass Backs:** **1/4" (6mm) Prefinished UV Maple Plywood (4'×8' sheets)** — feeds **both** your `1/4"` grooved carcass backs AND your `1/4"` drawer bottoms from the same stack of sheets!

### B. Verified Suppliers (Online & Local NJ)

| Supplier | Account Needed? | What They Carry | Notes |
|---|---|---|---|
| **Woodworker Express** (`woodworkerexpress.com`) | **No** (Public) | **Genesis / BHK** 1/2" × 96" prefinished UV maple drawer blanks (UV both faces, top banded, 1/4" dado) in 3"–10" heights | Easiest direct online checkout; check shipping on 96" lengths |
| **The Home Depot** (`homedepot.com`) | **No** (Public) | **Columbia Forest Products PureBond** 1/2" × 96" Maple Drawer Side 5-Packs (pre-grooved + finished top edge) | **Free ship-to-store in NJ**; confirm SKU is **prefinished UV** (not unfinished) |
| **Boulter Plywood** (`boulterplywood.com`) | **No** (Public) | 1/2" × 96" prefinished UV maple, edge-banded, 1/4"-grooved drawer blanks | Retail-friendly Northeast plywood specialist; ships to NJ/NY/NE |
| **Würth Baer Supply** (NJ Regional) | Trade / Cash Desk | **States Industries (Nova)** & **Genesis** 96" UV maple blanks (exact 1/2" Blum reveal, 3"–10" heights) | #1 pro cabinet-shop source in NJ; ask for broken-box qty if needed |
| **Atlantic Plywood** (North Brunswick, NJ) | Trade / Cash Desk | Full **4×8 sheets of 1/4" & 1/2" prefinished UV maple ply** + BHK drawer components | Best NJ pickup stop for matching 1/4" UV maple sheets & 3/4" carcass ply |

### C. Method #1 Step-by-Step Drawer Assembly Sequence (Pocket Holes — Spotless Outer Sides)
1. **Batch-crosscut blanks on the `CSC SYS 50` (Zero Rabbet Passes):** Use the sliding table + **TSO Extended Miter Fence (`61-574`)**, **Dual-Function Flip Stop**, and **Sacrificial Zero-Clearance Face** for splinter-free 90° crosscuts directly from your standard ShopCraft / Blum `563H` cut list:
   * **Left & Right Sides (×2):** `= Exact Target Box Depth` *(e.g. `533mm` for 21" `563H5330B` slides)*
   * **Sub-Front & Full-Height Back (×2):** `= Inside Width` (`Cabinet Opening − 42mm`) — captured cleanly *between* the left & right sides *(keep the **back full-height** down to the bottom edge for Blum rear hooks)*
2. **Batch-cut Blum rear corner notches BEFORE assembly:** Because the back sits *between* the 12.7mm sides and Blum `563H` needs `35mm` total clearance from the **outside** of the box (`35mm − 12.7mm = 22.3mm`), notch both bottom corners of every back piece **`25mm W × 13mm H`** on the `CSC SYS 50` sliding table *(use `38mm × 13mm` per corner for Movento `763`)*.
3. **Batch-drill outward-facing pocket holes on Sub-Front & Back:** Set your pocket-hole jig to **1/2" (12.7mm)** stock and drill pairs on the **outer front face of the Sub-Front** and the **outer rear face of the Back**, keeping the lowest pocket hole at least **`32mm` (1-1/4") up** from the bottom edge.
4. **Glue & Pocket-Screw Assembly (Zero Clamps, 100% Spotless Outer Sides):** Run **Titebond Melamine Glue** on end-grain joints, leave the 1/4" bottom **dry**, clamp corners onto **Freebird Mini 3D Squares (×2)** with an F-clamp, and drive **`1"` fine-thread pan-head `SML-F1` screws** using your **ATOMIC Multi-Head Drill on low clutch** *(NEVER impact driver!)*.
5. **Batch-bore 6mm Blum rear hook holes:** Clamp **Rockler JIG IT Undermount Drilling Guide** to each assembled back corner and drill **6mm × 10mm** holes (`11mm` up, `7mm` in) with **KM Tools 6mm negative-rake brad point**.
6. **Mount Blum front locking devices:** Screw `T51.1901L` / `T51.1901R` clips to the underside of front corners.

---

## 5. End-to-End Onsite Kitchen Build Sequence

### Phase 0 — Garage Pre-Work (Before Driving to the Lakehouse)
* Plane 4/4 hardwood to exact calipered **19mm** (using your iGaging Planer DRO).
* Rip all Shaker stiles/rails on the integrated garage table saw + TSO fence + JessEm stock guides.
* Cope & stick all **5-piece Shaker drawer fronts, doors, island wainscot panels, and tall-tower end panels** on the DW618 router table + Whiteside `6009` bit set; transport them flat.

### Phase 1 — Jobsite Setup & Master Laser Datum (30 Min)
1. Mount your **DeWalt cross-line laser** on the `DW0737` tripod and sweep the entire kitchen perimeter + island footprint to mark the **highest floor point** (your 0-datum so the top of every `100 mm` toe-kick ladder sits dead-level for an exact `868 mm` box top / `906 mm` counter height).
2. Map every wall stud & utility with the **Franklin ProSensor** + **Pica `30402`** and double-check window/stone/plumbing spans with the **Bosch GLM165-40**.
3. Deploy the **BORA `CK15S` (30") + 2× 2" XPS foam**, **BORA `CK6S` (30") + TrackTubes `QuadTrack` & `TrackTop MFT` + Benchdog 1150mm MK2**, **`CSC SYS 50` on `UG-CSC-SYS` + folding roller stand**, and park the **CT 26 + `CT-VA 20`** in the middle with **wheel brakes locked**. Shim `CK15S` outfeed `~1mm` LOWER than the TrackTop MFT.

### Phase 2 — Sheet Breakdown, Full-Length Edge Banding & MFT Crosscuts *(Batch Strictly by Machine!)*
1. Caliper 3/4" carcass ply, 1/4" backs, and 1/2" drawer blanks into ShopCraft **Master Settings**. Trim `~6mm` off one long factory edge per sheet; wipe Festool rail grip strips with rubbing alcohol between UV sheets.
2. Batch-rip wide panels (`610mm` sides & bottoms, tall sides, `1/4"` backs/bottoms) on `CK15S` using **Gorilla Gripper** + **TS 55/60** + **TSO Parallel Guides**.
3. Batch-rip leftover full-length offcuts on **`CSC SYS 50` + TSO 1,000mm Extended Rip Fence + Roller Stand** into **`100 mm` top stretchers**, **`100 mm` toe-kick ladder rails/sleepers**, **`80 mm` inset rear nailers**, fillers, and toe-kick fascia skins.
4. Edge band visible front edges ONLY on full 96" strips BEFORE crosscutting (`↑ FRONT`).
5. Batch-crosscut all base sides to **`768 mm`** and captured bottoms to **`W − 2T`** on the TrackTubes MFT (banded edge tight to Benchdog fence); label every panel immediately.

### Phase 3 — Flat Milling (`1/4"` Back Grooves) & Hardware Pre-Mount
1. Batch-plow **`6 mm × 6 mm` rear back grooves inset `18.5 mm`** from the rear edge across all flat Left Sides, Right Sides, and Captured Bottoms using **OF 1400 EQ + `491469` edge guide + 6mm spiral bit** (or 2 passes on `CSC SYS 50`).
2. Slot `Clamex P-14` on tall towers & Domino `8×40mm` on doubled double-oven shelf.
3. Bore 1 pantry's 5mm shelf pins (`True Position Tools MAX`) and ~6–8 door plates (`Rockler JIG IT Template A` + `Milescraft 7300`).
4. Pre-mount ALL Blum Tandem `563H` slides flat on the `768 mm` sides (**`55.5 mm` up from bottom outer edge** = `37 mm` above captured bottom deck!).

### Phase 4 — Batch Drawer Box Build (Method #1 — Pocket Holes on `CSC SYS 50`)
* Execute Section 4C above for all ~20 UV maple drawer boxes.

### Phase 5 — Separate Toe-Kick Ladders & Carcass Assembly
1. Assemble continuous **`100 mm` separate toe-kick ladders** (`depth = D − 75 mm`) with cross sleepers positioned **directly under every `768 mm` cabinet side** (`DCN681B` tack + `2"` screws).
2. Assemble `768 mm` base boxes (**Captured Bottom** between sides, **Freebird Midi 3D Squares + CAV 90° Jigs**, Melamine glue + sub-flush `1-1/4"` staples + `1-5/8"` screws), slide in the **`1/4"` grooved UV back**, lock front/rear `100 mm` top stretchers, and fasten the **Top & Bottom `80 mm × 18.5 mm` rear nailers** flush inside the `18.5 mm` rear inset.
3. Assemble 90" tall towers (`Clamex P-14`) onto their separate `100 mm` plinths.

### Phase 6 — Install Toe-Kick Ladders, Set `768 mm` Boxes, Gang & Scribe
1. **Laser-level & anchor all `100 mm` toe-kick ladders FIRST** (`100 mm` top elevation above high floor datum), shimmed dead-flat in both axes.
2. Drop `768 mm` boxes straight onto the dead-flat ladders (sides aligned directly over cross sleepers → automatic `868 mm` box top), pull flush with **Bessey `BES8511`**, gang hidden behind slides/plates, lag through **`3/4"` inset rear nailers** into studs, and screw bottoms into ladder sleepers.
3. Click in drawers, micro-align fronts (`1/4"` oversized sub-front holes + `#8 × 1-1/4"` pan-head washer screws + Rockler clamps + 3mm spacers), hang ~6–8 doors, drill pulls (`True Position Tools MAX`), scribe fillers/ends (`CAV Scribe Jigs + -10° bevel on CSC SYS 50`), and pin finished `100 mm` toe-kick fascia skins onto the ladders.

---

## 6. Realistic 5-Day Solo Onsite Schedule (Carcasses + Drawers + Slides + Doors; No Drawer Fronts)

| Day | Scope | Est. Solo Hours |
|---|---|---|
| **Day 1** | **Setup, Laser Datum & Full-Sheet Rips:** Deploy `CK15S` + `CK6S`/TrackTubes, `CSC SYS 50` + roller stand, `CT 26 + CT-VA 20`; laser-mark floor high spot & studs; caliper ply + blanks; batch-rip 3/4" & 1/4" sheets, `100mm` stretchers, `100mm` toe-kick ladders, & `80mm` rear nailers. | **7–8 hrs** |
| **Day 2** | **Strip Edge Banding, MFT Crosscuts & `1/4"` Back Grooves:** Edge band visible front edges on 96" strips; batch-crosscut `768mm` sides & captured bottoms on TrackTop MFT; batch-plow `6×6mm` rear back grooves (`18.5mm` inset) with `OF 1400 EQ`. | **7–8 hrs** |
| **Day 3** | **Flat Hardware Pre-Mount, Toe-Kick Ladders & Start Box Assembly:** Pre-mount all ~20 pairs of Blum `563H` slides flat (`55.5mm` from bottom edge of `768mm` side), bore door plates + pantry shelf pins + `Clamex P-14` slots; assemble `100mm` toe-kick ladders & first half of base boxes. | **8–9 hrs** |
| **Day 4** | **Finish Carcasses + All ~20 Drawer Boxes:** Finish remaining `768mm` base boxes & 3 tall towers; batch-build, pocket-screw, bore & clip all ~20 UV maple drawer boxes. | **8–9 hrs** |
| **Day 5** | **Level Toe-Kick Ladders, Set Boxes, Gang, Click In Drawers & Doors:** Laser-level & anchor `100mm` ladders first; set `768mm` boxes + tall towers, gang flush (`BES8511`), lag through `3/4"` nailers & cut utility openings; snap in drawers & hang ~6–8 doors. | **8–9 hrs** |
| **Weekend Buffer** | Spillover for utility cutouts (sink/dishwasher/cooktop/oven), island floor cleats, or fine-tuning tall towers. | **4–6 hrs** |

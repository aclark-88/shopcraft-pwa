# Onsite Lakehouse Kitchen Build — Master Workflow Plan

> **Scope:** Drawer-heavy U-shaped 32mm frameless lakehouse kitchen + island (~15–22 drawers, zero upper wall cabinets along stone wall, 1 tall pantry with shelves, ~6–8 hinged doors total, tall oven & panel-ready fridge towers, floating oak shelves, stepped hood).
> **Focus:** Pure onsite building, milling, assembly, and installation (no finishing workflow).

---

## 1. Confirmed Onsite Tool Loadout (Zero Stationary Shop Tools)

| Station | Tools to Bring Onsite |
|---|---|
| **Sheet Breakdown** | **Festool TS 55 / TS 60** + guide rails + **TSO Parallel Guides** (w/ Narrow Stock Pro & Flip Stops) + **Blue Rail Square** + **Strawbyte 2.2mm Waste Side Jigs (×2)** + **BORA Centipede `CK15S` (4'×8', 30")** + **2× 2" Rigid XPS Foam Boards** *(set `~1mm` LOWER than TrackTop MFT)* + **Gorilla Gripper / Stanley Panel Carrier** *(for 70-lb slick UV sheets)* |
| **Precision Crosscut & Narrow Rips** | **Festool `CSC SYS 50`** + **`UG-CSC-SYS` Cart** + **Folding Outfeed Roller Stand** *(for 96" rips)* + **`4× 5.0Ah HP` + `TCL 6 DUO` Energy Set (`578675`)** + **TSO Extended Miter Fence (`61-574`) & Sacrificial Pair** + **TSO 1,000mm Extended Rip Fence** + **BORA Centipede `CK6S` (2'×4', 30")** + **TrackTubes Centipede MFT Bundle (Basic: `QuadTrack` + `TrackTop MFT` 96mm/20mm)** + **Benchdog 1150mm MK2 Fence & RH Support Fence** (+ Quad & Rail Dogs, **COMBI MAX 160mm**) |
| **Dust Control** | **Festool CT 26** + **`CT-VA 20` Cyclone Pre-Separator** + **Bluetooth Hose Remote** *(auto-pairs directly with the 4× 5.0Ah Bluetooth batteries)* |
| **Joinery & Routing** | **Lamello Zeta P2** (`Tenso P-14` & `Clamex P-14`) + **Festool Domino DF 500** (+ Pro Mount) + **Pocket-Hole Jig** *(1/2" setting + 1" fine-thread pan-head `SML-F1` screws)* + **Festool OF 1400 EQ** (+ `491469` edge guide, extension table, ToolCurve anti-tip) + **DeWalt 20V Trim Router** |
| **Edge Banding** | **FastCap Quad Trimmer** + **Macro Flush Cut Pliers (`80487`)** + **SpeedRoller Pro (`98038`)** + banding iron + Edge Supply veneer rolls |
| **Drawer & Hardware Jigs** | **Rockler Undermount Drawer Slide Jig** + **Rockler JIG IT Undermount Drilling Guide** + **Kreg `KHI-Slide`** + **Rockler Drawer Front Installation Clamps** + **True Position Tools MAX** *(pantry shelf pins + all pulls/knobs)* + **Rockler `JIG IT` Hinge Plate Template A** + **Make it Snappy Self-Centering Bits** + **Milescraft 7300** + **RUITOOL / Kreg `KHI-CDIJ` Door Jigs** |
| **Fastening, Clamping & Leveling** | **DeWalt `DCN681B` 18GA Narrow Crown Stapler** (1-1/4" staples), **18GA Brad Nailer**, **23GA Pin Nailer**, **ATOMIC Multi-Head Drill**, `DCD1007`, `DCF850B` + **Festool `SYS3-COMBI M 337` (`577767`)** *(+ `SYS3 ORG M 89` organizers for fasteners/hardware)* + **FastCap Glu-Bot** + **Freebird Interiors `'The Team Player'` 3D Squares** *(2× Mini + 2× Original Midi)* + **CAV 90° Corner Alignment Jigs (×4, 18mm)** + **WEN `CL436R`** + **Bessey `BES8511` Alignment Clamps** + **Hafele AXILO Leveling System** (`637.76.360` + `637.76.361` + feet/plates) |
| **Layout & Scribing** | **CAV Adjustable Scribe Jigs (×3, 16–24mm MK2)** + **CAV 10-Offset Scribing Block** + **U-Scribe Jigs** + **Pica `30402`** + **DeWalt Cross-Line Laser + `DW0737` / `DW0881T` Tripods**, **Bosch GLM165-40**, **Franklin ProSensor Stud Finder**, **Festool VECTURO OSC 18**, **KM Tools Pull Saws** & **Metric Brad Point Bits**, **FastCap `PSSR-25` Tapes** |

**Leave in the Garage:** Integrated 10" DeWalt table saw, **DeWalt 12" miter saw** *(unless running tall sprung cove crown on final trim day; `CSC SYS 50` cuts cleaner 45° toe-kick, hood, & stepped-cap miters)*, DeWalt thickness planer, DW618 router table (+ Whiteside `6009` Shaker set), **your garage Festool MFT/3 cart** *(replaced onsite by `CK6S` + TrackTubes)*, and all sanders/finishing gear. Pre-mill solid hardwood & 5-piece Shaker doors/drawer fronts at home and transport them flat.

---

## 2. Carcass Construction Spec (AXILO-Optimized 32mm Frameless)

**Direct Compression Load Path (Countertop → Sides → Bottom → AXILO Feet):**
For all **base & tall cabinets** sitting on **Hafele AXILO** legs under stone countertops, build **Sides ON TOP of the Bottom Panel**, with **Top Stretchers and Back CAPTURED BETWEEN the Sides**. That sends 100% of countertop weight straight down in compression—zero shear stress on bottom joints. *(Flip for any wall-hung upper cabinet: sides run full height with bottom captured between.)*

### Exact Base Carcass Geometry & Cut Math (`W` = Cabinet Width, `H` = Box Height, `D` = Depth, `T` = Calipered Ply Thickness)

| Part | Orientation | Cut Dimensions | Notes |
|---|---|---|---|
| **Bottom Panel** | Full width **under** sides | `W` × `D` | Bears direct vertical load straight into AXILO plates; edge-band front edge flush |
| **Left & Right Sides (×2)** | Sit **on top of** bottom | `(H − T)` × `D` | Bear directly under stone slab at top and onto bottom panel underneath |
| **Front & Rear Top Stretchers (×2)** | **Captured between** sides, flush w/ top | `(W − 2T)` × `100mm` | Locks top opening exact to `W − 2T`; **stand Sink Base front stretcher vertical** (on edge) for stiffness |
| **Full 3/4" Inset Back** | **Captured between** sides, sits **on top of** bottom, **recessed 10mm** from rear | `(W − 2T)` × `(H − T)` | Self-squares box, hits any stud anywhere, leaves 10mm side lip for easy wall scribing; rear stretcher butts in front of it & screws through the back |

### Carcass Joinery, Material & Kitchen-Specific Rules
* **Material:** **3/4" (calipered ~18.0–18.5mm) Prefinished UV-2S Maple or Euro/Baltic Birch Plywood** (11- or 13-ply veneer core; never MDF core in base boxes). Use **Titebond Melamine Glue** on UV-to-raw joints (or rely on mechanical `Tenso P-14` / screws / Dominoes into raw wood slots).
* **Hidden Base Boxes (Fastest & Zero Connector Cost):** Square 18mm panels dead-true in 3D hands-free with your **Freebird Interiors Original Midi 3D Squares (×2)** + **CAV 90° Corner Alignment Jigs (×4)**, tack flush with 2–3 **`1-1/4"` 18GA narrow crown staples (`DCN681B`, dialed slightly sub-flush so nothing sits proud when ganging)** to kill all skate on UV ply, then drive **1-5/8" cabinet screws** right behind them (pre-drilled w/ Festool 3.5mm Centrotec). Saves ~$200–$300 in `Tenso` connectors and hours of slotting.
* **90" Tall Oven, Fridge & Pantry Towers:** **Lamello `Clamex P-14`** knockdown connectors so you can dry-fit around the sloped ceiling & stone wall before locking rigid; **double up (1-1/2") + Domino `8×40mm`** the fixed support shelf under a double wall oven.
* **Exposed Ends (Oven Tower, Fridge Tower, Island):** Build structural boxes fast with outside screws, level/gang the kitchen, then fasten **applied 3/4" finished Shaker / Rift White Oak end panels** cleanly from **inside** the boxes (hidden behind Blum slides/plates).
* **Induction Cooktop Base:** Check exact cooktop under-counter clearance & front air-intake slot before cutting; drop/recess front stretcher as required.
* **U-Shape Inside Corners:** Always include a **1-1/2" to 2" (38–50mm) L-shaped filler** in both inside corners so brass drawer pulls never collide with perpendicular drawer fronts.
* **Stone Wall Transition:** Best practice is ending ledgestone at counter height (cabinets sit tight to drywall, stone sits on countertop); if stone runs full-height behind tall towers, scribe the 10mm recessed rear lip / applied end panels using your `CSC SYS 50` (`-10°` back bevel) + `VECTURO OSC 18`.

---

## 3. Drawer Box Sourcing & Method #1 Build Plan (15–22 Drawers)

**Why Method #1 (Blanks + Pocket Holes) Beats Dominoes & Rabbets Onsite:** 1/2" (12.7mm) maple ply is too thin for clean Domino mortises, and the `CSC SYS 50` doesn't take a dado stack for batch rabbets. Buying **prefinished UV maple drawer blanks** and capturing the **sub-front & back between the sides with outward-facing pocket holes** requires only pure 90° crosscuts, zero clamps, zero interior finishing, and leaves **100% spotless outer UV maple sides**.

### A. Material Spec to Order
* **Drawer Sides / Fronts / Backs:** **1/2" (12.7mm) × 96" Prefinished UV Maple Plywood Drawer-Side Blanks** — UV clear-coated both faces, pre-banded top edge, **pre-grooved 1/4" bottom dado at a `1/2"` (13mm) bottom reveal** (engineered specifically for Blum Tandem undermount slides). Order in standard heights matching your drawer stacks (typically 4" for shallow top drawers, 6"–8" for mid/deep pot drawers).
* **Drawer Bottoms:** **1/4" (6mm) Prefinished UV Maple Plywood (4'×8' sheets)** — 2 to 3 sheets so the drawer interior matches with zero finishing.

**Two Critical Ordering Checks:**
1. **Groove Reveal MUST be `1/2"` (13mm) up from the bottom edge** — do *not* buy side-mount blanks grooved at 1/4" or 3/8". (If only ungrooved pre-banded blanks are in stock, buy those and batch-cut the exact 13mm-up groove yourself on the `CSC SYS 50`.)
2. **Slide Matching (`563H` vs. `563F`):** 1/2" (12.7mm) blanks pair with **Blum Tandem `563H`** (`-42mm` inside width math in ShopCraft). Do not mix `563F` (5/8"–3/4" slide) on the same cut list.

### B. Verified Suppliers (Online & Local NJ)

| Supplier | Account Needed? | What They Carry | Notes |
|---|---|---|---|
| **Woodworker Express** (`woodworkerexpress.com`) | **No** (Public) | **Genesis / BHK** 1/2" × 96" prefinished UV maple drawer blanks (UV both faces, top banded, 1/4" dado) in 3"–10" heights | Easiest direct online checkout; check shipping on 96" lengths |
| **The Home Depot** (`homedepot.com`) | **No** (Public) | **Columbia Forest Products PureBond** 1/2" × 96" Maple Drawer Side 5-Packs (pre-grooved + finished top edge) | **Free ship-to-store in NJ**; confirm SKU is **prefinished UV** (not unfinished) |
| **Boulter Plywood** (`boulterplywood.com`) | **No** (Public) | 1/2" × 96" prefinished UV maple, edge-banded, 1/4"-grooved drawer blanks | Retail-friendly Northeast plywood specialist; ships to NJ/NY/NE |
| **Würth Baer Supply** (NJ Regional) | Trade / Cash Desk | **States Industries (Nova)** & **Genesis** 96" UV maple blanks (exact 1/2" Blum reveal, 3"–10" heights) | #1 pro cabinet-shop source in NJ; ask for broken-box qty if needed |
| **Atlantic Plywood** (North Brunswick, NJ) | Trade / Cash Desk | Full **4×8 sheets of 1/4" & 1/2" prefinished UV maple ply** + BHK drawer components | Best NJ pickup stop for matching 1/4" UV maple bottom sheets & carcass ply |

### C. Method #1 Step-by-Step Drawer Assembly Sequence (Pocket Holes — Spotless Outer Sides)
1. **Batch-crosscut blanks on the `CSC SYS 50` (Zero Rabbet Passes):** Use the sliding table + **TSO Extended Miter Fence (`61-574`)**, **Dual-Function Flip Stop**, and **Sacrificial Zero-Clearance Face** for splinter-free 90° crosscuts directly from your standard ShopCraft / Blum `563H` cut list:
   * **Left & Right Sides (×2):** `= Exact Target Box Depth` *(e.g. `533mm` for 21" `563H5330B` slides)*
   * **Sub-Front & Full-Height Back (×2):** `= Inside Width` (`Cabinet Opening − 42mm`) — captured cleanly *between* the left & right sides *(keep the **back full-height** down to the bottom edge for Blum rear hooks)*
2. **Batch-cut Blum rear corner notches BEFORE assembly:** Because the back sits *between* the 12.7mm sides and Blum `563H` needs `35mm` total clearance from the **outside** of the box (`35mm − 12.7mm = 22.3mm`), notch both bottom corners of every back piece **`25mm W × 13mm H`** on the `CSC SYS 50` sliding table *(use `38mm × 13mm` per corner for Movento `763`)*.
3. **Batch-drill outward-facing pocket holes on Sub-Front & Back:** Set your pocket-hole jig to **1/2" (12.7mm)** stock and drill pairs on the **outer front face of the Sub-Front** and the **outer rear face of the Back**:
   * **Groove clearance rule:** Keep the lowest pocket hole at least **`32mm` (1-1/4") up** from the bottom edge so the screw anchors cleanly into solid side ply *above* the 6mm bottom dado (13mm reveal) and rear notches.
4. **Glue & Pocket-Screw Assembly (Zero Clamps, 100% Spotless Outer Sides):**
   * Run **Titebond Melamine Glue** (same bottle as your UV carcasses—standard PVA doesn't bond well to cured UV finish) on the raw end-grain of the Sub-Front & Back where they meet the UV-coated inner face of the sides. Leave the 1/4" bottom **dry/un-glued** inside the 6mm groove.
   * Slide the 1/4" UV maple bottom into the pre-cut groove (it automatically squares the box), clamp corners tight onto your **Freebird Mini 3D Squares (×2)** with an F-clamp so slick UV ply cannot skate `0.5–1mm` as screws bite, and drive **`1"` (or `3/4"`) fine-thread pan-head pocket screws (`SML-F1`)**—*not* coarse-thread or wide washer-head—using your **ATOMIC Multi-Head Drill on a low clutch setting** *(NEVER use the `DCF850B` impact driver on 12.7mm ply!)*.
   * **Result:** Both outer UV maple sides stay **100% spotless and fastener-free** on full-extension Blum `563H` slides; front pocket holes vanish behind your 5-piece Shaker false fronts, and rear pocket holes hide against the cabinet back.
   * Check diagonals immediately with your **FastCap `PSSR-25`** tape while wet.
5. **Batch-bore 6mm Blum rear hook holes:** Clamp your **Rockler JIG IT Undermount Drilling Guide** to each assembled back corner and drill the **6mm × 10mm deep** rear hook holes (`11mm` up from underside of bottom, `7mm` in from inside of side) using your **KM Tools 6mm negative-rake brad point bit**.
6. **Mount Blum front locking devices:** Screw `T51.1901L` / `T51.1901R` clips to the underside of the front corners using your **DeWalt ATOMIC Multi-Head Drill**.

---

## 4. End-to-End Onsite Kitchen Build Sequence

### Phase 0 — Garage Pre-Work (Before Driving to the Lakehouse)
* Plane 4/4 hardwood to exact calipered **19mm** (using your iGaging Planer DRO).
* Rip all Shaker stiles/rails on the integrated garage table saw + TSO fence + JessEm stock guides.
* Cope & stick all **5-piece Shaker drawer fronts, doors, island wainscot panels, and tall-tower end panels** on the DW618 router table + Whiteside `6009` bit set; transport them flat.

### Phase 1 — Jobsite Setup & Master Laser Datum (30 Min)
1. Mount your **DeWalt cross-line laser** on the `DW0737` tripod and sweep the entire kitchen perimeter + island footprint to mark the **highest floor point** (your 0-datum for exact 36" finished counter height).
2. Map every wall stud & utility with the **Franklin ProSensor** + **Pica `30402`** and double-check window/stone/plumbing spans with the **Bosch GLM165-40**.
3. Deploy the **BORA `CK15S` (30") + 2× 2" XPS foam**, **BORA `CK6S` (30") + TrackTubes `QuadTrack` & `TrackTop MFT` + Benchdog 1150mm MK2**, **`CSC SYS 50` on `UG-CSC-SYS` + folding roller stand**, and park the **CT 26 + `CT-VA 20`** in the middle with **wheel brakes locked** (prevents tipping the tall cyclone stack). Link/shim the `CK6S` & `CK15S` level on Day 1 so the `CK15S` outfeed sits deliberately **`~1mm` LOWER** than the TrackTop MFT (never higher).

### Phase 2 — Sheet Breakdown, Full-Length Edge Banding & MFT Crosscuts *(Batch Strictly by Machine!)*
1. **Caliper & straight-edge prep:** Caliper **both** your 3/4" carcass ply (`18.0–18.5mm`) **and** 1/2" drawer blanks (`12.2–12.7mm`) into ShopCraft before cutting. Trim `~6mm` off one long factory edge on each sheet so your **TSO Parallel Guides** hook onto a dead-straight edge. Wipe Festool rail grip strips with rubbing alcohol between UV sheets (UV sawdust turns grip strips slippery), and check joined rails against a 6' straightedge before locking.
2. **Wide rips (>11") on the BORA `CK15S`:** Haul 70-lb slick UV sheets solo with your **Gorilla Gripper panel carrier**, and batch-rip all identical depths (base sides/bottoms, tall tower sides, island panels) on one fence lock.
3. **Turn rip offcuts into stretchers on the `CSC SYS 50`:** Feed the leftover full-length rip offcuts directly onto your **`CSC SYS 50` + TSO 1,000mm Extended Rip Fence** (catching the tail on your **folding outfeed roller stand**) to batch-rip 100mm top stretchers, 80mm nailers, flush fillers, and toe-kick fascia skins with near-zero waste.
4. **Edge band visible front edges ONLY on full 96" strips BEFORE crosscutting:** Skip backs, rear stretchers, and hidden wall edges (~40% less banding!). Clamp strips **vertical on edge**, iron Edge Supply veneer onto the reference front edge, roll with **FastCap SpeedRoller Pro**, and flush-trim with the **FastCap Quad Trimmer** (or **DeWalt trim router** on thick banding). Immediately mark `↑ FRONT` along the banded edge.
5. **Precision crosscuts on the TrackTubes MFT (BORA `CK15S` as Outfeed Table):** With the `CK15S` outfeed set `~1mm` lower than the `TrackTop MFT`, place the **edge-banded front edge tight against the Benchdog 1150mm MK2 fence** so the TS 55/60 enters the banding cleanly with zero chip-out. Blow out dog holes regularly, verify square every ~10 cuts with your **COMBI MAX 160mm**, and stick a tape label (`Cab ID`, `L/R/B/Back/Str`, `↑ FRONT`, `X` inside) on every panel the second it leaves the saw.

### Phase 3 — Flat Milling & Hardware Pre-Mount (Before Any Box Assembly!)
1. **Rout LED & floating-shelf grooves:** Run your **OF 1400 EQ** hooked to the CT 26 + `CT-VA 20` for dead-clean recessed LED channels on the floating white oak shelves and any 1/4" back rabbets.
2. **Slot `Clamex P-14` & Dominoes flat:** Mill `Clamex P-14` knockdown slots flat on the 90" tall oven/fridge/pantry tower panels and **Domino `8×40mm`** on the doubled double-oven support shelf.
3. **Bore the ONE pantry's 5mm shelf pins flat:** Use your **True Position Tools MAX** + **KM Tools 5mm negative-rake brad point** on the two flat pantry sides (5 minutes total).
4. **Bore ~6–8 hinged door mounting plates & cups flat:** Use **Rockler `JIG IT` Hinge Plate Template A** + **Make it Snappy #6 self-centering bit** on the flat carcass sides (wall oven uppers, sink base, pantry) and your **Milescraft 7300** for the 35mm hinge cups on those 6–8 doors.
5. **Pre-mount ALL Blum Tandem `563H` slides flat:** Use your **Rockler Undermount Drawer Slide Jig / Kreg `KHI-Slide`** + **DeWalt ATOMIC Multi-Head** while cabinet sides are lying flat on the MFT.

### Phase 4 — Batch Drawer Box Build (Method #1 — Pocket Holes on `CSC SYS 50`)
* Execute Section 3C above—batch-crosscut all ~80 prefinished UV maple blank pieces & `25 × 13mm` captured-back notches on the **`CSC SYS 50` + TSO Extended Miter Fence (`61-574`) + Sacrificial Face + Flip Stop** (much faster than lifting the MFT rail on narrow 1/2" stock), rip 1/4" UV bottoms `1–2mm` undersize of the groove bottoms, drill outward-facing pocket holes (`≥ 32mm` up from bottom edge), assemble with **Freebird Mini 3D Squares** + Titebond Melamine glue + 1" fine-thread pan-head `SML-F1` screws over the dry bottom, then flip all boxes upside down in one batch to bore 6mm rear hooks (`Rockler JIG IT`) and screw on Blum `T51.1901` locking clips.

### Phase 5 — Carcass Assembly & Hafele AXILO Prep
1. **Assemble hidden base boxes (Tack-Staple + Screw):** Stand and lock 18mm carcass corners dead-true in 3D with your **Freebird Original Midi 3D Squares (×2)** + **CAV 90° Corner Alignment Jigs (×4, 18mm)**, apply Titebond Melamine glue, tack flush with 2–3 sub-flush `1-1/4"` 18GA staples (`DCN681B`) to eliminate all skate, then drive `1-5/8"` pre-drilled cabinet screws.
2. **Assemble 90" tall towers & knockdown boxes (`Clamex P-14`):** Use your **Lamello Zeta P2 (`Clamex P-14`)** on tall oven/fridge/pantry towers and island boxes so you can dry-fit around the stone wall & vaulted ceiling before locking rigid. Use **Domino DF 500 (`8×40mm`)** on the doubled double-oven support shelf, floating oak shelves, and stepped hood.
3. **Square & back:** Verify diagonals with your `PSSR-25`, fasten 3/4" inset backs (or staple 1/4" backs with `DCN681B`), and flip base/tall boxes onto the BORA `CK15S` to screw on 4× (or 6× on wide bases) **Hafele AXILO mounting plates** and snap in the legs.

### Phase 6 — Install, Laser Level, Reveal Alignment & Scribing
1. **Set & laser-level all bases + tall towers with AXILO:** Slide boxes into position, turn on your floor-datum laser, and spin the **Hafele AXILO Adjusting Tool (`637.76.360` + extension)** with your drill from the front until every box kisses the laser line dead-level—no toe-kick ladders needed.
2. **Gang boxes flush:** Pull adjacent frameless fronts dead-flush with **Bessey `BES8511` Cabinet Alignment Clamps**, screw carcasses together (hidden behind Blum slides/plates), and anchor into marked studs.
3. **Click in drawers & micro-align Shaker drawer fronts:** Snap all Method #1 drawer boxes onto the pre-installed Blum slides. Pre-drill **`1/4"` (`6mm`) oversized mounting holes** in each drawer sub-front and fasten with **`#8 × 1-1/4"` pan-head washer screws** (gives `±2mm` horizontal micro-adjustment since standard Blum `563H` clips only adjust height/tilt). Use **Rockler Drawer Front Installation Clamps** + **3mm reveal spacers** + your laser line to dial every reveal razor-straight across the U-shape wall.
4. **Hang the ~6–8 doors & drill pulls:** Click doors onto pre-mounted Blum plates (solo-assisted with **RUITOOL** / **Kreg `KHI-CDIJ`**), then batch-drill every pull & knob dead-uniform with your **True Position Tools MAX**.
5. **Scribe fillers, end panels & stepped hood:** Whenever possible, **install all cabinets & floating-shelf steel brackets tight to drywall BEFORE ledgestone is installed** (zero stone scribing!). For wall/ceiling fillers & end panels, lock panels hands-free onto the carcasses with your **CAV Adjustable Scribe Jigs (×3, 16–24mm MK2)**, trace profiles cleanly with your **CAV 10-Offset Scribing Block** + **Pica `30402`**, cut razor-tight **-10° negative back-bevels on the `CSC SYS 50`** (plus **VECTURO OSC 18** for notches and **KM Tools pull saw** for shims), snap clip-on toe-kick skins onto the AXILO legs, and lock trim invisibly with your **DeWalt 23GA pin nailer** & **18GA brad nailer**.

---

## 5. Realistic 5-Day Solo Onsite Schedule (Carcasses + Drawers + Slides + Doors; No Drawer Fronts)

| Day | Scope | Est. Solo Hours |
|---|---|---|
| **Day 1** | **Setup, Laser Datum & Full-Sheet Rips:** Deploy `CK15S` + `CK6S`/TrackTubes (shim `CK15S` `~1mm` lower), `CSC SYS 50` + roller stand, `CT 26 + CT-VA 20` (brakes locked); laser-mark floor high spot & studs; caliper ply + blanks; batch-rip all 12–14 sheets & offcut stretchers. | **7–8 hrs** |
| **Day 2** | **Strip Edge Banding + MFT Crosscuts:** Hand-iron/trim visible front edges only on full 96" strips (~3–4 hrs); batch-crosscut all ~90–100 carcass panels on TrackTop MFT & label every piece immediately. | **7–8 hrs** |
| **Day 3** | **Flat Hardware Pre-Mount + Start Box Assembly:** Pre-mount all ~20 pairs of Blum `563H` slides flat (~2.5 hrs), bore ~6–8 door plates + 1 pantry's shelf pins + `Clamex P-14` slots on tall towers (~2 hrs); tack-staple & screw first half of base boxes + AXILO plates. | **8–9 hrs** |
| **Day 4** | **Finish Carcasses + All ~20 Drawer Boxes:** Finish remaining base boxes & 3 tall towers (~3.5 hrs); batch-crosscut, notch (`25×13mm`), pocket-drill, assemble (`Freebird Mini` + F-clamp + `SML-F1` on drill clutch), and bore/clip all ~20 UV drawer boxes (~5 hrs). | **8–9 hrs** |
| **Day 5** | **Install, AXILO Laser-Level, Gang, Click In Drawers & Doors:** Set U-shape run + island + tall towers, laser-level AXILO feet, gang flush (`BES8511`), anchor island/studs & cut utility openings (~6 hrs); snap in all ~20 drawers & hang ~6–8 doors (~2 hrs). | **8–9 hrs** |
| **Weekend Buffer** | Spillover for utility cutouts (sink/dishwasher/cooktop/oven), island floor cleats, or fine-tuning tall towers. | **4–6 hrs** |

### 3 Rules to Protect Your 5-Day Timeline
1. **Zero mid-week supply runs:** Stage every sheet of 3/4" & 1/4" ply, 96" UV drawer blanks, Blum slides/clips, AXILO legs/plates, screw boxes (`1-5/8"` cabinet, `1"` `SML-F1`, `#6` slide/hinge, `3"` lags), glue, and pre-milled doors **onsite before Day 1**.
2. **Pre-verify every appliance & utility cutout before Day 1:** Double-oven cutout, induction cooktop clearance, 24" dishwasher opening, and sink/fridge plumbing.
3. **Borrow 1 extra pair of hands for 2 hours on Day 5:** Everything Days 1–4 is clean solo; a second person to stand up and steady the 90" oven/fridge/pantry towers while you gang and laser-level them saves hours.

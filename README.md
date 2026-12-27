# ShopCraft — iPad-First 32mm Cabinet Designer & Cut-List PWA

Offline-first Progressive Web App for designing European **32mm frameless cabinetry** in a full home cabinet shop (**no CNC**), built with React 19, TypeScript, Tailwind CSS, Three.js (`@react-three/fiber`), Dexie (IndexedDB), and the official `@google/genai` Interactions API.

## Core Modules (5 Tabs)
1. **Field Sketchpad (Apple Pencil Optimized):** Infinite pannable/pinch-zoomable 2D canvas with Pointer Events palm rejection (`pointerType === 'pen'`), 90°/45° snapped wall lines with tap-to-type laser dimensions, utility callouts (`Outlet`, `Plumbing`, `Window`, `Ledgestone`, `Appliance`), offline iPad camera photo attachments, multi-room support, and one-tap **Send to AI Architect**.
2. **AI Cabinet Architect (`@google/genai`):** Context-aware cabinet layout assistant (`gemini-4-hydrogen` / `gemini-4-neon`) that reads your **My Shop Specs**, **My Shop Tools**, current room JSON, and Field Sketchpad PNG to output strict schema-validated cabinet updates verified by ShopCraft's deterministic conflict engine — plus a **Clay → Photorealistic Render** studio (`gemini-nano-banana-3` / `gemini-nano-banana-2.1`).
3. **Interactive 3D Viewer & 2D Elevations:** Real-time Three.js viewer with true 5-piece Shaker doors/drawer fronts, specialized cabinet types (**Induction Cooktop Base**, **Built-In Appliance Cabinet**, **Island Feeding Station Niche**, **Undercounter Appliance Opening**), **Hide Doors/Fronts**, **Exploded View**, **Clay Shading + PNG Export**, interactive **Part Inspector**, and printable **2D Front Elevation & Side Cross-Section** shop drawings.
4. **Cut List Optimizer & Material Calculator:** Multi-room rip-first guillotine sheet optimizer (`4×8` & `5×5` Baltic Birch, `2.2mm` track saw or `3.2mm` table saw kerf, grain lock, numbered cut sequences, usable offcuts), full **Material & Cost Calculator** (sheets, 4/4 rough hardwood board feet, edge banding rolls, Blum hardware BOM, finish estimates, **Home Depot / Lowe's / Hardwood Dealer** pricing presets + live store lookup links), and **CSV Export**.
5. **Shop Checklist (Garage Mode):** High-contrast large-button workbench checklist (`Cut → Milled → Assembled`) grouped by Cabinet or Material with offline IndexedDB persistence.

## Local Development & Verification
```bash
npm install
npm test        # Run deterministic 32mm, Blum, Shaker, optimizer & material calculator tests
npm run dev     # Start local dev server (access from iPad on same Wi-Fi via --host)
npm run build   # Type-check and build offline-ready PWA into dist/
```

## Deploying to GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. In your repository settings, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The included workflow [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) runs `npm test`, builds the PWA, and publishes `dist/` automatically.
4. On your iPad in Safari, open your GitHub Pages URL and tap **Share → Add to Home Screen** for full-screen offline garage & lakehouse use.

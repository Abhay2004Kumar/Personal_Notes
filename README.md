# PersonalNotion

A clean-room, Notion-style block workspace built with **Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui)**, **Node.js + Express + TypeScript + Mongoose**, **MongoDB Atlas**, **JWT Email/Password Isolation**, and **Cloudinary** image storage.

See [docs/architecture-spec.md](./docs/architecture-spec.md) for the clean-room behavioral invariants, schemas, and REST API contract.

---

## Setup Commands

### 1. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
# Fill in MONGODB_URI, JWT_SECRET, and CLOUDINARY_URL (or set STORAGE_PROVIDER=local)
npm install
npm run smoke      # Verifies MongoDB connection + per-user tenant isolation
npm run dev        # Starts API at http://localhost:4000
```

### 2. Web Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev        # Starts Next.js at http://localhost:3000
```

### 3. Android Mobile App (`/mobile` — React Native + NativeWind + shadcn-style UI)
```bash
cd mobile
cp .env.example .env
# Emulator: EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
# Physical Android phone: EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:4000
npm install
npm run android    # Opens in Android Emulator or Expo Go
```

---

## Environment Templates

- Backend: `backend/.env.example` (`PORT`, `MONGODB_URI`, `CORS_ORIGIN`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `STORAGE_PROVIDER`, `UPLOAD_DIR`, `MAX_IMAGE_SIZE_MB`, `CLOUDINARY_URL`, `CLOUDINARY_FOLDER`)
- Frontend: `frontend/.env.example` (`NEXT_PUBLIC_API_URL`)

---

## Manual End-to-End Verification Checklist

1. **Database & Isolation Smoke Test**
   - Run `cd backend && npm run smoke` and verify exit code `0` with `[SmokeTest] Passed successfully.`
2. **Account Registration & Workspace Isolation**
   - Open `http://localhost:3000`, register **User A** (`usera@example.com`), and create a note titled `User A Secret Note`.
   - Click the user menu in the top-left sidebar → **Sign out**.
   - Register **User B** (`userb@example.com`) and verify `User A Secret Note` does **not** appear anywhere in User B's sidebar or search results.
   - Sign back into **User A** and confirm `User A Secret Note` loads immediately from MongoDB.
3. **Sidebar Tree, Sub-pages & Trash**
   - Click **+ New Page** to create a root page, then hover and click **+** to create a nested sub-page.
   - Use the **Search pages...** input to filter pages by title.
   - Move a page to **Trash** via the `...` menu, open **Trash**, **Restore** it, and verify **Delete permanently** removes it from MongoDB.
4. **Block Editor, Slash Commands & Keyboard Shortcuts**
   - Type `/` in an empty block to open the Slash Menu and test filtering (e.g., `/h1`, `/todo`, `/code`, `/quote`, `/divider`).
   - Press `Enter` to create a sibling block; press `Tab` to indent/nest a block under the previous block; press `Shift+Tab` to outdent; press `Backspace` on an empty block to remove/unindent it.
   - Toggle a To-do checkbox, switch a block's type via the `⋮⋮` menu (**Turn into**), and reorder blocks by dragging the `⋮⋮` handle or clicking **Move Up / Move Down**.
5. **Cloudinary Image Upload & Resize/Caption**
   - Type `/image` and press `Enter`, then upload a PNG/JPEG/WEBP/GIF (or drag & drop / paste an image directly onto a block).
   - Verify the image loads from `https://res.cloudinary.com/...`, adjust width (`50%`, `75%`, `100%`), and add a caption.
6. **Optimistic Save Status & Reload Recovery**
   - Watch the top-right save indicator transition from `Saving...` to `Saved`.
   - Hard-refresh the browser (`Ctrl+R` / `F5`) and verify the exact active page, title, icon, nested blocks, checkbox state, and Cloudinary image + caption reload identically from MongoDB.

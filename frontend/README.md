# Frontend: borrowing risk dashboard

React + TypeScript page, served by Vite. It calls the backend through Vite's `/api` proxy (see `vite.config.ts`).

```bash
npm install
npm run dev      # http://127.0.0.1:5173 (the backend must be running on :3001)
npm run build    # type-check + production build
npm run lint
```

The page shows only values returned by the API. It computes no financial value. See `../prompts/P2_review.md`.

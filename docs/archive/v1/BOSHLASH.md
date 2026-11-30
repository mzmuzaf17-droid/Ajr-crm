# BOSHLASH — Muzaffar uchun qadamma-qadam qo'llanma

Bu papka — AJR CRM'ni Claude Code bilan qurish uchun to'liq TZ va sozlamalar to'plami. Uni bo'sh GitHub repoga qo'yasiz, keyin Claude Code har kuni bitta kichik bo'lakni quradi, siz tekshirasiz.

## 0. Bu yerda nima bor (bolaga tushuntirgandek)

| Fayl | Nima u | Kim o'qiydi |
|---|---|---|
| `docs/intent.md` | **Nima uchun** quramiz. Direktor imzolaydi | Direktor, siz |
| `docs/spec.md` | **Nima** quramiz: har bir qoida va "tayyor" degani nima (AC-xx) | Claude, siz |
| `docs/plan.md` | **Qanday** quramiz: 17 ta bo'lak, tartib, darvozalar, progress | Claude, siz |
| `docs/ui.md` | Ekranlar qanday ko'rinadi: ranglar, tugmalar, matnlar | Claude |
| `docs/decisions.md` | Qabul qilingan qarorlar, taxminlar, ochiq savollar | Siz, Claude |
| `CLAUDE.md` | Claude har sessiya boshida o'qiydigan qisqa qoidalar | Claude |
| `.claude/settings.json` | Ruxsatlar va "qo'riqchilar" (hook) | Claude Code |
| `.claude/hooks/` | Qo'riqchilar: `.env`ga tegmaydi, migratsiyani buzmaydi, testlar o'tmaguncha "tayyor" demaydi | Claude Code |
| `.claude/agents/` | 3 ta tekshiruvchi: spec, xavfsizlik, ekran | Claude Code |
| `.claude/skills/` | Tayyor buyruqlar: `/slice`, `/db-change`, `/kun-yakuni` | Siz yozasiz, Claude bajaradi |
| `.mcp.json` | Claude'ning "qo'llari": Supabase (faqat o'qish), brauzer (Playwright), Next.js | Claude Code |
| `.github/workflows/ci.yml` | Har PR'da GitHub testlarni o'zi ishga tushiradi | GitHub |

Oddiy qilib aytganda: **spec — Lego qutisidagi rasm, plan — qaysi detaldan boshlash, hook'lar — "bu yerga tegma" yozuvlari, agentlar — ishni yig'gandan keyin tekshiradigan nazoratchilar.**

## 1. Bir martalik o'rnatish (Windows)

PowerShell'ni oching va tartib bilan:

1. **Git for Windows** — https://git-scm.com/downloads/win (standart sozlamalar bilan). Claude Code u bilan yaxshiroq ishlaydi.
2. **Node.js LTS** — https://nodejs.org (22 yoki undan yangi LTS).
3. **Docker Desktop** — https://www.docker.com/products/docker-desktop/ — lokal Supabase bazasi uchun. O'rnatib, bir marta ishga tushiring.
4. **GitHub CLI:** `winget install GitHub.cli`, keyin `gh auth login`.
5. **Claude Code:** `irm https://claude.ai/install.ps1 | iex`, keyin PowerShell'ni yopib qayta oching va `claude --version`.

Supabase CLI'ni alohida o'rnatish shart emas — loyiha ichida `npx supabase` orqali ishlaydi.

## 2. Repo yaratish

1. GitHub'da yangi **private** repo: `ajr-crm` (README'siz).
2. `git clone https://github.com/mzmuzaf17-droid/ajr-crm.git` va `cd ajr-crm`.
3. Shu papkadagi **hamma narsani** (yashirin `.claude`, `.github`, `.mcp.json`, `.gitignore`, `.env.example` bilan birga) `ajr-crm` ichiga ko'chiring.
4. `git add -A`, `git commit -m "docs: TZ and Claude Code setup"`, `git push`.

## 3. Dizayn skrinshotlari

Claude Code canvasni ocha olmaydi, shuning uchun rasmlarini berasiz.

1. Canvasni oching: https://claude.ai/artifact/Q8Y6yuaYscGyjXFDTjg3VF ("B: tanlangan + qo'shimchalar" sahifasi).
2. `Win+Shift+S` bilan skrinshot oling va `docs/design/` papkasiga saqlang:
   - `lid-kartochkasi.png` — B · Mijoz sahifasi;
   - `etap-qayta.png`, `etap-buyurtma.png`, `etap-yoqotildi.png` — 1+2 qatoridagi 3 ta rasm;
   - `mahsulot-oynasi.png`, `bildirishnomalar.png`;
   - `rahbar-paneli.png` (Birinchi maketlar sahifasidan), `mijozlarim-kanban.png` (B · Mijozlarim).
3. Commit qiling.

## 4. Supabase

1. https://supabase.com da **1 ta** loyiha oching: `ajr-crm-dev` (sinov uchun). Mintaqa istalgan (masalan, Frankfurt) — bu yerda faqat soxta ma'lumot bo'ladi.
   - Haqiqiy (prod) baza Supabase Cloud'da emas, O'zbekistonda Airnet serverida bo'ladi (`docs/decisions.md` D-34, S16).
2. Shu loyihada: **Authentication → Sign In / Providers** — "Allow new users to sign up"ni **o'chiring**.
3. Dev loyihaning **Project ID**sini (Settings → General) `.mcp.json` dagi `DEV_PROJECT_REF_BU_YERGA` o'rniga yozing.
   - Bu yerga faqat sinov loyihasining ID'si yoziladi.
   - `read_only=true`ni olib tashlamang.
4. Commit qiling.

## 5. Claude Code'ni birinchi marta ishga tushirish

`ajr-crm` papkasida:

```powershell
claude
```

1. Papkaga ishonishni so'rasa — "Yes".
2. `/mcp` → `supabase` → **Authenticate** → brauzerda Supabase'ga kiring. `playwright` va `next-devtools` "connected" bo'lishi kerak.
3. Plaginlar va skill'lar:
   ```
   /plugin install superpowers@claude-plugins-official
   ```
   Claude'dan chiqib (`/exit`), PowerShell'da:
   ```powershell
   npx skills add supabase/agent-skills
   npx skills add vercel-labs/agent-skills
   ```
   `/plugin` menyusida "TypeScript" code intelligence plaginini ham o'rnating.
4. Tekshirish:
   - `/hooks` — 5 ta hook ko'rinsin;
   - `/agents` — 3 ta agent;
   - `/context` — `CLAUDE.md` yuklangan bo'lsin.

## 6. G0 darvozasi: kod yozishdan oldin

1. `docs/intent.md`ni direktorga ko'rsating va 7-bo'limga imzo oling.
2. Taxminlar va savollarni Claude bilan yoping. Claude'ga yozing:

```
docs/decisions.md dagi A01–A22 taxminlar va Q-01..Q-09 savollar bo'yicha menga AskUserQuestion orqali intervyu o'tkaz.
Har savolda tavsiya etilgan variantni birinchi qo'y. Oddiy, o'zbek tilida so'ra.
Javoblarimni decisions.md ga yoz va spec.md dagi tegishli joylarni yangila. intent.md ga tegma.
```

3. Haqiqiy mahsulot narxlarini va ORD formatini tayyorlab qo'ying (Q-03, Q-05).

## 7. Har kungi ritm (bitta bo'lak)

```
1) claude                       ← yangi, toza sessiya
2) /slice S00                   ← keyin S01, S02 ... tartib bilan
3) Claude reja ko'rsatadi       ← o'qing; tushunarsiz bo'lsa so'rang; "ha" deng
4) Claude test → kod → tekshiruv qiladi
5) Claude isbot ko'rsatadi      ← testlar soni, "hammasi o'tdi", skrinshotlar
6) GitHub'dagi PR → Vercel preview havolasi → "O'zingiz tekshiring" qadamlarini bosib ko'ring
7) Hammasi joyida bo'lsa PR'ni "Merge" qiling
8) /kun-yakuni
9) /clear (yoki terminalni yoping)
```

Foydali buyruqlar:

| Buyruq | Qachon |
|---|---|
| `Shift+Tab` | Plan mode: Claude faqat o'qiydi va reja tuzadi |
| `Esc` | Claude'ni to'xtatish (kontekst saqlanadi) |
| `Esc Esc` yoki `/rewind` | Oldingi holatga qaytish (kod va suhbat) |
| `/clear` | Yangi mavzuga o'tishdan oldin kontekstni tozalash |
| `/goal <shart>` | Uzoq ish: Claude shart bajarilguncha davom etadi |
| `/code-review` | Joriy o'zgarishlarni yangi ko'z bilan tekshirish |

`/goal` namunasi:

```
/goal S08 bo'lagi: npm run check va tests/e2e/callback.spec.ts yashil, spec-reviewer "TAYYOR" degan, yoki 40 ta navbatdan keyin to'xta
```

Claude bitta muammoda ikki marta adashsa — `/clear` qiling va nima o'rganilganini qo'shib, aniqroq so'rov bilan qayta boshlang.

## 8. Bulutga qo'llash (faqat siz qilasiz)

Claude bu buyruqlarni bajara olmaydi (hook bloklaydi) — bu ataylab qilingan.

Dev bazaga (bo'lak PR'i birlashtirilgach):

```powershell
npx supabase link --project-ref <DEV_ID>
npx supabase db push
```

Prod bazaga (Airnet serveri) — faqat pilotdan oldin, `docs/runbook.md` checklist bilan (S16 da yoziladi).

Vercel (faqat sinov uchun, haqiqiy ma'lumot yo'q):
1. Repo'ni ulang.
2. Environment Variables'ga `.env.example` dagi nomlarni sinov (dev) qiymatlari bilan kiriting.
3. `SUPABASE_SECRET_KEY` — faqat "Server", hech qachon `NEXT_PUBLIC_` bilan emas.

## 9. Xavfsizlik eslatmalari

- Kalit, parol yoki token'ni **hech qachon** Claude chatiga yozmang. `.env.local`ni o'zingiz to'ldirasiz.
- Supabase MCP faqat **dev** loyihaga va **read_only**.
- Haqiqiy mijoz ma'lumotini lokal bazaga, Supabase Cloud'ga yoki Vercel'ga yuklamang — u faqat Airnet serverida bo'ladi; seed faqat soxta.
- `.claude/settings.json` va hook'larni Claude o'zgartira olmaydi. O'zgartirish kerak bo'lsa, o'zingiz qilasiz.
- Har PR'da CI yashil bo'lmasa — birlashtirmang.

## 10. Biror narsa ishlamasa

| Belgi | Nima qilish kerak |
|---|---|
| `/mcp` da playwright "failed" | Node o'rnatilganini tekshiring (`node -v`). `.mcp.json`da `cmd /c` qolganini tekshiring |
| Supabase MCP "unauthorized" | `/mcp` → supabase → Authenticate |
| `npx supabase start` xato | Docker Desktop ishlayotganini tekshiring |
| Hook "Bloklandi: ..." deydi | Bu himoya. Sababini o'qing. Kerak bo'lsa amalni o'zingiz qiling |
| Claude "testlar yiqildi" deb to'xtamayapti | Stop hook ishlayapti. Claude tuzatguncha kuting yoki `Esc` bosib, vaziyatni so'rang |
| Claude chalkashib ketdi | `/clear` va aniqroq so'rov |

## 11. Manbalar

- Claude Code best practices: https://code.claude.com/docs/en/best-practices
- Hooks: https://code.claude.com/docs/en/hooks
- `/goal`: https://code.claude.com/docs/en/goal
- Skills: https://code.claude.com/docs/en/skills
- Subagentlar: https://code.claude.com/docs/en/sub-agents
- Supabase MCP: https://supabase.com/docs/guides/ai-tools/mcp
- Supabase agent skills: https://supabase.com/docs/guides/ai-tools/ai-skills
- RLS testlash (pgTAP): https://supabase.com/docs/guides/database/postgres/testing-row-level-security
- Realtime (Broadcast): https://supabase.com/docs/guides/realtime/subscribing-to-database-changes
- Supabase API kalitlari: https://supabase.com/docs/guides/api/api-keys
- Next.js MCP: https://nextjs.org/docs/app/guides/mcp
- Playwright MCP: https://playwright.dev/mcp/clients/claude-code
- Superpowers: https://claude.com/plugins/superpowers

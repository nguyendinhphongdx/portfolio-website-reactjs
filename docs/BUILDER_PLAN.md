# Kế hoạch: Builder portfolio có AI agent

> Tài liệu này khác `PLAN.md` ở gốc repo (kế hoạch cũ của bản đầu tiên). Các mục đánh dấu **[CẦN XÁC MINH]** là giả định chưa kiểm tra với docs hoặc code thật, phải kiểm tra ở Giai đoạn 0.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** người dùng làm ra portfolio đúng ý mình mà không cần viết code, bằng builder hai cột (panel trái, preview phải) và một AI agent chỉnh sửa bằng lời.

**Trong phạm vi**
- Trang được mô tả bằng dữ liệu (cây section), không còn gắn cứng vào 5 template.
- Builder hai cột: danh sách section kéo thả, form chỉnh từng section, theme, preview theo thiết bị.
- Agent chat (LangGraph + AG-UI) chỉnh trang bằng công cụ có schema.
- Block "Custom HTML/CSS" do AI sinh, đã lọc, không có JS.
- Bản nháp / bản publish, lịch sử phiên bản, hoàn tác.
- Nhập từ ảnh chụp màn hình (giai đoạn sau).

**Ngoài phạm vi (bản đầu)**
- Chạy JS tuỳ ý của người dùng hoặc của AI.
- Upload code bất kỳ để AI "adapt".
- Custom domain, blog, đa ngôn ngữ.

## 2. Hiện trạng (đã đọc code)

| Thành phần | Hiện trạng |
|---|---|
| Template | 5 bộ component viết tay trong `src/components/portfolio/templates/*`, chọn bằng `switch` ở `templates/index.tsx` |
| Dữ liệu | Bảng `Portfolio` (Prisma): cột thường + nhiều cột JSON (skills, experience, ...); `templateSettings` là JSON tự do theo template |
| Kiểu dữ liệu | `src/types/portfolio.ts` (Skill, Experience, Project, ...) và `getTemplateSettingsConfig(template)` mô tả field theo template |
| Preview | `components/settings/live-preview.tsx` render trực tiếp `PortfolioTemplate` trong khung thiết bị thu phóng, **không dùng iframe** |
| Chọn template | `components/settings/template-selector.tsx` (741 dòng), trang `/settings/templates` |
| LLM | `LLMConfig` theo user (key riêng), `src/lib/llm/providers.ts` dùng AI SDK |
| Lưu | `PUT /api/portfolio`, validate bằng Zod, chưa có bản nháp hay phiên bản |

Điều này có nghĩa là: dữ liệu nội dung (Skill, Experience, ...) **tái dùng được**; phần phải viết lại là lớp trình bày (template) và cách lưu cấu trúc trang.

## 3. Kiến trúc tổng quan

```
Client (Next.js, /builder)                         Server
┌─────────────────────────────────────┐  AG-UI   ┌─────────────────────────────────┐
│ AI Elements: khung chat             │  (SSE)   │ POST /api/agent                 │
│ @ag-ui/client (HttpAgent)           │◄────────►│  LangGraph graph                │
│ Zustand: Page (nguồn sự thật)       │  events  │  checkpointer Postgres          │
│ Client tools                        │          │  Server tools                   │
│ Builder panel + Preview (iframe)    │          └───────────────┬─────────────────┘
└──────────────┬──────────────────────┘                          │
               │ postMessage (patch)                             ▼
               ▼                                     Postgres: PageDraft, PageVersion,
        /preview/[id] (renderer)                     LLMConfig, checkpoints
        /[username]   (renderer, public)
```

Nguyên tắc xuyên suốt
1. **Trang là dữ liệu.** Chỉ có renderer của mình chạy; không có code lạ nào được thực thi.
2. **Một nguồn sự thật** cho `Page`: store ở client; mọi thay đổi (tay, agent) đều thành patch áp vào store.
3. **Mọi thứ do agent đề xuất phải qua validate Zod ở server** trước khi tới client.
4. **Một lượt agent = một bước hoàn tác.**

## 4. Chi tiết từng phần

### 4.1 Mô hình dữ liệu `Page`

```ts
type Page = {
  version: 1;
  theme: Theme;
  sections: SectionInstance[];
};
type Theme = {
  colors: { primary: string; accent?: string; background: string; foreground: string; muted: string };
  fontHeading: FontId; fontBody: FontId;      // danh sách trắng
  radius: "none" | "sm" | "md" | "lg" | "full";
  spacing: "compact" | "normal" | "relaxed";
  mode: "light" | "dark" | "auto";
};
type SectionInstance = {
  id: string;                 // ổn định, dùng cho patch và chọn từ preview
  type: SectionType;          // "hero" | "about" | "projects" | "experience" | "skills" | "contact" | "custom" ...
  variant: string;            // thuộc registry của type
  visible: boolean;
  props: Record<string, unknown>;   // validate theo schema của (type, variant)
};
```

- **Nội dung** (kinh nghiệm, dự án) vẫn là dữ liệu của người dùng (tái dùng `Experience`, `Project`, ...). Section chỉ tham chiếu hoặc chứa bản sao tuỳ loại; quyết định ở Giai đoạn 0: *tham chiếu `Portfolio` hiện có* hay *nhúng vào `props`*. Đề xuất: tham chiếu, để CV parser và form cũ vẫn là nguồn nhập liệu.
- Giữ schema **phẳng, ít lựa chọn** để model ít sai.
- Có trường `version` + hàm migrate cho các lần đổi schema sau.

### 4.2 Registry, renderer, theme

- `registry["hero/split"] = { component, schema (Zod), defaults, label, thumbnail }`.
- Renderer: lặp `page.sections`, bỏ qua `visible=false`, tra registry, bọc mỗi section trong `<div data-section-id>` (dùng cho chọn từ preview).
- Theme là **CSS variables** đặt ở gốc trang; component chỉ dùng biến, không hard-code màu.
- Section lỗi (props sai schema) hiển thị placeholder thay vì làm sập cả trang.
- `React.memo` theo section; builder dùng selector để chỉ render lại phần thay đổi.
- Bộ block bản đầu: hero (3 variant), about (2), projects (3), experience (2), skills (2), contact (2), custom-html (1). Con số là đề xuất, chốt ở Giai đoạn 1.

### 4.3 Preset (thay cho "template") và di chuyển dữ liệu

- Preset = một `Page` mẫu (theme + danh sách section). Chọn preset = áp dụng lên trang hiện tại, **giữ nguyên nội dung**.
- 5 template hiện tại được chuyển thành preset gần giống (không cần giống từng pixel).
- Di chuyển: script đọc `Portfolio` hiện có (`template`, `templateSettings`, màu, `showX`) và sinh `Page` đầu tiên. Người dùng cũ mở builder lần đầu thì được tạo `Page` tự động.
- Giữ renderer cũ chạy song song cho tới khi renderer mới đủ dùng; `/[username]` chọn đường theo cờ trên từng portfolio.

### 4.4 Builder UI (`/builder`)

- **Bố cục:** panel trái ~400px (cuộn riêng), preview phải, thanh trên (thiết bị, hoàn tác/làm lại, trạng thái lưu, Publish, xem trang thật). Dưới 1024px chuyển sang hai chế độ Chỉnh sửa / Xem.
- **Panel trái:** tab *Section* (danh sách kéo thả bằng dnd-kit, bật/tắt, thêm), *Theme*, *AI* (chat). Bấm một section mở form của nó (sinh từ Zod schema bằng react-hook-form), kèm chọn variant bằng ảnh thu nhỏ.
- **Từ preview:** bấm vào section để chọn; phím tắt Ctrl+Z / Ctrl+Shift+Z / Ctrl+S.
- **Tái dùng:** khung thiết bị và zoom của `live-preview.tsx` (đổi nội dung bên trong thành iframe); các editor trong `components/settings/*` dùng làm form nội dung nơi phù hợp.
- **Store (Zustand):** `page`, `selectedId`, `device`, `history` (snapshot hoặc patch nghịch đảo), `saveStatus`. Mọi nơi chỉ ghi qua `applyPatch(patch, {source})`.

### 4.5 Preview và giao thức `postMessage`

- Iframe tải `/preview/[draftId]` (cùng origin, route chỉ cho chủ sở hữu đã đăng nhập).
- Cha → iframe: `init` (page đầy đủ), `patch` (JSON Patch), `select(id)`, `device`.
- Iframe → cha: `ready`, `sectionClicked(id)`, `error`.
- Gộp patch dồn dập bằng `requestAnimationFrame`. Kiểm tra `event.origin` ở cả hai phía.
- Iframe không tải lại khi chỉ đổi props; chỉ nạp lại khi đổi cấu trúc lớn.

### 4.6 Lưu trữ, bản nháp, phiên bản

```prisma
model PageDraft   { id, portfolioId @unique, data Json, updatedAt }
model PageVersion { id, portfolioId, data Json, label String?, source "manual"|"agent"|"publish", createdAt }
// Portfolio: thêm publishedPage Json?  (trang đang chạy công khai)
```

- Tự lưu nháp: debounce ~800ms qua `PUT /api/builder/draft`, dùng `updatedAt` / số phiên bản để phát hiện xung đột giữa hai tab.
- Publish: sao chép `PageDraft.data` sang `Portfolio.publishedPage` và tạo `PageVersion`.
- Agent chỉ ghi vào bản nháp, không bao giờ vào bản đã publish.
- Chính sách giữ phiên bản (ví dụ 50 gần nhất mỗi portfolio) để DB không phình.

### 4.7 Agent runtime (LangGraph + AG-UI)

**Đồ thị**
```
START → route ─► (sửa nhỏ) ──────────────► act ⇄ tools
              └► (đổi phong cách / tạo block) ► plan ─► act ⇄ tools
act → validate ──(lỗi, tối đa 2 lần)──► act
validate → [interrupt nếu thao tác lớn] → summarize → END
```
- `route` phân loại bằng model nhỏ hoặc luật đơn giản; yêu cầu nhỏ đi đường tắt để giữ nhanh.
- `validate`: Zod, variant tồn tại trong registry, giá trị trong danh sách trắng, độ tương phản chữ/nền tối thiểu.
- `interrupt` (xoá section, áp preset, thay nhiều nội dung): chờ người dùng đồng ý.
- Checkpointer Postgres theo `threadId` = `portfolioId`, để đóng/mở tab vẫn tiếp tục. **[CẦN XÁC MINH]** gói checkpointer cho LangGraph JS.

**Công cụ phía server** (có DB / mạng)
`readPortfolioContent`, `generateCustomBlock` (LLM + DOMPurify), `analyzeScreenshot`, `suggestPalette`, `savePageVersion`.

**Công cụ phía client** (UI, qua AG-UI frontend tools)
`selectSection`, `scrollPreviewTo`, `highlightSection`, `setDevice`, `askUserToChoose(options)`, `captureScreenshot` (để agent tự nhìn lại kết quả).

**Sửa `Page` = shared state, không phải tool client**
- Graph giữ bản sao `Page`; mọi chỉnh sửa là JSON Patch được validate ở server, rồi stream xuống client bằng `STATE_DELTA`; mở phiên thì gửi `STATE_SNAPSHOT`.
- Client là chủ: mỗi lượt chạy gửi kèm `Page` hiện tại (tính cả chỉnh sửa tay).
- **[CẦN XÁC MINH]** adapter LangGraph ↔ AG-UI có tự ánh xạ state sang `STATE_DELTA` hay phải tự viết; mức hỗ trợ của LangGraph **JS** so với Python.

**Hạ tầng gọi model**
- Dùng `LLMConfig` của người dùng (key của họ) cho chat chỉnh sửa; model dùng trong graph lấy qua lớp bọc quanh `providers.ts`. Key chỉ được giải mã ở server.
- Giới hạn bước tối đa mỗi lượt, giới hạn thời gian, huỷ được từ client.

### 4.8 Block Custom HTML/CSS (an toàn)

- AI sinh HTML + CSS theo khuôn: không `<script>`, không `on*`, không URL `javascript:`.
- Lọc ở server **và** khi render bằng DOMPurify (cấu hình danh sách trắng thẻ/thuộc tính); CSS giới hạn trong phạm vi block (scope bằng selector tiền tố hoặc Shadow DOM).
- Trang công khai gửi CSP chặn script ngoài và inline (`script-src` chặt), chặn `frame-ancestors` không cần thiết.
- Ảnh chỉ từ nguồn cho phép (Supabase Storage của app hoặc danh sách trắng).
- Giới hạn dung lượng mỗi block; lưu kèm `prompt` để sinh lại.
- Đây là nơi **không bao giờ chạy JS**. Chạy JS (domain tách biệt + iframe sandbox) nằm ngoài phạm vi bản đầu.

### 4.9 Nhập từ ảnh chụp màn hình

- Người dùng tải ảnh một portfolio họ thích → `analyzeScreenshot` (model có vision) trả về gợi ý: bảng màu, font gần nhất trong danh sách trắng, thứ tự section, variant gần nhất.
- Kết quả là một **patch đề xuất** hiển thị để người dùng áp dụng hoặc bỏ, không tự áp.
- Chỉ làm sau khi 4.1–4.7 ổn định.

### 4.10 Hạn mức, chi phí, kiểm duyệt, quan sát

- Mỗi lượt agent ghi: user, token vào/ra, số tool call, thời gian, kết quả. Hạn mức theo ngày/người dùng; hết hạn mức thì báo rõ trên UI.
- Kiểm duyệt cơ bản nội dung sinh ra trước khi xuất bản (từ khoá + model phân loại nếu cần).
- Rate limit trên `/api/agent`, `/api/builder/*`, và tải lên.
- Log có cấu trúc, ID theo từng lượt chạy để tái hiện lỗi.

### 4.11 Bảo mật tổng hợp

- Không bao giờ trả `apiKey` về client; kiểm tra `session.user.id` sở hữu `portfolioId` trong mọi route builder/agent.
- Escape khi nhúng dữ liệu người dùng vào `<script type="application/ld+json">` (thay `<` bằng `\u003c`) và validate `googleAnalyticsId` bằng regex. Hai lỗi này đã được phát hiện ở `src/app/[username]/page.tsx`; **nên sửa ngay, độc lập với kế hoạch này**.
- Kiểm tra `origin` của mọi `postMessage`.
- Comment trong schema nói `apiKey` "stored encrypted", nhưng `src/app/api/llm/route.ts` (dòng ~84 và ~100) ghi thẳng `data.apiKey` vào DB, nên **có vẻ đang lưu dạng thô** (chưa kiểm tra có lớp mã hoá nào khác). Nên mã hoá (ví dụ AES-GCM với khoá trong biến môi trường) trước khi key đi qua graph.

## 5. Lộ trình

> Ước lượng thô, một người làm toàn thời gian; chỉ để chọn thứ tự, không phải cam kết.

| GĐ | Nội dung | Kết quả kiểm chứng được | Ước lượng |
|---|---|---|---|
| 0 | **Spike + dọn nợ:** sửa 2 lỗi XSS; graph 2 nút + 1 tool server + 1 tool client qua AG-UI + AI Elements; thử `STATE_DELTA` đổi màu theme; chốt JS/Python, checkpointer, giới hạn deploy | Gõ "đổi màu chủ đạo thành xanh lá" thì preview đổi; báo cáo kết luận các mục [CẦN XÁC MINH] | 2–4 ngày |
| 1 | **Nền:** schema `Page`, registry, renderer, theme CSS variables, 4–5 loại section, 1–2 preset, route `/preview/[id]`, cờ chạy song song với renderer cũ | `/[username]` render được từ `Page` cho một portfolio thử; section lỗi không làm sập trang | 1,5–2,5 tuần |
| 2 | **Builder:** layout hai cột, danh sách kéo thả, form sinh từ schema, preview iframe + patch, undo/redo, tự lưu nháp, publish, phiên bản | Người dùng dựng và publish một trang không cần AI; đóng tab mở lại không mất việc | 2–3 tuần |
| 3 | **Agent:** đồ thị đầy đủ, bộ công cụ server/client, shared state, interrupt, hoàn tác theo lượt, hạn mức | Các yêu cầu mẫu (đổi theme, đổi variant, thêm/xoá/sắp xếp section, viết lại bio) chạy đúng; lỗi Zod được agent tự sửa | 2–3 tuần |
| 4 | **Custom HTML/CSS** + lọc + CSP; di chuyển dữ liệu người dùng cũ | Block tuỳ chỉnh không thể thực thi script (có bộ test payload XSS); người dùng cũ có `Page` tự động | 1–2 tuần |
| 5 | **Nhập từ ảnh**, thêm variant/preset, đánh bóng chuyển động, kiểm duyệt, quan sát | Ảnh mẫu → patch đề xuất hợp lý | 1–2 tuần |

Tiêu chí hoàn thành chung cho mỗi giai đoạn: `pnpm lint` và `next build` qua, có test cho phần logic thuần (schema, patch, validate), và chạy thử bằng tay trên desktop + mobile.

## 6. Kiểm thử

- **Đơn vị:** schema Zod của từng (type, variant); áp/đảo patch; hàm migrate; bộ lọc DOMPurify với danh sách payload XSS.
- **Tích hợp:** route agent với model giả (trả tool call cố định); xung đột lưu giữa hai tab.
- **Đánh giá agent:** bộ ~30 yêu cầu mẫu với kết quả mong đợi; chạy lại khi đổi prompt/model và so tỷ lệ thành công, số bước, token.
- **Giao diện:** kiểm tra bằng tay các trạng thái mất mạng, hết hạn mức, huỷ giữa chừng.

## 7. Rủi ro và cách giảm

| Rủi ro | Cách giảm |
|---|---|
| Viết lại section thành block tốn công nhất | Chuyển dần, chạy song song, bắt đầu với ít loại section |
| Chất lượng thiết kế phụ thuộc thư viện block/preset | Đầu tư vào vài preset đẹp, chứ không nhiều preset trung bình |
| Giới hạn thời gian hàm serverless cắt lượt agent dài | Giữ lượt ngắn, stream sớm; nếu cần, tách agent thành dịch vụ riêng |
| LangGraph JS kém hỗ trợ AG-UI hơn Python | Quyết định ở GĐ 0; phương án dự phòng: dịch vụ Python nhỏ |
| Hai kiểu streaming (AI SDK và AG-UI) | Ranh giới: chat builder dùng AG-UI; CV parse và gọi LLM đơn lẻ dùng AI SDK |
| Phụ thuộc đổi nhanh | Ghim phiên bản; bọc sau một lớp adapter mỏng |
| Agent làm hỏng trang | Validate + hoàn tác theo lượt + phiên bản tự động trước mỗi lượt |
| Chi phí LLM | Key của người dùng + hạn mức + đường tắt cho yêu cầu nhỏ |

## 8. Câu hỏi mở (cần quyết định)

1. Deploy ở đâu và gói nào (ảnh hưởng thời gian chạy tối đa của một lượt agent)?
2. LangGraph bản JS hay Python?
3. Nội dung section: tham chiếu `Portfolio` hay nhúng vào `props`? (đề xuất: tham chiếu)
4. Dùng key LLM của người dùng hay key của hệ thống kèm hạn mức, hay cả hai?
5. Có giữ 5 template cũ làm preset hay chỉ giữ 2–3 cái đẹp nhất?

## 9. Kết quả Giai đoạn 0 (nhánh `feat/builder-phase0`)

**Đã làm**
- Sửa 2 lỗi XSS ở trang công khai: `src/lib/security.ts` (`serializeJsonLd` escape `<`, U+2028/2029; `sanitizeGoogleAnalyticsId` theo regex), áp dụng ở `src/app/[username]/page.tsx` (kiểm tra lại cả khi render, vì dữ liệu cũ đã lưu có thể không an toàn) và validate ở `PUT /api/portfolio`.
- Spike agent: `src/lib/builder/spike/*` (graph, cầu nối AG-UI, store), `POST /api/spike/agent` (SSE, chỉ chạy ngoài production), trang `/spike` (chat + preview). Graph `plan → tools → summarize`, 1 tool server (`setPrimaryColor`), 1 tool client (`highlightSection`), `Page` thu nhỏ.

**Đã kiểm chứng (chạy thật trong trình duyệt)**
- Graph LangGraph JS 1.8.1 chạy được trong route handler Next (runtime `nodejs`), tương thích zod 4 của repo.
- Luồng sự kiện đầy đủ tới client: `RUN_STARTED → STATE_SNAPSHOT → STEP_* → TOOL_CALL_* → TOOL_CALL_RESULT → STATE_DELTA → TEXT_MESSAGE_* → RUN_FINISHED`.
- `STATE_DELTA` (JSON Patch) được thư viện `@ag-ui/client` tự áp vào `agent.state`; `onStateChanged` đổi store và preview đổi màu ngay. Hai lượt liên tiếp đều đúng.
- Tool client chạy qua `onToolCallEndEvent` (preview cuộn tới và làm nổi bật section).
- Client là chủ của `Page`: mỗi lượt gửi kèm trang hiện tại; server validate bằng Zod trước khi phát delta.

**Kết luận cho các mục [CẦN XÁC MINH]**
1. *Adapter LangGraph ↔ AG-UI trong cùng tiến trình:* **phải tự viết cầu nối** (~100 dòng, `agui-bridge.ts`). Gói `@ag-ui/langgraph` (JS, 0.0.49) phụ thuộc `@langchain/langgraph-sdk` nên có vẻ là client cho một LangGraph server riêng; mình **chưa đọc mã** của nó nên đây là suy luận từ danh sách phụ thuộc.
2. *Đường dẫn của `STATE_DELTA`:* tính theo **gốc state của AG-UI** (`/page/theme/primary`), không theo `page`. Mình đã mắc lỗi này và sửa; cần test cho ánh xạ này khi làm thật.
3. *Gói checkpointer Postgres:* `@langchain/langgraph-checkpoint-postgres` 1.2.0 có tồn tại (dùng `pg`); **chưa thử**.
4. *AI Elements:* CLI `ai-elements` đã báo ngừng hỗ trợ cuối 11/2026 và chuyển sang registry shadcn (`https://elements.ai-sdk.dev/api/registry/<name>.json`). `conversation` nhẹ (chỉ cần `use-stick-to-bottom`) và đã dùng. `prompt-input` kéo thêm `radix-ui`, `cmdk`, `nanoid`; `message` kéo `streamdown` + plugin mermaid/math/cjk (nặng cho bundle) nên **chưa cài**; ô nhập dùng `Input` có sẵn. Trình cài còn dừng hỏi ghi đè `button.tsx` khi không có terminal và thêm gói `cn` không liên quan (đã gỡ).

**Chưa kiểm chứng (cần làm tiếp)**
- Gọi tool với **model thật**: `plan` hiện là bộ lập kế hoạch theo luật, chỉ chứng minh đường ống, không chứng minh chất lượng tool calling.
- Tool client kiểu **có phản hồi** (agent chờ kết quả `askUserToChoose` rồi chạy tiếp) và `interrupt` của LangGraph.
- Stream thật theo token (hiện mọi sự kiện tới gần như cùng lúc vì không có LLM).
- Giới hạn thời gian hàm serverless khi deploy, và checkpointer Postgres.
- `next build` chưa chạy vì script `build` có `prisma db push` (ghi vào DB).

**Quyết định gợi ý cho GĐ 1**
- Giữ LangGraph JS trong route handler Next + cầu nối tự viết; chưa cần dịch vụ Python.
- Dùng JSON Patch trên state `{ page }` làm cơ chế duy nhất agent sửa trang.
- Chốt cách lấy model: lớp bọc quanh `LLMConfig`, và **mã hoá `apiKey`** trước khi key đi qua graph.

## 10. Kết quả GĐ 1–4 (đã code, chưa commit)

**Đã làm**
- Page schema (zod), registry, 4 preset, ops thuần (theme/section/variant/move/…), kiểm tra tương phản.
- Renderer riêng bằng CSS variables; block `custom` HTML/CSS chạy trong iframe sandbox (không JS, CSP) và được sanitize ở server.
- Builder `/builder`: 2 cột, preview iframe (postMessage), undo/redo, autosave (optimistic concurrency), publish, lịch sử phiên bản, mobile Edit/Preview.
- Agent `/api/builder/agent`: LangGraph `act → validate → (retry|rollback)`, AI SDK tool loop, AG-UI SSE, rate limit, API key mã hoá AES-256-GCM.
- Migrate dữ liệu cũ: `pageFromLegacy`; trang public dùng `PageRenderer` nếu có `pagePublished`, ngược lại dùng template cũ.
- Dev harness `/builder-dev` (404 ở production) chạy UI + agent bằng model giả lập, không cần DB/key.

**Kiểm chứng**: 42 unit test (schema/ops/sanitize/crypto/store/agent) pass; `tsc` sạch; eslint sạch trên file mới; thử trên trình duyệt: AI đổi theme, undo, autosave, block custom, mobile.

**Chưa kiểm chứng**: luồng có DB (draft/publish/versions) và LLM thật — cần `prisma db push` (thêm 3 cột + bảng `PageVersion`) và một API key.

**Hạn chế đã biết**: rate limit chỉ trong bộ nhớ từng instance; chưa có ngân sách token; font dùng system stack; template cũ vẫn tồn tại.
**Đính chính**: nhận xét trước đó "trang public có thể không kiểm tra `isPublished`" là sai — `getPortfolioByUsername` đã kiểm tra.

## 11. Nâng cấp kiểu page-builder (block lồng nhau)

- Section mới `layout`: chứa cây block (`stack`, `columns` 1-1/1-2/2-1/1-1-1/1-2-1/1-1-1-1, `heading`, `text`, `image`, `button`, `divider`, `spacer`, `list`, `video`), tối đa 5 cấp / 150 block, có style (căn lề, padding, gap, nền, viền, bo góc, max-width, ẩn theo thiết bị).
- Văn bản hỗ trợ token `{{name}} {{title}} {{tagline}} {{bio}} {{email}} {{phone}} {{location}} {{avatar}}` lấy từ hồ sơ.
- Video chỉ YouTube/Vimeo (URL embed do server dựng lại); link/ảnh qua `safeHref`/`safeImageSrc`; không có JS.
- Editor: cây block (thêm/xoá/nhân bản/di chuyển), bảng thuộc tính theo loại, click block trong preview để chọn.
- Agent: tool `addBlock` (cả cây lồng nhau trong 1 lần gọi), `updateBlock`, `moveBlock`, `duplicateBlock`, `removeBlock`; kết quả tool trả về id mới.
- Chưa làm: kéo-thả block, nhiều trang/menu, upload ảnh, animation, breakpoint riêng, global style/template block.
